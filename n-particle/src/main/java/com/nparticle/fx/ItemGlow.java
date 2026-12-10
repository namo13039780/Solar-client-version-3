package com.nparticle.fx;

import com.nparticle.NConfig;
import com.nparticle.NParticle;
import net.minecraft.client.Minecraft;
import net.minecraft.core.component.DataComponents;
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
            case 4 -> switch (Math.floorMod(tick, 3)) {
                case 0 -> 0xFF6EE6;
                case 1 -> 0xA860FF;
                default -> 0xFFFFFF;
            };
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
            // little glowing squares drifting up from the item
            float sz = tier == 0 ? 0.06f : 0.08f;
            Sprites.add("square", x + Fx.rand(0.25), y + 0.1 + Fx.RNG.nextDouble() * 0.2, z + Fx.rand(0.25), 22 + Fx.RNG.nextInt(16))
                    .size(sz, sz * 0.4f).color(col).alpha(1f, 0.1f).vel(Fx.rand(0.004), 0.025 + Fx.RNG.nextDouble() * 0.02, Fx.rand(0.004));
            if (tier >= 2 && Fx.RNG.nextInt(2) == 0) {
                Sprites.add("square", x + Fx.rand(0.15), y + 0.3, z + Fx.rand(0.15), 26).size(0.05f, 0.02f).color(0xFFFFFF)
                        .alpha(1f, 0f).vel(0, 0.035, 0);
            }
        }
        WAS_ON_GROUND.clear();
        WAS_ON_GROUND.putAll(seen);
    }

    private static void land(Entity e, int tier, double x, double y, double z) {
        int col = color(tier, 0);
        Sprites.add("ring", x, y + 0.03, z, 10).flat().size(0.3f, 1.2f + tier * 0.15f).color(col).alpha(1f, 0f);
        for (int i = 0; i < Fx.n(4 + tier * 2); i++) {
            Sprites.add("square", x, y + 0.1, z, 14 + Fx.RNG.nextInt(8)).size(0.08f, 0.03f).color(i % 2 == 0 ? col : 0xFFFFFF)
                    .vel(Fx.rand(0.06), 0.06 + Fx.RNG.nextDouble() * 0.05, Fx.rand(0.06)).drag(0.92);
        }
        if (tier >= 3 && NParticle.config.rareDropSound) Fx.soundAt("rare_drop", 0.6f, tier == 4 ? 1.2f : 1f, x, y, z);
    }

    public static void clear() {
        WAS_ON_GROUND.clear();
    }

    private ItemGlow() { }
}
