package dev.pocketphone;

import dev.pocketphone.PhoneConfig;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;

/** Small notifications on the screen while the phone is in your pocket (messages, calls). */
public final class PhoneHud {
    public static void render(DrawContext ctx) {
        MinecraftClient mc = MinecraftClient.getInstance();
        Phone p = Phone.I;
        if (!PhoneConfig.on() || mc.player == null || mc.options.hudHidden) return;
        boolean phoneVisible = p.out && mc.options.getPerspective().isFirstPerson();
        int sw = ctx.getScaledWindowWidth();
        long now = System.currentTimeMillis();
        String key = Phone.keyPhone.getBoundKeyLocalizedText().getString();

        Phone.Call c = p.call;
        if (c != null && !phoneVisible) {
            String line;
            int col;
            if (c.state == Phone.Call.S.RINGING) {
                boolean blink = (now / 400) % 2 == 0;
                line = c.name + " is calling you  -  press " + key + " to answer";
                col = blink ? 0xFF34C759 : 0xFF2AA14A;
            } else if (c.state == Phone.Call.S.ACTIVE) {
                line = "In call with " + c.name + "  " + dev.pocketphone.ui.PhoneUi.dur(c.connected);
                col = 0xFF34C759;
            } else if (c.state == Phone.Call.S.DIALING) {
                line = "Calling " + c.name + "...";
                col = 0xFF0A84FF;
            } else {
                line = c.endText;
                col = 0xFF8E8E93;
            }
            int w = mc.textRenderer.getWidth(line) + 16;
            int x = sw / 2 - w / 2, y = 6;
            rrect(ctx, x, y, x + w, y + 16, 8, 0xE0101014);
            circle(ctx, x + 8, y + 8, 3, col);
            ctx.drawTextWithShadow(mc.textRenderer, line, x + 14, y + 4, 0xFFFFFFFF);
        }

        if (!phoneVisible && p.bannerTitle != null && now < p.bannerUntil && (c == null || !p.bannerPeer.equals(c.peer))) {
            String t = p.bannerTitle + ": " + (p.bannerText == null ? "" : p.bannerText);
            t = mc.textRenderer.trimToWidth(t, 220);
            int w = mc.textRenderer.getWidth(t) + 22;
            int x = sw - w - 6, y = 24;
            rrect(ctx, x, y, x + w, y + 18, 6, 0xE0F5F5F8);
            rrect(ctx, x + 4, y + 4, x + 14, y + 14, 3, 0xFF34C759);
            ctx.drawText(mc.textRenderer, t, x + 18, y + 5, 0xFF111111, false);
            String hint = "(" + key + ")";
            ctx.drawTextWithShadow(mc.textRenderer, hint, x + w - mc.textRenderer.getWidth(hint) - 2, y + 20, 0xAAFFFFFF);
        }
    }

    private static void rrect(DrawContext c, int x1, int y1, int x2, int y2, int r, int color) {
        r = Math.min(r, Math.min(x2 - x1, y2 - y1) / 2);
        c.fill(x1, y1 + r, x2, y2 - r, color);
        for (int i = 0; i < r; i++) {
            double dy = r - i - 0.5;
            int inset = r - (int) Math.round(Math.sqrt(Math.max(0, r * r - dy * dy)));
            c.fill(x1 + inset, y1 + i, x2 - inset, y1 + i + 1, color);
            c.fill(x1 + inset, y2 - i - 1, x2 - inset, y2 - i, color);
        }
    }

    private static void circle(DrawContext c, int cx, int cy, int r, int color) {
        rrect(c, cx - r, cy - r, cx + r + 1, cy + r + 1, r, color);
    }

    private PhoneHud() { }
}
