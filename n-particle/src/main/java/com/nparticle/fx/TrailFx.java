package com.nparticle.fx;

import com.nparticle.NConfig;
import com.nparticle.NParticle;
import net.minecraft.client.Minecraft;
import net.minecraft.core.particles.ParticleTypes;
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

    private static void pearl(Entity e, long time) {
        int steps = Math.min(8, Fx.n(2 + (int) (moved(e) * 3)));
        along(e, steps, (x, y, z, i) -> {
            Fx.p(Fx.dust(i % 2 == 0 ? 0x9B30FF : 0x30E0C0, 1.3f), x + Fx.rand(0.05), y + Fx.rand(0.05), z + Fx.rand(0.05));
            if (Fx.RNG.nextInt(3) == 0) Fx.p(ParticleTypes.REVERSE_PORTAL, x, y, z, Fx.rand(0.03), Fx.rand(0.03), Fx.rand(0.03));
        });
        if (time % 3 == 0) Fx.p(ParticleTypes.END_ROD, e.getX(), e.getY() + 0.1, e.getZ(), Fx.rand(0.02), Fx.rand(0.02), Fx.rand(0.02));
    }

    private static void eye(Entity e, long time) {
        double x = e.getX(), y = e.getY() + 0.25, z = e.getZ();
        // two sparks circling the eye, leaving a glowing green-cyan helix
        for (int k = 0; k < 2; k++) {
            double a = time * 0.6 + k * Math.PI;
            Fx.p(Fx.dust(k == 0 ? 0x40FFB0 : 0xB0FFF0, 1.1f), x + Math.cos(a) * 0.35, y, z + Math.sin(a) * 0.35);
        }
        Fx.p(ParticleTypes.END_ROD, x + Fx.rand(0.1), y, z + Fx.rand(0.1), 0, -0.02, 0);
        if (time % 2 == 0) Fx.p(ParticleTypes.GLOW, x + Fx.rand(0.2), y + Fx.rand(0.2), z + Fx.rand(0.2), 0, 0, 0);
    }

    private static void arrow(Entity e, boolean spectral) {
        double m = moved(e);
        if (m < 0.15) return; // stuck in the ground or a wall
        int col = spectral ? 0xFFE060 : 0xE8F8FF;
        int steps = Math.min(6, Fx.n(1 + (int) (m * 1.5)));
        along(e, steps, (x, y, z, i) -> Fx.p(Fx.dust(i % 3 == 0 ? 0x80D8FF : col, 0.7f), x, y - 0.25, z));
        if (Fx.RNG.nextInt(3) == 0) Fx.p(ParticleTypes.CRIT, e.getX(), e.getY(), e.getZ(), 0, 0, 0);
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
        int count = Fx.n(16);
        for (int i = 0; i < count; i++) {
            double a = Math.PI * 2 * i / count, ca = Math.cos(a) * 0.45, sa = Math.sin(a) * 0.45;
            Fx.p(Fx.dust(0xFFFFFF, 0.9f), x + ux * ca + wx * sa, y + uy * ca + wy * sa, z + uz * ca + wz * sa);
        }
        Fx.burst(ParticleTypes.ELECTRIC_SPARK, x, y, z, Fx.n(8), 0.25);
        Fx.p(ParticleTypes.END_ROD, x, y, z, vx * 0.1, vy * 0.1, vz * 0.1);
    }

    public static void clear() {
        SEEN_ARROWS.clear();
    }

    private TrailFx() { }
}
