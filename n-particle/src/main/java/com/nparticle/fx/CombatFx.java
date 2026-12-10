package com.nparticle.fx;

import com.nparticle.NParticle;
import net.minecraft.client.Minecraft;
import net.minecraft.core.Holder;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.enchantment.Enchantment;
import net.minecraft.world.item.enchantment.Enchantments;

import java.util.HashMap;
import java.util.Map;

/** Wind swirl when you hit with a Wind Burst mace, and metal sparks when an iron golem gets hit. */
public final class CombatFx {
    private static final Map<Integer, Integer> GOLEM_HURT = new HashMap<>();

    public static void onAttack(Player player, Entity target) {
        ItemStack st = player.getMainHandItem();
        if (NParticle.config.maceWind && st.is(Items.MACE) && hasWindBurst(st)) wind(target);
    }

    private static boolean hasWindBurst(ItemStack st) {
        for (Holder<Enchantment> e : st.getEnchantments().keySet()) if (e.is(Enchantments.WIND_BURST)) return true;
        return false;
    }

    /** White wind swirls spinning around the target and a flat gust ring, like a burst of wind. */
    static void wind(Entity target) {
        double x = target.getX(), y = target.getY(), z = target.getZ();
        double h = Math.max(1, target.getBbHeight());
        for (int k = 0; k < 3; k++) {
            Sprites.add("swirl", x, y + 0.2 + k * h * 0.35, z, 12 + k * 2).flat()
                    .size(1.4f + k * 0.2f, 2.8f + k * 0.3f).color(0xFFFFFF).alpha(0.95f, 0f).spin(k * 2f, 0.45f).vel(0, 0.03, 0);
        }
        Sprites.add("swirl", x, y + h * 0.5, z, 10).size(1.6f, 3f).color(0xEAF6FF).alpha(0.9f, 0f).spin(0, -0.5f);
        Sprites.add("ring", x, y + 0.1, z, 10).flat().size(1f, 4.5f).color(0xFFFFFF).alpha(1f, 0f);
        Sprites.add("glow", x, y + h * 0.5, z, 4).size(2f, 3f).color(0xFFFFFF).alpha(0.9f, 0f);
        Fx.p(ParticleTypes.GUST, x, y + h * 0.5, z, 0, 0, 0);
    }

    /** Iron golems are made of metal: every hit throws sparks and a bright flash. */
    public static void tick(Minecraft mc) {
        if (!NParticle.config.golemSparks) {
            GOLEM_HURT.clear();
            return;
        }
        Map<Integer, Integer> now = new HashMap<>();
        for (Entity e : mc.level.entitiesForRendering()) {
            if (e.getType() != EntityType.IRON_GOLEM || !(e instanceof LivingEntity golem)) continue;
            if (e.distanceToSqr(mc.player) > 48 * 48) continue;
            int hurt = golem.hurtTime;
            Integer before = GOLEM_HURT.get(e.getId());
            now.put(e.getId(), hurt);
            if (before != null && hurt > before) sparks(mc, golem);
        }
        GOLEM_HURT.clear();
        GOLEM_HURT.putAll(now);
    }

    static void sparks(Minecraft mc, LivingEntity golem) {
        // hit point: the side of the golem facing you, at chest height
        double gx = golem.getX(), gy = golem.getY() + golem.getBbHeight() * 0.6, gz = golem.getZ();
        double dx = mc.player.getX() - gx, dz = mc.player.getZ() - gz, d = Math.max(0.01, Math.sqrt(dx * dx + dz * dz));
        double x = gx + dx / d * 0.75, y = gy, z = gz + dz / d * 0.75;
        Sprites.add("glow", x, y, z, 4).size(1.8f, 2.6f).color(0xFFFFFF).alpha(1f, 0f);
        Sprites.add("star", x, y, z, 5).size(1.2f, 0.4f).color(0xFFFFE0).alpha(1f, 0.3f).spin(0, 0.3f);
        for (int i = 0; i < Fx.n(16); i++) {
            int col = i % 3 == 0 ? 0xFFFFFF : i % 3 == 1 ? 0xFFD060 : 0xFF9030;
            Sprites.add("square", x, y, z, 10 + Fx.RNG.nextInt(10)).size(0.1f, 0.05f).color(col).alpha(1f, 0.6f)
                    .vel(dx / d * 0.15 + Fx.rand(0.25), 0.1 + Fx.RNG.nextDouble() * 0.2, dz / d * 0.15 + Fx.rand(0.25))
                    .gravity(0.03).drag(0.94);
        }
    }

    public static void clear() {
        GOLEM_HURT.clear();
    }

    private CombatFx() { }
}
