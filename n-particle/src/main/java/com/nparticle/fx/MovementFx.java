package com.nparticle.fx;

import com.nparticle.NConfig;
import com.nparticle.NParticle;
import net.minecraft.client.Minecraft;
import net.minecraft.core.component.DataComponents;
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

    static void jump(Player p) {
        double x = p.getX(), y = p.getY() + 0.05, z = p.getZ();
        Sprites.add("ring", x, y, z, 9).flat().size(0.5f, 1.9f).color(0xFFFFFF).alpha(1f, 0f);
        Sprites.add("glow", x, y + 0.05, z, 6).flat().size(1.2f, 1.6f).color(0xDDEEFF).alpha(0.5f, 0f);
    }

    /** Glowing rings in the potion's color stacked around the player, rising and spreading, with little sparks. */
    static void potion(Player p, int argb) {
        int col = argb & 0xFFFFFF;
        if (col == 0) col = 0x3FA9FF;
        int bright = Fx.mix(col, 0xFFFFFF, 0.25f);
        double x = p.getX(), y = p.getY(), z = p.getZ();
        for (int k = 0; k < 4; k++) {
            Sprites.add("ring", x, y + 0.15 + k * 0.55, z, 26 + k * 3).flat().follow(p)
                    .size(1.25f, 1.55f + k * 0.12f).color(k == 3 ? Fx.mix(col, 0xFFFFFF, 0.5f) : bright)
                    .alpha(1f, 0f).fadeIn(0.12f).vel(0, 0.012 + k * 0.004, 0).spin(k * 0.7f, 0.05f);
        }
        for (int i = 0; i < Fx.n(14); i++) {
            double a = Fx.RNG.nextDouble() * Math.PI * 2, r = 0.55 + Fx.RNG.nextDouble() * 0.15;
            Sprites.add("square", x + Math.cos(a) * r, y + Fx.RNG.nextDouble() * 2, z + Math.sin(a) * r, 18 + Fx.RNG.nextInt(14))
                    .size(0.09f, 0.04f).color(i % 3 == 0 ? 0xFFFFFF : bright).alpha(1f, 0.2f).vel(0, 0.02, 0);
        }
    }

    public static void clear() {
        STATES.clear();
    }

    private MovementFx() { }
}
