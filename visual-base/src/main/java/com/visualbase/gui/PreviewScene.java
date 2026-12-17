package com.visualbase.gui;

import com.mojang.blaze3d.pipeline.RenderPipeline;
import com.mojang.blaze3d.vertex.VertexConsumer;
import com.visualbase.mixin.GuiGraphicsExtractorAccessor;
import com.visualbase.schematic.Schematic;
import it.unimi.dsi.fastutil.longs.Long2IntOpenHashMap;
import net.minecraft.client.Minecraft;
import net.minecraft.client.color.block.BlockTintSource;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.navigation.ScreenRectangle;
import net.minecraft.client.gui.render.TextureSetup;
import net.minecraft.client.model.geom.builders.UVPair;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.block.dispatch.BlockStateModel;
import net.minecraft.client.renderer.block.dispatch.BlockStateModelPart;
import net.minecraft.client.renderer.state.gui.GuiElementRenderState;
import net.minecraft.client.renderer.texture.AbstractTexture;
import net.minecraft.client.renderer.texture.TextureAtlas;
import net.minecraft.client.renderer.texture.TextureAtlasSprite;
import net.minecraft.client.resources.model.geometry.BakedQuad;
import net.minecraft.core.Direction;
import net.minecraft.resources.Identifier;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.block.RenderShape;
import net.minecraft.world.level.block.state.BlockState;
import org.joml.Matrix3x2f;
import org.joml.Vector3fc;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * A small 3D view of a schematic inside the menu: real block models and textures, drawn by projecting
 * every visible face onto the screen (back to front). You can orbit it, zoom it, hover blocks (a glowing
 * box glides smoothly from block to block) and pick the block you will stand on.
 */
public final class PreviewScene {
    private static final int MAX_QUADS = 60_000;
    private static final float FOV = (float) Math.toRadians(42);

    // ---- geometry, in schematic coordinates (1 unit = 1 block, or `cell` blocks in low-detail mode)
    private float[] pos = new float[0];   // 12 per quad
    private float[] uv = new float[0];    // 8 per quad
    private int[] col = new int[0];       // 1 per quad
    private int[] owner = new int[0];     // quad -> block index
    private int quads;
    private int[] bx, by, bz;             // per block: its cell
    private int[] rx, ry, rz;             // per block: real schematic coordinates
    private int blocks;
    private int cell = 1;
    public final Schematic schematic;
    private final float cx, cy, cz, radius;

    // ---- camera (smoothed towards the targets)
    private float yaw = -38, pitch = 28, dist;
    private float yawT = -38, pitchT = 28, distT;

    // ---- per frame
    private float[] sx = new float[0], sy = new float[0];
    private long[] order = new long[0];
    private int visible;
    private float vx, vy, vw, vh;
    private float camX, camY, camZ, rX, rY, rZ, uX, uY, uZ, fX, fY, fZ, focal;

    // ---- interaction
    private int hover = -1;
    private float hx, hy, hz, hoverAlpha;
    private int hoverQuad = -1;
    private int[] stand;                   // real schematic coordinates of the block to stand on
    private final long born = System.nanoTime();

    private PreviewScene(Schematic s) {
        this.schematic = s;
        cx = s.sizeX / 2f;
        cy = s.sizeY / 2f;
        cz = s.sizeZ / 2f;
        radius = (float) Math.max(2, 0.5 * Math.sqrt((double) s.sizeX * s.sizeX + (double) s.sizeY * s.sizeY + (double) s.sizeZ * s.sizeZ));
        dist = distT = (float) (radius / Math.sin(FOV / 2) * 0.95);
    }

    // ================================================================== building

    public static PreviewScene build(Schematic s) {
        PreviewScene p = new PreviewScene(s);
        // very big bases go straight to the simplified (cube) preview
        if (s.blockCount() > 40_000 || !p.buildModels()) {
            int f = 2;
            while (!p.buildCubes(f) && f < 64) f++;
        }
        return p;
    }

    private long key(int x, int y, int z) {
        return ((long) x & 0x1FFFFF) | (((long) y & 0x1FFFFF) << 21) | (((long) z & 0x1FFFFF) << 42);
    }

    /** Full detail: every block with its real model. Returns false when there would be too many faces. */
    private boolean buildModels() {
        Schematic s = schematic;
        Long2IntOpenHashMap at = new Long2IntOpenHashMap(s.blockCount());
        at.defaultReturnValue(-1);
        for (int i = 0; i < s.states.length; i++) at.put(key(s.xs[i], s.ys[i], s.zs[i]), i);
        Minecraft mc = Minecraft.getInstance();
        var models = mc.getModelManager().getBlockStateModelSet();
        Identifier atlas = TextureAtlas.LOCATION_BLOCKS;
        RandomSource random = RandomSource.create();
        List<BlockStateModelPart> parts = new ArrayList<>();
        reset(s.states.length, Math.min(MAX_QUADS, s.states.length * 6 + 16));
        for (int i = 0; i < s.states.length; i++) {
            BlockState st = s.states[i];
            if (st.getRenderShape() == RenderShape.INVISIBLE) continue;
            int b = addBlock(s.xs[i], s.ys[i], s.zs[i], s.xs[i], s.ys[i], s.zs[i]);
            BlockStateModel model = models.get(st);
            parts.clear();
            random.setSeed(42L);
            model.collectParts(random, parts);
            for (BlockStateModelPart part : parts) {
                for (Direction d : Direction.values()) {
                    int n = at.get(key(s.xs[i] + d.getStepX(), s.ys[i] + d.getStepY(), s.zs[i] + d.getStepZ()));
                    if (n >= 0 && s.states[n].isSolidRender()) continue; // hidden face
                    for (BakedQuad q : part.getQuads(d)) if (!addQuad(q, st, b, s.xs[i], s.ys[i], s.zs[i], 1, atlas)) return false;
                }
                for (BakedQuad q : part.getQuads(null)) if (!addQuad(q, st, b, s.xs[i], s.ys[i], s.zs[i], 1, atlas)) return false;
            }
        }
        return true;
    }

    /** Low detail for huge bases: one textured cube per f x f x f cells. */
    private boolean buildCubes(int f) {
        Schematic s = schematic;
        cell = f;
        Long2IntOpenHashMap at = new Long2IntOpenHashMap();
        at.defaultReturnValue(-1);
        for (int i = 0; i < s.states.length; i++) {
            if (s.states[i].getRenderShape() == RenderShape.INVISIBLE) continue;
            long k = key(s.xs[i] / f, s.ys[i] / f, s.zs[i] / f);
            int prev = at.get(k);
            // keep the highest block of the cell as its look (roofs/floors read better)
            if (prev < 0 || s.ys[i] > s.ys[prev]) at.put(k, i);
        }
        Minecraft mc = Minecraft.getInstance();
        var models = mc.getModelManager().getBlockStateModelSet();
        Identifier atlas = TextureAtlas.LOCATION_BLOCKS;
        RandomSource random = RandomSource.create();
        List<BlockStateModelPart> parts = new ArrayList<>();
        reset(at.size(), Math.min(MAX_QUADS, at.size() * 3 + 16));
        for (var e : at.long2IntEntrySet()) {
            long k = e.getLongKey();
            int i = e.getIntValue();
            int x = (int) (k & 0x1FFFFF), y = (int) ((k >> 21) & 0x1FFFFF), z = (int) ((k >> 42) & 0x1FFFFF);
            BlockState st = s.states[i];
            int b = addBlock(x, y, z, s.xs[i], s.ys[i], s.zs[i]);
            parts.clear();
            random.setSeed(42L);
            models.get(st).collectParts(random, parts);
            for (Direction d : Direction.values()) {
                if (at.containsKey(key(x + d.getStepX(), y + d.getStepY(), z + d.getStepZ()))) continue;
                BakedQuad face = null;
                for (BlockStateModelPart part : parts) {
                    for (BakedQuad q : part.getQuads(d)) { face = q; break; }
                    if (face == null) for (BakedQuad q : part.getQuads(null)) { if (q.direction() == d) { face = q; break; } }
                    if (face != null) break;
                }
                if (face == null) continue;
                if (!addCubeFace(face, st, b, x, y, z, d, f, atlas)) return false;
            }
        }
        return true;
    }

    private void reset(int blockCap, int quadCap) {
        quads = 0;
        blocks = 0;
        bx = new int[Math.max(1, blockCap)];
        by = new int[bx.length];
        bz = new int[bx.length];
        rx = new int[bx.length];
        ry = new int[bx.length];
        rz = new int[bx.length];
        ensureQuads(Math.max(16, quadCap));
    }

    private int addBlock(int x, int y, int z, int realX, int realY, int realZ) {
        if (blocks == bx.length) {
            int c = blocks * 2;
            bx = Arrays.copyOf(bx, c); by = Arrays.copyOf(by, c); bz = Arrays.copyOf(bz, c);
            rx = Arrays.copyOf(rx, c); ry = Arrays.copyOf(ry, c); rz = Arrays.copyOf(rz, c);
        }
        bx[blocks] = x; by[blocks] = y; bz[blocks] = z;
        rx[blocks] = realX; ry[blocks] = realY; rz[blocks] = realZ;
        return blocks++;
    }

    private void ensureQuads(int n) {
        if (pos.length >= n * 12) return;
        n = Math.max(n, pos.length / 12 * 2);
        pos = Arrays.copyOf(pos, n * 12);
        uv = Arrays.copyOf(uv, n * 8);
        col = Arrays.copyOf(col, n);
        owner = Arrays.copyOf(owner, n);
    }

    private boolean addQuad(BakedQuad q, BlockState st, int b, int x, int y, int z, int scale, Identifier atlas) {
        if (quads >= MAX_QUADS) return false;
        TextureAtlasSprite sprite = q.materialInfo().sprite();
        if (sprite == null || !atlas.equals(sprite.atlasLocation())) return true;
        ensureQuads(quads + 1);
        int o = quads * 12, t = quads * 8;
        for (int v = 0; v < 4; v++) {
            Vector3fc p = q.position(v);
            pos[o + v * 3] = x + p.x() * scale;
            pos[o + v * 3 + 1] = y + p.y() * scale;
            pos[o + v * 3 + 2] = z + p.z() * scale;
            long packed = q.packedUV(v);
            uv[t + v * 2] = UVPair.unpackU(packed);
            uv[t + v * 2 + 1] = UVPair.unpackV(packed);
        }
        col[quads] = shade(q, st, q.direction());
        owner[quads] = b;
        quads++;
        return true;
    }

    /** A whole f-sized cube face using the texture of one model face (UVs of that face, stretched). */
    private boolean addCubeFace(BakedQuad q, BlockState st, int b, int x, int y, int z, Direction d, int f, Identifier atlas) {
        if (quads >= MAX_QUADS) return false;
        TextureAtlasSprite sprite = q.materialInfo().sprite();
        if (sprite == null || !atlas.equals(sprite.atlasLocation())) return true;
        ensureQuads(quads + 1);
        float x0 = x * f, y0 = y * f, z0 = z * f, x1 = x0 + f, y1 = y0 + f, z1 = z0 + f;
        float[][] c = switch (d) {
            case UP -> new float[][]{{x0, y1, z0}, {x0, y1, z1}, {x1, y1, z1}, {x1, y1, z0}};
            case DOWN -> new float[][]{{x0, y0, z1}, {x0, y0, z0}, {x1, y0, z0}, {x1, y0, z1}};
            case NORTH -> new float[][]{{x1, y1, z0}, {x1, y0, z0}, {x0, y0, z0}, {x0, y1, z0}};
            case SOUTH -> new float[][]{{x0, y1, z1}, {x0, y0, z1}, {x1, y0, z1}, {x1, y1, z1}};
            case WEST -> new float[][]{{x0, y1, z0}, {x0, y0, z0}, {x0, y0, z1}, {x0, y1, z1}};
            case EAST -> new float[][]{{x1, y1, z1}, {x1, y0, z1}, {x1, y0, z0}, {x1, y1, z0}};
        };
        int o = quads * 12, t = quads * 8;
        float u0 = sprite.getU0(), u1 = sprite.getU1(), v0 = sprite.getV0(), v1 = sprite.getV1();
        float[][] uvs = {{u0, v0}, {u0, v1}, {u1, v1}, {u1, v0}};
        for (int v = 0; v < 4; v++) {
            pos[o + v * 3] = c[v][0];
            pos[o + v * 3 + 1] = c[v][1];
            pos[o + v * 3 + 2] = c[v][2];
            uv[t + v * 2] = uvs[v][0];
            uv[t + v * 2 + 1] = uvs[v][1];
        }
        col[quads] = shade(q, st, d);
        owner[quads] = b;
        quads++;
        return true;
    }

    private static int shade(BakedQuad q, BlockState st, Direction d) {
        int rgb = 0xFFFFFF;
        if (q.materialInfo().isTinted()) {
            try {
                BlockTintSource src = Minecraft.getInstance().getBlockColors().getTintSource(st, q.materialInfo().tintIndex());
                if (src != null) rgb = src.color(st) & 0xFFFFFF;
            } catch (Exception ignored) { }
        }
        float k = !q.materialInfo().shade() || d == null ? 1f : switch (d) {
            case UP -> 1f;
            case DOWN -> 0.5f;
            case NORTH, SOUTH -> 0.8f;
            default -> 0.62f;
        };
        int r = (int) (((rgb >> 16) & 0xFF) * k), g = (int) (((rgb >> 8) & 0xFF) * k), b = (int) ((rgb & 0xFF) * k);
        return 0xFF000000 | (r << 16) | (g << 8) | b;
    }

    // ================================================================== camera input

    public void rotate(float dxPixels, float dyPixels) {
        yawT -= dxPixels * 0.55f;
        pitchT = Math.max(-15, Math.min(89, pitchT + dyPixels * 0.45f));
    }

    /** positive = zoom in (scroll up) */
    public void zoom(double amount) {
        distT *= (float) Math.pow(0.86, amount);
        distT = Math.max(radius * 0.35f, Math.min(radius * 7f, distT));
    }

    public int[] stand() {
        return stand;
    }

    public void setStand(int[] s) {
        stand = s;
    }

    /** The block under the mouse (real schematic coordinates), or null. */
    public int[] hovered() {
        return hover >= 0 ? new int[]{rx[hover], ry[hover], rz[hover]} : null;
    }

    public boolean isLowDetail() {
        return cell > 1;
    }

    // ================================================================== drawing

    /**
     * Draws into the viewport (GUI coordinates). {@code mx, my} = mouse, or NaN when it is not over the view.
     */
    public void render(GuiGraphicsExtractor g, float x, float y, float w, float h, float mx, float my, float dt, float alpha, boolean dragging) {
        vx = x; vy = y; vw = w; vh = h;
        float k = Math.min(1f, dt * 12f);
        yaw += (yawT - yaw) * k;
        pitch += (pitchT - pitch) * k;
        dist += (distT - dist) * k;
        setupCamera();
        project();

        // ---- what is under the mouse
        int hq = Float.isNaN(mx) || dragging ? -1 : pick(mx, my);
        hoverQuad = hq;
        int nh = hq >= 0 ? owner[hq] : -1;
        if (nh >= 0 && hover < 0 && hoverAlpha < 0.05f) {
            hx = bx[nh] * cell; hy = by[nh] * cell; hz = bz[nh] * cell; // appear in place
        }
        if (nh >= 0) hover = nh;
        float ka = Math.min(1f, dt * 14f);
        hoverAlpha += ((nh >= 0 ? 1f : 0f) - hoverAlpha) * ka;
        if (nh < 0 && hoverAlpha < 0.02f) hover = -1;
        if (hover >= 0) {
            float kg = Math.min(1f, dt * 18f); // the box glides between blocks
            hx += (bx[hover] * cell - hx) * kg;
            hy += (by[hover] * cell - hy) * kg;
            hz += (bz[hover] * cell - hz) * kg;
        }

        var pose = new Matrix3x2f(g.pose());
        ScreenRectangle area = new ScreenRectangle(Math.round(x), Math.round(y), Math.round(w), Math.round(h)).transformMaxBounds(pose);
        var state = ((GuiGraphicsExtractorAccessor) g).visualbase$guiRenderState();

        // ---- blocks
        AbstractTexture tex = Minecraft.getInstance().getTextureManager().getTexture(TextureAtlas.LOCATION_BLOCKS);
        Batch mesh = new Batch(RenderPipelines.GUI_TEXTURED, TextureSetup.singleTexture(tex.getTextureView(), tex.getSampler()), pose, area, visible, true);
        int a = Math.max(0, Math.min(255, Math.round(alpha * 255)));
        for (int i = 0; i < visible; i++) {
            int q = (int) order[i];
            int c = col[q];
            if (a < 255) c = (a << 24) | (c & 0xFFFFFF);
            mesh.quad(sx, sy, q * 4, uv, q * 8, c);
        }
        state.addGuiElement(mesh);

        // ---- overlay: hover box, hovered face glow, standing marker
        Batch over = new Batch(RenderPipelines.GUI, TextureSetup.noTexture(), pose, area, 256, false);
        float time = (System.nanoTime() - born) / 1e9f;
        if (stand != null) drawStand(over, time, alpha);
        if (hover >= 0 && hoverAlpha > 0.02f) {
            if (hoverQuad >= 0) {
                over.poly(sx, sy, hoverQuad * 4, Glass.argb(0.30f * hoverAlpha * alpha, 255));
            }
            box(over, hx, hy, hz, cell, 3.6f, Glass.argb(0.16f * hoverAlpha * alpha, 255));
            box(over, hx, hy, hz, cell, 1.3f, Glass.argb(0.92f * hoverAlpha * alpha, 255));
        }
        if (over.count > 0) state.addGuiElement(over);
    }

    private void drawStand(Batch over, float time, float alpha) {
        // find the cell that holds the stand block
        float x = stand[0] / cell * cell, y = stand[1] / cell * cell, z = stand[2] / cell * cell;
        float top = y + cell;
        float pulse = 0.5f + 0.5f * (float) Math.sin(time * 3.2);
        float[] p0 = new float[2], p1 = new float[2], p2 = new float[2], p3 = new float[2];
        if (projectPoint(x, top, z, p0) && projectPoint(x, top, z + cell, p1) && projectPoint(x + cell, top, z + cell, p2) && projectPoint(x + cell, top, z, p3)) {
            over.quad2d(p0, p1, p2, p3, Glass.argb((0.28f + 0.18f * pulse) * alpha, 255));
        }
        box(over, x, y, z, cell, 3.4f, Glass.argb(0.22f * alpha, 255));
        box(over, x, y, z, cell, 1.4f, Glass.argb(0.95f * alpha, 255));
        // light beam where you will stand
        float[] a = new float[2], b = new float[2];
        float bxm = x + cell / 2f, bzm = z + cell / 2f;
        if (projectPoint(bxm, top, bzm, a) && projectPoint(bxm, top + 2.2f * Math.max(1, cell), bzm, b)) {
            over.taper(a[0], a[1], b[0], b[1], 5f, 1f, Glass.argb(0.85f * alpha, 255), Glass.argb(0f, 255));
            float r = 3.2f + pulse * 1.2f;
            float cxm = b[0], cym = b[1] + (a[1] - b[1]) * 0.15f;
            over.diamond(cxm, cym, r + 2.5f, Glass.argb(0.25f * alpha, 255));
            over.diamond(cxm, cym, r, Glass.argb(0.95f * alpha, 255));
        }
    }

    private void box(Batch over, float x, float y, float z, float s, float width, int color) {
        float[][] c = new float[8][2];
        boolean[] ok = new boolean[8];
        for (int i = 0; i < 8; i++) {
            ok[i] = projectPoint(x + ((i & 1) != 0 ? s : 0), y + ((i & 2) != 0 ? s : 0), z + ((i & 4) != 0 ? s : 0), c[i]);
        }
        int[][] edges = {{0, 1}, {2, 3}, {4, 5}, {6, 7}, {0, 2}, {1, 3}, {4, 6}, {5, 7}, {0, 4}, {1, 5}, {2, 6}, {3, 7}};
        for (int[] e : edges) {
            if (ok[e[0]] && ok[e[1]]) over.line(c[e[0]][0], c[e[0]][1], c[e[1]][0], c[e[1]][1], width, color);
        }
    }

    // ================================================================== projection

    private void setupCamera() {
        double yr = Math.toRadians(yaw), pr = Math.toRadians(pitch);
        camX = cx + (float) (dist * Math.cos(pr) * Math.sin(yr));
        camY = cy + (float) (dist * Math.sin(pr));
        camZ = cz + (float) (dist * Math.cos(pr) * Math.cos(yr));
        fX = cx - camX; fY = cy - camY; fZ = cz - camZ;
        float fl = (float) Math.sqrt(fX * fX + fY * fY + fZ * fZ);
        fX /= fl; fY /= fl; fZ /= fl;
        // right = forward x up(0,1,0)
        rX = -fZ; rY = 0; rZ = fX;
        float rl = (float) Math.sqrt(rX * rX + rZ * rZ);
        if (rl < 1e-4f) { rX = 1; rZ = 0; rl = 1; }
        rX /= rl; rZ /= rl;
        // up = right x forward
        uX = rY * fZ - rZ * fY;
        uY = rZ * fX - rX * fZ;
        uZ = rX * fY - rY * fX;
        focal = (vh / 2f) / (float) Math.tan(FOV / 2);
    }

    private boolean projectPoint(float x, float y, float z, float[] out) {
        float dx = x - camX, dy = y - camY, dz = z - camZ;
        float zv = dx * fX + dy * fY + dz * fZ;
        if (zv < 0.05f) return false;
        out[0] = vx + vw / 2f + (dx * rX + dy * rY + dz * rZ) / zv * focal;
        out[1] = vy + vh / 2f - (dx * uX + dy * uY + dz * uZ) / zv * focal;
        return true;
    }

    private void project() {
        if (sx.length < quads * 4) {
            sx = new float[quads * 4];
            sy = new float[quads * 4];
        }
        if (order.length < quads) order = new long[quads];
        visible = 0;
        float halfW = vw / 2f, halfH = vh / 2f;
        for (int q = 0; q < quads; q++) {
            int o = q * 12;
            // back-face test with the quad's own normal
            float ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2];
            float bx2 = pos[o + 6] - pos[o], by2 = pos[o + 7] - pos[o + 1], bz2 = pos[o + 8] - pos[o + 2];
            float nx = ay * bz2 - az * by2, ny = az * bx2 - ax * bz2, nz = ax * by2 - ay * bx2;
            float tx = camX - pos[o], ty = camY - pos[o + 1], tz = camZ - pos[o + 2];
            if (nx * tx + ny * ty + nz * tz <= 0) continue;
            float depth = 0;
            boolean ok = true;
            float minX = Float.MAX_VALUE, maxX = -Float.MAX_VALUE, minY = Float.MAX_VALUE, maxY = -Float.MAX_VALUE;
            for (int v = 0; v < 4; v++) {
                float dx = pos[o + v * 3] - camX, dy = pos[o + v * 3 + 1] - camY, dz = pos[o + v * 3 + 2] - camZ;
                float zv = dx * fX + dy * fY + dz * fZ;
                if (zv < 0.05f) { ok = false; break; }
                float px = vx + halfW + (dx * rX + dy * rY + dz * rZ) / zv * focal;
                float py = vy + halfH - (dx * uX + dy * uY + dz * uZ) / zv * focal;
                sx[q * 4 + v] = px;
                sy[q * 4 + v] = py;
                minX = Math.min(minX, px); maxX = Math.max(maxX, px);
                minY = Math.min(minY, py); maxY = Math.max(maxY, py);
                depth += zv;
            }
            if (!ok || maxX < vx || minX > vx + vw || maxY < vy || minY > vy + vh) continue;
            // far first: sort by (big - depth)
            int dk = Float.floatToIntBits(10000f - Math.min(9999f, depth / 4f));
            order[visible++] = ((long) dk << 32) | q;
        }
        Arrays.sort(order, 0, visible);
        // order now = nearest last? (smaller key = farther since key = 10000 - depth). Keep only the index part.
        for (int i = 0; i < visible; i++) order[i] = order[i] & 0xFFFFFFFFL;
    }

    /** Front-most visible quad under the point, or -1. */
    private int pick(float px, float py) {
        for (int i = visible - 1; i >= 0; i--) {
            int q = (int) order[i];
            if (inQuad(px, py, q * 4)) return q;
        }
        return -1;
    }

    private boolean inQuad(float px, float py, int o) {
        boolean pos = false, neg = false;
        for (int i = 0; i < 4; i++) {
            float ax = sx[o + i], ay = sy[o + i];
            float bx2 = sx[o + (i + 1) % 4], by2 = sy[o + (i + 1) % 4];
            float cr = (bx2 - ax) * (py - ay) - (by2 - ay) * (px - ax);
            if (cr > 0) pos = true;
            if (cr < 0) neg = true;
            if (pos && neg) return false;
        }
        return true;
    }

    // ================================================================== GUI element with many quads

    /** A batch of quads in GUI coordinates (one GUI element). */
    private static final class Batch implements GuiElementRenderState {
        private final RenderPipeline pipeline;
        private final TextureSetup texture;
        private final Matrix3x2f pose;
        private final ScreenRectangle area;
        private final boolean textured;
        float[] xy;
        float[] tuv;
        int[] c;
        int count;

        Batch(RenderPipeline pipeline, TextureSetup texture, Matrix3x2f pose, ScreenRectangle area, int capacity, boolean textured) {
            this.pipeline = pipeline;
            this.texture = texture;
            this.pose = pose;
            this.area = area;
            this.textured = textured;
            int cap = Math.max(4, capacity);
            xy = new float[cap * 8];
            tuv = textured ? new float[cap * 8] : null;
            c = new int[cap];
        }

        private void grow() {
            int cap = c.length * 2;
            xy = Arrays.copyOf(xy, cap * 8);
            if (tuv != null) tuv = Arrays.copyOf(tuv, cap * 8);
            c = Arrays.copyOf(c, cap);
        }

        void quad(float[] sx, float[] sy, int so, float[] uv, int uo, int color) {
            if (count == c.length) grow();
            int o = count * 8;
            for (int v = 0; v < 4; v++) {
                xy[o + v * 2] = sx[so + v];
                xy[o + v * 2 + 1] = sy[so + v];
                tuv[o + v * 2] = uv[uo + v * 2];
                tuv[o + v * 2 + 1] = uv[uo + v * 2 + 1];
            }
            c[count++] = color;
        }

        void poly(float[] sx, float[] sy, int so, int color) {
            quad2d(new float[]{sx[so], sy[so]}, new float[]{sx[so + 1], sy[so + 1]},
                    new float[]{sx[so + 2], sy[so + 2]}, new float[]{sx[so + 3], sy[so + 3]}, color);
        }

        void quad2d(float[] a, float[] b, float[] d, float[] e, int color) {
            if (count == c.length) grow();
            int o = count * 8;
            xy[o] = a[0]; xy[o + 1] = a[1];
            xy[o + 2] = b[0]; xy[o + 3] = b[1];
            xy[o + 4] = d[0]; xy[o + 5] = d[1];
            xy[o + 6] = e[0]; xy[o + 7] = e[1];
            c[count++] = color;
        }

        void line(float x1, float y1, float x2, float y2, float width, int color) {
            taper(x1, y1, x2, y2, width, width, color, color);
        }

        /** A line that can get thinner and fade towards its end. */
        void taper(float x1, float y1, float x2, float y2, float w1, float w2, int c1, int c2) {
            float dx = x2 - x1, dy = y2 - y1;
            float len = (float) Math.sqrt(dx * dx + dy * dy);
            if (len < 1e-3f) return;
            float nx = -dy / len, ny = dx / len;
            if (count == c.length) grow();
            int o = count * 8;
            xy[o] = x1 + nx * w1 / 2; xy[o + 1] = y1 + ny * w1 / 2;
            xy[o + 2] = x1 - nx * w1 / 2; xy[o + 3] = y1 - ny * w1 / 2;
            xy[o + 4] = x2 - nx * w2 / 2; xy[o + 5] = y2 - ny * w2 / 2;
            xy[o + 6] = x2 + nx * w2 / 2; xy[o + 7] = y2 + ny * w2 / 2;
            // per-vertex colours are packed as: start colour for v0/v1, end colour for v2/v3
            c[count++] = c1;
            if (c1 != c2) {
                // encode the second colour in a follow-up "virtual" slot
                if (count == c.length) grow();
                c[count] = c2;
                xy[count * 8] = Float.NaN; // marker: previous quad uses this colour for its end
                count++;
            }
        }

        void diamond(float cx, float cy, float r, int color) {
            quad2d(new float[]{cx, cy - r}, new float[]{cx - r, cy}, new float[]{cx, cy + r}, new float[]{cx + r, cy}, color);
        }

        @Override
        public void buildVertices(VertexConsumer vc) {
            for (int i = 0; i < count; i++) {
                int o = i * 8;
                if (Float.isNaN(xy[o])) continue; // colour slot, not a quad
                int c0 = c[i];
                int c1 = c0;
                if (i + 1 < count && Float.isNaN(xy[(i + 1) * 8])) c1 = c[i + 1];
                // GUI pipelines drop quads facing the other way: always emit them in one winding
                float area = 0;
                for (int v = 0; v < 4; v++) {
                    int n = (v + 1) % 4;
                    area += xy[o + v * 2] * xy[o + n * 2 + 1] - xy[o + n * 2] * xy[o + v * 2 + 1];
                }
                boolean flip = area > 0;
                for (int k = 0; k < 4; k++) {
                    int v = flip ? 3 - k : k;
                    int color = v < 2 ? c0 : c1;
                    VertexConsumer vtx = vc.addVertexWith2DPose(pose, xy[o + v * 2], xy[o + v * 2 + 1]);
                    if (textured) vtx.setUv(tuv[o + v * 2], tuv[o + v * 2 + 1]);
                    vtx.setColor(color);
                }
            }
        }

        @Override
        public RenderPipeline pipeline() {
            return pipeline;
        }

        @Override
        public TextureSetup textureSetup() {
            return texture;
        }

        @Override
        public ScreenRectangle scissorArea() {
            return area;
        }

        @Override
        public ScreenRectangle bounds() {
            return area;
        }
    }
}
