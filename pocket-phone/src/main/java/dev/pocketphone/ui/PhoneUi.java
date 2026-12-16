package dev.pocketphone.ui;

import dev.pocketphone.PhoneConfig;
import dev.pocketphone.Phone;
import dev.pocketphone.Phone.App;
import dev.pocketphone.Phone.Call;
import dev.pocketphone.Phone.Contact;
import dev.pocketphone.Phone.Convo;
import dev.pocketphone.Phone.Msg;
import dev.pocketphone.media.ImageTex;
import dev.pocketphone.media.PhoneCamera;
import dev.pocketphone.media.Photos;
import dev.pocketphone.media.Voice;
import dev.pocketphone.net.EchoBot;
import dev.pocketphone.net.PhoneNet;
import dev.pocketphone.render.Gfx;
import net.minecraft.client.Minecraft;
import net.minecraft.util.FormattedCharSequence;
import net.minecraft.network.chat.FormattedText;

import java.nio.file.Path;
import java.text.SimpleDateFormat;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/** All phone apps. Immediate mode: draws every frame and registers buttons for the click. */
public final class PhoneUi {
    public static final float W = 180, H = 390, SR = 17;

    static final int WHITE = 0xFFFFFFFF, BLACK = 0xFF000000, BLUE = 0xFF0A84FF, GREEN = 0xFF34C759, RED = 0xFFFF3B30;
    static final int GRAY = 0xFF8E8E93, LIGHT = 0xFFF2F2F7, BUBBLE = 0xFFE9E9EB, TEXT = 0xFF111111, SEP = 0xFFE3E3E8;
    static final int BEZEL = 0xFF16161B;

    private static String pickerFor;   // "photo" when choosing a contact for a photo
    private static long lastFrame;

    public static void draw(Gfx g, Phone p, float tick) {
        Ui ui = p.ui;
        long now = System.currentTimeMillis();
        float dt = lastFrame == 0 ? 0.016f : Math.min(0.1f, (now - lastFrame) / 1000f);
        lastFrame = now;
        p.scroll += (p.scrollTarget - p.scroll) * Math.min(1f, dt * 14f);

        switch (p.app) {
            case HOME -> home(g, p, ui);
            case MESSAGES -> messages(g, p, ui);
            case CHAT -> chat(g, p, ui);
            case CONTACTS -> contacts(g, p, ui);
            case CALL -> call(g, p, ui);
            case CAMERA -> camera(g, p, ui);
            case PHOTOS -> photos(g, p, ui);
            case PHOTO -> photo(g, p, ui);
            case SETTINGS -> settings(g, p, ui);
            case FEED -> AppsExtra.feed(g, p, ui);
            case NEW_POST -> AppsExtra.newPost(g, p, ui);
            case MAP -> AppsExtra.map(g, p, ui);
        }
        if (pickerFor != null) picker(g, p, ui);
        banner(g, p, ui, now);
        toast(g, p, now);
        cornerMask(g);
        if (ui.hasMouse && ui.mx >= 0 && ui.mx <= W && ui.my >= 0 && ui.my <= H) cursor(g, ui);
        if (ui.resolve()) Phone.click();
    }

    // ================================================================= shared pieces

    private static boolean dark(App a) {
        return a == App.HOME || a == App.CALL || a == App.CAMERA || a == App.PHOTO;
    }

    static String time() {
        return LocalTime.now().format(DateTimeFormatter.ofPattern("H:mm"));
    }

    static void screenBg(Gfx g, int color) {
        g.rrect(0, 0, W, H, SR, color);
    }

    static void statusBar(Gfx g, Phone p, boolean light) {
        int c = light ? WHITE : BLACK;
        g.textBold(time(), 18, 7, c, 0.85f);
        // dynamic island
        g.rrect(W / 2f - 25, 5, W / 2f + 25, 17, 6, BLACK);
        // signal bars
        float x = W - 52;
        for (int i = 0; i < 4; i++) g.rect(x + i * 3.2f, 13 - i * 2f, x + i * 3.2f + 2.2f, 14, c);
        g.text(PhoneNet.relay() ? "5G" : "LTE", x + 14, 8, c, 0.6f);
        // battery = your health
        Minecraft mc = Minecraft.getInstance();
        float hp = mc.player != null ? Math.max(0f, Math.min(1f, mc.player.getHealth() / mc.player.getMaxHealth())) : 1f;
        float bx = W - 22;
        g.rrect(bx, 7.5f, bx + 13, 13.5f, 1.6f, light ? 0xAAFFFFFF : 0xAA000000);
        g.rrect(bx + 0.8f, 8.3f, bx + 0.8f + 11.4f * hp, 12.7f, 1.2f, hp < 0.25f ? RED : c);
        g.rect(bx + 13.4f, 9.5f, bx + 14.4f, 11.5f, light ? 0xAAFFFFFF : 0xAA000000);
    }

    static void homeBar(Gfx g, Phone p, Ui ui, boolean light) {
        g.rrect(W / 2f - 30, H - 8, W / 2f + 30, H - 5, 1.5f, light ? 0xDDFFFFFF : 0xDD000000);
        ui.button(W / 2f - 45, H - 16, W / 2f + 45, H, p::home);
    }

    static void backButton(Gfx g, Phone p, Ui ui, float y, String label, int color) {
        boolean hov = ui.hover(4, y - 6, 60, y + 14);
        g.line(14, y + 4, 9, y + 8.5f, 1.6f, color);
        g.line(9, y + 8.5f, 14, y + 13, 1.6f, color);
        if (label != null) g.text(label, 17, y + 4.5f, hov ? 0xFF5AB0FF : color, 0.8f);
        ui.button(2, y - 6, 64, y + 18, p::back);
    }

    private static void cornerMask(Gfx g) {
        // squares the rounded screen corners off with the bezel colour
        int seg = 6;
        float[][] corners = {{0, 0, SR, SR, 180, 270}, {W, 0, W - SR, SR, 270, 360}, {W, H, W - SR, H - SR, 0, 90}, {0, H, SR, H - SR, 90, 180}};
        for (float[] c : corners) {
            for (int i = 0; i < seg; i++) {
                double a0 = Math.toRadians(c[4] + (c[5] - c[4]) * i / seg), a1 = Math.toRadians(c[4] + (c[5] - c[4]) * (i + 1) / seg);
                float x0 = c[2] + (float) Math.cos(a0) * SR, y0 = c[3] + (float) Math.sin(a0) * SR;
                float x1 = c[2] + (float) Math.cos(a1) * SR, y1 = c[3] + (float) Math.sin(a1) * SR;
                g.quad(c[0], c[1], c[0], c[1], x1, y1, x0, y0, BEZEL);
            }
        }
    }

    private static void cursor(Gfx g, Ui ui) {
        g.circle(ui.mx, ui.my, 3.2f, 0x55000000);
        g.circle(ui.mx, ui.my, 2.4f, 0xCCFFFFFF);
    }

    private static void toast(Gfx g, Phone p, long now) {
        if (p.toast == null || now > p.toastUntil) return;
        float a = Math.min(1f, (p.toastUntil - now) / 300f);
        float w = Math.min(W - 20, g.width(p.toast) * 0.75f + 16);
        g.rrect(W / 2f - w / 2f, H - 52, W / 2f + w / 2f, H - 34, 9, withA(0xE0202024, a));
        g.textCentered(g.trim(p.toast, w - 12, 0.75f), W / 2f, H - 46, withA(WHITE, a), 0.75f);
    }

    private static void banner(Gfx g, Phone p, Ui ui, long now) {
        if (p.bannerTitle == null || now > p.bannerUntil) return;
        if (p.app == App.CHAT && p.bannerPeer != null && p.bannerPeer.equals(p.chatWith)) return;
        if (p.app == App.CALL && p.call != null && p.bannerPeer != null && p.bannerPeer.equals(p.call.peer)) return;
        float t = Math.min(1f, Math.min((p.bannerUntil - now) / 250f, (4000 - (p.bannerUntil - now)) / 250f));
        float y = 24 - (1 - t) * 50;
        g.nextPass();
        g.rrect(6, y, W - 6, y + 40, 12, 0xF2F5F5F8);
        g.head(p.skin(p.bannerPeer), 13, y + 9, 22);
        g.textBold(g.trim(p.bannerTitle, W - 60, 0.8f), 42, y + 9, TEXT, 0.8f);
        g.text(g.trim(p.bannerText == null ? "" : p.bannerText, W - 60, 0.75f), 42, y + 21, 0xFF3C3C43, 0.75f);
        g.text("now", W - 26, y + 9, GRAY, 0.6f);
        UUID peer = p.bannerPeer;
        String title = p.bannerTitle;
        ui.button(6, y, W - 6, y + 40, () -> {
            p.bannerUntil = 0;
            if (p.call != null && p.call.state == Call.S.RINGING && peer != null && peer.equals(p.call.peer)) p.open(App.CALL);
            else if (peer != null) p.openChat(peer, title);
        });
    }

    static int withA(int c, float a) {
        int al = (int) (((c >>> 24) & 0xFF) * Math.max(0f, Math.min(1f, a)));
        return (al << 24) | (c & 0xFFFFFF);
    }

    private static int lerpC(int a, int b, float t) {
        int ar = (a >> 16) & 0xFF, ag = (a >> 8) & 0xFF, ab = a & 0xFF;
        int br = (b >> 16) & 0xFF, bg = (b >> 8) & 0xFF, bb = b & 0xFF;
        return 0xFF000000 | (int) (ar + (br - ar) * t) << 16 | (int) (ag + (bg - ag) * t) << 8 | (int) (ab + (bb - ab) * t);
    }

    static void gradient(Gfx g, float x1, float y1, float x2, float y2, int top, int bottom, int steps) {
        float h = (y2 - y1) / steps;
        for (int i = 0; i < steps; i++) {
            g.rect(x1, y1 + i * h, x2, y1 + (i + 1) * h + 0.4f, lerpC(top, bottom, (i + 0.5f) / steps));
        }
    }

    // ================================================================= icons

    enum Icon { MESSAGES, PHONE, CAMERA, PHOTOS, SETTINGS }

    private static void icon(Gfx g, Ui ui, Icon k, float x, float y, float s, String label, int badge, Runnable action) {
        boolean hov = ui.hover(x, y, x + s, y + s);
        float r = s * 0.23f;
        switch (k) {
            case MESSAGES -> {
                g.rrect(x, y, x + s, y + s, r, 0xFF34C759);
                g.rrect(x + s * 0.18f, y + s * 0.24f, x + s * 0.82f, y + s * 0.68f, s * 0.2f, WHITE);
                g.quad(x + s * 0.28f, y + s * 0.6f, x + s * 0.2f, y + s * 0.82f, x + s * 0.44f, y + s * 0.66f, x + s * 0.44f, y + s * 0.66f, WHITE);
            }
            case PHONE -> {
                g.rrect(x, y, x + s, y + s, r, 0xFF34C759);
                handset(g, x + s / 2f, y + s / 2f, s * 0.36f, WHITE);
            }
            case CAMERA -> {
                g.rrect(x, y, x + s, y + s, r, 0xFFD8D8DD);
                g.rect(x + s * 0.36f, y + s * 0.24f, x + s * 0.62f, y + s * 0.32f, 0xFF3A3A3C);
                g.rrect(x + s * 0.16f, y + s * 0.3f, x + s * 0.84f, y + s * 0.76f, s * 0.08f, 0xFF3A3A3C);
                g.circle(x + s / 2f, y + s * 0.53f, s * 0.17f, 0xFFB0B0B5);
                g.circle(x + s / 2f, y + s * 0.53f, s * 0.11f, 0xFF1C1C1E);
            }
            case PHOTOS -> {
                g.rrect(x, y, x + s, y + s, r, WHITE);
                int[] cols = {0xFFFF9500, 0xFFFFCC00, 0xFF34C759, 0xFF5AC8FA, 0xFF007AFF, 0xFF5856D6, 0xFFFF2D55, 0xFFFF3B30};
                for (int i = 0; i < 8; i++) {
                    double a = Math.PI * 2 * i / 8 - Math.PI / 2;
                    g.circle(x + s / 2f + (float) Math.cos(a) * s * 0.17f, y + s / 2f + (float) Math.sin(a) * s * 0.17f, s * 0.13f, withA(cols[i], 0.85f));
                }
            }
            case SETTINGS -> {
                g.rrect(x, y, x + s, y + s, r, 0xFF8E8E93);
                float cx = x + s / 2f, cy = y + s / 2f;
                for (int i = 0; i < 8; i++) {
                    double a = Math.PI * 2 * i / 8;
                    float dx = (float) Math.cos(a), dy = (float) Math.sin(a);
                    g.line(cx + dx * s * 0.22f, cy + dy * s * 0.22f, cx + dx * s * 0.36f, cy + dy * s * 0.36f, s * 0.12f, 0xFFE5E5EA);
                }
                g.circle(cx, cy, s * 0.27f, 0xFFE5E5EA);
                g.circle(cx, cy, s * 0.12f, 0xFF8E8E93);
            }
        }
        if (hov) g.rrect(x, y, x + s, y + s, r, 0x22FFFFFF);
        if (badge > 0) {
            String b = badge > 99 ? "99+" : String.valueOf(badge);
            float bw = Math.max(11, g.width(b) * 0.65f + 6);
            g.rrect(x + s - bw / 2f - 1, y - 4, x + s + bw / 2f - 1, y + 7, 5.5f, RED);
            g.textCentered(b, x + s - 1, y - 1.5f, WHITE, 0.65f);
        }
        if (label != null) g.textCentered(label, x + s / 2f, y + s + 3, WHITE, 0.6f);
        ui.button(x - 2, y - 2, x + s + 2, y + s + 2, action);
    }

    /** A classic phone handset glyph. */
    static void handset(Gfx g, float cx, float cy, float s, int c) {
        // curved grip from top-left to bottom-right with two ear/mouth pieces
        int seg = 10;
        float r = s * 0.85f, th = s * 0.42f;
        float ox = cx + s * 0.38f, oy = cy - s * 0.38f;
        float[] prev = null;
        for (int i = 0; i <= seg; i++) {
            double a = Math.toRadians(100 + 70.0 * i / seg);
            float[] pt = {ox + (float) Math.cos(a) * r, oy + (float) Math.sin(a) * r};
            if (prev != null) g.line(prev[0], prev[1], pt[0], pt[1], th, c);
            prev = pt;
        }
        g.circle(ox + (float) Math.cos(Math.toRadians(100)) * r, oy + (float) Math.sin(Math.toRadians(100)) * r, th * 0.75f, c);
        g.circle(ox + (float) Math.cos(Math.toRadians(170)) * r, oy + (float) Math.sin(Math.toRadians(170)) * r, th * 0.75f, c);
    }

    static void videoGlyph(Gfx g, float x, float y, float s, int c) {
        g.rrect(x, y + s * 0.2f, x + s * 0.66f, y + s * 0.8f, s * 0.12f, c);
        g.quad(x + s * 0.66f, y + s * 0.5f, x + s * 0.66f, y + s * 0.62f, x + s, y + s * 0.82f, x + s, y + s * 0.18f, c);
    }

    static void micGlyph(Gfx g, float cx, float cy, float s, int c, boolean slashed) {
        g.rrect(cx - s * 0.18f, cy - s * 0.48f, cx + s * 0.18f, cy + s * 0.12f, s * 0.18f, c);
        g.ring(cx, cy - s * 0.05f, s * 0.32f, s * 0.08f, c);
        g.rect(cx - s * 0.04f, cy + s * 0.26f, cx + s * 0.04f, cy + s * 0.44f, c);
        g.rect(cx - s * 0.2f, cy + s * 0.42f, cx + s * 0.2f, cy + s * 0.5f, c);
        if (slashed) g.line(cx - s * 0.45f, cy - s * 0.5f, cx + s * 0.45f, cy + s * 0.5f, s * 0.1f, c);
    }

    static void speakerGlyph(Gfx g, float cx, float cy, float s, int c, boolean on) {
        g.rect(cx - s * 0.45f, cy - s * 0.15f, cx - s * 0.25f, cy + s * 0.15f, c);
        g.quad(cx - s * 0.25f, cy - s * 0.15f, cx - s * 0.25f, cy + s * 0.15f, cx + s * 0.02f, cy + s * 0.4f, cx + s * 0.02f, cy - s * 0.4f, c);
        if (on) {
            g.line(cx + s * 0.15f, cy - s * 0.15f, cx + s * 0.15f, cy + s * 0.15f, s * 0.07f, c);
            g.line(cx + s * 0.28f, cy - s * 0.28f, cx + s * 0.28f, cy + s * 0.28f, s * 0.07f, c);
        } else {
            g.line(cx + s * 0.12f, cy - s * 0.18f, cx + s * 0.42f, cy + s * 0.18f, s * 0.07f, c);
            g.line(cx + s * 0.12f, cy + s * 0.18f, cx + s * 0.42f, cy - s * 0.18f, s * 0.07f, c);
        }
    }

    static void flipGlyph(Gfx g, float cx, float cy, float s, int c) {
        g.ring(cx, cy, s * 0.38f, s * 0.08f, c);
        g.quad(cx + s * 0.3f, cy - s * 0.12f, cx + s * 0.38f, cy + s * 0.06f, cx + s * 0.5f, cy - s * 0.14f, cx + s * 0.5f, cy - s * 0.14f, c);
        g.quad(cx - s * 0.3f, cy + s * 0.12f, cx - s * 0.38f, cy - s * 0.06f, cx - s * 0.5f, cy + s * 0.14f, cx - s * 0.5f, cy + s * 0.14f, c);
    }

    // ================================================================= HOME

    private static int[] wallpaper() {
        String w = PhoneConfig.I != null ? PhoneConfig.I.wallpaper.get() : "Sunset";
        return switch (w) {
            case "Ocean" -> new int[]{0xFF0B3D91, 0xFF1E88E5, 0xFF4FC3F7};
            case "Night" -> new int[]{0xFF0B0B1A, 0xFF1D1B3A, 0xFF3B2A63};
            case "Mint" -> new int[]{0xFF0F5132, 0xFF2BB673, 0xFFA7F3D0};
            case "Galaxy" -> new int[]{0xFF120A2E, 0xFF4C1D95, 0xFFDB2777};
            default -> new int[]{0xFF4A2C82, 0xFFD9578C, 0xFFFFB36B};
        };
    }

    private static void home(Gfx g, Phone p, Ui ui) {
        int[] wp = wallpaper();
        screenBg(g, wp[0]);
        gradient(g, 0, 0, W, H / 2f, wp[0], wp[1], 20);
        gradient(g, 0, H / 2f, W, H, wp[1], wp[2], 20);
        // soft blobs
        g.circle(W * 0.8f, H * 0.3f, 50, 0x18FFFFFF);
        g.circle(W * 0.15f, H * 0.62f, 38, 0x14FFFFFF);
        statusBar(g, p, true);

        LocalDate d = LocalDate.now();
        String date = d.getDayOfWeek().getDisplayName(TextStyle.FULL, Locale.ENGLISH) + ", "
                + d.getMonth().getDisplayName(TextStyle.SHORT, Locale.ENGLISH) + " " + d.getDayOfMonth();
        g.textCentered(date, W / 2f, 36, 0xEEFFFFFF, 0.8f);
        g.textBoldCentered(time(), W / 2f, 47, WHITE, 3.6f);

        // network widget
        boolean relay = PhoneNet.relay();
        g.rrect(14, 96, W - 14, 136, 12, 0x33FFFFFF);
        g.circle(28, 116, 6, relay ? GREEN : 0xFFFF9F0A);
        g.textBold(relay ? "Phone network" : "Basic mode", 40, 105, WHITE, 0.8f);
        g.text(relay ? "chat, voice & video calls, photos" : "chat & ringing (server has no Pocket Phone)", 40, 118, 0xDDFFFFFF, 0.58f);

        float s = 34, gap = (W - 4 * s) / 5f;
        float y = 152;
        icon(g, ui, Icon.SETTINGS, gap, y, s, "Settings", 0, () -> p.open(App.SETTINGS));
        icon(g, ui, Icon.PHOTOS, gap * 2 + s, y, s, "Photos", 0, () -> {
            p.sendPhotoTo = null;
            p.open(App.PHOTOS);
        });
        icon(g, ui, Icon.CAMERA, gap * 3 + s * 2, y, s, "Camera", 0, () -> p.open(App.CAMERA));
        icon(g, ui, Icon.PHONE, gap * 4 + s * 3, y, s, "Contacts", 0, () -> p.open(App.CONTACTS));

        float y2 = y + s + 20;
        AppsExtra.feedIcon(g, ui, gap, y2, s, dev.pocketphone.Social.I.unseenPosts, () -> {
            dev.pocketphone.Social.I.unseenPosts = 0;
            p.open(App.FEED);
        });
        AppsExtra.mapIcon(g, ui, gap * 2 + s, y2, s, () -> p.open(App.MAP));
        // keys hint
        g.textCentered("J  put away   ·   Left Alt  mouse", W / 2f, 300, 0xBBFFFFFF, 0.55f);

        // dock
        g.rrect(8, H - 66, W - 8, H - 16, 20, 0x40FFFFFF);
        float dy = H - 58;
        icon(g, ui, Icon.PHONE, gap, dy, s, null, 0, () -> p.open(App.CONTACTS));
        icon(g, ui, Icon.MESSAGES, gap * 2 + s, dy, s, null, p.unreadTotal(), () -> p.open(App.MESSAGES));
        icon(g, ui, Icon.CAMERA, gap * 3 + s * 2, dy, s, null, 0, () -> p.open(App.CAMERA));
        icon(g, ui, Icon.PHOTOS, gap * 4 + s * 3, dy, s, null, 0, () -> {
            p.sendPhotoTo = null;
            p.open(App.PHOTOS);
        });
        // in-call pill
        if (p.call != null && p.call.state != Call.S.ENDED) {
            g.rrect(W / 2f - 40, 22, W / 2f + 40, 33, 5.5f, GREEN);
            String t = p.call.state == Call.S.ACTIVE ? dur(p.call.connected) : "calling";
            g.textCentered(t, W / 2f, 24.5f, WHITE, 0.6f);
            ui.button(W / 2f - 40, 20, W / 2f + 40, 35, () -> p.open(App.CALL));
        }
        homeBar(g, p, ui, true);
    }

    public static String dur(long since) {
        long s = Math.max(0, (System.currentTimeMillis() - since) / 1000);
        return String.format(Locale.ROOT, "%02d:%02d", s / 60, s % 60);
    }

    // ================================================================= MESSAGES

    static void header(Gfx g, String title) {
        g.textBold(title, 12, 34, TEXT, 1.45f);
    }

    private static void messages(Gfx g, Phone p, Ui ui) {
        screenBg(g, WHITE);
        List<Convo> list = p.sortedConvos();
        float top = 58, rowH = 40;
        float content = list.size() * rowH;
        clampScroll(p, content, H - top - 16);
        float y0 = top - p.scroll;
        SimpleDateFormat fmt = new SimpleDateFormat("HH:mm", Locale.ROOT);
        for (int i = 0; i < list.size(); i++) {
            float y = y0 + i * rowH;
            if (y + rowH < top - 2 || y > H) continue;
            Convo c = list.get(i);
            boolean hov = ui.hover(0, y, W, y + rowH) && ui.my > top;
            if (hov) g.rect(0, y, W, y + rowH, 0xFFF2F2F7);
            if (c.unread > 0) g.circle(6, y + 20, 3, BLUE);
            g.head(p.skin(c.id), 12, y + 8, 24);
            g.textBold(g.trim(c.name, W - 92, 0.8f), 44, y + 9, TEXT, 0.8f);
            Msg last = c.msgs.get(c.msgs.size() - 1);
            String prev = last.photo != null ? "Photo" : last.text;
            g.text(g.trim((last.me ? "You: " : "") + prev, W - 56, 0.7f), 44, y + 22, GRAY, 0.7f);
            g.textRight(fmt.format(new Date(c.last)), W - 10, y + 9, GRAY, 0.6f);
            g.rect(44, y + rowH - 0.5f, W, y + rowH, SEP);
            UUID id = c.id;
            String name = c.name;
            if (y + rowH > top) ui.button(0, Math.max(y, top), W, y + rowH, () -> p.openChat(id, name));
        }
        if (list.isEmpty()) {
            g.textCentered("No messages yet", W / 2f, 150, GRAY, 0.85f);
            g.textCentered("Tap the pencil to start a chat", W / 2f, 164, GRAY, 0.65f);
        }
        // header drawn on top of the list
        g.rect(0, 0, W, top, WHITE);
        statusBar(g, p, false);
        header(g, "Messages");
        // compose button
        float bx = W - 30, by = 32;
        boolean hov = ui.hover(bx - 4, by - 4, bx + 20, by + 18);
        g.rrect(bx, by, bx + 14, by + 14, 3, hov ? 0xFF5AB0FF : BLUE);
        g.line(bx + 4, by + 10, bx + 10, by + 4, 1.6f, WHITE);
        ui.button(bx - 6, by - 6, bx + 22, by + 20, () -> p.open(App.CONTACTS));
        g.rect(0, top - 0.5f, W, top, SEP);
        homeBar(g, p, ui, false);
    }

    static void clampScroll(Phone p, float content, float view) {
        float max = Math.max(0, content - view);
        if (p.scrollTarget > max) p.scrollTarget = max;
        if (p.scrollTarget < 0) p.scrollTarget = 0;
    }

    // ================================================================= CONTACTS

    private static void contacts(Gfx g, Phone p, Ui ui) {
        screenBg(g, WHITE);
        List<Contact> list = p.contacts();
        float top = 74, rowH = 38;
        clampScroll(p, list.size() * rowH, H - top - 16);
        float y0 = top - p.scroll;
        for (int i = 0; i < list.size(); i++) {
            float y = y0 + i * rowH;
            if (y + rowH < top - 2 || y > H) continue;
            Contact c = list.get(i);
            boolean echo = EchoBot.ID.equals(c.id());
            boolean hov = ui.hover(0, y, W - 58, y + rowH) && ui.my > top;
            if (hov) g.rect(0, y, W, y + rowH, 0xFFF2F2F7);
            g.head(p.skin(c.id()), 12, y + 8, 22);
            g.textBold(g.trim(c.name(), W - 110, 0.8f), 42, y + 9, TEXT, 0.8f);
            String tag = echo ? "test mic & camera" : c.hasPhone() ? "has the mod" : "chat only";
            g.text(tag, 42, y + 21, c.hasPhone() ? 0xFF248A3D : GRAY, 0.6f);
            // message + call buttons
            float mx = W - 52, cy = y + rowH / 2f;
            boolean mh = ui.hover(mx - 10, cy - 10, mx + 10, cy + 10);
            g.circle(mx, cy, 9, mh ? 0xFFD6E9FF : 0xFFEAF3FF);
            g.rrect(mx - 5, cy - 4, mx + 5, cy + 3, 3, BLUE);
            boolean ch = ui.hover(W - 30, cy - 10, W - 10, cy + 10);
            g.circle(W - 20, cy, 9, ch ? 0xFFCFF5D9 : 0xFFE5F8EA);
            handset(g, W - 20, cy, 6.5f, GREEN);
            g.rect(42, y + rowH - 0.5f, W, y + rowH, SEP);
            UUID id = c.id();
            String name = c.name();
            if (y + rowH > top) {
                ui.button(0, Math.max(y, top), W - 62, y + rowH, () -> p.openChat(id, name));
                ui.button(mx - 11, cy - 11, mx + 11, cy + 11, () -> p.openChat(id, name));
                ui.button(W - 31, cy - 11, W - 9, cy + 11, () -> p.startCall(id, name));
            }
        }
        g.rect(0, 0, W, top, WHITE);
        statusBar(g, p, false);
        header(g, "Contacts");
        boolean relay = PhoneNet.relay();
        g.rrect(10, 54, W - 10, 68, 7, relay ? 0xFFE5F8EA : 0xFFFFF4E5);
        g.text(relay ? "Voice + video on (server has the mod)" : "Chat only: server has no Pocket Phone",
                16, 58, relay ? 0xFF248A3D : 0xFFB25000, 0.6f);
        g.rect(0, top - 0.5f, W, top, SEP);
        homeBar(g, p, ui, false);
    }

    // ================================================================= CHAT

    private record Bubble(Msg msg, List<FormattedCharSequence> lines, float w, float h, String stamp) { }

    private static void chat(Gfx g, Phone p, Ui ui) {
        screenBg(g, WHITE);
        UUID id = p.chatWith;
        if (id == null) {
            p.open(App.MESSAGES);
            return;
        }
        Convo c = p.convo(id, null);
        float top = 62, bottom = H - 40;
        float ts = 0.78f, maxW = 118;
        SimpleDateFormat fmt = new SimpleDateFormat("HH:mm", Locale.ROOT);

        // layout from newest (bottom) upwards
        List<Bubble> bubbles = new ArrayList<>();
        long prevTime = 0;
        for (Msg m : c.msgs) {
            String stamp = m.time - prevTime > 10 * 60 * 1000 ? "Today " + fmt.format(new Date(m.time)) : null;
            prevTime = m.time;
            if (m.photo != null) {
                bubbles.add(new Bubble(m, List.of(), 74, 108, stamp));
            } else {
                List<FormattedCharSequence> lines = g.font.split(FormattedText.of(m.text == null ? "" : m.text), (int) (maxW / ts));
                float w = 0;
                for (FormattedCharSequence t : lines) w = Math.max(w, g.font.width(t) * ts);
                bubbles.add(new Bubble(m, lines, w + 14, Math.max(1, lines.size()) * 8.4f + 8, stamp));
            }
        }
        float total = 6;
        for (Bubble b : bubbles) total += b.h + 4 + (b.stamp != null ? 14 : 0);
        clampScroll(p, total, bottom - top);
        float y = bottom - 6 + p.scroll;
        for (int i = bubbles.size() - 1; i >= 0; i--) {
            Bubble b = bubbles.get(i);
            float by2 = y, by1 = y - b.h;
            y = by1 - 4;
            boolean visible = by1 >= 0 && by2 <= H;
            if (visible && by2 > top - 20) {
                boolean me = b.msg.me;
                float x1 = me ? W - 8 - b.w : 8, x2 = x1 + b.w;
                if (b.msg.photo != null) {
                    Path path = Phone.path(b.msg.photo);
                    ImageTex t = Photos.thumb(path);
                    g.rrect(x1, by1, x2, by2, 9, me ? BLUE : BUBBLE);
                    if (t != null) g.imageCover(t.id, t.w, t.h, x1 + 2, by1 + 2, x2 - 2, by2 - 2, false, 0xFFFFFFFF);
                    else g.textCentered("photo", (x1 + x2) / 2f, (by1 + by2) / 2f - 3, me ? WHITE : GRAY, 0.6f);
                    ui.button(x1, Math.max(by1, top), x2, by2, () -> {
                        p.viewing = path;
                        p.open(App.PHOTO);
                    });
                } else {
                    g.rrect(x1, by1, x2, by2, 8, me ? BLUE : BUBBLE);
                    // tail
                    if (me) g.quad(x2 - 6, by2 - 8, x2 - 4, by2, x2 + 2, by2, x2 - 1, by2 - 4, BLUE);
                    else g.quad(x1 + 6, by2 - 8, x1 + 1, by2 - 4, x1 - 2, by2, x1 + 4, by2, BUBBLE);
                    float ly = by1 + 4.5f;
                    for (FormattedCharSequence t : b.lines) {
                        g.text(t, x1 + 7, ly, me ? WHITE : TEXT, ts);
                        ly += 8.4f;
                    }
                }
            }
            if (b.stamp != null) {
                y -= 12;
                if (y > top - 10 && y < H) g.textCentered(b.stamp, W / 2f, y + 2, GRAY, 0.55f);
                y -= 2;
            }
        }
        if (c.msgs.isEmpty()) {
            g.textCentered("Say hi to " + c.name + "!", W / 2f, 160, GRAY, 0.75f);
            if (!PhoneNet.relay() && !EchoBot.ID.equals(id)) {
                g.textCentered("(sent as a hidden /msg)", W / 2f, 172, GRAY, 0.55f);
            }
        }

        // header (covers scrolled messages)
        g.rect(0, 0, W, top, 0xFFF7F7FA);
        statusBar(g, p, false);
        backButton(g, p, ui, 26, null, BLUE);
        g.head(p.skin(id), W / 2f - 10, 23, 20);
        g.textCentered(g.trim(c.name, 110, 0.6f) + " >", W / 2f, 47, TEXT, 0.6f);
        if (!p.isOnline(id)) g.circle(W / 2f + 9, 41, 3, GRAY);
        else g.circle(W / 2f + 9, 41, 3, GREEN);
        // video call / call
        boolean vh = ui.hover(W - 48, 26, W - 28, 44);
        videoGlyph(g, W - 46, 29, 14, vh ? 0xFF5AB0FF : BLUE);
        ui.button(W - 50, 22, W - 28, 46, () -> p.startCall(id, c.name));
        boolean ph = ui.hover(W - 26, 26, W - 6, 44);
        handset(g, W - 16, 36, 7, ph ? 0xFF5AB0FF : BLUE);
        ui.button(W - 27, 22, W - 4, 46, () -> p.startCall(id, c.name));
        g.rect(0, top - 0.5f, W, top, SEP);

        // composer
        g.rect(0, bottom, W, H, WHITE);
        float fy1 = bottom + 6, fy2 = bottom + 22;
        boolean plusHov = ui.hover(6, fy1, 24, fy2);
        g.circle(15, fy1 + 8, 8, plusHov ? 0xFFDDDDE2 : 0xFFE9E9EB);
        g.rect(11, fy1 + 7.3f, 19, fy1 + 8.7f, GRAY);
        g.rect(14.3f, fy1 + 4, 15.7f, fy1 + 12, GRAY);
        ui.button(4, fy1 - 2, 26, fy2 + 2, () -> {
            p.sendPhotoTo = id;
            p.open(App.PHOTOS);
        });
        boolean fieldHov = ui.hover(28, fy1, W - 8, fy2);
        g.rrect(28, fy1, W - 8, fy2, 8, p.typing ? 0xFF9ACBFF : (fieldHov ? 0xFFCFCFD4 : 0xFFDADADF));
        g.rrect(28.8f, fy1 + 0.8f, W - 8.8f, fy2 - 0.8f, 7.2f, WHITE);
        String shown;
        int tc;
        if (p.draft.isEmpty() && !p.typing) {
            shown = "Text Message";
            tc = 0xFFAEAEB2;
        } else {
            float maxText = W - 60;
            shown = p.draft;
            while (g.width(shown) * 0.75f > maxText && shown.length() > 1) shown = shown.substring(1);
            tc = TEXT;
        }
        g.text(shown, 34, fy1 + 5, tc, 0.75f);
        if (p.typing && (System.currentTimeMillis() / 500) % 2 == 0) {
            float cx = 34 + (p.draft.isEmpty() ? 0 : g.width(shown) * 0.75f) + 0.5f;
            g.rect(cx, fy1 + 3.5f, cx + 0.9f, fy2 - 3.5f, BLUE);
        }
        ui.button(28, fy1 - 2, W - 26, fy2 + 2, () -> p.typing = true);
        if (!p.draft.isBlank()) {
            boolean sh = ui.hover(W - 26, fy1, W - 8, fy2);
            g.circle(W - 17, fy1 + 8, 7, sh ? 0xFF5AB0FF : BLUE);
            g.line(W - 17, fy1 + 12, W - 17, fy1 + 4.5f, 1.6f, WHITE);
            g.line(W - 20.5f, fy1 + 7.5f, W - 17, fy1 + 4, 1.6f, WHITE);
            g.line(W - 13.5f, fy1 + 7.5f, W - 17, fy1 + 4, 1.6f, WHITE);
            ui.button(W - 27, fy1 - 2, W - 6, fy2 + 2, () -> sendDraft(p));
        }
        if (p.typing) g.textCentered("Enter = send   Esc = stop typing", W / 2f, H - 13, 0xFFAEAEB2, 0.5f);
        else homeBar(g, p, ui, false);
    }

    /** Enter while typing: send the chat message, share the post or rename the map pin. */
    public static void submitTyping(Phone p) {
        switch (p.app) {
            case CHAT -> sendDraft(p);
            case NEW_POST -> p.typing = false;
            case MAP -> AppsExtra.renamePin(p);
            default -> p.typing = false;
        }
    }

    public static void sendDraft(Phone p) {
        if (p.chatWith == null || p.draft.isBlank()) return;
        Convo c = p.convo(p.chatWith, null);
        p.sendText(p.chatWith, c.name, p.draft);
        p.draft = "";
    }

    // ================================================================= CALL

    private static void call(Gfx g, Phone p, Ui ui) {
        Call c = p.call;
        if (c == null) {
            p.open(App.HOME);
            return;
        }
        boolean active = c.state == Call.S.ACTIVE;
        boolean relay = PhoneNet.relay() || EchoBot.ID.equals(c.peer);
        // ---- background: the other person's camera, or their face
        boolean video = false;
        if (active && c.remoteCam && p.remoteVideoLive()) {
            ImageTex t = p.remoteVideo;
            screenBg(g, BLACK);
            g.imageCover(t.id, t.w, t.h, 0, 0, W, H, false, 0xFFFFFFFF);
            video = true;
        } else if (active && c.remoteCam && PhoneCamera.remoteReady) {
            screenBg(g, BLACK);
            g.imageCover(PhoneCamera.REMOTE_ID, PhoneCamera.W, PhoneCamera.H, 0, 0, W, H, true, 0xFFFFFFFF);
            video = true;
        } else if (!active && c.outgoing && c.cam && PhoneCamera.camReady) {
            // like FaceTime: you see yourself while it rings
            screenBg(g, BLACK);
            g.imageCover(PhoneCamera.CAM_ID, PhoneCamera.W, PhoneCamera.H, 0, 0, W, H, true, 0xFFFFFFFF);
            g.rect(0, 0, W, H, 0x66000000);
            video = true;
        } else {
            screenBg(g, 0xFF1C1C1E);
            gradient(g, 0, 0, W, H, 0xFF3A3A55, 0xFF101018, 24);
        }
        if (!video || !active) {
            float hs = 64;
            float hy = active ? 96 : 92;
            g.head(p.skin(c.peer), W / 2f - hs / 2f, hy, hs);
        }
        // remote speaking glow
        if (active && Voice.remoteLevel > 0.08f && !video) g.ring(W / 2f, 128, 44, 2.5f, withA(GREEN, Math.min(1f, Voice.remoteLevel * 2f)));

        g.nextPass();
        statusBar(g, p, true);
        // top: name + status
        g.rect(0, 0, W, 64, 0x33000000);
        g.textBoldCentered(g.trim(c.name, W - 20, 1.1f), W / 2f, 26, WHITE, 1.1f);
        String status = switch (c.state) {
            case DIALING -> "Calling...";
            case RINGING -> "video call";
            case ACTIVE -> dur(c.connected);
            case ENDED -> c.endText;
        };
        g.textCentered(status, W / 2f, 41, 0xDDFFFFFF, 0.7f);
        if (active && !relay) g.textCentered("no voice/video: server needs Pocket Phone", W / 2f, 52, 0xFFFFCC66, 0.5f);
        else if (active && !c.remoteMic) g.textCentered("muted", W / 2f, 52, 0xFFFFCC66, 0.55f);
        if (active && !c.remoteCam) g.textCentered("camera off", W / 2f, 172, 0xDDFFFFFF, 0.65f);
        if (Voice.micError != null && active) g.textCentered(Voice.micError, W / 2f, 186, 0xFFFF9F0A, 0.6f);
        if (Voice.speakerError != null && active) g.textCentered(Voice.speakerError, W / 2f, 196, 0xFFFF9F0A, 0.6f);
        if (active && relay) {
            // tiny voice stats: sent / received / played, to see where sound stops
            g.textCentered("voice  up " + Voice.framesSent + "  down " + Voice.framesReceived + "  play " + Voice.framesPlayed,
                    W / 2f, 58, 0xAAFFFFFF, 0.45f);
        }

        switch (c.state) {
            case RINGING -> {
                float y = H - 80;
                roundButton(g, ui, 46, y, 22, RED, "Decline", () -> p.declineCall(), (cx, cy) -> {
                    g.nextPass();
                    handsetDown(g, cx, cy, 11);
                });
                roundButton(g, ui, W - 46, y, 22, GREEN, "Accept", p::acceptCall, (cx, cy) -> handset(g, cx, cy, 11, WHITE));
            }
            case DIALING -> {
                roundButton(g, ui, W / 2f, H - 72, 22, RED, "End", p::hangUp, (cx, cy) -> handsetDown(g, cx, cy, 11));
            }
            case ACTIVE -> {
                // your own camera, small, top-right
                if (c.cam && PhoneCamera.camReady) {
                    float px1 = W - 56, py1 = 70, px2 = W - 8, py2 = 70 + 48 * PhoneCamera.H / (float) PhoneCamera.W;
                    g.rrect(px1 - 1, py1 - 1, px2 + 1, py2 + 1, 7, 0x66FFFFFF);
                    g.imageCover(PhoneCamera.CAM_ID, PhoneCamera.W, PhoneCamera.H, px1, py1, px2, py2, true, 0xFFFFFFFF);
                    ui.button(px1, py1, px2, py2, () -> PhoneCamera.front = !PhoneCamera.front);
                }
                // control bar (like the clip: mute, speaker, camera, message, end)
                float by = H - 62;
                g.rrect(8, by - 26, W - 8, by + 30, 20, 0x8C1C1C1E);
                float sp = (W - 16) / 5f;
                float cx0 = 8 + sp / 2f;
                smallButton(g, ui, cx0, by, !c.mic, "mute", p::toggleMic, (x, y) -> micGlyph(g, x, y, 13, c.mic ? WHITE : BLACK, !c.mic));
                smallButton(g, ui, cx0 + sp, by, c.speaker, "speaker", p::toggleSpeaker, (x, y) -> speakerGlyph(g, x, y, 13, c.speaker ? BLACK : WHITE, c.speaker));
                smallButton(g, ui, cx0 + sp * 2, by, !c.cam, "camera", p::toggleCam, (x, y) -> {
                    videoGlyph(g, x - 7, y - 7, 14, c.cam ? WHITE : BLACK);
                    if (!c.cam) g.line(x - 8, y - 8, x + 8, y + 8, 1.4f, BLACK);
                });
                smallButton(g, ui, cx0 + sp * 3, by, false, "message", () -> p.openChat(c.peer, c.name), (x, y) -> {
                    g.rrect(x - 7, y - 5, x + 7, y + 4, 4, WHITE);
                    g.quad(x - 4, y + 2, x - 6, y + 7, x - 1, y + 3, x - 1, y + 3, WHITE);
                });
                smallButtonColor(g, ui, cx0 + sp * 4, by, RED, "end", p::hangUp, (x, y) -> handsetDown(g, x, y, 8));
                // mic level
                if (c.mic) {
                    float lv = Voice.micLevel;
                    for (int i = 0; i < 4; i++) {
                        float on = lv * 4 - i;
                        g.rect(cx0 - 9 + i * 5, by + 24, cx0 - 6 + i * 5, by + 26, on > 0 ? GREEN : 0x55FFFFFF);
                    }
                }
            }
            case ENDED -> g.rect(0, 0, W, H, 0x55000000);
        }
        homeBar(g, p, ui, true);
    }

    interface GlyphDrawer { void draw(float cx, float cy); }

    private static void handsetDown(Gfx g, float cx, float cy, float s) {
        g.rrect(cx - s * 0.75f, cy - s * 0.22f, cx + s * 0.75f, cy + s * 0.12f, s * 0.17f, WHITE);
        g.rrect(cx - s * 0.75f, cy - s * 0.05f, cx - s * 0.38f, cy + s * 0.32f, s * 0.12f, WHITE);
        g.rrect(cx + s * 0.38f, cy - s * 0.05f, cx + s * 0.75f, cy + s * 0.32f, s * 0.12f, WHITE);
    }

    private static void roundButton(Gfx g, Ui ui, float cx, float cy, float r, int color, String label, Runnable action, GlyphDrawer glyph) {
        boolean hov = ui.hover(cx - r, cy - r, cx + r, cy + r);
        g.circle(cx, cy, r, hov ? lerpC(color, WHITE, 0.15f) : color);
        glyph.draw(cx, cy);
        g.textCentered(label, cx, cy + r + 5, WHITE, 0.65f);
        ui.button(cx - r - 2, cy - r - 2, cx + r + 2, cy + r + 2, action);
    }

    private static void smallButton(Gfx g, Ui ui, float cx, float cy, boolean on, String label, Runnable action, GlyphDrawer glyph) {
        float r = 13;
        boolean hov = ui.hover(cx - r, cy - r, cx + r, cy + r);
        g.circle(cx, cy, r, on ? WHITE : (hov ? 0x66FFFFFF : 0x40FFFFFF));
        glyph.draw(cx, cy);
        g.textCentered(label, cx, cy + r + 3, 0xDDFFFFFF, 0.5f);
        ui.button(cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1, action);
    }

    private static void smallButtonColor(Gfx g, Ui ui, float cx, float cy, int color, String label, Runnable action, GlyphDrawer glyph) {
        float r = 13;
        boolean hov = ui.hover(cx - r, cy - r, cx + r, cy + r);
        g.circle(cx, cy, r, hov ? lerpC(color, WHITE, 0.15f) : color);
        glyph.draw(cx, cy);
        g.textCentered(label, cx, cy + r + 3, 0xDDFFFFFF, 0.5f);
        ui.button(cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1, action);
    }

    // ================================================================= CAMERA

    private static void camera(Gfx g, Phone p, Ui ui) {
        screenBg(g, BLACK);
        float vy1 = 44, vy2 = H - 96;
        if (PhoneCamera.camReady) {
            g.imageCover(PhoneCamera.CAM_ID, PhoneCamera.W, PhoneCamera.H, 0, vy1, W, vy2, true, 0xFFFFFFFF);
        } else {
            g.textCentered("starting camera...", W / 2f, (vy1 + vy2) / 2f, GRAY, 0.7f);
        }
        // grid lines like a real camera app
        g.nextPass();
        for (int i = 1; i < 3; i++) {
            g.rect(W * i / 3f - 0.25f, vy1, W * i / 3f + 0.25f, vy2, 0x30FFFFFF);
            float yy = vy1 + (vy2 - vy1) * i / 3f;
            g.rect(0, yy - 0.25f, W, yy + 0.25f, 0x30FFFFFF);
        }
        long now = System.currentTimeMillis();
        if (now < p.flashUntil) g.rect(0, vy1, W, vy2, withA(WHITE, (p.flashUntil - now) / 180f));

        statusBar(g, p, true);
        // top icons
        g.circle(18, 32, 5.5f, 0x33FFFFFF);
        g.quad(18, 28, 16, 33, 19, 33, 17.5f, 37, 0xFFFFCC00);
        g.textCentered("LIVE", W - 20, 29, 0xFFFFCC00, 0.5f);

        // mode row
        float my = H - 88;
        String[] modes = {"PHOTO", "SELFIE"};
        float mx = W / 2f - 24;
        for (int i = 0; i < modes.length; i++) {
            boolean sel = (i == 1) == PhoneCamera.front;
            g.textCentered(modes[i], mx + i * 48, my, sel ? 0xFFFFCC00 : WHITE, 0.6f);
            final boolean front = i == 1;
            ui.button(mx + i * 48 - 20, my - 4, mx + i * 48 + 20, my + 10, () -> PhoneCamera.front = front);
        }
        // shutter
        float sy = H - 50;
        boolean sh = ui.hover(W / 2f - 18, sy - 18, W / 2f + 18, sy + 18);
        g.ring(W / 2f, sy, 18, 3, WHITE);
        g.circle(W / 2f, sy, sh ? 13.5f : 14.5f, WHITE);
        ui.button(W / 2f - 19, sy - 19, W / 2f + 19, sy + 19, () -> shoot(p));
        // last photo
        List<Path> list = Photos.list();
        Path last = list.isEmpty() ? null : list.get(0);
        ImageTex t = Photos.thumb(last);
        g.rrect(20, sy - 13, 46, sy + 13, 5, 0xFF2C2C2E);
        if (t != null) g.imageCover(t.id, t.w, t.h, 21, sy - 12, 45, sy + 12, false, 0xFFFFFFFF);
        ui.button(18, sy - 15, 48, sy + 15, () -> {
            p.sendPhotoTo = null;
            p.open(App.PHOTOS);
        });
        // flip
        boolean fh = ui.hover(W - 46, sy - 13, W - 20, sy + 13);
        g.circle(W - 33, sy, 13, fh ? 0x55FFFFFF : 0x33FFFFFF);
        flipGlyph(g, W - 33, sy, 14, WHITE);
        ui.button(W - 47, sy - 14, W - 19, sy + 14, () -> PhoneCamera.front = !PhoneCamera.front);
        homeBar(g, p, ui, true);
    }

    private static void shoot(Phone p) {
        p.flashUntil = System.currentTimeMillis() + 180;
        Phone.play(net.minecraft.sounds.SoundEvents.NOTE_BLOCK_HAT, 2.0f, 0.5f);
        Phone.play(net.minecraft.sounds.SoundEvents.ITEM_FRAME_REMOVE_ITEM, 1.6f, 0.4f);
        PhoneCamera.takePhoto(path -> p.showToast("Saved to Photos"));
    }

    // ================================================================= PHOTOS

    private static void photos(Gfx g, Phone p, Ui ui) {
        screenBg(g, WHITE);
        List<Path> list = Photos.list();
        float top = 58, gap = 2;
        int cols = 3;
        float cw = (W - gap * (cols - 1)) / cols, chh = cw * 1.35f;
        int rows = (list.size() + cols - 1) / cols;
        clampScroll(p, rows * (chh + gap), H - top - 16);
        float y0 = top - p.scroll;
        for (int i = 0; i < list.size(); i++) {
            int r = i / cols, col = i % cols;
            float x = col * (cw + gap), y = y0 + r * (chh + gap);
            if (y + chh < top || y > H) continue;
            Path path = list.get(i);
            ImageTex t = Photos.thumb(path);
            g.rect(x, y, x + cw, y + chh, 0xFFE5E5EA);
            if (t != null) g.imageCover(t.id, t.w, t.h, x, y, x + cw, y + chh, false, 0xFFFFFFFF);
            if (ui.hover(x, y, x + cw, y + chh) && ui.my > top) g.rect(x, y, x + cw, y + chh, 0x22000000);
            ui.button(x, Math.max(y, top), x + cw, y + chh, () -> {
                if (p.pickForPost) {
                    p.pickForPost = false;
                    dev.pocketphone.Social.I.postPhoto = path;
                    p.open(App.NEW_POST);
                } else if (p.sendPhotoTo != null) {
                    UUID to = p.sendPhotoTo;
                    p.sendPhotoTo = null;
                    Convo c = p.convo(to, null);
                    p.sendPhoto(to, c.name, path);
                    p.openChat(to, c.name);
                } else {
                    p.viewing = path;
                    p.open(App.PHOTO);
                }
            });
        }
        if (list.isEmpty()) {
            g.textCentered("No photos yet", W / 2f, 150, GRAY, 0.85f);
            g.textCentered("Take some with the Camera", W / 2f, 164, GRAY, 0.65f);
        }
        g.rect(0, 0, W, top, WHITE);
        statusBar(g, p, false);
        if (p.pickForPost) {
            backButton(g, p, ui, 24, "Post", BLUE);
            g.textBold("Pick a photo", 12, 40, TEXT, 0.95f);
        } else if (p.sendPhotoTo != null) {
            backButton(g, p, ui, 24, "Chat", BLUE);
            g.textBold("Pick a photo", 12, 40, TEXT, 0.95f);
        } else {
            header(g, "Photos");
            g.textRight(list.size() + " items", W - 12, 40, GRAY, 0.6f);
        }
        g.rect(0, top - 0.5f, W, top, SEP);
        homeBar(g, p, ui, false);
    }

    private static void photo(Gfx g, Phone p, Ui ui) {
        screenBg(g, BLACK);
        Path path = p.viewing;
        ImageTex t = Photos.full(path);
        if (t == null) t = Photos.thumb(path);
        if (t != null) {
            float ia = t.w / (float) t.h, ba = W / (H - 100);
            float w = ia > ba ? W : (H - 100) * ia, h = ia > ba ? W / ia : H - 100;
            g.image(t.id, W / 2f - w / 2f, H / 2f - h / 2f, W / 2f + w / 2f, H / 2f + h / 2f, 0, 0, 1, 1, 0xFFFFFFFF);
        }
        g.nextPass();
        statusBar(g, p, true);
        backButton(g, p, ui, 24, "Photos", WHITE);
        if (path != null) {
            String n = path.getFileName().toString();
            g.textRight(g.trim(n.replace("IMG_", "").replace("RECV_", "from chat "), 100, 0.5f), W - 10, 30, 0xBBFFFFFF, 0.5f);
        }
        // bottom bar: send, delete
        float by = H - 40;
        boolean sh = ui.hover(14, by - 10, 70, by + 12);
        g.rrect(14, by - 10, 74, by + 12, 11, sh ? 0xFF5AB0FF : BLUE);
        g.textCentered("Send", 44, by - 2.5f, WHITE, 0.75f);
        ui.button(14, by - 10, 74, by + 12, () -> pickerFor = "photo");
        boolean dh = ui.hover(W - 74, by - 10, W - 14, by + 12);
        g.rrect(W - 74, by - 10, W - 14, by + 12, 11, dh ? 0xFFFF6B60 : 0x55FF3B30);
        g.textCentered("Delete", W - 44, by - 2.5f, WHITE, 0.75f);
        ui.button(W - 74, by - 10, W - 14, by + 12, () -> {
            if (p.viewing != null) Photos.delete(p.viewing);
            p.viewing = null;
            p.open(App.PHOTOS);
        });
        homeBar(g, p, ui, true);
    }

    /** Sheet to choose who gets the photo. */
    private static void picker(Gfx g, Phone p, Ui ui) {
        g.nextPass();
        g.rect(0, 0, W, H, 0x88000000);
        ui.button(0, 0, W, H, () -> pickerFor = null);
        List<Contact> list = p.contacts();
        float rowH = 26, sheetH = Math.min(H - 80, 44 + list.size() * rowH);
        float y1 = H - sheetH - 10;
        g.rrect(6, y1, W - 6, H - 10, 14, 0xFFF2F2F7);
        ui.button(6, y1, W - 6, H - 10, () -> { });
        g.textBoldCentered("Send photo to...", W / 2f, y1 + 10, TEXT, 0.8f);
        float y = y1 + 28;
        for (Contact c : list) {
            if (y + rowH > H - 14) break;
            boolean hov = ui.hover(10, y, W - 10, y + rowH);
            g.rrect(10, y, W - 10, y + rowH - 2, 7, hov ? 0xFFE0E0E6 : WHITE);
            g.head(p.skin(c.id()), 16, y + 5, 14);
            g.text(g.trim(c.name(), W - 60, 0.75f), 36, y + 8, TEXT, 0.75f);
            UUID id = c.id();
            String name = c.name();
            ui.button(10, y, W - 10, y + rowH - 2, () -> {
                pickerFor = null;
                if (p.viewing != null) p.sendPhoto(id, name, p.viewing);
                p.openChat(id, name);
            });
            y += rowH;
        }
    }

    // ================================================================= SETTINGS

    private static void settings(Gfx g, Phone p, Ui ui) {
        screenBg(g, LIGHT);
        PhoneConfig m = PhoneConfig.I;
        float y = 62 - p.scroll;
        float rowH = 24;
        boolean relay = PhoneNet.relay();
        y = section(g, y, "NETWORK");
        y = row(g, ui, y, rowH, relay ? "Phone network" : "Basic mode", relay ? "voice+video" : "chat only", null);
        y = row(g, ui, y, rowH, "Players with the phone", String.valueOf(p.phoneUsers.size()), null);
        y += 6;
        y = section(g, y, "CALLS");
        y = row(g, ui, y, rowH, "Camera on when calling", m.startWithCamera.get() ? "On" : "Off", () -> m.startWithCamera.toggle());
        y = row(g, ui, y, rowH, "Mic on when calling", m.startWithMic.get() ? "On" : "Off", () -> m.startWithMic.toggle());
        y = stepRow(g, ui, y, rowH, "Call volume", m.callVolume);
        y = stepRow(g, ui, y, rowH, "Mic boost", m.micGain);
        y = stepRow(g, ui, y, rowH, "Ringtone", m.ringVolume);
        y += 6;
        y = section(g, y, "LOOK");
        y = row(g, ui, y, rowH, "Wallpaper", m.wallpaper.get(), () -> m.wallpaper.next());
        y = row(g, ui, y, rowH, "Phone size", m.size.get(), () -> m.size.next());
        y = row(g, ui, y, rowH, "Mouse when opened", m.focusOnOpen.get() ? "On" : "Off", () -> m.focusOnOpen.toggle());
        y += 6;
        y = section(g, y, "KEYS");
        y = row(g, ui, y, rowH, "Take out / put away", Phone.keyPhone.getTranslatedKeyMessage().getString(), null);
        y = row(g, ui, y, rowH, "Mouse on / off", Phone.keyFocus.getTranslatedKeyMessage().getString(), null);
        y = row(g, ui, y, rowH, "Back", "right click", null);
        float content = y + p.scroll - 62 + 20;
        clampScroll(p, content, H - 62 - 16);

        g.rect(0, 0, W, 58, LIGHT);
        statusBar(g, p, false);
        header(g, "Settings");
        g.rect(0, 57.5f, W, 58, SEP);
        homeBar(g, p, ui, false);
    }

    private static float section(Gfx g, float y, String s) {
        g.text(s, 16, y + 4, GRAY, 0.55f);
        return y + 13;
    }

    private static float row(Gfx g, Ui ui, float y, float h, String label, String value, Runnable action) {
        boolean hov = action != null && ui.hover(8, y, W - 8, y + h);
        g.rect(8, y, W - 8, y + h, hov ? 0xFFEDEDF2 : WHITE);
        g.text(g.trim(label, 100, 0.68f), 16, y + h / 2f - 3, TEXT, 0.68f);
        g.textRight(g.trim(value, 60, 0.62f), W - 16 - (action != null ? 6 : 0), y + h / 2f - 2.6f, GRAY, 0.62f);
        if (action != null) {
            g.line(W - 16, y + h / 2f - 3, W - 13, y + h / 2f, 1.1f, 0xFFC7C7CC);
            g.line(W - 13, y + h / 2f, W - 16, y + h / 2f + 3, 1.1f, 0xFFC7C7CC);
            if (y > 58) ui.button(8, y, W - 8, y + h, action);
        }
        g.rect(16, y + h - 0.4f, W - 8, y + h, SEP);
        return y + h;
    }

    private static float stepRow(Gfx g, Ui ui, float y, float h, String label, PhoneConfig.Num s) {
        g.rect(8, y, W - 8, y + h, WHITE);
        g.text(label, 16, y + h / 2f - 3, TEXT, 0.68f);
        String v = s.getInt() + "%";
        g.textCentered(v, W - 44, y + h / 2f - 2.6f, GRAY, 0.62f);
        boolean mh = ui.hover(W - 70, y + 4, W - 56, y + h - 4), ph = ui.hover(W - 32, y + 4, W - 18, y + h - 4);
        g.rrect(W - 70, y + 5, W - 56, y + h - 5, 4, mh ? 0xFFD1D1D6 : 0xFFE5E5EA);
        g.rect(W - 66, y + h / 2f - 0.6f, W - 60, y + h / 2f + 0.6f, TEXT);
        g.rrect(W - 32, y + 5, W - 18, y + h - 5, 4, ph ? 0xFFD1D1D6 : 0xFFE5E5EA);
        g.rect(W - 28, y + h / 2f - 0.6f, W - 22, y + h / 2f + 0.6f, TEXT);
        g.rect(W - 25.6f, y + h / 2f - 3, W - 24.4f, y + h / 2f + 3, TEXT);
        if (y > 58) {
            ui.button(W - 72, y + 2, W - 54, y + h - 2, () -> s.set(s.get() - s.step * 2));
            ui.button(W - 34, y + 2, W - 16, y + h - 2, () -> s.set(s.get() + s.step * 2));
        }
        g.rect(16, y + h - 0.4f, W - 8, y + h, SEP);
        return y + h;
    }

    // ================================================================= input from the screen

    /** Mouse wheel on the phone. */
    public static void scroll(Phone p, double v) {
        if (p.app == App.CHAT) p.scrollTarget += (float) v * 28f;
        else p.scrollTarget -= (float) v * 28f;
    }

    private PhoneUi() { }
}
