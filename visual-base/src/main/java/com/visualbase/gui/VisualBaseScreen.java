package com.visualbase.gui;

import com.visualbase.SwitchSprite;
import com.visualbase.VisualBaseClient;
import com.visualbase.VisualBaseConfig;
import com.visualbase.VisualBaseManager;
import com.visualbase.schematic.Schematic;
import com.visualbase.schematic.SchematicFolders;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.MutableComponent;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Util;
import net.minecraft.world.level.block.Rotation;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Liquid-glass menu: a frosted panel over the blurred world, a sidebar with the logo and the
 * schematic files (the selection is a glass pill that slides between rows), the video switch for
 * showing / hiding the base, and glass buttons. Works with mouse and touch (tap / drag to scroll).
 */
public class VisualBaseScreen extends Screen {
    private static final FontDescription UI = new FontDescription.Resource(Identifier.fromNamespaceAndPath(VisualBaseClient.MOD_ID, "ui"));
    private static final FontDescription TITLE = new FontDescription.Resource(Identifier.fromNamespaceAndPath(VisualBaseClient.MOD_ID, "title"));
    private static final Identifier MARK = Identifier.fromNamespaceAndPath(VisualBaseClient.MOD_ID, "textures/gui/mark.png");
    private static final int WHITE = 0xFFFFFFFF, SOFT = 0xD9FFFFFF, DIM = 0x99FFFFFF, FAINT = 0x66FFFFFF, RED = 0xFFFF6B6B;
    private static final int ROW_H = 24;

    private static int selected = -1;
    private static String selectedPath;

    private final Screen parent;
    private final long openedAt = System.nanoTime();
    private final SwitchSprite showSwitch = new SwitchSprite(VisualBaseConfig.get().visible);
    private List<SchematicFolders.Entry> files = new ArrayList<>();

    // list scrolling / selection pill
    private float scroll;
    private float pillY = Float.NaN;
    private boolean draggingList;
    private double dragDistance;

    // immediate-mode hotspots from the last frame
    private record Hot(String id, float x, float y, float w, float h, Runnable action) {
        boolean hit(double mx, double my) {
            return mx >= x && mx < x + w && my >= y && my < y + h;
        }
    }

    private final List<Hot> hots = new ArrayList<>();
    private final List<Hot> nextHots = new ArrayList<>();
    private final Map<String, Float> hoverAnim = new HashMap<>();
    private String pressed;
    private long lastFrame = System.nanoTime();
    private float dt;

    // layout (GUI units), computed each frame
    private float px, py, pw, ph, sideW, listX, listY, listW, listH;

    public VisualBaseScreen(Screen parent) {
        super(Component.literal("Visual Base"));
        this.parent = parent;
    }

    @Override
    protected void init() {
        if (files.isEmpty()) refreshFiles();
    }

    private void refreshFiles() {
        files = SchematicFolders.scan();
        selected = -1;
        String want = selectedPath != null ? selectedPath : VisualBaseConfig.get().lastFile;
        for (int i = 0; i < files.size(); i++) {
            if (files.get(i).path().toString().equals(want)) selected = i;
        }
        if (selected < 0 && files.size() == 1) selected = 0;
        pillY = Float.NaN;
    }

    private SchematicFolders.Entry selectedEntry() {
        return selected >= 0 && selected < files.size() ? files.get(selected) : null;
    }

    @Override
    public void onClose() {
        minecraft.setScreen(parent);
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    // ------------------------------------------------------------------ text helpers

    private static MutableComponent ui(String s) {
        return Component.literal(s).withStyle(st -> st.withFont(UI));
    }

    private static MutableComponent title(String s) {
        return Component.literal(s).withStyle(st -> st.withFont(TITLE));
    }

    private void text(GuiGraphicsExtractor g, Component c, float x, float y, int color) {
        g.text(font, c, Math.round(x), Math.round(y), color, false);
    }

    private void textCentered(GuiGraphicsExtractor g, Component c, float cx, float y, int color) {
        g.text(font, c, Math.round(cx - font.width(c) / 2f), Math.round(y), color, false);
    }

    private String fit(String s, float maxW) {
        if (font.width(ui(s)) <= maxW) return s;
        while (s.length() > 1 && font.width(ui(s + "...")) > maxW) s = s.substring(0, s.length() - 1);
        return s + "...";
    }

    // ------------------------------------------------------------------ drawing

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        // blurred world behind the glass, slightly darkened so white glass reads well
        if (minecraft.level != null) extractBlurredBackground(g);
        else extractPanorama(g, delta);
        g.fill(0, 0, width, height, 0x38000000);
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        super.extractRenderState(g, mouseX, mouseY, delta);
        long now = System.nanoTime();
        dt = Math.min(0.05f, (now - lastFrame) / 1e9f);
        lastFrame = now;
        nextHots.clear();

        // open animation: fades in and settles from 94 % scale (iOS sheet feel)
        float open = Math.min(1f, (now - openedAt) / 1e9f / 0.30f);
        float e = 1 - (float) Math.pow(1 - open, 3);
        float alpha = e;

        pw = Math.min(width - 20, 470);
        ph = Math.min(height - 16, 280);
        px = (width - pw) / 2f;
        py = (height - ph) / 2f;
        sideW = Math.max(130, Math.min(190, pw * 0.40f));

        float sc = 0.94f + 0.06f * e;
        g.pose().pushMatrix();
        g.pose().translate(width / 2f, height / 2f);
        g.pose().scale(sc, sc);
        g.pose().translate(-width / 2f, -height / 2f);

        // ---- glass panel + sidebar
        Glass.begin(g);
        Glass.panel(g, px, py, pw, ph, 18, 0.4f, alpha, true);
        Glass.rect(g, px + 6, py + 6, sideW - 12, ph - 12, 13, Glass.argb(0.10f * alpha, 255), Glass.argb(0.04f * alpha, 255));
        Glass.ring(g, px + 6, py + 6, sideW - 12, ph - 12, 13, 0.6f, Glass.argb(0.40f * alpha, 255), Glass.argb(0.10f * alpha, 255));
        Glass.end(g);

        drawSidebar(g, mouseX, mouseY, alpha);
        drawContent(g, mouseX, mouseY, alpha);

        g.pose().popMatrix();
        hots.clear();
        hots.addAll(nextHots);
    }

    private void drawSidebar(GuiGraphicsExtractor g, int mx, int my, float alpha) {
        float x = px + 16, y = py + 16;
        // logo + name
        float markW = 30, markH = markW * 184f / 256f;
        g.pose().pushMatrix();
        g.pose().translate(x, y);
        g.pose().scale(markW / 256f, markW / 256f);
        g.blit(RenderPipelines.GUI_TEXTURED, MARK, 0, 0, 0f, 0f, 256, 184, 256, 184, Glass.withAlpha(0xFFFFFF, alpha));
        g.pose().popMatrix();
        text(g, title("Visual Base"), x + markW + 7, y + 1, Glass.withAlpha(0xFFFFFF, alpha));
        text(g, ui("Only you can see it"), x + markW + 7, y + 13, Glass.mulAlpha(DIM, alpha));

        // section label
        y += markH + 12;
        text(g, ui("Files"), x, y, Glass.mulAlpha(DIM, alpha));
        int count = files.size();
        Component cnt = ui(String.valueOf(count));
        text(g, cnt, px + sideW - 16 - font.width(cnt), y, Glass.mulAlpha(FAINT, alpha));

        // file list
        listX = px + 10;
        listY = y + 12;
        listW = sideW - 20;
        float bottomBar = py + ph - 34;
        listH = bottomBar - listY - 4;
        clampScroll();

        g.enableScissor(Math.round(listX), Math.round(listY), Math.round(listX + listW), Math.round(listY + listH));
        if (files.isEmpty()) {
            float ty = listY + 6;
            for (String line : new String[]{"No .litematic files yet.", "Put them in:", "  .minecraft/visualbase", "  .minecraft/schematics", "  Download/visualbase", "then tap Refresh."}) {
                text(g, ui(line), listX + 6, ty, Glass.mulAlpha(line.startsWith("  ") ? SOFT : DIM, alpha));
                ty += 11;
            }
        }
        // the selection pill glides to the selected row
        if (selected >= 0 && selected < count) {
            float target = listY + selected * ROW_H - scroll;
            pillY = Float.isNaN(pillY) ? target : pillY + (target - pillY) * Math.min(1f, dt * 14f);
            Glass.begin(g);
            Glass.rect(g, listX, pillY, listW, ROW_H - 2, 9, Glass.argb(0.26f * alpha, 255), Glass.argb(0.14f * alpha, 255));
            Glass.ring(g, listX, pillY, listW, ROW_H - 2, 9, 0.6f, Glass.argb(0.70f * alpha, 255), Glass.argb(0.20f * alpha, 255));
            Glass.end(g);
        }
        for (int i = 0; i < count; i++) {
            float ry = listY + i * ROW_H - scroll;
            if (ry + ROW_H < listY || ry > listY + listH) continue;
            boolean hov = !draggingList && mx >= listX && mx < listX + listW && my >= Math.max(ry, listY) && my < Math.min(ry + ROW_H, listY + listH);
            float ha = anim("row" + i, hov && i != selected);
            if (ha > 0.01f) {
                Glass.begin(g);
                Glass.rect(g, listX, ry, listW, ROW_H - 2, 9, Glass.argb(0.08f * ha * alpha, 255), Glass.argb(0.05f * ha * alpha, 255));
                Glass.end(g);
            }
            SchematicFolders.Entry en = files.get(i);
            String name = en.displayName();
            int slash = name.lastIndexOf('/');
            String shortName = slash >= 0 ? name.substring(slash + 1) : name;
            shortName = shortName.replaceAll("(?i)\\.litematic$", "");
            text(g, ui(fit(shortName, listW - 14)), listX + 8, ry + 3, Glass.mulAlpha(WHITE, alpha));
            g.pose().pushMatrix();
            g.pose().translate(listX + 8, ry + 13);
            g.pose().scale(0.78f, 0.78f);
            String sub = (slash >= 0 ? name.substring(0, slash) + "  •  " : en.folderLabel() + "  •  ") + kb(en.bytes());
            text(g, ui(fit(sub, (listW - 14) / 0.78f)), 0, 0, Glass.mulAlpha(DIM, alpha));
            g.pose().popMatrix();
        }
        g.disableScissor();

        // bottom buttons
        float bw = (sideW - 28) / 2f;
        button(g, mx, my, "refresh", px + 12, bottomBar + 4, bw, 20, ui("Refresh"), WHITE, alpha, () -> refreshFiles());
        button(g, mx, my, "folder", px + 16 + bw, bottomBar + 4, bw, 20, ui("Folder"), WHITE, alpha, () -> {
            SchematicFolders.ensureMainFolder();
            Util.getPlatform().openPath(SchematicFolders.mainFolder());
        });
    }

    private void drawContent(GuiGraphicsExtractor g, int mx, int my, float alpha) {
        VisualBaseConfig cfg = VisualBaseConfig.get();
        float x = px + sideW + 8, w = pw - sideW - 22, y = py + 16;
        boolean placed = VisualBaseManager.hasPlacement();

        // title + info
        String head = VisualBaseManager.isLoading() ? "Loading..." : placed ? VisualBaseManager.schematic().name : "No base placed";
        text(g, title(fit(head, w - 10)), x + 2, y, Glass.withAlpha(0xFFFFFF, alpha));
        y += 15;
        String info;
        if (placed) {
            Schematic s = VisualBaseManager.schematic();
            BlockPos o = VisualBaseManager.origin();
            info = s.sizeText() + "   •   " + VisualBaseManager.shownBlocks() + " / " + s.blockCount() + " blocks   •   " + o.getX() + " " + o.getY() + " " + o.getZ();
        } else {
            SchematicFolders.Entry sel = selectedEntry();
            info = sel != null ? "Selected: " + sel.displayName() : "Pick a file on the left";
        }
        text(g, ui(fit(info, w - 4)), x + 2, y, Glass.mulAlpha(DIM, alpha));
        y += 16;

        // ---- show / hide card with the liquid glass switch
        float cardH = 34;
        Glass.begin(g);
        Glass.rect(g, x, y, w, cardH, 12, Glass.argb(0.13f * alpha, 255), Glass.argb(0.06f * alpha, 255));
        Glass.ring(g, x, y, w, cardH, 12, 0.6f, Glass.argb(0.50f * alpha, 255), Glass.argb(0.12f * alpha, 255));
        Glass.end(g);
        text(g, ui("Show base"), x + 12, y + 7, Glass.mulAlpha(WHITE, alpha));
        text(g, ui("Press B to switch"), x + 12, y + 18, Glass.mulAlpha(DIM, alpha));
        if (showSwitch.target() != cfg.visible) showSwitch.animateTo(cfg.visible, 0f);
        float swW = 54;
        showSwitch.draw(g, x + w - 8 - swW / 2f, y + cardH / 2f, swW, alpha);
        nextHots.add(new Hot("switch", x + w - 12 - swW, y, swW + 12, cardH, () -> {
            VisualBaseManager.toggleVisible();
            showSwitch.animateTo(VisualBaseConfig.get().visible, 0f);
        }));
        y += cardH + 7;

        // ---- primary action
        SchematicFolders.Entry sel = selectedEntry();
        boolean canPlace = sel != null && !VisualBaseManager.isLoading();
        button(g, mx, my, "place", x, y, w, 22, ui(placed ? "Place here (replace)" : "Place here"), canPlace ? WHITE : FAINT, alpha, canPlace ? () -> {
            Rotation rot = Rotation.values()[Math.floorMod(cfg.rotation, 4)];
            VisualBaseManager.loadAndPlaceHere(sel.path(), rot);
            onClose();
        } : null, 0.32f);
        y += 27;

        // ---- rotate / anchor / remove
        float bw = (w - 10) / 3f;
        int rotDeg = (placed ? VisualBaseManager.rotation().ordinal() : Math.floorMod(cfg.rotation, 4)) * 90;
        button(g, mx, my, "rotate", x, y, bw, 22, ui("Rotate " + rotDeg + "°"), WHITE, alpha, () -> {
            if (VisualBaseManager.hasPlacement()) {
                VisualBaseManager.rotateCurrent();
            } else {
                cfg.rotation = Math.floorMod(cfg.rotation + 1, 4);
                VisualBaseConfig.save();
            }
        });
        button(g, mx, my, "anchor", x + bw + 5, y, bw, 22, ui("corner".equals(cfg.anchor) ? "Corner" : "Center"), WHITE, alpha, () -> {
            cfg.anchor = "corner".equals(cfg.anchor) ? "center" : "corner";
            VisualBaseConfig.save();
        });
        button(g, mx, my, "remove", x + (bw + 5) * 2, y, bw, 22, ui("Remove"), placed ? RED : FAINT, alpha,
                placed ? VisualBaseManager::remove : null);
        y += 27;

        // ---- height under your feet
        text(g, ui("Height"), x + 2, y + 6, Glass.mulAlpha(SOFT, alpha));
        String hv = (cfg.yOffset >= 0 ? "+" : "") + cfg.yOffset;
        float cbx = x + w - 22 * 2 - 40;
        button(g, mx, my, "hminus", cbx, y, 22, 20, ui("−"), WHITE, alpha, () -> {
            cfg.yOffset = Math.max(-64, cfg.yOffset - 1);
            VisualBaseConfig.save();
        });
        textCentered(g, ui(hv), cbx + 22 + 20, y + 6, Glass.mulAlpha(WHITE, alpha));
        button(g, mx, my, "hplus", cbx + 22 + 40, y, 22, 20, ui("+"), WHITE, alpha, () -> {
            cfg.yOffset = Math.min(64, cfg.yOffset + 1);
            VisualBaseConfig.save();
        });
        y += 25;

        // ---- move the placed base
        text(g, ui("Move"), x + 2, y + 6, Glass.mulAlpha(SOFT, alpha));
        String[] labels = {"X−", "X+", "Y−", "Y+", "Z−", "Z+"};
        int[][] moves = {{-1, 0, 0}, {1, 0, 0}, {0, -1, 0}, {0, 1, 0}, {0, 0, -1}, {0, 0, 1}};
        float mx0 = x + 36, mbw = (w - 36 - 5 * 3) / 6f;
        for (int i = 0; i < 6; i++) {
            int[] mv = moves[i];
            button(g, mx, my, "move" + i, mx0 + i * (mbw + 3), y, mbw, 20, ui(labels[i]), placed ? WHITE : FAINT, alpha,
                    placed ? () -> VisualBaseManager.nudge(mv[0], mv[1], mv[2]) : null);
        }
        y += 27;

        if (y + 10 < py + ph - 8) {
            text(g, ui(fit("Real blocks hide the base — build it in the sky.", w)), x + 2, y, Glass.mulAlpha(FAINT, alpha));
        }
    }

    private void button(GuiGraphicsExtractor g, int mx, int my, String id, float x, float y, float w, float h,
                        Component label, int color, float alpha, Runnable action) {
        button(g, mx, my, id, x, y, w, h, label, color, alpha, action, 0f);
    }

    /** A glass pill button. {@code emphasis} makes it milkier (primary action). */
    private void button(GuiGraphicsExtractor g, int mx, int my, String id, float x, float y, float w, float h,
                        Component label, int color, float alpha, Runnable action, float emphasis) {
        boolean hov = action != null && mx >= x && mx < x + w && my >= y && my < y + h;
        float ha = anim(id, hov);
        float pa = anim(id + "#p", id.equals(pressed) && hov);
        float r = h / 2f;
        float shrink = pa * 0.8f;
        Glass.begin(g);
        Glass.rect(g, x + shrink, y + shrink, w - 2 * shrink, h - 2 * shrink, r,
                Glass.argb((0.15f + emphasis * 0.5f + ha * 0.10f + pa * 0.08f) * alpha, 255),
                Glass.argb((0.06f + emphasis * 0.35f + ha * 0.06f) * alpha, 255));
        Glass.ring(g, x + shrink, y + shrink, w - 2 * shrink, h - 2 * shrink, r, 0.6f,
                Glass.argb((0.60f + ha * 0.3f) * alpha, 255), Glass.argb(0.14f * alpha, 255));
        Glass.end(g);
        textCentered(g, label, x + w / 2f, y + (h - 8) / 2f, Glass.mulAlpha(color, alpha));
        if (action != null) nextHots.add(new Hot(id, x, y, w, h, action));
    }

    /** Smoothly animated 0..1 value per element (hover / press highlights). */
    private float anim(String id, boolean on) {
        float v = hoverAnim.getOrDefault(id, 0f);
        v += ((on ? 1f : 0f) - v) * Math.min(1f, dt * 16f);
        hoverAnim.put(id, v);
        return v;
    }

    private static String kb(long bytes) {
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) return String.format(Locale.ROOT, "%.1f KB", bytes / 1024.0);
        return String.format(Locale.ROOT, "%.1f MB", bytes / (1024.0 * 1024.0));
    }

    private void clampScroll() {
        float max = Math.max(0, files.size() * ROW_H - listH);
        scroll = Math.max(0, Math.min(max, scroll));
    }

    // ------------------------------------------------------------------ input (mouse + touch)

    private boolean inList(double x, double y) {
        return x >= listX && x < listX + listW && y >= listY && y < listY + listH;
    }

    private Hot hotAt(double x, double y) {
        for (Hot h : hots) if (h.hit(x, y)) return h;
        return null;
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
        Hot h = hotAt(event.x(), event.y());
        if (h != null) {
            pressed = h.id();
            return true;
        }
        if (inList(event.x(), event.y())) {
            draggingList = true;
            dragDistance = 0;
            return true;
        }
        return super.mouseClicked(event, doubleClick);
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent event, double dx, double dy) {
        if (draggingList) {
            scroll -= (float) dy;
            dragDistance += Math.abs(dy);
            clampScroll();
            return true;
        }
        return super.mouseDragged(event, dx, dy);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        if (pressed != null) {
            Hot h = hotAt(event.x(), event.y());
            String id = pressed;
            pressed = null;
            if (h != null && h.id().equals(id)) h.action().run();
            return true;
        }
        if (draggingList) {
            draggingList = false;
            // a tap (not a scroll drag) selects the row
            if (dragDistance < 4 && inList(event.x(), event.y())) {
                int idx = (int) ((event.y() - listY + scroll) / ROW_H);
                if (idx >= 0 && idx < files.size()) {
                    selected = idx;
                    selectedPath = files.get(idx).path().toString();
                }
            }
            return true;
        }
        return super.mouseReleased(event);
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontal, double vertical) {
        if (inList(mouseX, mouseY)) {
            scroll -= (float) vertical * ROW_H;
            clampScroll();
            return true;
        }
        return super.mouseScrolled(mouseX, mouseY, horizontal, vertical);
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        // the switch key works inside the menu too
        if (VisualBaseClient.toggleKeyMatches(event)) {
            VisualBaseManager.toggleVisible();
            return true;
        }
        return super.keyPressed(event);
    }
}
