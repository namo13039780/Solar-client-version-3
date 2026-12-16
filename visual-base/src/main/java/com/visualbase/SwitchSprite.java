package com.visualbase;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.resources.Identifier;

/**
 * The liquid-glass switch, cut out of the reference video (textures/gui/switch.png).
 * Sheet: 6 columns of 280x160 frames. Frames 0-15 go green -> red, frames 16-41 go red -> green
 * (and end with the liquid wobble of the glass knob).
 */
public final class SwitchSprite {
    public static final Identifier TEXTURE = Identifier.fromNamespaceAndPath(VisualBaseClient.MOD_ID, "textures/gui/switch.png");
    public static final int FRAME_W = 280, FRAME_H = 160, COLS = 6, SHEET_W = 1680, SHEET_H = 1120;
    private static final int OFF_FIRST = 0, OFF_LAST = 15, ON_FIRST = 16, ON_LAST = 41;
    private static final float FPS = 24f;

    /** Shown state before the animation started / the one it moves to. */
    private boolean from, to;
    private long start = -1;
    /** Delay (seconds) before the knob starts moving. */
    private float delay;

    public SwitchSprite(boolean on) {
        from = to = on;
    }

    /** Animate from whatever is shown now to {@code on}. */
    public void animateTo(boolean on, float delaySeconds) {
        from = displayedOn();
        to = on;
        delay = delaySeconds;
        start = System.nanoTime();
    }

    public void set(boolean on) {
        from = to = on;
        start = -1;
    }

    public boolean target() {
        return to;
    }

    /** Which side the switch currently looks like (used when an animation is interrupted). */
    public boolean displayedOn() {
        if (start < 0 || from == to) return to;
        float t = seconds() - delay;
        int len = to ? ON_LAST - ON_FIRST : OFF_LAST - OFF_FIRST;
        return t * FPS > len / 2f ? to : from;
    }

    private float seconds() {
        return (System.nanoTime() - start) / 1_000_000_000f;
    }

    public int frame() {
        if (start < 0 || from == to) return to ? ON_LAST : OFF_LAST;
        float t = Math.max(0, seconds() - delay);
        int i = (int) (t * FPS);
        if (to) return Math.min(ON_LAST, ON_FIRST + i);
        return Math.min(OFF_LAST, OFF_FIRST + i);
    }

    /** Draws the switch centred at (cx, cy), {@code width} GUI pixels wide. */
    public void draw(GuiGraphicsExtractor g, float cx, float cy, float width, float alpha) {
        draw(g, frame(), cx, cy, width, alpha);
    }

    public static void draw(GuiGraphicsExtractor g, int frame, float cx, float cy, float width, float alpha) {
        if (alpha <= 0.01f || width <= 1) return;
        int u = (frame % COLS) * FRAME_W, v = (frame / COLS) * FRAME_H;
        float s = width / FRAME_W;
        int a = Math.max(0, Math.min(255, Math.round(alpha * 255)));
        g.pose().pushMatrix();
        g.pose().translate(cx, cy);
        g.pose().scale(s, s);
        g.blit(RenderPipelines.GUI_TEXTURED, TEXTURE, -FRAME_W / 2, -FRAME_H / 2, u, v, FRAME_W, FRAME_H,
                SHEET_W, SHEET_H, (a << 24) | 0xFFFFFF);
        g.pose().popMatrix();
    }

    public static float heightFor(float width) {
        return width * FRAME_H / FRAME_W;
    }
}
