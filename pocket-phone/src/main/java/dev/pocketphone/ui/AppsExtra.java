package dev.pocketphone.ui;

import dev.pocketphone.Phone;
import dev.pocketphone.Phone.App;
import dev.pocketphone.Social;
import dev.pocketphone.Social.Pin;
import dev.pocketphone.Social.Post;
import dev.pocketphone.Social.Where;
import dev.pocketphone.media.ImageTex;
import dev.pocketphone.media.Photos;
import dev.pocketphone.net.PhoneNet;
import dev.pocketphone.render.Gfx;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.FormattedText;
import net.minecraft.util.FormattedCharSequence;

import java.util.List;
import java.util.Locale;

import static dev.pocketphone.ui.PhoneUi.*;

/** Pixgram (photo feed) and Maps. */
final class AppsExtra {
    private static final int PINK = 0xFFE1306C, ORANGE = 0xFFF77737, PURPLE = 0xFF833AB4;

    // ================================================================= icons

    static void feedIcon(Gfx g, Ui ui, float x, float y, float s, int badge, Runnable action) {
        float r = s * 0.23f;
        g.rrect(x, y, x + s, y + s, r, PURPLE);
        g.rrect(x, y + s * 0.35f, x + s, y + s, r, PINK);
        g.rrect(x, y + s * 0.7f, x + s, y + s, r, ORANGE);
        g.rect(x, y + s * 0.6f, x + s, y + s * 0.75f, PINK);
        // camera outline
        g.ring(x + s / 2f, y + s / 2f, s * 0.17f, s * 0.06f, 0xFFFFFFFF);
        rrOutline(g, x + s * 0.2f, y + s * 0.2f, x + s * 0.8f, y + s * 0.8f, s * 0.16f, s * 0.06f, 0xFFFFFFFF);
        g.circle(x + s * 0.66f, y + s * 0.33f, s * 0.04f, 0xFFFFFFFF);
        if (ui.hover(x, y, x + s, y + s)) g.rrect(x, y, x + s, y + s, r, 0x22FFFFFF);
        badge(g, x, y, s, badge);
        g.textCentered("Pixgram", x + s / 2f, y + s + 3, WHITE, 0.6f);
        ui.button(x - 2, y - 2, x + s + 2, y + s + 2, action);
    }

    static void mapIcon(Gfx g, Ui ui, float x, float y, float s, Runnable action) {
        float r = s * 0.23f;
        g.rrect(x, y, x + s, y + s, r, 0xFFF2F2F2);
        g.quad(x + s * 0.1f, y + s * 0.95f, x + s * 0.95f, y + s * 0.95f, x + s * 0.95f, y + s * 0.1f, x + s * 0.95f, y + s * 0.1f, 0xFF7BC67E);
        g.line(x + s * 0.05f, y + s * 0.62f, x + s * 0.95f, y + s * 0.3f, s * 0.12f, 0xFFFFD54F);
        g.line(x + s * 0.35f, y + s * 0.05f, x + s * 0.55f, y + s * 0.95f, s * 0.1f, 0xFF64B5F6);
        pin(g, x + s * 0.5f, y + s * 0.5f, s * 0.2f, 0xFFEA4335);
        if (ui.hover(x, y, x + s, y + s)) g.rrect(x, y, x + s, y + s, r, 0x22000000);
        g.textCentered("Maps", x + s / 2f, y + s + 3, WHITE, 0.6f);
        ui.button(x - 2, y - 2, x + s + 2, y + s + 2, action);
    }

    private static void badge(Gfx g, float x, float y, float s, int n) {
        if (n <= 0) return;
        String b = n > 99 ? "99+" : String.valueOf(n);
        float bw = Math.max(11, g.width(b) * 0.65f + 6);
        g.rrect(x + s - bw / 2f - 1, y - 4, x + s + bw / 2f - 1, y + 7, 5.5f, RED);
        g.textCentered(b, x + s - 1, y - 1.5f, WHITE, 0.65f);
    }

    private static void rrOutline(Gfx g, float x1, float y1, float x2, float y2, float r, float th, int c) {
        g.rect(x1 + r, y1, x2 - r, y1 + th, c);
        g.rect(x1 + r, y2 - th, x2 - r, y2, c);
        g.rect(x1, y1 + r, x1 + th, y2 - r, c);
        g.rect(x2 - th, y1 + r, x2, y2 - r, c);
        int seg = 5;
        float[][] cs = {{x1 + r, y1 + r, 180}, {x2 - r, y1 + r, 270}, {x2 - r, y2 - r, 0}, {x1 + r, y2 - r, 90}};
        for (float[] k : cs) {
            for (int i = 0; i < seg; i++) {
                double a0 = Math.toRadians(k[2] + 90.0 * i / seg), a1 = Math.toRadians(k[2] + 90.0 * (i + 1) / seg);
                g.line(k[0] + (float) Math.cos(a0) * (r - th / 2), k[1] + (float) Math.sin(a0) * (r - th / 2),
                        k[0] + (float) Math.cos(a1) * (r - th / 2), k[1] + (float) Math.sin(a1) * (r - th / 2), th, c);
            }
        }
    }

    static void pin(Gfx g, float cx, float cy, float s, int color) {
        // a map pin whose tip is at (cx, cy)
        g.quad(cx - s * 0.55f, cy - s * 1.2f, cx, cy, cx, cy, cx + s * 0.55f, cy - s * 1.2f, color);
        g.circle(cx, cy - s * 1.35f, s * 0.6f, color);
        g.circle(cx, cy - s * 1.35f, s * 0.24f, 0xFFFFFFFF);
    }

    private static void heart(Gfx g, float cx, float cy, float s, int color) {
        g.circle(cx - s * 0.25f, cy - s * 0.12f, s * 0.28f, color);
        g.circle(cx + s * 0.25f, cy - s * 0.12f, s * 0.28f, color);
        g.quad(cx - s * 0.52f, cy - s * 0.02f, cx, cy + s * 0.5f, cx, cy + s * 0.5f, cx + s * 0.52f, cy - s * 0.02f, color);
    }

    private static String ago(long t) {
        long s = Math.max(0, (System.currentTimeMillis() - t) / 1000);
        if (s < 60) return "now";
        if (s < 3600) return (s / 60) + "m";
        if (s < 86400) return (s / 3600) + "h";
        return (s / 86400) + "d";
    }

    // ================================================================= Pixgram feed

    static void feed(Gfx g, Phone p, Ui ui) {
        screenBg(g, WHITE);
        Social so = Social.I;
        so.unseenPosts = 0;
        float top = 54;
        float imgH = W * 1.1f;
        float y = top + 4 - p.scroll;
        float total = 4;
        for (Post post : so.posts) {
            List<FormattedCharSequence> lines = g.font.split(FormattedText.of(post.name + "  " + post.caption), (int) ((W - 16) / 0.65f));
            float captionH = post.caption.isEmpty() ? 0 : lines.size() * 7.5f + 2;
            float h = 24 + imgH + 20 + captionH + 10;
            if (y + h > top && y < H) {
                // header: face, name, time
                g.head(p.skin(post.author), 8, y + 5, 14);
                g.textBold(g.trim(post.name, W - 60, 0.7f), 27, y + 8, TEXT, 0.7f);
                g.textRight(ago(post.time), W - 8, y + 8, GRAY, 0.55f);
                // photo
                ImageTex t = Photos.thumb(Phone.path(post.photo));
                float iy = y + 24;
                g.rect(0, iy, W, iy + imgH, 0xFFEFEFF2);
                if (t != null) g.imageCover(t.id, t.w, t.h, 0, iy, W, iy + imgH, false, 0xFFFFFFFF);
                // like
                float ly = iy + imgH + 10;
                boolean hov = ui.hover(4, ly - 8, 60, ly + 8);
                heart(g, 14, ly, 12, post.liked ? 0xFFED4956 : (hov ? 0xFF8E8E93 : 0xFF262626));
                if (!post.liked) heart(g, 14, ly, 7.5f, WHITE);
                g.textBold(post.likes + (post.likes == 1 ? " like" : " likes"), 26, ly - 3, TEXT, 0.62f);
                if (y + h > top + 10) ui.button(4, Math.max(ly - 9, top), 70, ly + 9, () -> so.like(post));
                // caption
                if (!post.caption.isEmpty()) {
                    float cy = ly + 11;
                    for (FormattedCharSequence line : lines) {
                        g.text(line, 8, cy, TEXT, 0.65f);
                        cy += 7.5f;
                    }
                }
                g.rect(0, y + h - 0.5f, W, y + h, SEP);
            }
            y += h;
            total += h;
        }
        if (so.posts.isEmpty()) {
            g.textCentered("No posts yet", W / 2f, 150, GRAY, 0.85f);
            g.textCentered("Tap + to share a photo", W / 2f, 164, GRAY, 0.65f);
            if (!PhoneNet.relay()) g.textCentered("(needs Pocket Phone on the server)", W / 2f, 178, GRAY, 0.55f);
        }
        clampScroll(p, total, H - top - 16);
        // header on top of the feed
        g.rect(0, 0, W, top, WHITE);
        statusBar(g, p, false);
        g.textBold("Pixgram", 12, 30, PURPLE, 1.4f);
        float bx = W - 30, by = 29;
        boolean hov = ui.hover(bx - 4, by - 4, bx + 20, by + 18);
        g.rrect(bx, by, bx + 15, by + 15, 4, hov ? PINK : 0xFF262626);
        g.rect(bx + 4, by + 6.9f, bx + 11, by + 8.1f, WHITE);
        g.rect(bx + 6.9f, by + 4, bx + 8.1f, by + 11, WHITE);
        ui.button(bx - 6, by - 6, bx + 22, by + 20, () -> {
            p.draft = "";
            p.typing = false;
            Social.I.postPhoto = null;
            p.open(App.NEW_POST);
        });
        g.rect(0, top - 0.5f, W, top, SEP);
        homeBar(g, p, ui, false);
    }

    static void newPost(Gfx g, Phone p, Ui ui) {
        screenBg(g, WHITE);
        Social so = Social.I;
        statusBar(g, p, false);
        backButton(g, p, ui, 24, "Cancel", BLUE);
        g.textBoldCentered("New post", W / 2f, 28.5f, TEXT, 0.8f);
        boolean ready = so.postPhoto != null;
        boolean sh = ready && ui.hover(W - 46, 22, W - 4, 40);
        g.textBold("Share", W - 38, 28.5f, ready ? (sh ? 0xFF5AB0FF : BLUE) : 0xFFB0C8E8, 0.8f);
        if (ready) {
            ui.button(W - 48, 20, W - 2, 42, () -> {
                so.publish(so.postPhoto, p.draft);
                p.draft = "";
                p.typing = false;
                p.open(App.FEED);
            });
        }
        g.rect(0, 47.5f, W, 48, SEP);
        // photo
        float iy1 = 54, iy2 = 54 + W * 1.1f;
        if (ready) {
            ImageTex t = Photos.thumb(so.postPhoto);
            g.rect(0, iy1, W, iy2, 0xFFEFEFF2);
            if (t != null) g.imageCover(t.id, t.w, t.h, 0, iy1, W, iy2, false, 0xFFFFFFFF);
        } else {
            boolean hov = ui.hover(10, iy1, W - 10, iy2);
            g.rrect(10, iy1, W - 10, iy2, 10, hov ? 0xFFE8E8EE : 0xFFF2F2F7);
            g.circle(W / 2f, (iy1 + iy2) / 2f - 8, 12, 0xFFD1D1D6);
            g.rect(W / 2f - 6, (iy1 + iy2) / 2f - 8.8f, W / 2f + 6, (iy1 + iy2) / 2f - 7.2f, WHITE);
            g.rect(W / 2f - 0.8f, (iy1 + iy2) / 2f - 14, W / 2f + 0.8f, (iy1 + iy2) / 2f - 2, WHITE);
            g.textCentered("Choose a photo", W / 2f, (iy1 + iy2) / 2f + 10, GRAY, 0.7f);
        }
        ui.button(0, iy1, W, iy2, () -> {
            p.pickForPost = true;
            p.open(App.PHOTOS);
        });
        // caption field
        float fy1 = iy2 + 8, fy2 = fy1 + 40;
        g.rrect(8, fy1, W - 8, fy2, 8, p.typing ? 0xFF9ACBFF : 0xFFDADADF);
        g.rrect(8.8f, fy1 + 0.8f, W - 8.8f, fy2 - 0.8f, 7.2f, WHITE);
        if (p.draft.isEmpty() && !p.typing) {
            g.text("Write a caption...", 14, fy1 + 6, 0xFFAEAEB2, 0.7f);
        } else {
            List<FormattedCharSequence> lines = g.font.split(FormattedText.of(p.draft + (p.typing && (System.currentTimeMillis() / 500) % 2 == 0 ? "|" : "")), (int) ((W - 28) / 0.7f));
            float ly = fy1 + 6;
            for (int i = Math.max(0, lines.size() - 4); i < lines.size(); i++) {
                g.text(lines.get(i), 14, ly, TEXT, 0.7f);
                ly += 8;
            }
        }
        ui.button(8, fy1, W - 8, fy2, () -> p.typing = true);
        if (p.typing) g.textCentered("Esc = done typing", W / 2f, H - 13, 0xFFAEAEB2, 0.5f);
        else homeBar(g, p, ui, false);
    }

    // ================================================================= Maps

    private static final float AY0 = 24, AY1 = AY0 + Social.TH * 2f;   // map area (2 phone px per map pixel)

    private static float ux(Social so, double x) {
        return W / 2f + 1 + (float) ((x - so.mapCx) / Math.max(1, so.mapZoom) * 2.0);
    }

    private static float uy(Social so, double z) {
        return AY0 + Social.TH + 1 + (float) ((z - so.mapCz) / Math.max(1, so.mapZoom) * 2.0);
    }

    static void map(Gfx g, Phone p, Ui ui) {
        Minecraft mc = Minecraft.getInstance();
        Social so = Social.I;
        screenBg(g, 0xFF16161C);
        if (so.mapTex.ready()) g.image(so.mapTex.id, 0, AY0, W, AY1, 0, 0, 1, 1, 0xFFFFFFFF);
        else g.textCentered("loading map...", W / 2f, H / 2f, GRAY, 0.7f);
        if (mc.player == null) return;

        // tap on the map: place a pin (pin mode) or clear the selection
        ui.button(0, AY0, W, AY1, () -> {
            if (so.pinMode) {
                int wx = (int) Math.floor(so.mapCx + (ui.lastClickX - W / 2f - 1) / 2f * so.mapZoom);
                int wz = (int) Math.floor(so.mapCz + (ui.lastClickY - AY0 - Social.TH - 1) / 2f * so.mapZoom);
                so.addPin(wx, wz);
            } else {
                so.selectedPin = null;
                p.typing = false;
            }
        });

        g.nextPass();
        String dim = Social.dim();
        // pins (only on your phone)
        for (Pin pin : so.pins) {
            if (!dim.equals(pin.dim)) continue;
            float x = clamp(ux(so, pin.x + 0.5), 6, W - 6), y = clamp(uy(so, pin.z + 0.5), AY0 + 14, AY1 - 2);
            boolean sel = pin == so.selectedPin;
            pin(g, x, y, sel ? 7f : 5.5f, sel ? 0xFFC5221F : 0xFFEA4335);
            label(g, pin.name, x, y + 2);
            ui.button(x - 7, y - 15, x + 7, y + 2, () -> {
                so.selectedPin = pin;
                p.typing = false;
            });
        }
        // other players
        for (Where w : so.players()) {
            float x = clamp(ux(so, w.x() + 0.5), 7, W - 7), y = clamp(uy(so, w.z() + 0.5), AY0 + 7, AY1 - 12);
            g.rect(x - 5.8f, y - 5.8f, x + 5.8f, y + 5.8f, WHITE);
            g.head(p.skin(w.id()), x - 5, y - 5, 10);
            label(g, w.name(), x, y + 6.5f);
        }
        // you: blue dot with the direction you look
        float sx = ux(so, mc.player.getX()), sy = uy(so, mc.player.getZ());
        double yaw = Math.toRadians(mc.player.getYRot());
        float dx = (float) -Math.sin(yaw), dy = (float) Math.cos(yaw);
        g.quad(sx + dx * 11, sy + dy * 11, sx - dy * 4.5f, sy + dx * 4.5f, sx - dy * 4.5f, sy + dx * 4.5f, sx + dy * 4.5f, sy - dx * 4.5f, 0x664285F4);
        g.circle(sx, sy, 4.6f, WHITE);
        g.circle(sx, sy, 3.4f, 0xFF4285F4);

        // top: coordinates
        g.rect(0, 0, W, AY0, 0xEEFFFFFF);
        statusBar(g, p, false);
        String coords = String.format(Locale.ROOT, "X %d   Y %d   Z %d", (int) Math.floor(mc.player.getX()), (int) Math.floor(mc.player.getY()), (int) Math.floor(mc.player.getZ()));
        g.rrect(10, AY0 + 4, W - 10, AY0 + 18, 7, 0xF5FFFFFF);
        g.textCentered(coords, W / 2f, AY0 + 8, TEXT, 0.6f);

        // selected pin card
        if (so.selectedPin != null) {
            Pin pin = so.selectedPin;
            float cy1 = AY1 - 46, cy2 = AY1 - 6;
            g.rrect(8, cy1, W - 8, cy2, 10, 0xF8FFFFFF);
            String name = p.typing ? p.draft + ((System.currentTimeMillis() / 500) % 2 == 0 ? "|" : "") : pin.name;
            g.textBold(g.trim(name.isEmpty() ? " " : name, W - 70, 0.75f), 16, cy1 + 7, TEXT, 0.75f);
            double dist = Math.hypot(mc.player.getX() - (pin.x + 0.5), mc.player.getZ() - (pin.z + 0.5));
            g.text(String.format(Locale.ROOT, "%d m away  ·  %d, %d", Math.round(dist), pin.x, pin.z), 16, cy1 + 20, GRAY, 0.55f);
            boolean rh = ui.hover(W - 62, cy1 + 4, W - 36, cy1 + 18);
            g.rrect(W - 62, cy1 + 4, W - 36, cy1 + 18, 6, rh ? 0xFFD6E9FF : 0xFFEAF3FF);
            g.textCentered(p.typing ? "OK" : "Edit", W - 49, cy1 + 8, BLUE, 0.55f);
            ui.button(W - 62, cy1 + 4, W - 36, cy1 + 18, () -> {
                if (p.typing) renamePin(p);
                else {
                    p.draft = pin.name;
                    p.typing = true;
                }
            });
            boolean dh = ui.hover(W - 34, cy1 + 4, W - 12, cy1 + 18);
            g.rrect(W - 34, cy1 + 4, W - 12, cy1 + 18, 6, dh ? 0xFFFFD6D3 : 0xFFFFEBEA);
            g.textCentered("Del", W - 23, cy1 + 8, RED, 0.55f);
            ui.button(W - 34, cy1 + 4, W - 12, cy1 + 18, () -> {
                p.typing = false;
                so.deletePin(pin);
            });
            ui.button(8, cy1, W - 64, cy2, () -> { });
        }

        // bottom bar: zoom, pin mode
        g.rect(0, AY1, W, H, WHITE);
        g.rect(0, AY1, W, AY1 + 0.5f, SEP);
        float by = AY1 + 6;
        mapButton(g, ui, 10, by, 26, "-", false, () -> so.zoom = Math.min(8, so.zoom * 2));
        mapButton(g, ui, 40, by, 26, "+", false, () -> so.zoom = Math.max(1, so.zoom / 2));
        mapButton(g, ui, 74, by, 54, so.pinMode ? "Tap map" : "+ Pin", so.pinMode, () -> {
            so.pinMode = !so.pinMode;
            so.selectedPin = null;
        });
        g.textRight((128 * so.zoom) + " m", W - 10, by + 6, GRAY, 0.55f);
        homeBar(g, p, ui, false);
    }

    private static void mapButton(Gfx g, Ui ui, float x, float y, float w, String label, boolean on, Runnable action) {
        boolean hov = ui.hover(x, y, x + w, y + 18);
        g.rrect(x, y, x + w, y + 18, 9, on ? 0xFFEA4335 : (hov ? 0xFFE3E3E8 : 0xFFF2F2F7));
        g.textBoldCentered(label, x + w / 2f, y + 5, on ? WHITE : TEXT, 0.7f);
        ui.button(x, y, x + w, y + 18, action);
    }

    private static void label(Gfx g, String s, float x, float y) {
        float w = g.width(s) * 0.45f + 4;
        g.rrect(x - w / 2f, y, x + w / 2f, y + 6.5f, 3, 0xCC000000);
        g.textCentered(s, x, y + 1.1f, WHITE, 0.45f);
    }

    private static float clamp(float v, float lo, float hi) {
        return Math.max(lo, Math.min(hi, v));
    }

    static void renamePin(Phone p) {
        Social so = Social.I;
        if (so.selectedPin != null && !p.draft.isBlank()) {
            so.selectedPin.name = p.draft.strip();
            so.save();
        }
        p.draft = "";
        p.typing = false;
    }

    private AppsExtra() { }
}
