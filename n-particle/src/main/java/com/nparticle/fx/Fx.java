package com.nparticle.fx;

import com.nparticle.NParticle;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.client.resources.sounds.SoundInstance;
import net.minecraft.core.particles.DustParticleOptions;
import net.minecraft.core.particles.ParticleOptions;
import net.minecraft.resources.Identifier;
import net.minecraft.sounds.SoundSource;
import net.minecraft.util.RandomSource;

/** Small helpers for spawning particles and playing sounds on your side only. */
public final class Fx {
    public static final RandomSource RNG = RandomSource.create();

    public static ClientLevel level() {
        return Minecraft.getInstance().level;
    }

    public static void p(ParticleOptions o, double x, double y, double z, double dx, double dy, double dz) {
        ClientLevel l = level();
        if (l != null) l.addParticle(o, x, y, z, dx, dy, dz);
    }

    public static void p(ParticleOptions o, double x, double y, double z) {
        p(o, x, y, z, 0, 0, 0);
    }

    /** Colored glowing dust. Size is clamped to what the game accepts (0.01 - 4). */
    public static DustParticleOptions dust(int rgb, float size) {
        return new DustParticleOptions(rgb & 0xFFFFFF, Math.max(0.05f, Math.min(4f, size)));
    }

    /** How many particles to spawn for a base count, after the Low/Normal/High setting. */
    public static int n(int base) {
        return Math.max(1, Math.round(base * NParticle.config.amountScale()));
    }

    public static double rand(double spread) {
        return (RNG.nextDouble() * 2 - 1) * spread;
    }

    /** A flat ring of particles around (x, y, z). */
    public static void ring(ParticleOptions o, double x, double y, double z, double radius, int count, double outSpeed, double upSpeed) {
        double off = RNG.nextDouble() * Math.PI * 2;
        for (int i = 0; i < count; i++) {
            double a = off + Math.PI * 2 * i / count;
            double cx = Math.cos(a), cz = Math.sin(a);
            p(o, x + cx * radius, y, z + cz * radius, cx * outSpeed, upSpeed, cz * outSpeed);
        }
    }

    /** Particles flying out in every direction from a point. */
    public static void burst(ParticleOptions o, double x, double y, double z, int count, double speed) {
        for (int i = 0; i < count; i++) {
            double u = RNG.nextDouble() * 2 - 1, a = RNG.nextDouble() * Math.PI * 2, s = Math.sqrt(1 - u * u);
            double sp = speed * (0.4 + RNG.nextDouble() * 0.6);
            p(o, x, y, z, Math.cos(a) * s * sp, u * sp, Math.sin(a) * s * sp);
        }
    }

    /** Hue (0-1) to RGB, full saturation and brightness. */
    public static int hue(float h) {
        h = h - (float) Math.floor(h);
        float r = Math.abs(h * 6 - 3) - 1, g = 2 - Math.abs(h * 6 - 2), b = 2 - Math.abs(h * 6 - 4);
        return (clamp01(r) << 16) | (clamp01(g) << 8) | clamp01(b);
    }

    public static int mix(int a, int b, float t) {
        int r = (int) (((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t);
        int g = (int) (((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t);
        int bl = (int) ((a & 255) * (1 - t) + (b & 255) * t);
        return (r << 16) | (g << 8) | bl;
    }

    private static int clamp01(float v) {
        return Math.round(Math.max(0, Math.min(1, v)) * 255);
    }

    /** Plays one of this mod's sounds "in your head" (not from a place in the world). */
    public static void sound(String key, float volume, float pitch) {
        if (volume <= 0) return;
        Minecraft.getInstance().getSoundManager().play(new SimpleSoundInstance(
                Identifier.fromNamespaceAndPath(NParticle.MOD_ID, key), SoundSource.PLAYERS, volume, pitch,
                SoundInstance.createUnseededRandom(), false, 0, SoundInstance.Attenuation.NONE, 0, 0, 0, true));
    }

    /** Plays one of this mod's sounds at a place in the world. */
    public static void soundAt(String key, float volume, float pitch, double x, double y, double z) {
        if (volume <= 0) return;
        Minecraft.getInstance().getSoundManager().play(new SimpleSoundInstance(
                Identifier.fromNamespaceAndPath(NParticle.MOD_ID, key), SoundSource.PLAYERS, volume, pitch,
                SoundInstance.createUnseededRandom(), false, 0, SoundInstance.Attenuation.LINEAR, x, y, z, false));
    }

    private Fx() { }
}
