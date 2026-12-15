package dev.pocketphone.render;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.rendertype.RenderSetup;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.OrderedSubmitNodeCollector;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.util.FormattedCharSequence;
import net.minecraft.network.chat.Component;
import net.minecraft.ChatFormatting;
import net.minecraft.resources.Identifier;

import java.util.ArrayList;
import java.util.List;

/**
 * Tiny 2D drawing API for the phone screen that actually draws in 3D (on the phone in your hand).
 * Units: phone screen pixels, origin top-left, y down. Everything drawn later sits slightly in front of
 * what was drawn before, so it behaves like painting on a flat screen.
 */
public final class Gfx {
    private static final int BASE_ORDER = 40;
    /** Same look as sign-text backgrounds, but NOT depth-sorted, so shapes keep the order they are drawn in. */
    private static final RenderType QUADS = RenderType.create("pocketphone_quads",
            RenderSetup.builder(RenderPipelines.TEXT_BACKGROUND).useLightmap().createRenderSetup());
    private static final float DZ = 0.012f;

    private final SubmitNodeCollector queue;
    private final PoseStack ms;
    public final Font font;
    public final int light;
    private float z;
    private int pass;
    private final List<float[]> quads = new ArrayList<>();   // x1 y1 x2 y2 x3 y3 x4 y4 z argb
    private boolean twoSided = true;   // both windings: never culled whatever the transform
    private boolean imageInPass;

    public Gfx(SubmitNodeCollector queue, PoseStack ms, int light) {
        this.queue = queue;
        this.ms = ms;
        this.light = light;
        this.font = Minecraft.getInstance().font;
    }

    public PoseStack matrices() { return ms; }

    private OrderedSubmitNodeCollector q() {
        return queue.order(BASE_ORDER + pass);
    }

    /** Things drawn after this call blend over everything drawn before (use for see-through overlays). */
    public void nextPass() {
        flush();
        pass++;
        imageInPass = false;
    }

    /** A see-through shape over an image must be drawn after the image: start a new pass. */
    private void beforeQuad(int argb) {
        if (imageInPass && (argb >>> 24) < 255) nextPass();
    }

    public void setTwoSided(boolean v) {
        flush();
        twoSided = v;
    }

    public void setZ(float v) { z = v; }

    public float z() { return z; }

    private float nz() {
        z += DZ;
        return z;
    }

    // ------------------------------------------------------------------ shapes

    public void quad(float x1, float y1, float x2, float y2, float x3, float y3, float x4, float y4, int argb) {
        if ((argb >>> 24) == 0) return;
        beforeQuad(argb);
        quads.add(new float[]{x1, y1, x2, y2, x3, y3, x4, y4, nz(), Float.intBitsToFloat(argb)});
    }

    /** Raw quad at a fixed depth (used for the phone body). */
    public void quadZ(float[] p, int argb) {
        quads.add(new float[]{p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], Float.NaN, Float.intBitsToFloat(argb),
                p[8], p[9], p[10], p[11]});
    }

    public void rect(float x1, float y1, float x2, float y2, int argb) {
        if (x2 <= x1 || y2 <= y1) return;
        quad(x1, y1, x1, y2, x2, y2, x2, y1, argb);
    }

    public void rrect(float x1, float y1, float x2, float y2, float r, int argb) {
        if ((argb >>> 24) == 0 || x2 <= x1 || y2 <= y1) return;
        r = Math.min(r, Math.min(x2 - x1, y2 - y1) / 2f);
        if (r < 0.5f) {
            rect(x1, y1, x2, y2, argb);
            return;
        }
        beforeQuad(argb);
        float zz = nz();
        int seg = r > 8 ? 6 : 4;
        // build the outline then fan it from the center: one draw, no overlaps
        List<float[]> pts = new ArrayList<>();
        corner(pts, x1 + r, y1 + r, r, 180, 270, seg);
        corner(pts, x2 - r, y1 + r, r, 270, 360, seg);
        corner(pts, x2 - r, y2 - r, r, 0, 90, seg);
        corner(pts, x1 + r, y2 - r, r, 90, 180, seg);
        float cx = (x1 + x2) / 2f, cy = (y1 + y2) / 2f;
        int n = pts.size();
        for (int i = 0; i < n; i++) {
            float[] a = pts.get(i), b = pts.get((i + 1) % n);
            // triangle (center, b, a) as a degenerate quad, wound like rect()
            quads.add(new float[]{cx, cy, cx, cy, b[0], b[1], a[0], a[1], zz, Float.intBitsToFloat(argb)});
        }
    }

    private static void corner(List<float[]> pts, float cx, float cy, float r, float a0, float a1, int seg) {
        for (int i = 0; i <= seg; i++) {
            double a = Math.toRadians(a0 + (a1 - a0) * i / seg);
            pts.add(new float[]{cx + (float) Math.cos(a) * r, cy + (float) Math.sin(a) * r});
        }
    }

    public void circle(float cx, float cy, float r, int argb) {
        rrect(cx - r, cy - r, cx + r, cy + r, r, argb);
    }

    public void ring(float cx, float cy, float r, float th, int argb) {
        if ((argb >>> 24) == 0) return;
        beforeQuad(argb);
        float zz = nz();
        int seg = 28;
        for (int i = 0; i < seg; i++) {
            double a0 = Math.PI * 2 * i / seg, a1 = Math.PI * 2 * (i + 1) / seg;
            float ox0 = (float) Math.cos(a0), oy0 = (float) Math.sin(a0), ox1 = (float) Math.cos(a1), oy1 = (float) Math.sin(a1);
            quads.add(new float[]{cx + ox1 * (r - th), cy + oy1 * (r - th), cx + ox1 * r, cy + oy1 * r,
                    cx + ox0 * r, cy + oy0 * r, cx + ox0 * (r - th), cy + oy0 * (r - th), zz, Float.intBitsToFloat(argb)});
        }
    }

    public void line(float x1, float y1, float x2, float y2, float th, int argb) {
        float dx = x2 - x1, dy = y2 - y1;
        float len = (float) Math.sqrt(dx * dx + dy * dy);
        if (len < 1e-3f) return;
        float nx = -dy / len * th / 2f, ny = dx / len * th / 2f;
        quad(x1 - nx, y1 - ny, x1 + nx, y1 + ny, x2 + nx, y2 + ny, x2 - nx, y2 - ny, argb);
    }

    // ------------------------------------------------------------------ text

    public int width(String s) {
        return font.width(s);
    }

    public void text(String s, float x, float y, int argb) {
        text(Component.literal(s).getVisualOrderText(), x, y, argb, 1f);
    }

    public void text(String s, float x, float y, int argb, float scale) {
        text(Component.literal(s).getVisualOrderText(), x, y, argb, scale);
    }

    public void textCentered(String s, float cx, float y, int argb, float scale) {
        text(s, cx - width(s) * scale / 2f, y, argb, scale);
    }

    public void textRight(String s, float rx, float y, int argb, float scale) {
        text(s, rx - width(s) * scale, y, argb, scale);
    }

    public void text(FormattedCharSequence t, float x, float y, int argb, float scale) {
        if ((argb >>> 24) < 8) return;
        ms.pushPose();
        ms.translate(x, y, nz());
        ms.scale(scale, scale, 1f);
        q().submitText(ms, 0, 0, t, false, Font.DisplayMode.POLYGON_OFFSET, light, argb, 0, 0);
        ms.popPose();
    }

    public void textBold(String s, float x, float y, int argb, float scale) {
        text(Component.literal(s).withStyle(ChatFormatting.BOLD).getVisualOrderText(), x, y, argb, scale);
    }

    public void textBoldCentered(String s, float cx, float y, int argb, float scale) {
        FormattedCharSequence t = Component.literal(s).withStyle(ChatFormatting.BOLD).getVisualOrderText();
        text(t, cx - font.width(t) * scale / 2f, y, argb, scale);
    }

    public String trim(String s, float maxW, float scale) {
        if (width(s) * scale <= maxW) return s;
        String dots = "...";
        return font.plainSubstrByWidth(s, (int) (maxW / scale) - width(dots)) + dots;
    }

    // ------------------------------------------------------------------ images

    /** Draws a texture into a rectangle. UVs are 0..1. */
    public void image(Identifier tex, float x1, float y1, float x2, float y2, float u1, float v1, float u2, float v2, int argb) {
        final float zz = nz();
        final int l = light;
        imageInPass = true;
        RenderType layer = RenderTypes.text(tex);
        q().submitCustomGeometry(ms, layer, (e, vc) -> {
            vtx(vc, e, x1, y1, zz, argb, u1, v1, l);
            vtx(vc, e, x1, y2, zz, argb, u1, v2, l);
            vtx(vc, e, x2, y2, zz, argb, u2, v2, l);
            vtx(vc, e, x2, y1, zz, argb, u2, v1, l);
            vtx(vc, e, x2, y1, zz, argb, u2, v1, l);
            vtx(vc, e, x2, y2, zz, argb, u2, v2, l);
            vtx(vc, e, x1, y2, zz, argb, u1, v2, l);
            vtx(vc, e, x1, y1, zz, argb, u1, v1, l);
        });
    }

    /** Fills a rectangle with an image cropped to keep its aspect (like CSS object-fit: cover). */
    public void imageCover(Identifier tex, float imgW, float imgH, float x1, float y1, float x2, float y2, boolean flipV, int argb) {
        float bw = x2 - x1, bh = y2 - y1;
        float u1 = 0, u2 = 1, v1 = 0, v2 = 1;
        if (imgW > 0 && imgH > 0) {
            float ba = bw / bh, ia = imgW / imgH;
            if (ia > ba) {
                float f = ba / ia;
                u1 = (1 - f) / 2f;
                u2 = 1 - u1;
            } else {
                float f = ia / ba;
                v1 = (1 - f) / 2f;
                v2 = 1 - v1;
            }
        }
        if (flipV) {
            // framebuffer textures are stored bottom-up
            v1 = 1 - v1;
            v2 = 1 - v2;
        }
        image(tex, x1, y1, x2, y2, u1, v1, u2, v2, argb);
    }

    /** A player's face from their skin (with the hat layer). */
    public void head(Identifier skin, float x, float y, float size) {
        if (skin == null) return;
        image(skin, x, y, x + size, y + size, 8 / 64f, 8 / 64f, 16 / 64f, 16 / 64f, 0xFFFFFFFF);
        image(skin, x - size * 0.06f, y - size * 0.06f, x + size * 1.06f, y + size * 1.06f, 40 / 64f, 8 / 64f, 48 / 64f, 16 / 64f, 0xFFFFFFFF);
    }

    private static void vtx(VertexConsumer vc, PoseStack.Pose e, float x, float y, float z, int argb, float u, float v, int light) {
        vc.addVertex(e, x, y, z).setColor(argb).setUv(u, v).setLight(light);
    }

    // ------------------------------------------------------------------ flush

    public void flush() {
        if (quads.isEmpty()) return;
        final List<float[]> list = new ArrayList<>(quads);
        quads.clear();
        final int l = light;
        final boolean both = twoSided;
        q().submitCustomGeometry(ms, QUADS, (e, vc) -> {
            for (float[] p : list) {
                int c = Float.floatToRawIntBits(p[9]);
                if (Float.isNaN(p[8])) {
                    // body quad: explicit z per corner in p[10..13]
                    put(vc, e, p[0], p[1], p[10], c, l);
                    put(vc, e, p[2], p[3], p[11], c, l);
                    put(vc, e, p[4], p[5], p[12], c, l);
                    put(vc, e, p[6], p[7], p[13], c, l);
                    if (both) {
                        put(vc, e, p[6], p[7], p[13], c, l);
                        put(vc, e, p[4], p[5], p[12], c, l);
                        put(vc, e, p[2], p[3], p[11], c, l);
                        put(vc, e, p[0], p[1], p[10], c, l);
                    }
                    continue;
                }
                float zz = p[8];
                put(vc, e, p[0], p[1], zz, c, l);
                put(vc, e, p[2], p[3], zz, c, l);
                put(vc, e, p[4], p[5], zz, c, l);
                put(vc, e, p[6], p[7], zz, c, l);
                if (both) {
                    put(vc, e, p[6], p[7], zz, c, l);
                    put(vc, e, p[4], p[5], zz, c, l);
                    put(vc, e, p[2], p[3], zz, c, l);
                    put(vc, e, p[0], p[1], zz, c, l);
                }
            }
        });
    }

    private static void put(VertexConsumer vc, PoseStack.Pose e, float x, float y, float z, int argb, int light) {
        vc.addVertex(e, x, y, z).setColor(argb).setLight(light);
    }
}
