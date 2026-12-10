package com.nparticle.fx;

import com.nparticle.NConfig;
import com.nparticle.NParticle;
import net.minecraft.client.Minecraft;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Rarity;

import java.util.HashMap;
import java.util.Map;

/**
 * A glow under dropped items, colored by how rare the item is: white for normal items, yellow, aqua or
 * purple for rarer ones, and purple-white for anything enchanted. When an item lands it flashes a ring of light.
 */
public final class ItemGlow {
    private static final Map<Integer, Boolean> WAS_ON_GROUND = new HashMap<>();

    /** 0 = common, 1 = uncommon, 2 = rare, 3 = epic, 4 = enchanted */
    public static int tier(ItemStack st) {
        if (st.isEnchanted()) return 4;
        Rarity r = st.getOrDefault(DataComponents.RARITY, Rarity.COMMON);
        return switch (r) {
            case UNCOMMON -> 1;
            case RARE -> 2;
            case EPIC -> 3;
            default -> 0;
        };
    }

    public static int color(int tier, int tick) {
        return switch (tier) {
            case 1 -> 0xFFEE55;
            case 2 -> 0x55FFFF;
            case 3 -> 0xD055FF;
            case 4 -> (tick % 2 == 0) ? 0xB070FF : 0xF4ECFF;
            default -> 0xFFFFFF;
        };
    }

    public static void tick(Minecraft mc) {
        NConfig c = NParticle.config;
        if (!c.itemGlow) {
            WAS_ON_GROUND.clear();
            return;
        }
        Map<Integer, Boolean> seen = new HashMap<>();
        long time = mc.level.getGameTime();
        for (Entity e : mc.level.entitiesForRendering()) {
            if (e.getType() != EntityType.ITEM || !(e instanceof ItemEntity ie)) continue;
            if (e.distanceToSqr(mc.player) > 40 * 40) continue;
            ItemStack st = ie.getItem();
            if (st.isEmpty()) continue;
            int tier = tier(st);
            boolean ground = e.onGround();
            Boolean before = WAS_ON_GROUND.get(e.getId());
            seen.put(e.getId(), ground);
            if (tier == 0 && !c.itemGlowCommon) continue;

            double x = e.getX(), y = e.getY(), z = e.getZ();
            if (ground && before != null && !before) land(e, tier, x, y, z);

            if (!ground) continue;
            int every = switch (tier) {
                case 0 -> 8;
                case 1 -> 5;
                default -> 3;
            };
            if ((time + e.getId()) % every != 0) continue;
            int col = color(tier, (int) (time / every));
            // soft glow on the ground
            Fx.p(Fx.dust(col, tier == 0 ? 0.6f : 0.9f), x + Fx.rand(0.25), y + 0.05, z + Fx.rand(0.25));
            // a thin beam of light going up for rare things
            if (tier >= 2) {
                Fx.p(Fx.dust(col, 0.7f), x + Fx.rand(0.04), y + 0.2 + Fx.RNG.nextDouble() * 1.3, z + Fx.rand(0.04));
                if (Fx.RNG.nextInt(3) == 0) Fx.p(ParticleTypes.END_ROD, x + Fx.rand(0.15), y + 0.3, z + Fx.rand(0.15), 0, 0.02, 0);
            } else if (Fx.RNG.nextInt(4) == 0) {
                Fx.p(Fx.dust(col, 0.5f), x + Fx.rand(0.1), y + 0.3 + Fx.RNG.nextDouble() * 0.4, z + Fx.rand(0.1));
            }
        }
        WAS_ON_GROUND.clear();
        WAS_ON_GROUND.putAll(seen);
    }

    private static void land(Entity e, int tier, double x, double y, double z) {
        int col = color(tier, 0);
        Fx.ring(Fx.dust(col, 0.8f), x, y + 0.05, z, 0.35, Fx.n(10 + tier * 4), 0, 0);
        if (tier >= 1) {
            Anim.play(6, age -> Fx.ring(Fx.dust(color(tier, age), 0.7f), x, y + 0.05, z, 0.35 + age * 0.12, Fx.n(8 + tier * 3), 0, 0));
        }
        if (tier >= 2) Fx.burst(ParticleTypes.END_ROD, x, y + 0.2, z, Fx.n(4 + tier * 2), 0.08);
        if (tier >= 3 && NParticle.config.rareDropSound) Fx.soundAt("rare_drop", 0.6f, tier == 4 ? 1.2f : 1f, x, y, z);
    }

    public static void clear() {
        WAS_ON_GROUND.clear();
    }

    private ItemGlow() { }
}
