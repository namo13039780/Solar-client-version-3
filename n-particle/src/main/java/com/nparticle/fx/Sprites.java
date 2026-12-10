package com.nparticle.fx;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import com.nparticle.NParticle;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.phys.Vec3;
import org.joml.Matrix4f;
import org.joml.Quaternionf;
import org.joml.Vector3f;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * N Particle's own effect sprites: textured, glowing quads that either face the camera (fireballs, sparks, clouds)
 * or lie flat (rings, shockwaves). They move, grow and fade over their life.
 */
public final class Sprites {
    public enum Mode { FACING, FLAT }

    public static final class Sprite {
        final Identifier tex;
        double x, y, z, px, py, pz;
        double vx, vy, vz;
        double drag = 1, gravity = 0;
        float size0, size1, alpha0 = 1, alpha1 = 0, fadeIn = 0;
        float rot, rotSpeed;
        int color = 0xFFFFFF, life, age;
        Mode mode = Mode.FACING;
        Entity follow;
        double fx, fy, fz;

        Sprite(Identifier tex, double x, double y, double z, int life) {
            this.tex = tex;
            this.x = px = x;
            this.y = py = y;
            this.z = pz = z;
            this.life = Math.max(1, life);
        }

        public Sprite vel(double vx, double vy, double vz) { this.vx = vx; this.vy = vy; this.vz = vz; return this; }
        public Sprite size(float from, float to) { size0 = from; size1 = to; return this; }
        public Sprite size(float s) { return size(s, s); }
        public Sprite color(int rgb) { color = rgb & 0xFFFFFF; return this; }
        public Sprite alpha(float from, float to) { alpha0 = from; alpha1 = to; return this; }
        public Sprite fadeIn(float part) { fadeIn = part; return this; }
        public Sprite drag(double d) { drag = d; return this; }
        public Sprite gravity(double g) { gravity = g; return this; }
        public Sprite spin(float start, float perTick) { rot = start; rotSpeed = perTick; return this; }
        public Sprite flat() { mode = Mode.FLAT; return this; }
        /** Keep the sprite at the same place relative to an entity (e.g. rings around a player). */
        public Sprite follow(Entity e) {
            follow = e;
            fx = x - e.getX(); fy = y - e.getY(); fz = z - e.getZ();
            return this;
        }
    }

    private static final List<Sprite> ALL = new ArrayList<>();
    private static final int MAX = 4000;
    private static final Map<String, Identifier> TEX = new HashMap<>();
    private static long lastTickNanos = System.nanoTime();

    public static Identifier tex(String name) {
        return TEX.computeIfAbsent(name, n -> Identifier.fromNamespaceAndPath(NParticle.MOD_ID, "textures/fx/" + n + ".png"));
    }

    public static Sprite add(String texture, double x, double y, double z, int life) {
        Sprite s = new Sprite(tex(texture), x, y, z, life);
        if (ALL.size() >= MAX) ALL.remove(0);
        ALL.add(s);
        return s;
    }

    public static void tick() {
        lastTickNanos = System.nanoTime();
        for (int i = ALL.size() - 1; i >= 0; i--) {
            Sprite s = ALL.get(i);
            s.px = s.x; s.py = s.y; s.pz = s.z;
            if (++s.age >= s.life || (s.follow != null && s.follow.isRemoved())) {
                ALL.remove(i);
                continue;
            }
            if (s.follow != null) {
                s.fx += s.vx; s.fy += s.vy; s.fz += s.vz;
                s.x = s.follow.getX() + s.fx; s.y = s.follow.getY() + s.fy; s.z = s.follow.getZ() + s.fz;
            } else {
                s.x += s.vx; s.y += s.vy; s.z += s.vz;
            }
            s.vy -= s.gravity;
            s.vx *= s.drag; s.vy *= s.drag; s.vz *= s.drag;
            s.rot += s.rotSpeed;
        }
    }

    public static void clear() {
        ALL.clear();
    }

    /** Which render type to draw with; picked from screenshots. 0 = emissive entity, others are tried by the test. */
    public static int renderMode = 0;
    private static final Map<String, java.lang.reflect.Method> RT = new HashMap<>();

    private static net.minecraft.client.renderer.rendertype.RenderType renderType(Identifier tex, boolean flat) {
        String name = switch (renderMode) {
            case 1 -> "entityTranslucent";
            case 2 -> "eyes";
            case 3 -> "text";
            case 4 -> "textIntensity";
            default -> null;
        };
        if (name != null) {
            try {
                java.lang.reflect.Method m = RT.computeIfAbsent(name, n -> {
                    try {
                        return RenderTypes.class.getMethod(n, Identifier.class);
                    } catch (NoSuchMethodException e) {
                        NParticle.LOGGER.warn("No render type {}", n);
                        return null;
                    }
                });
                if (m != null) return (net.minecraft.client.renderer.rendertype.RenderType) m.invoke(null, tex);
            } catch (ReflectiveOperationException e) {
                NParticle.LOGGER.warn("Render type {} failed", name, e);
            }
        }
        return RenderTypes.entityTranslucentEmissive(tex, false);
    }

    private static final int FULL_BRIGHT = 0xF000F0;
    private static final int NO_OVERLAY = 10 << 16;

    public static void render(MultiBufferSource.BufferSource buffers, PoseStack pose, Vec3 cam, Quaternionf camRot) {
        if (ALL.isEmpty()) return;
        float pt = Math.min(1f, (System.nanoTime() - lastTickNanos) / 50_000_000f);
        Matrix4f m = pose.last().pose();
        // draw far ones first so near ones cover them
        List<Sprite> list = new ArrayList<>(ALL);
        list.sort(Comparator.comparingDouble((Sprite s) -> -(sq(s.x - cam.x) + sq(s.y - cam.y) + sq(s.z - cam.z))));
        Identifier current = null;
        VertexConsumer vc = null;
        Vector3f a = new Vector3f(), b = new Vector3f(), c = new Vector3f(), d = new Vector3f();
        for (Sprite s : list) {
            float t = Math.min(1f, (s.age + pt) / s.life);
            float alpha = s.alpha0 + (s.alpha1 - s.alpha0) * t;
            if (s.fadeIn > 0 && t < s.fadeIn) alpha *= t / s.fadeIn;
            if (alpha <= 0.01f) continue;
            float size = s.size0 + (s.size1 - s.size0) * easeOut(t);
            float x = (float) (s.px + (s.x - s.px) * pt - cam.x);
            float y = (float) (s.py + (s.y - s.py) * pt - cam.y);
            float z = (float) (s.pz + (s.z - s.pz) * pt - cam.z);
            float rot = s.rot + s.rotSpeed * pt;
            float h = size * 0.5f, cos = (float) Math.cos(rot) * h, sin = (float) Math.sin(rot) * h;
            if (s.mode == Mode.FLAT) {
                a.set(-cos + sin, 0, -sin - cos);
                b.set(-cos - sin, 0, -sin + cos);
                c.set(cos - sin, 0, sin + cos);
                d.set(cos + sin, 0, sin - cos);
            } else {
                a.set(-cos + sin, -sin - cos, 0).rotate(camRot);
                b.set(-cos - sin, -sin + cos, 0).rotate(camRot);
                c.set(cos - sin, sin + cos, 0).rotate(camRot);
                d.set(cos + sin, sin - cos, 0).rotate(camRot);
            }
            if (!s.tex.equals(current)) {
                current = s.tex;
                vc = buffers.getBuffer(renderType(current, s.mode == Mode.FLAT));
            }
            int argb = ((int) (Math.min(1f, alpha) * 255) << 24) | s.color;
            quad(vc, m, x, y, z, a, b, c, d, argb, s.mode == Mode.FLAT);
        }
    }

    private static void quad(VertexConsumer vc, Matrix4f m, float x, float y, float z, Vector3f a, Vector3f b, Vector3f c, Vector3f d,
                             int argb, boolean bothSides) {
        vertex(vc, m, x + a.x, y + a.y, z + a.z, argb, 0, 1);
        vertex(vc, m, x + b.x, y + b.y, z + b.z, argb, 0, 0);
        vertex(vc, m, x + c.x, y + c.y, z + c.z, argb, 1, 0);
        vertex(vc, m, x + d.x, y + d.y, z + d.z, argb, 1, 1);
        if (bothSides) {
            vertex(vc, m, x + d.x, y + d.y, z + d.z, argb, 1, 1);
            vertex(vc, m, x + c.x, y + c.y, z + c.z, argb, 1, 0);
            vertex(vc, m, x + b.x, y + b.y, z + b.z, argb, 0, 0);
            vertex(vc, m, x + a.x, y + a.y, z + a.z, argb, 0, 1);
        }
    }

    private static final Vector3f TMP = new Vector3f();

    private static void vertex(VertexConsumer vc, Matrix4f m, float x, float y, float z, int argb, float u, float v) {
        m.transformPosition(x, y, z, TMP);
        vc.addVertex(TMP.x, TMP.y, TMP.z, argb, u, v, NO_OVERLAY, FULL_BRIGHT, 0f, 1f, 0f);
    }

    private static float easeOut(float t) {
        return 1 - (1 - t) * (1 - t);
    }

    private static double sq(double v) {
        return v * v;
    }

    /** Is the camera close enough for the effect to matter? */
    public static boolean near(double x, double y, double z, double range) {
        Minecraft mc = Minecraft.getInstance();
        return mc.player != null && mc.player.distanceToSqr(x, y, z) < range * range;
    }

    private Sprites() { }
}
