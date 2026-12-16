package com.visualbase.gui;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;

/**
 * Liquid-glass drawing helpers: anti-aliased rounded rectangles, rims and soft shadows.
 * Coordinates are GUI units (floats); everything is drawn at real screen-pixel resolution so
 * corners stay smooth at any GUI scale.
 */
public final class Glass {
    private static float scale = 1f;
    private static int depth;

    /** Starts drawing in screen pixels. Must be paired with {@link #end}. */
    public static void begin(GuiGraphicsExtractor g) {
        if (depth++ == 0) scale = Minecraft.getInstance().getWindow().getGuiScale();
        g.pose().pushMatrix();
        g.pose().scale(1f / scale, 1f / scale);
    }

    public static void end(GuiGraphicsExtractor g) {
        g.pose().popMatrix();
        depth--;
    }

    /** Filled rounded rectangle with a vertical colour gradient (ARGB). Call between begin/end. */
    public static void rect(GuiGraphicsExtractor g, float x, float y, float w, float h, float r, int top, int bottom) {
        float s = scale;
        int X = Math.round(x * s), Y = Math.round(y * s), W = Math.round(w * s), H = Math.round(h * s);
        float R = Math.min(r * s, Math.min(W, H) / 2f);
        if (W <= 0 || H <= 0) return;
        int cr = (int) Math.ceil(R);
        // middle part: one gradient
        if (H - 2 * cr > 0) {
            g.fillGradient(X, Y + cr, X + W, Y + H - cr, lerp(top, bottom, cr / (float) H), lerp(top, bottom, (H - cr) / (float) H));
        }
        for (int row = 0; row < Math.min(cr, H); row++) {
            cornerRow(g, X, Y + row, W, R, row + 0.5f, lerp(top, bottom, (row + 0.5f) / H));
            int br = H - 1 - row;
            if (br >= cr) cornerRow(g, X, Y + br, W, R, row + 0.5f, lerp(top, bottom, (br + 0.5f) / H));
        }
    }

    /** One row inside a corner band; {@code d} = distance of the row centre from the outer edge. */
    private static void cornerRow(GuiGraphicsExtractor g, int X, int py, int W, float R, float d, int color) {
        float dy = R - d;
        float inset = R - (float) Math.sqrt(Math.max(0, R * R - dy * dy));
        int full = (int) Math.ceil(inset);
        if (X + full < X + W - full) g.fill(X + full, py, X + W - full, py + 1, color);
        float cov = full - inset;
        if (cov > 0.02f && full > 0) {
            int c = mulAlpha(color, cov);
            g.fill(X + full - 1, py, X + full, py + 1, c);
            g.fill(X + W - full, py, X + W - full + 1, py + 1, c);
        }
    }

    /** Rounded outline of thickness {@code t} GUI px with a vertical gradient (bright rim on top). */
    public static void ring(GuiGraphicsExtractor g, float x, float y, float w, float h, float r, float t, int top, int bottom) {
        float s = scale;
        int X = Math.round(x * s), Y = Math.round(y * s), W = Math.round(w * s), H = Math.round(h * s);
        float R = Math.min(r * s, Math.min(W, H) / 2f);
        float T = Math.max(1f, t * s);
        int it = Math.round(T);
        float Ri = Math.max(0, R - T);
        int cr = (int) Math.ceil(R);
        for (int row = 0; row < H; row++) {
            float c = row + 0.5f;
            int color = lerp(top, bottom, c / H);
            float dTop = Math.min(c, H - c);
            if (dTop < it) {
                // top / bottom band: full width minus the corner curve
                float dy = R - dTop;
                float inset = dTop < R ? R - (float) Math.sqrt(Math.max(0, R * R - dy * dy)) : 0;
                int full = (int) Math.ceil(inset);
                g.fill(X + full, Y + row, X + W - full, Y + row + 1, color);
                continue;
            }
            if (dTop >= cr && dTop >= it) {
                // straight sides
                int rowEnd = row;
                while (rowEnd + 1 < H && Math.min(rowEnd + 1.5f, H - rowEnd - 1.5f) >= cr) rowEnd++;
                int c2 = lerp(top, bottom, (rowEnd + 0.5f) / H);
                g.fillGradient(X, Y + row, X + it, Y + rowEnd + 1, color, c2);
                g.fillGradient(X + W - it, Y + row, X + W, Y + rowEnd + 1, color, c2);
                row = rowEnd;
                continue;
            }
            float dy = R - dTop;
            float outer = R - (float) Math.sqrt(Math.max(0, R * R - dy * dy));
            float dyi = Ri - (dTop - T);
            float inner = dTop - T < Ri ? T + Ri - (float) Math.sqrt(Math.max(0, Ri * Ri - dyi * dyi)) : T;
            int o = (int) Math.floor(outer), in = (int) Math.ceil(inner);
            if (in <= o) in = o + 1;
            g.fill(X + o, Y + row, X + in, Y + row + 1, color);
            g.fill(X + W - in, Y + row, X + W - o, Y + row + 1, color);
        }
    }

    /** Soft drop shadow around a rounded rectangle. */
    public static void shadow(GuiGraphicsExtractor g, float x, float y, float w, float h, float r, float spread, float alpha) {
        int steps = 6;
        for (int i = steps; i >= 1; i--) {
            float e = spread * i / steps;
            float a = alpha / steps * (1.2f - i / (float) steps);
            rect(g, x - e, y - e * 0.6f, w + 2 * e, h + 2 * e, r + e, argb(a, 0), argb(a, 0));
        }
    }

    /**
     * A complete glass surface: shadow (optional), frosted body, top sheen and bright rim.
     * @param strength 0..1, how milky the glass is
     */
    public static void panel(GuiGraphicsExtractor g, float x, float y, float w, float h, float r, float strength, float alpha, boolean shadow) {
        if (shadow) shadow(g, x, y, w, h, r, 9f, 0.45f * alpha);
        // a little smoke under the frost keeps white text readable over a bright sky
        rect(g, x, y, w, h, r, argb(0.22f * alpha, 0), argb(0.30f * alpha, 0));
        rect(g, x, y, w, h, r, argb((0.20f + 0.10f * strength) * alpha, 255), argb((0.07f + 0.08f * strength) * alpha, 255));
        // specular sheen on the upper part
        rect(g, x + 1, y + 1, w - 2, Math.min(h - 2, Math.max(8, h * 0.45f)), Math.max(0, r - 1),
                argb(0.16f * alpha, 255), argb(0f, 255));
        ring(g, x, y, w, h, r, 0.75f, argb(0.75f * alpha, 255), argb(0.22f * alpha, 255));
    }

    // ------------------------------------------------------------------ colour helpers

    /** Grey/white colour with alpha 0..1 (v = 0..255 brightness). */
    public static int argb(float a, int v) {
        int al = Math.max(0, Math.min(255, Math.round(a * 255)));
        return (al << 24) | (v << 16) | (v << 8) | v;
    }

    public static int withAlpha(int rgb, float a) {
        int al = Math.max(0, Math.min(255, Math.round(a * 255)));
        return (al << 24) | (rgb & 0xFFFFFF);
    }

    public static int mulAlpha(int argb, float m) {
        int a = Math.round(((argb >>> 24) & 0xFF) * Math.max(0, Math.min(1, m)));
        return (a << 24) | (argb & 0xFFFFFF);
    }

    public static int lerp(int c1, int c2, float t) {
        t = Math.max(0, Math.min(1, t));
        int a = Math.round(((c1 >>> 24) & 0xFF) + (((c2 >>> 24) & 0xFF) - ((c1 >>> 24) & 0xFF)) * t);
        int r = Math.round(((c1 >> 16) & 0xFF) + (((c2 >> 16) & 0xFF) - ((c1 >> 16) & 0xFF)) * t);
        int gg = Math.round(((c1 >> 8) & 0xFF) + (((c2 >> 8) & 0xFF) - ((c1 >> 8) & 0xFF)) * t);
        int b = Math.round((c1 & 0xFF) + ((c2 & 0xFF) - (c1 & 0xFF)) * t);
        return (a << 24) | (r << 16) | (gg << 8) | b;
    }

    private Glass() { }
}
