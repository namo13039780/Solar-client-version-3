package com.nparticle.fx;

import com.nparticle.NConfig;
import com.nparticle.NParticle;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.player.Player;

import java.util.HashSet;
import java.util.Set;

/** Trails behind thrown ender pearls, eyes of ender and arrows, and a flash when an arrow is shot. */
public final class TrailFx {
    private static final Set<Integer> SEEN_ARROWS = new HashSet<>();

    public static void tick(Minecraft mc) {
        NConfig c = NParticle.config;
        Set<Integer> arrowsNow = new HashSet<>();
        long time = mc.level.getGameTime();
        for (Entity e : mc.level.entitiesForRendering()) {
            EntityType<?> t = e.getType();
            if (e.distanceToSqr(mc.player) > 64 * 64) continue;
            if (t == EntityType.ENDER_PEARL) {
                if (c.pearlTrail) pearl(e, time);
            } else if (t == EntityType.EYE_OF_ENDER) {
                if (c.eyeTrail) eye(e, time);
            } else if (t == EntityType.ARROW || t == EntityType.SPECTRAL_ARROW) {
                arrowsNow.add(e.getId());
                boolean isNew = !SEEN_ARROWS.contains(e.getId());
                if (isNew && c.bowFlash && e.tickCount < 4) shotFlash(mc, e);
                if (c.arrowTrail) arrow(e, t == EntityType.SPECTRAL_ARROW);
            }
        }
        SEEN_ARROWS.clear();
        SEEN_ARROWS.addAll(arrowsNow);
    }

    /** Points between where the entity was last tick and where it is now. */
    private static void along(Entity e, int steps, Point f) {
        for (int i = 0; i < steps; i++) {
            double k = (i + 0.5) / steps;
            f.at(e.xo + (e.getX() - e.xo) * k, e.yo + (e.getY() - e.yo) * k + e.getBbHeight() * 0.5, e.zo + (e.getZ() - e.zo) * k, i);
        }
    }

    @FunctionalInterface
    private interface Point {
        void at(double x, double y, double z, int i);
    }

    private static double moved(Entity e) {
        double dx = e.getX() - e.xo, dy = e.getY() - e.yo, dz = e.getZ() - e.zo;
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    /** White glowing dots behind the pearl, and purple pixel puffs left hanging in the air. */
    private static void pearl(Entity e, long time) {
        int steps = Math.min(6, 2 + (int) (moved(e) * 2));
        along(e, steps, (x, y, z, i) -> Sprites.add("glow", x, y, z, 9).size(0.32f, 0.08f).color(0xFFFFFF).alpha(1f, 0.3f));
        if (time % 3 == 0) {
            Sprites.add("pixel_cloud_" + (time % 2), e.getX() + Fx.rand(0.4), e.getY() - 0.4 + Fx.rand(0.3), e.getZ() + Fx.rand(0.4), 40)
                    .size(0.35f, 0.6f).color(0x6A2CC8).alpha(1f, 0f).vel(0, -0.01, 0);
        }
    }

    private static void eye(Entity e, long time) {
        double x = e.getX(), y = e.getY() + 0.25, z = e.getZ();
        for (int k = 0; k < 2; k++) {
            double a = time * 0.6 + k * Math.PI;
            Sprites.add("glow", x + Math.cos(a) * 0.35, y, z + Math.sin(a) * 0.35, 14).size(0.3f, 0.05f)
                    .color(k == 0 ? 0x40FFB0 : 0xD0FFF0).alpha(1f, 0.2f);
        }
        if (time % 3 == 0) {
            Sprites.add("pixel_cloud_" + (time % 2), x + Fx.rand(0.3), y - 0.3, z + Fx.rand(0.3), 30)
                    .size(0.3f, 0.5f).color(0x1F8A6A).alpha(1f, 0f);
        }
    }

    private static void arrow(Entity e, boolean spectral) {
        double m = moved(e);
        if (m < 0.15) return; // stuck in the ground or a wall
        int col = spectral ? 0xFFE060 : 0xFFFFFF;
        int steps = Math.min(5, 1 + (int) (m * 1.5));
        along(e, steps, (x, y, z, i) -> Sprites.add("glow", x, y - 0.25, z, 7).size(0.25f, 0.05f).color(col).alpha(0.9f, 0.1f));
    }

    private static void shotFlash(Minecraft mc, Entity arrow) {
        Player shooter = null;
        double best = 9;
        for (Player p : mc.level.players()) {
            double d = p.distanceToSqr(arrow);
            if (d < best) {
                best = d;
                shooter = p;
            }
        }
        if (shooter == null) return;
        double x = arrow.getX(), y = arrow.getY(), z = arrow.getZ();
        // a small ring facing the way the arrow flies, plus sparks
        double vx = arrow.getX() - arrow.xo, vy = arrow.getY() - arrow.yo, vz = arrow.getZ() - arrow.zo;
        double len = Math.sqrt(vx * vx + vy * vy + vz * vz);
        if (len < 1e-4) {
            net.minecraft.world.phys.Vec3 look = shooter.getLookAngle();
            vx = look.x; vy = look.y; vz = look.z; len = 1;
        }
        vx /= len; vy /= len; vz /= len;
        // two vectors at right angles to the direction of flight
        double ux, uy, uz;
        if (Math.abs(vy) < 0.9) { ux = -vz; uy = 0; uz = vx; } else { ux = 1; uy = 0; uz = 0; }
        double ul = Math.sqrt(ux * ux + uy * uy + uz * uz);
        ux /= ul; uy /= ul; uz /= ul;
        double wx = vy * uz - vz * uy, wy = vz * ux - vx * uz, wz = vx * uy - vy * ux;
        Sprites.add("ring", x, y, z, 7).size(0.4f, 1.4f).color(0xFFFFFF).alpha(1f, 0f);
        Sprites.add("glow", x, y, z, 4).size(0.8f, 1.2f).color(0xE8F4FF).alpha(0.9f, 0f);
        for (int i = 0; i < Fx.n(6); i++) {
            Sprites.add("square", x, y, z, 10).size(0.07f, 0.02f).color(0xFFFFFF)
                    .vel(vx * 0.2 + Fx.rand(0.1), vy * 0.2 + Fx.rand(0.1), vz * 0.2 + Fx.rand(0.1)).drag(0.9);
        }
    }

    public static void clear() {
        SEEN_ARROWS.clear();
    }

    private TrailFx() { }
}
