package com.nparticle.fx;

import com.nparticle.NParticle;

/** Colors for the outline around the block you look at: Vanilla, Aqua, Pink, Gold, White or Rainbow. */
public final class Highlight {
    public static int color(int vanilla) {
        int rgb = switch (NParticle.config.blockHighlight) {
            case "Aqua" -> 0x40F0FF;
            case "Pink" -> 0xFF5EC8;
            case "Gold" -> 0xFFB830;
            case "White" -> 0xFFFFFF;
            case "Rainbow" -> Fx.hue((System.currentTimeMillis() % 3000L) / 3000f);
            default -> -1;
        };
        if (rgb == -1) return vanilla;
        return 0xFF000000 | rgb;
    }

    public static float width(float vanilla) {
        return "Vanilla".equals(NParticle.config.blockHighlight) ? vanilla : vanilla * 1.5f;
    }

    private Highlight() { }
}
