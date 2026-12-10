package com.nparticle.fx;

import com.nparticle.NParticle;
import net.minecraft.client.Minecraft;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.LivingEntity;

import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

/**
 * Explosion styles for TNT, creepers and end crystals. The game does not tell the client "this TNT blew up",
 * so we watch those entities and play the effect where one of them vanishes.
 */
public final class ExplosionFx {
    private enum Kind { TNT, CREEPER, CRYSTAL }

    private record Watched(Entity entity, Kind kind) { }

    private static final Map<Integer, Watched> WATCHED = new HashMap<>();

    public static void tick(Minecraft mc) {
        if ("Vanilla".equals(NParticle.config.explosionStyle)) {
            WATCHED.clear();
            return;
        }
        for (Entity e : mc.level.entitiesForRendering()) {
            EntityType<?> t = e.getType();
            Kind k = t == EntityType.TNT ? Kind.TNT : t == EntityType.CREEPER ? Kind.CREEPER
                    : t == EntityType.END_CRYSTAL ? Kind.CRYSTAL : null;
            if (k != null && e.distanceToSqr(mc.player) < 64 * 64) WATCHED.putIfAbsent(e.getId(), new Watched(e, k));
        }
        Iterator<Watched> it = WATCHED.values().iterator();
        while (it.hasNext()) {
            Watched w = it.next();
            Entity e = w.entity();
            if (!e.isRemoved() && mc.level.getEntity(e.getId()) == e) continue;
            it.remove();
            if (e.distanceToSqr(mc.player) > 56 * 56) continue; // just went out of range
            if (w.kind() == Kind.CREEPER && (!(e instanceof LivingEntity le) || le.getHealth() <= 0)) continue; // killed, not exploded
            play(w.kind(), e.getX(), e.getY() + e.getBbHeight() * 0.5, e.getZ());
        }
    }

    static void demo(boolean crystal, double x, double y, double z) {
        play(crystal ? Kind.CRYSTAL : Kind.TNT, x, y, z);
    }

    private static void play(Kind kind, double x, double y, double z) {
        boolean crystal = kind == Kind.CRYSTAL;
        switch (NParticle.config.explosionStyle) {
            case "Classic" -> classic(x, y, z, crystal);
            case "Neon" -> neon(x, y, z, crystal);
            case "Pixel" -> pixel(x, y, z, crystal);
            default -> anime(x, y, z, crystal);
        }
    }

    /** Fire, smoke and lava, bigger than vanilla. */
    private static void classic(double x, double y, double z, boolean crystal) {
        Fx.burst(ParticleTypes.FLAME, x, y, z, Fx.n(60), 0.45);
        Fx.burst(ParticleTypes.LARGE_SMOKE, x, y, z, Fx.n(35), 0.25);
        Fx.burst(ParticleTypes.LAVA, x, y, z, Fx.n(12), 0.3);
        if (crystal) Fx.burst(ParticleTypes.SOUL_FIRE_FLAME, x, y, z, Fx.n(40), 0.4);
        Anim.play(8, age -> {
            Fx.ring(ParticleTypes.CLOUD, x, y - 0.5, z, 0.8 + age * 0.7, Fx.n(18), 0.08, 0);
            if (age < 4) Fx.burst(ParticleTypes.LARGE_SMOKE, x, y + age * 0.4, z, Fx.n(6), 0.1);
        });
    }

    /** Glowing magenta and cyan rings with sparks. */
    private static void neon(double x, double y, double z, boolean crystal) {
        int a = crystal ? 0xFF40C0 : 0xFF3CF0, b = crystal ? 0xFFFFFF : 0x3CE6FF;
        Fx.burst(ParticleTypes.END_ROD, x, y, z, Fx.n(40), 0.5);
        Fx.burst(ParticleTypes.ELECTRIC_SPARK, x, y, z, Fx.n(40), 0.8);
        Fx.burst(ParticleTypes.LARGE_SMOKE, x, y, z, Fx.n(12), 0.08);
        Anim.play(12, age -> {
            double r = 0.5 + age * 0.55;
            Fx.ring(Fx.dust(age % 2 == 0 ? a : b, 2f), x, y - 0.4, z, r, Fx.n(34), 0, 0);
            if (age < 8) {
                // a glowing ball that grows, then fades
                for (int i = 0; i < Fx.n(16); i++) {
                    double u = Fx.RNG.nextDouble() * 2 - 1, t = Fx.RNG.nextDouble() * Math.PI * 2, s = Math.sqrt(1 - u * u);
                    double rr = 0.4 + age * 0.3;
                    Fx.p(Fx.dust(Fx.mix(a, b, Fx.RNG.nextFloat()), 2.5f), x + Math.cos(t) * s * rr, y + u * rr, z + Math.sin(t) * s * rr);
                }
            }
        });
    }

    /** Big cartoon fireball, white flash and a wide shockwave ring. */
    private static void anime(double x, double y, double z, boolean crystal) {
        int core = crystal ? 0xFFD0FF : 0xFFF4A0, mid = crystal ? 0xFF60D0 : 0xFFA020, edge = crystal ? 0xA040FF : 0xF04010;
        Fx.burst(ParticleTypes.END_ROD, x, y, z, Fx.n(30), 0.6);
        Fx.burst(ParticleTypes.FIREWORK, x, y, z, Fx.n(30), 0.5);
        Anim.play(16, age -> {
            if (age < 9) {
                // the fireball: bright inside, orange then red outside
                double rr = 0.6 + age * 0.35;
                for (int i = 0; i < Fx.n(26); i++) {
                    double u = Fx.RNG.nextDouble() * 2 - 1, t = Fx.RNG.nextDouble() * Math.PI * 2, s = Math.sqrt(1 - u * u);
                    double k = Fx.RNG.nextDouble();
                    int col = k < 0.3 ? core : k < 0.7 ? mid : edge;
                    double d = rr * (0.3 + 0.7 * Math.sqrt(k));
                    Fx.p(Fx.dust(col, 4f), x + Math.cos(t) * s * d, y + Math.abs(u) * d * 0.9, z + Math.sin(t) * s * d);
                }
            } else {
                Fx.burst(ParticleTypes.LARGE_SMOKE, x, y + 1 + (age - 9) * 0.3, z, Fx.n(5), 0.06);
            }
            // wide flat shockwave
            double r = 1 + age * 0.6;
            Fx.ring(Fx.dust(0xFFFFFF, 2.2f), x, y - 0.3, z, r, Fx.n(40), 0, 0);
            if (age % 3 == 0) Fx.ring(ParticleTypes.CLOUD, x, y - 0.4, z, r * 0.8, Fx.n(14), 0.05, 0.01);
        });
    }

    /** Blocky white and grey clouds shaped like a pixel-art mushroom cloud. */
    private static void pixel(double x, double y, double z, boolean crystal) {
        int light = 0xF2F2F2, dark = crystal ? 0xC8A0D8 : 0xB4B4B4;
        Anim.play(14, age -> {
            double top = Math.min(age, 8) * 0.45;
            // stem
            for (int i = 0; i < Fx.n(6); i++) {
                Fx.p(Fx.dust(dark, 4f), x + Fx.rand(0.5), y + Fx.RNG.nextDouble() * top, z + Fx.rand(0.5));
            }
            // cap, made of blocky puffs on a grid
            double capR = 0.8 + Math.min(age, 10) * 0.22;
            for (int i = 0; i < Fx.n(22); i++) {
                double gx = Math.round(Fx.rand(capR) * 2) / 2.0, gz = Math.round(Fx.rand(capR) * 2) / 2.0;
                if (gx * gx + gz * gz > capR * capR) continue;
                double gy = Math.round(Fx.RNG.nextDouble() * capR) / 2.0;
                Fx.p(Fx.dust(Fx.RNG.nextInt(3) == 0 ? dark : light, 4f), x + gx, y + top + gy, z + gz);
            }
            if (age < 4) Fx.ring(Fx.dust(light, 3f), x, y - 0.3, z, 0.8 + age * 0.8, Fx.n(16), 0, 0);
        });
    }

    public static void clear() {
        WATCHED.clear();
    }

    private ExplosionFx() { }
}
