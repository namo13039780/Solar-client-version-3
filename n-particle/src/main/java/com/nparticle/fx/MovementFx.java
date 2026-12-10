package com.nparticle.fx;

import com.nparticle.NConfig;
import com.nparticle.NParticle;
import net.minecraft.client.Minecraft;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.alchemy.PotionContents;

import java.util.HashMap;
import java.util.Map;

/** Rings of light when someone drinks a potion, and a ring at your feet when you jump. */
public final class MovementFx {
    private static final class State {
        boolean onGround = true;
        double y;
        boolean drinking;
        int drinkTicks;
        int potionColor;
    }

    private static final Map<Integer, State> STATES = new HashMap<>();

    public static void tick(Minecraft mc) {
        NConfig c = NParticle.config;
        Map<Integer, State> keep = new HashMap<>();
        for (Player p : mc.level.players()) {
            if (p.distanceToSqr(mc.player) > 48 * 48) continue;
            State s = STATES.get(p.getId());
            boolean fresh = s == null;
            if (fresh) {
                s = new State();
                s.onGround = p.onGround();
                s.y = p.getY();
            }
            keep.put(p.getId(), s);

            // jump: was on the ground, now going up
            boolean ground = p.onGround();
            if (!fresh && s.onGround && !ground && p.getY() > s.y + 0.05 && !p.isPassenger() && !p.getAbilities().flying) {
                if (c.jumpEffect) jump(p);
                if (c.jumpSound && p == mc.player) Fx.sound("jump", 0.45f, 0.95f + Fx.RNG.nextFloat() * 0.1f);
            }
            s.onGround = ground;
            s.y = p.getY();

            // potion: was drinking long enough, then stopped
            ItemStack use = p.isUsingItem() ? p.getUseItem() : ItemStack.EMPTY;
            PotionContents pc = use.isEmpty() ? null : use.get(DataComponents.POTION_CONTENTS);
            boolean drinkingNow = pc != null && use.is(Items.POTION);
            if (drinkingNow) {
                s.drinkTicks++;
                s.potionColor = pc.getColor();
            } else if (s.drinking) {
                if (s.drinkTicks >= 24 && c.potionRings) potion(p, s.potionColor);
                s.drinkTicks = 0;
            }
            s.drinking = drinkingNow;
        }
        STATES.clear();
        STATES.putAll(keep);
    }

    private static void jump(Player p) {
        double x = p.getX(), y = p.getY() + 0.05, z = p.getZ();
        Anim.play(6, age -> {
            double r = 0.3 + age * 0.18;
            Fx.ring(Fx.dust(age < 3 ? 0xFFFFFF : 0xD8E8FF, 1.1f - age * 0.12f), x, y, z, r, Fx.n(18), 0, 0);
        });
        Fx.ring(ParticleTypes.CLOUD, x, y, z, 0.25, Fx.n(6), 0.06, 0.01);
    }

    /** Three rings in the potion's color that rise around the player and spread out. */
    private static void potion(Player p, int argb) {
        int col = argb & 0xFFFFFF;
        if (col == 0) col = 0x3060FF;
        int light = Fx.mix(col, 0xFFFFFF, 0.5f);
        final int c = col;
        Anim.play(24, age -> {
            double x = p.getX(), z = p.getZ(), base = p.getY();
            for (int k = 0; k < 3; k++) {
                double y = base + 0.15 + k * 0.65 + age * 0.03;
                double r = 0.55 + Math.sin((age + k * 4) * 0.25) * 0.08 + age * 0.008;
                Fx.ring(Fx.dust(k == 1 ? light : c, 1.0f), x, y, z, r, Fx.n(20), 0, 0);
            }
            if (age % 4 == 0) {
                Fx.p(ParticleTypes.END_ROD, x + Fx.rand(0.6), base + Fx.RNG.nextDouble() * 2, z + Fx.rand(0.6), 0, 0.03, 0);
            }
        });
    }

    public static void clear() {
        STATES.clear();
    }

    private MovementFx() { }
}
