package com.nparticle.fx;

import com.nparticle.NParticle;
import net.minecraft.client.Minecraft;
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

    /** Wide flat ring of light that races outward along the ground. */
    private static void shockwave(double x, double y, double z, int color, float maxSize, int life) {
        Sprites.add("shock", x, y, z, life).flat().size(1.5f, maxSize).color(color).alpha(1f, 0f);
        Sprites.add("ring", x, y + 0.05, z, life).flat().size(1f, maxSize * 0.8f).color(0xFFFFFF).alpha(0.9f, 0f);
    }

    private static void flash(double x, double y, double z, int color, float size) {
        Sprites.add("glow", x, y, z, 5).size(size, size * 1.4f).color(color).alpha(1f, 0f);
    }

    /** Soft fireballs, dark smoke rising out of the middle, and a warm shockwave. */
    private static void classic(double x, double y, double z, boolean crystal) {
        flash(x, y, z, 0xFFF4D0, 9);
        int tint = crystal ? 0xFFB0F0 : 0xFFFFFF;
        for (int i = 0; i < Fx.n(9); i++) {
            double ox = Fx.rand(1.6), oy = Fx.RNG.nextDouble() * 1.4, oz = Fx.rand(1.6);
            Sprites.add("fire_soft_" + (i % 2), x + ox, y + oy, z + oz, 16 + Fx.RNG.nextInt(8))
                    .size(2.5f, 5.5f + Fx.RNG.nextFloat() * 2).color(tint).alpha(1f, 0f).vel(ox * 0.02, 0.02, oz * 0.02)
                    .spin(Fx.RNG.nextFloat() * 6, (float) Fx.rand(0.03));
        }
        for (int i = 0; i < Fx.n(7); i++) {
            Sprites.add("cloud_" + (i % 2), x + Fx.rand(0.8), y + 0.5 + Fx.RNG.nextDouble(), z + Fx.rand(0.8), 30 + Fx.RNG.nextInt(15))
                    .size(1.5f, 3.2f).color(0x4A4648).alpha(0.9f, 0f).vel(Fx.rand(0.03), 0.06, Fx.rand(0.03)).drag(0.95)
                    .spin(Fx.RNG.nextFloat() * 6, (float) Fx.rand(0.02));
        }
        shockwave(x, y - 0.4, z, crystal ? 0xFFB0F0 : 0xFFE6A0, 16, 14);
    }

    /** Glowing purple and white clouds with grey smoke and a white flash (the end crystal look). */
    private static void neon(double x, double y, double z, boolean crystal) {
        flash(x, y, z, 0xFFFFFF, 10);
        int[] cols = {0xC040FF, 0xE070FF, 0xFFFFFF, 0x9040FF};
        for (int i = 0; i < Fx.n(12); i++) {
            double ox = Fx.rand(2), oy = Fx.RNG.nextDouble() * 2, oz = Fx.rand(2);
            Sprites.add("cloud_" + (i % 2), x + ox, y + oy, z + oz, 18 + Fx.RNG.nextInt(10))
                    .size(3f, 6f + Fx.RNG.nextFloat() * 2).color(cols[i % cols.length]).alpha(1f, 0f)
                    .vel(ox * 0.025, 0.015, oz * 0.025).spin(Fx.RNG.nextFloat() * 6, (float) Fx.rand(0.03));
        }
        for (int i = 0; i < Fx.n(6); i++) {
            Sprites.add("cloud_" + (i % 2), x + Fx.rand(0.7), y + 0.6 + Fx.RNG.nextDouble(), z + Fx.rand(0.7), 26)
                    .size(1.8f, 3.4f).color(0x6A6670).alpha(0.95f, 0f).vel(0, 0.05, 0).drag(0.96);
        }
        for (int i = 0; i < Fx.n(14); i++) {
            Sprites.add("star", x, y + 0.5, z, 10 + Fx.RNG.nextInt(8)).size(0.6f, 0.1f).color(0xF0C0FF)
                    .vel(Fx.rand(0.6), Fx.rand(0.5) + 0.2, Fx.rand(0.6)).drag(0.85);
        }
        shockwave(x, y - 0.4, z, 0xE8B0FF, 16, 14);
    }

    /** Comic-book fireballs with black ink edges, cartoon smoke, and a bright yellow shockwave. */
    private static void anime(double x, double y, double z, boolean crystal) {
        flash(x, y + 0.5, z, 0xFFFBE0, 8);
        int tint = crystal ? 0xFFC0F8 : 0xFFFFFF;
        double[][] spots = {{-1.3, 1.2, 0}, {1.4, 1.5, 0.3}, {0, 2.2, -0.4}, {0.2, 0.9, 0.9}, {-0.4, 2.6, 0.5}};
        for (int i = 0; i < spots.length; i++) {
            double[] o = spots[i];
            Sprites.add("fire_toon_" + (i % 3), x + o[0], y + o[1] - 0.6, z + o[2], 14 + i * 2)
                    .size(1.2f, 3.6f + (i % 2)).color(tint).alpha(1.4f, 0f).vel(o[0] * 0.03, 0.03, o[2] * 0.03)
                    .spin(Fx.RNG.nextFloat() * 6, (float) Fx.rand(0.02));
        }
        for (int i = 0; i < Fx.n(4); i++) {
            Sprites.add("smoke_toon_" + (i % 2), x + Fx.rand(0.8), y + 2.5 + Fx.RNG.nextDouble(), z + Fx.rand(0.8), 34)
                    .size(1.2f, 2.8f).alpha(1.2f, 0f).fadeIn(0.25f).vel(Fx.rand(0.02), 0.045, Fx.rand(0.02)).drag(0.97);
        }
        shockwave(x, y - 0.3, z, crystal ? 0xFFD0FF : 0xFFE070, 20, 12);
    }

    /** Pixel-art mushroom cloud made of blocky white puffs. */
    private static void pixel(double x, double y, double z, boolean crystal) {
        int dark = crystal ? 0xD8B8E8 : 0xC8C8C8;
        for (int i = 0; i < Fx.n(6); i++) {
            Sprites.add("pixel_cloud_" + (i % 2), x + Fx.rand(0.3), y + i * 0.45, z + Fx.rand(0.3), 40)
                    .size(1.2f, 1.6f).color(i % 2 == 0 ? 0xFFFFFF : dark).alpha(1.3f, 0f).vel(0, 0.04, 0).drag(0.95);
        }
        for (int i = 0; i < Fx.n(10); i++) {
            double a = Fx.RNG.nextDouble() * Math.PI * 2, r = 0.6 + Fx.RNG.nextDouble() * 1.2;
            Sprites.add("pixel_cloud_" + (i % 2), x + Math.cos(a) * r, y + 2.6 + Fx.rand(0.4), z + Math.sin(a) * r, 44)
                    .size(1.4f, 2.4f).color(i % 3 == 0 ? dark : 0xFFFFFF).alpha(1.3f, 0f)
                    .vel(Math.cos(a) * 0.03, 0.035, Math.sin(a) * 0.03).drag(0.95);
        }
        for (int i = 0; i < Fx.n(8); i++) {
            double a = Math.PI * 2 * i / 8;
            Sprites.add("pixel_cloud_" + (i % 2), x, y - 0.3, z, 24).size(1f, 1.4f).color(0xFFFFFF).alpha(1f, 0f)
                    .vel(Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25).drag(0.88);
        }
    }

    public static void clear() {
        WATCHED.clear();
    }

    private ExplosionFx() { }
}
