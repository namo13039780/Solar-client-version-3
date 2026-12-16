package com.visualbase.gui;

import com.visualbase.VisualBaseClient;
import com.visualbase.VisualBaseConfig;
import com.visualbase.VisualBaseManager;
import com.visualbase.schematic.Schematic;
import com.visualbase.schematic.SchematicFolders;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.util.Util;
import net.minecraft.world.level.block.Rotation;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Pick a schematic from the watched folders and place it as a visual base. Works with mouse and touch. */
public class VisualBaseScreen extends Screen {
    // colours taken from the logo
    private static final int GREEN = 0xFF1F5A34, GREEN_DARK = 0xE00C2414, RED = 0xFFC8102E, GOLD = 0xFFD9B65A;
    private static final int WHITE = 0xFFFFFFFF, DIM = 0xFFB9CBBE, PANEL = 0xC0081A0F, ROW_SEL = 0xFF7A1424, ROW_HOVER = 0x40FFFFFF;
    private static final int ROW_H = 20;

    private static int selected = -1;
    private static String selectedPath;

    private final Screen parent;
    private List<SchematicFolders.Entry> files = new ArrayList<>();
    private float scroll;
    private boolean draggingList;
    private double dragDistance;

    // layout
    private int listX1, listX2, listY1, listY2;
    private int colX, colW;

    public VisualBaseScreen(Screen parent) {
        super(Component.literal("Visual Base"));
        this.parent = parent;
    }

    @Override
    protected void init() {
        if (files.isEmpty()) refreshFiles();

        int margin = 8;
        int header = 46;
        int bottom = height - 26;
        colW = Math.min(210, Math.max(150, width / 2 - margin * 2));
        colX = width - margin - colW;
        listX1 = margin;
        listX2 = colX - margin;
        listY1 = header + 14;
        listY2 = bottom - 4;

        int y = header;
        int half = (colW - 4) / 2;
        boolean placed = VisualBaseManager.hasPlacement();
        VisualBaseConfig cfg = VisualBaseConfig.get();

        Button place = addRenderableWidget(Button.builder(Component.literal(placed ? "Place Here (replace)" : "Place Here"), b -> placeSelected())
                .bounds(colX, y, colW, 20).build());
        place.active = selectedEntry() != null && !VisualBaseManager.isLoading();
        y += 22;

        Button remove = addRenderableWidget(Button.builder(Component.literal("Remove"), b -> {
            VisualBaseManager.remove();
            rebuildWidgets();
        }).bounds(colX, y, half, 20).build());
        remove.active = placed;
        addRenderableWidget(Button.builder(Component.literal("Show: " + (cfg.visible ? "ON" : "OFF")), b -> {
            VisualBaseManager.toggleVisible();
            rebuildWidgets();
        }).bounds(colX + half + 4, y, colW - half - 4, 20).build());
        y += 22;

        int rotDeg = (placed ? VisualBaseManager.rotation().ordinal() : Math.floorMod(cfg.rotation, 4)) * 90;
        addRenderableWidget(Button.builder(Component.literal("Rotate: " + rotDeg + "°"), b -> {
            if (VisualBaseManager.hasPlacement()) {
                VisualBaseManager.rotateCurrent();
            } else {
                cfg.rotation = Math.floorMod(cfg.rotation + 1, 4);
                VisualBaseConfig.save();
            }
            rebuildWidgets();
        }).bounds(colX, y, half, 20).build());
        addRenderableWidget(Button.builder(Component.literal("Anchor: " + ("corner".equals(cfg.anchor) ? "Corner" : "Center")), b -> {
            cfg.anchor = "corner".equals(cfg.anchor) ? "center" : "corner";
            VisualBaseConfig.save();
            rebuildWidgets();
        }).bounds(colX + half + 4, y, colW - half - 4, 20).build());
        y += 22;

        // height under your feet for the next placement
        int small = 20;
        addRenderableWidget(Button.builder(Component.literal("-"), b -> {
            cfg.yOffset = Math.max(-64, cfg.yOffset - 1);
            VisualBaseConfig.save();
        }).bounds(colX + colW - small * 2 - 2, y, small, 20).build());
        addRenderableWidget(Button.builder(Component.literal("+"), b -> {
            cfg.yOffset = Math.min(64, cfg.yOffset + 1);
            VisualBaseConfig.save();
        }).bounds(colX + colW - small, y, small, 20).build());
        y += 22;

        // move the placed base one block at a time
        int bw = (colW - 10) / 6;
        String[] labels = {"X-", "X+", "Y-", "Y+", "Z-", "Z+"};
        int[][] moves = {{-1, 0, 0}, {1, 0, 0}, {0, -1, 0}, {0, 1, 0}, {0, 0, -1}, {0, 0, 1}};
        for (int i = 0; i < 6; i++) {
            int[] mv = moves[i];
            Button mb = addRenderableWidget(Button.builder(Component.literal(labels[i]), b -> VisualBaseManager.nudge(mv[0], mv[1], mv[2]))
                    .bounds(colX + i * (bw + 2), y + 10, bw, 18).build());
            mb.active = placed;
        }

        // bottom bar
        int bw3 = Math.min(100, (width - margin * 2 - 8) / 3);
        int bx = (width - (bw3 * 3 + 8)) / 2;
        addRenderableWidget(Button.builder(Component.literal("Refresh"), b -> {
            refreshFiles();
            rebuildWidgets();
        }).bounds(bx, bottom, bw3, 20).build());
        addRenderableWidget(Button.builder(Component.literal("Open Folder"), b -> {
            SchematicFolders.ensureMainFolder();
            Util.getPlatform().openPath(SchematicFolders.mainFolder());
        }).bounds(bx + bw3 + 4, bottom, bw3, 20).build());
        addRenderableWidget(Button.builder(Component.literal("Done"), b -> onClose())
                .bounds(bx + (bw3 + 4) * 2, bottom, bw3, 20).build());
    }

    private void refreshFiles() {
        files = SchematicFolders.scan();
        selected = -1;
        String want = selectedPath != null ? selectedPath : VisualBaseConfig.get().lastFile;
        for (int i = 0; i < files.size(); i++) {
            if (files.get(i).path().toString().equals(want)) selected = i;
        }
        if (selected < 0 && files.size() == 1) selected = 0;
    }

    private SchematicFolders.Entry selectedEntry() {
        return selected >= 0 && selected < files.size() ? files.get(selected) : null;
    }

    private void placeSelected() {
        SchematicFolders.Entry e = selectedEntry();
        if (e == null) return;
        Rotation rot = Rotation.values()[Math.floorMod(VisualBaseConfig.get().rotation, 4)];
        VisualBaseManager.loadAndPlaceHere(e.path(), rot);
        onClose();
    }

    @Override
    public void onClose() {
        minecraft.setScreen(parent);
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    // ------------------------------------------------------------------ drawing

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        super.extractRenderState(g, mouseX, mouseY, delta);
        VisualBaseConfig cfg = VisualBaseConfig.get();

        // header: logo + title + status
        g.fill(0, 0, width, 42, GREEN_DARK);
        g.fill(0, 42, width, 43, RED);
        g.blit(RenderPipelines.GUI_TEXTURED, VisualBaseClient.LOGO, 6, 3, 0f, 0f, 36, 36, 256, 256, 256, 256);
        g.text(font, "VISUAL BASE", 48, 9, WHITE, true);
        String status;
        if (VisualBaseManager.isLoading()) {
            status = "Loading...";
        } else if (VisualBaseManager.hasPlacement()) {
            Schematic s = VisualBaseManager.schematic();
            status = s.name + "  -  " + (cfg.visible ? "ON" : "OFF");
        } else {
            status = "No base placed";
        }
        g.text(font, status, 48, 24, VisualBaseManager.hasPlacement() && cfg.visible ? 0xFF7CE38B : DIM, false);

        // file list
        g.text(font, "Files (" + files.size() + ")", listX1 + 2, listY1 - 11, GOLD, false);
        g.fill(listX1, listY1, listX2, listY2, PANEL);
        outline(g, listX1, listY1, listX2, listY2, 0x60D9B65A);
        clampScroll();
        g.enableScissor(listX1 + 1, listY1 + 1, listX2 - 1, listY2 - 1);
        if (files.isEmpty()) {
            int ty = listY1 + 8;
            for (String line : new String[]{"No .litematic files found.", "Put them in:", ".minecraft/visualbase", "or .minecraft/schematics", "or Download/visualbase", "then press Refresh."}) {
                g.text(font, line, listX1 + 6, ty, line.startsWith(".") || line.startsWith("Download") ? GOLD : DIM, false);
                ty += 11;
            }
        }
        for (int i = 0; i < files.size(); i++) {
            int ry = listY1 + 2 + i * ROW_H - Math.round(scroll);
            if (ry + ROW_H < listY1 || ry > listY2) continue;
            boolean sel = i == selected;
            boolean hov = mouseX >= listX1 && mouseX < listX2 && mouseY >= Math.max(ry, listY1) && mouseY < Math.min(ry + ROW_H, listY2);
            if (sel) g.fill(listX1 + 2, ry, listX2 - 2, ry + ROW_H - 2, ROW_SEL);
            else if (hov) g.fill(listX1 + 2, ry, listX2 - 2, ry + ROW_H - 2, ROW_HOVER);
            SchematicFolders.Entry e = files.get(i);
            g.text(font, ellipsize(e.displayName(), listX2 - listX1 - 12), listX1 + 6, ry + 2, WHITE, false);
            g.pose().pushMatrix();
            g.pose().translate(listX1 + 6, ry + 11);
            g.pose().scale(0.7f, 0.7f);
            g.text(font, e.folderLabel() + "  -  " + kb(e.bytes()), 0, 0, sel ? 0xFFF3D7DC : 0xFF8FA597, false);
            g.pose().popMatrix();
        }
        g.disableScissor();

        // right column labels
        int y = 46 + 22 * 3;
        g.text(font, "Height: " + (cfg.yOffset >= 0 ? "+" : "") + cfg.yOffset, colX + 2, y + 6, DIM, false);
        y += 22;
        g.text(font, "Move base", colX + 2, y, DIM, false);
        y += 32;

        // info
        List<String> info = new ArrayList<>();
        if (VisualBaseManager.hasPlacement()) {
            Schematic s = VisualBaseManager.schematic();
            BlockPos o = VisualBaseManager.origin();
            info.add("Size: " + s.sizeText());
            info.add("Blocks shown: " + VisualBaseManager.shownBlocks() + " / " + s.blockCount());
            info.add("At: " + o.getX() + " " + o.getY() + " " + o.getZ());
        }
        info.add("Only you can see it.");
        info.add("Real blocks hide it - build in the sky!");
        for (String line : info) {
            if (y + 9 > height - 30) break;
            g.text(font, ellipsize(line, colW), colX + 2, y, line.startsWith("Real") || line.startsWith("Only") ? 0xFF8FA597 : WHITE, false);
            y += 10;
        }
    }

    private static void outline(GuiGraphicsExtractor g, int x1, int y1, int x2, int y2, int c) {
        g.fill(x1, y1, x2, y1 + 1, c);
        g.fill(x1, y2 - 1, x2, y2, c);
        g.fill(x1, y1, x1 + 1, y2, c);
        g.fill(x2 - 1, y1, x2, y2, c);
    }

    private String ellipsize(String s, int maxW) {
        if (font.width(s) <= maxW) return s;
        while (s.length() > 1 && font.width(s + "...") > maxW) s = s.substring(0, s.length() - 1);
        return s + "...";
    }

    private static String kb(long bytes) {
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) return String.format(Locale.ROOT, "%.1f KB", bytes / 1024.0);
        return String.format(Locale.ROOT, "%.1f MB", bytes / (1024.0 * 1024.0));
    }

    private void clampScroll() {
        float max = Math.max(0, files.size() * ROW_H + 4 - (listY2 - listY1));
        scroll = Math.max(0, Math.min(max, scroll));
    }

    // ------------------------------------------------------------------ input (mouse + touch drag)

    private boolean inList(double x, double y) {
        return x >= listX1 && x < listX2 && y >= listY1 && y < listY2;
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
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
        if (draggingList) {
            draggingList = false;
            // a tap (not a scroll drag) selects the row
            if (dragDistance < 4 && inList(event.x(), event.y())) {
                int idx = (int) ((event.y() - listY1 - 2 + scroll) / ROW_H);
                if (idx >= 0 && idx < files.size()) {
                    selected = idx;
                    selectedPath = files.get(idx).path().toString();
                    rebuildWidgets();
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
}
