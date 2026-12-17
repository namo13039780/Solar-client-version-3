package com.visualbase;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap;
import it.unimi.dsi.fastutil.ints.IntArrayList;
import it.unimi.dsi.fastutil.longs.LongArrayList;
import it.unimi.dsi.fastutil.longs.LongOpenHashSet;
import it.unimi.dsi.fastutil.floats.FloatArrayList;
import net.fabricmc.fabric.api.client.rendering.v1.world.WorldRenderContext;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.core.BlockPos;
import net.minecraft.world.phys.Vec3;

import java.util.Map;
import java.util.TreeMap;

/**
 * The white iOS-style line that sweeps through the base while it is being built (upwards) or
 * switched off (downwards): the outline of the current layer follows the blocks, with thin lines
 * climbing the corners and a soft fading trail on the layer it just finished.
 */
public final class BuildLinesRenderer {
    /** Per layer: merged outline segments, inner grid segments and outline corners (world coords). */
    private record Layer(float[] outline, float[] grid, float[] corners) { }

    private static final Int2ObjectOpenHashMap<Layer> CACHE = new Int2ObjectOpenHashMap<>();

    // keeps the last line for a short fade after the animation ends
    private static float lastReveal;
    private static int lastDir;
    private static long lastActive;
    private static final float END_FADE = 0.45f;

    public static void clearCache() {
        CACHE.clear();
    }

    public static void render(WorldRenderContext ctx) {
        renderGhostOutline(ctx);
        renderSweep(ctx);
    }

    /** Outline of the visual block your next block would go into (see {@link AimFilter}). */
    private static void renderGhostOutline(WorldRenderContext ctx) {
        BlockPos p = AimFilter.ghost();
        if (p == null) return;
        Vec3 cam = ctx.worldState().cameraRenderState.pos;
        PoseStack.Pose pose = ctx.matrices().last();
        MultiBufferSource buffers = ctx.consumers();
        RenderType type = RenderTypes.lines();
        VertexConsumer vc = buffers.getBuffer(type);
        float width = Math.max(2f, Minecraft.getInstance().getWindow().getWidth() / 1920f * 2.5f);
        double e = 0.004;
        double x0 = p.getX() - e, y0 = p.getY() - e, z0 = p.getZ() - e, x1 = p.getX() + 1 + e, y1 = p.getY() + 1 + e, z1 = p.getZ() + 1 + e;
        int c = 0x99000000;
        double[][] edges = {
                {x0, y0, z0, x1, y0, z0}, {x0, y1, z0, x1, y1, z0}, {x0, y0, z1, x1, y0, z1}, {x0, y1, z1, x1, y1, z1},
                {x0, y0, z0, x0, y1, z0}, {x1, y0, z0, x1, y1, z0}, {x0, y0, z1, x0, y1, z1}, {x1, y0, z1, x1, y1, z1},
                {x0, y0, z0, x0, y0, z1}, {x1, y0, z0, x1, y0, z1}, {x0, y1, z0, x0, y1, z1}, {x1, y1, z0, x1, y1, z1}};
        for (double[] l : edges) line(vc, pose, l[0], l[1], l[2], l[3], l[4], l[5], cam, c, c, width);
        if (buffers instanceof MultiBufferSource.BufferSource bs) bs.endBatch(type);
    }

    private static void renderSweep(WorldRenderContext ctx) {
        if (!VisualBaseManager.hasPlacement()) return;
        int h = VisualBaseManager.height();
        BlockPos o = VisualBaseManager.origin();
        if (h == 0 || o == null) return;

        int dir = VisualBaseManager.animDirection();
        float r;
        float fade = 1f;
        long now = System.nanoTime();
        if (dir != 0) {
            r = VisualBaseManager.reveal();
            lastReveal = r;
            lastDir = dir;
            lastActive = now;
        } else {
            float since = (now - lastActive) / 1e9f;
            if (lastDir == 0 || since > END_FADE) return;
            r = lastReveal;
            dir = lastDir;
            fade = 1f - since / END_FADE;
        }
        // gentle fade in at the very start
        fade *= Math.min(1f, (dir > 0 ? r : h - r) * 2.5f + 0.25f);

        int layer = Math.max(0, Math.min(h - 1, (int) Math.floor(r)));
        Vec3 cam = ctx.worldState().cameraRenderState.pos;
        PoseStack.Pose pose = ctx.matrices().last();
        MultiBufferSource buffers = ctx.consumers();
        RenderType type = RenderTypes.lines();
        VertexConsumer vc = buffers.getBuffer(type);
        float width = Math.max(2f, Minecraft.getInstance().getWindow().getWidth() / 1920f * 2.6f);

        double planeY = o.getY() + r;
        Layer cur = layer(layer);
        if (cur != null) {
            // soft glow, then the crisp line
            segments(vc, pose, cur.outline, planeY, cam, alpha(0.20f * fade), width * 3.2f);
            segments(vc, pose, cur.grid, planeY, cam, alpha(0.30f * fade), width * 0.8f);
            segments(vc, pose, cur.outline, planeY, cam, alpha(0.95f * fade), width);
            // lines climbing the corners of the layer up to the moving plane
            double bottom = o.getY() + layer;
            for (int i = 0; i < cur.corners.length; i += 2) {
                line(vc, pose, cur.corners[i], bottom, cur.corners[i + 1], cur.corners[i], planeY, cur.corners[i + 1], cam,
                        alpha(0.15f * fade), alpha(0.85f * fade), width * 0.9f);
            }
        }
        // fading trail on the layer that was just finished
        int ghost = dir > 0 ? layer - 1 : layer + 1;
        float ghostAlpha = dir > 0 ? 1f - (r - layer) : (r - layer);
        Layer prev = layer(ghost);
        if (prev != null && ghostAlpha > 0.02f) {
            double gy = o.getY() + (dir > 0 ? layer : layer + 1) + 0.01;
            segments(vc, pose, prev.outline, gy, cam, alpha(0.55f * ghostAlpha * fade), width);
        }
        if (buffers instanceof MultiBufferSource.BufferSource bs) bs.endBatch(type);
    }

    private static int alpha(float a) {
        int v = Math.max(0, Math.min(255, Math.round(a * 255)));
        return (v << 24) | 0xFFFFFF;
    }

    private static void segments(VertexConsumer vc, PoseStack.Pose pose, float[] seg, double y, Vec3 cam, int color, float width) {
        if ((color >>> 24) == 0) return;
        for (int i = 0; i < seg.length; i += 4) {
            line(vc, pose, seg[i], y, seg[i + 1], seg[i + 2], y, seg[i + 3], cam, color, color, width);
        }
    }

    private static void line(VertexConsumer vc, PoseStack.Pose pose, double x1, double y1, double z1,
                             double x2, double y2, double z2, Vec3 cam, int c1, int c2, float width) {
        float ax = (float) (x1 - cam.x), ay = (float) (y1 - cam.y), az = (float) (z1 - cam.z);
        float bx = (float) (x2 - cam.x), by = (float) (y2 - cam.y), bz = (float) (z2 - cam.z);
        float nx = bx - ax, ny = by - ay, nz = bz - az;
        float len = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (len < 1e-5f) return;
        nx /= len;
        ny /= len;
        nz /= len;
        vc.addVertex(pose, ax, ay, az).setColor(c1).setNormal(pose, nx, ny, nz).setLineWidth(width);
        vc.addVertex(pose, bx, by, bz).setColor(c2).setNormal(pose, nx, ny, nz).setLineWidth(width);
    }

    // ------------------------------------------------------------------ layer geometry

    private static Layer layer(int y) {
        LongArrayList positions = VisualBaseManager.layer(y);
        if (positions == null || positions.isEmpty()) return null;
        Layer l = CACHE.get(y);
        if (l == null) {
            l = build(positions);
            CACHE.put(y, l);
        }
        return l;
    }

    private static long key(int x, int z) {
        return ((long) x << 32) | (z & 0xFFFFFFFFL);
    }

    private static Layer build(LongArrayList positions) {
        LongOpenHashSet cells = new LongOpenHashSet(positions.size());
        for (int i = 0; i < positions.size(); i++) {
            long p = positions.getLong(i);
            cells.add(key(BlockPos.getX(p), BlockPos.getZ(p)));
        }
        // line index -> start coordinates of unit edges lying on it
        TreeMap<Integer, IntArrayList> outX = new TreeMap<>(), outZ = new TreeMap<>(), gridX = new TreeMap<>(), gridZ = new TreeMap<>();
        for (long c : cells) {
            int x = (int) (c >> 32), z = (int) c;
            boolean n = cells.contains(key(x, z - 1)), s = cells.contains(key(x, z + 1));
            boolean w = cells.contains(key(x - 1, z)), e = cells.contains(key(x + 1, z));
            if (!n) add(outX, z, x);
            if (!s) add(outX, z + 1, x);
            if (!w) add(outZ, x, z);
            if (!e) add(outZ, x + 1, z);
            if (n) add(gridX, z, x);
            if (w) add(gridZ, x, z);
        }
        FloatArrayList outline = new FloatArrayList(), grid = new FloatArrayList(), corners = new FloatArrayList();
        LongOpenHashSet cornerSet = new LongOpenHashSet();
        merge(outX, true, outline, cornerSet, corners);
        merge(outZ, false, outline, cornerSet, corners);
        merge(gridX, true, grid, null, null);
        merge(gridZ, false, grid, null, null);
        return new Layer(outline.toFloatArray(), grid.toFloatArray(), corners.toFloatArray());
    }

    private static void add(TreeMap<Integer, IntArrayList> m, int line, int start) {
        m.computeIfAbsent(line, k -> new IntArrayList()).add(start);
    }

    /** Joins neighbouring unit edges on the same line into long segments. */
    private static void merge(TreeMap<Integer, IntArrayList> lines, boolean alongX, FloatArrayList out,
                              LongOpenHashSet cornerSet, FloatArrayList corners) {
        for (Map.Entry<Integer, IntArrayList> e : lines.entrySet()) {
            int line = e.getKey();
            int[] s = e.getValue().toIntArray();
            java.util.Arrays.sort(s);
            int i = 0;
            while (i < s.length) {
                int a = s[i], b = a + 1;
                i++;
                while (i < s.length && s[i] <= b) {
                    b = Math.max(b, s[i] + 1);
                    i++;
                }
                if (alongX) {
                    out.add(a); out.add(line); out.add(b); out.add(line);
                    corner(cornerSet, corners, a, line);
                    corner(cornerSet, corners, b, line);
                } else {
                    out.add(line); out.add(a); out.add(line); out.add(b);
                    corner(cornerSet, corners, line, a);
                    corner(cornerSet, corners, line, b);
                }
            }
        }
    }

    private static void corner(LongOpenHashSet set, FloatArrayList corners, int x, int z) {
        if (set == null || !set.add(key(x, z))) return;
        corners.add(x);
        corners.add(z);
    }

    private BuildLinesRenderer() { }
}
