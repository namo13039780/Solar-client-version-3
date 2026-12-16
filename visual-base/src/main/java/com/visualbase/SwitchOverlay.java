package com.visualbase;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;

/**
 * The switch that pops up at the top centre of the screen when the base is turned ON / OFF:
 * it grows in out of nothing, the knob slides (red -> green or green -> red), it stays for
 * 4 seconds in total and then shrinks away. No text.
 */
public final class SwitchOverlay {
    private static final float APPEAR = 0.32f, KNOB_DELAY = 0.30f, STAY = 4.0f, VANISH = 0.32f;
    private static final SwitchSprite SPRITE = new SwitchSprite(true);
    private static long shownAt = -1;

    /**
     * @param on      the new state
     * @param changed false when it already was in that state (then it just shows, without sliding)
     */
    public static void show(boolean on, boolean changed) {
        long now = System.nanoTime();
        if (!changed) {
            SPRITE.set(on);
            shownAt = now;
            return;
        }
        boolean visibleNow = shownAt >= 0 && (now - shownAt) / 1e9f < STAY + VANISH;
        if (!visibleNow) {
            // appears showing the old state, then switches
            SPRITE.set(!on);
            shownAt = now;
            SPRITE.animateTo(on, KNOB_DELAY);
        } else {
            // already on screen: switch again right away and restart the 4 s
            shownAt = now - (long) (APPEAR * 1e9f);
            SPRITE.animateTo(on, 0f);
        }
    }

    public static void render(GuiGraphicsExtractor g) {
        if (shownAt < 0 || !VisualBaseConfig.get().showHud) return;
        Minecraft mc = Minecraft.getInstance();
        if (mc.options.hideGui) return;
        float t = (System.nanoTime() - shownAt) / 1e9f;
        if (t > STAY + VANISH) {
            shownAt = -1;
            return;
        }
        float scale, alpha;
        if (t < APPEAR) {
            float p = t / APPEAR;
            scale = 0.35f + 0.65f * easeOutBack(p);
            alpha = Math.min(1f, p * 1.6f);
        } else if (t > STAY) {
            float p = (t - STAY) / VANISH;
            float e = p * p * (3 - 2 * p);
            scale = 1f - 0.45f * e;
            alpha = 1f - e;
        } else {
            scale = 1f;
            alpha = 1f;
        }
        float w = 74f * scale;
        float cx = g.guiWidth() / 2f;
        float cy = 8f + SwitchSprite.heightFor(74f) / 2f;
        SPRITE.draw(g, cx, cy, w, alpha);
    }

    private static float easeOutBack(float x) {
        float c1 = 1.70158f, c3 = c1 + 1;
        float m = x - 1;
        return 1 + c3 * m * m * m + c1 * m * m;
    }

    private SwitchOverlay() { }
}
