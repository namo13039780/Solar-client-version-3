package com.chessarrows;

/**
 * Finds a chess board in a screenshot. Plain Java (no Android classes) so it can be tested on a computer.
 *
 * Idea: a board is an 8x8 grid where squares of one parity share one colour and the other parity another.
 * We sample points near the corners of every square (pieces sit in the middle, so corners are usually bare)
 * and score how well a candidate rectangle fits that pattern. Coarse search on a small greyscale copy,
 * then a fine colour search at full resolution.
 */
public final class BoardDetector {
    private BoardDetector() { }

    /** @return {x, y, size} in pixels of px, or null if no board was found. */
    public static int[] detect(int[] px, int w, int h) {
        // ---------- coarse: small greyscale copy ----------
        int sw = Math.min(240, w);
        float k = w / (float) sw;
        int sh = (int) (h / k);
        int[] L = new int[sw * sh];
        for (int y = 0; y < sh; y++) {
            int yy = Math.min(h - 1, (int) ((y + .5f) * k)) * w;
            for (int x = 0; x < sw; x++) {
                int c = px[yy + Math.min(w - 1, (int) ((x + .5f) * k))];
                L[y * sw + x] = luma(c);
            }
        }
        float[] fr = {.18f, .82f};
        int n = 64 * 2;
        int[] ox = new int[n], oy = new int[n];
        boolean[] par = new boolean[n];
        float best = -1e9f;
        int bx = 0, by = 0, bs = 0;
        int minS = (int) (Math.min(sw, sh) * .4f), maxS = Math.min(sw, sh);
        for (int s = maxS; s >= minS; s -= 2) {
            float q = s / 8f;
            int i = 0;
            for (int r = 0; r < 8; r++)
                for (int c = 0; c < 8; c++)
                    for (int t = 0; t < 2; t++) {
                        ox[i] = (int) ((c + fr[t]) * q);
                        oy[i] = (int) ((r + fr[1 - t]) * q);
                        par[i] = ((r + c) & 1) == 1;
                        i++;
                    }
            for (int y0 = 0; y0 + s <= sh; y0 += 2)
                for (int x0 = 0; x0 + s <= sw; x0 += 2) {
                    int s0 = 0, s1 = 0;
                    int base = y0 * sw + x0;
                    for (int j = 0; j < n; j++) {
                        int v = L[base + oy[j] * sw + ox[j]];
                        if (par[j]) s1 += v; else s0 += v;
                    }
                    float m0 = s0 / 64f, m1 = s1 / 64f;
                    float contrast = Math.abs(m0 - m1);
                    if (contrast < 15) continue;
                    float dev = 0;
                    for (int j = 0; j < n; j++) {
                        float v = L[base + oy[j] * sw + ox[j]];
                        dev += Math.min(60, Math.abs(v - (par[j] ? m1 : m0)));
                    }
                    dev /= n;
                    // tiny bonus for size so a full board beats a lucky smaller fit
                    float score = contrast - 2.5f * dev + s * .02f;
                    if (score > best) { best = score; bx = x0; by = y0; bs = s; }
                }
        }
        if (bs == 0) return null;

        // ---------- fine: full resolution, colour, samples close to square edges ----------
        int X = Math.round(bx * k), Y = Math.round(by * k), S = Math.round(bs * k);
        int R = (int) (2.5f * k + .2f * S / 8f) + 2;
        float[] fine = new float[4];
        int[] cur = {X, Y, S};
        float fb = -1e9f;
        for (int step : new int[]{3, 1}) {
            int cx = cur[0], cy = cur[1], cs = cur[2];
            int rr = step == 3 ? R : 4;
            for (int ds = -rr; ds <= rr; ds += step)
                for (int dy = -rr; dy <= rr; dy += step)
                    for (int dx = -rr; dx <= rr; dx += step) {
                        float sc = fineScore(px, w, h, cx + dx, cy + dy, cs + ds, fine);
                        if (sc > fb) { fb = sc; cur = new int[]{cx + dx, cy + dy, cs + ds}; }
                    }
        }
        // average the plateau of equally good fits so we land in the middle, not at one edge
        double ax = 0, ay = 0, as = 0;
        int cnt = 0;
        for (int ds = -4; ds <= 4; ds++)
            for (int dy = -4; dy <= 4; dy++)
                for (int dx = -4; dx <= 4; dx++) {
                    float sc = fineScore(px, w, h, cur[0] + dx, cur[1] + dy, cur[2] + ds, null);
                    if (sc >= fb - 1.5f) { ax += cur[0] + dx; ay += cur[1] + dy; as += cur[2] + ds; cnt++; }
                }
        int fx = (int) Math.round(ax / cnt), fy = (int) Math.round(ay / cnt), fs = (int) Math.round(as / cnt);

        // ---------- sanity check ----------
        fineScore(px, w, h, fx, fy, fs, fine);
        float contrast = fine[0], goodFrac = fine[2];
        if (contrast < 30 || goodFrac < .6f || fs < Math.min(w, h) * .35f) return null;
        return new int[]{fx, fy, fs};
    }

    private static final float[] FINE_FR = {.07f, .93f};

    /** out (optional): {contrast, meanDev, fraction of samples that match their colour} */
    private static float fineScore(int[] px, int w, int h, int x0, int y0, int s, float[] out) {
        if (x0 < 0 || y0 < 0 || x0 + s > w || y0 + s > h || s < 16) return -1e9f;
        float q = s / 8f;
        int[] rgb = new int[256];
        boolean[] par = new boolean[256];
        long r0 = 0, g0 = 0, b0 = 0, r1 = 0, g1 = 0, b1 = 0;
        int i = 0;
        for (int r = 0; r < 8; r++)
            for (int c = 0; c < 8; c++) {
                boolean p = ((r + c) & 1) == 1;
                for (float fyy : FINE_FR)
                    for (float fxx : FINE_FR) {
                        int x = x0 + (int) ((c + fxx) * q), y = y0 + (int) ((r + fyy) * q);
                        int v = px[y * w + x];
                        rgb[i] = v;
                        par[i] = p;
                        if (p) { r1 += (v >> 16) & 255; g1 += (v >> 8) & 255; b1 += v & 255; }
                        else { r0 += (v >> 16) & 255; g0 += (v >> 8) & 255; b0 += v & 255; }
                        i++;
                    }
            }
        float mr0 = r0 / 128f, mg0 = g0 / 128f, mb0 = b0 / 128f, mr1 = r1 / 128f, mg1 = g1 / 128f, mb1 = b1 / 128f;
        float contrast = dist(mr0 - mr1, mg0 - mg1, mb0 - mb1);
        float dev = 0;
        int good = 0;
        for (int j = 0; j < 256; j++) {
            int v = rgb[j];
            float d = par[j]
                    ? dist(((v >> 16) & 255) - mr1, ((v >> 8) & 255) - mg1, (v & 255) - mb1)
                    : dist(((v >> 16) & 255) - mr0, ((v >> 8) & 255) - mg0, (v & 255) - mb0);
            dev += Math.min(80, d);
            if (d < Math.max(25, contrast * .3f)) good++;
        }
        dev /= 256;
        if (out != null) { out[0] = contrast; out[1] = dev; out[2] = good / 256f; }
        return contrast - 2.5f * dev;
    }

    private static float dist(float a, float b, float c) { return (float) Math.sqrt(a * a + b * b + c * c); }

    private static int luma(int c) {
        return (((c >> 16) & 255) * 77 + ((c >> 8) & 255) * 150 + (c & 255) * 29) >> 8;
    }
}
