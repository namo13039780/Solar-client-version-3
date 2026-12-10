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

    /** Spiral of wind rising around the target, with a burst of gusts. */
    private static void wind(Entity target) {
        double x = target.getX(), y = target.getY(), z = target.getZ();
        double h = Math.max(1, target.getBbHeight());
        Fx.p(ParticleTypes.GUST, x, y + h * 0.5, z, 0, 0, 0);
        Fx.ring(ParticleTypes.SMALL_GUST, x, y + 0.2, z, 0.9, Fx.n(6), 0, 0);
        Anim.play(14, age -> {
            for (int k = 0; k < 3; k++) {
                double a = age * 0.9 + k * Math.PI * 2 / 3;
                double r = 1.1 - age * 0.04;
                double yy = y + age * h * 0.12;
                Fx.p(Fx.dust(k == 0 ? 0xFFFFFF : 0xCFEFFF, 1.4f), x + Math.cos(a) * r, yy, z + Math.sin(a) * r);
                Fx.p(ParticleTypes.CLOUD, x + Math.cos(a) * r, yy, z + Math.sin(a) * r, -Math.sin(a) * 0.08, 0.04, Math.cos(a) * 0.08);
            }
            if (age < 5) Fx.ring(Fx.dust(0xFFFFFF, 1.8f), x, y + 0.1, z, 0.6 + age * 0.5, Fx.n(24), 0, 0);
        });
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

    private static void sparks(Minecraft mc, LivingEntity golem) {
        // hit point: the side of the golem facing you, at chest height
        double gx = golem.getX(), gy = golem.getY() + golem.getBbHeight() * 0.6, gz = golem.getZ();
        double dx = mc.player.getX() - gx, dz = mc.player.getZ() - gz, d = Math.max(0.01, Math.sqrt(dx * dx + dz * dz));
        double x = gx + dx / d * 0.7, y = gy, z = gz + dz / d * 0.7;
        Fx.p(Fx.dust(0xFFFFFF, 4f), x, y, z);
        Fx.p(Fx.dust(0xFFF0B0, 3f), x + Fx.rand(0.1), y + Fx.rand(0.1), z + Fx.rand(0.1));
        Fx.burst(ParticleTypes.ELECTRIC_SPARK, x, y, z, Fx.n(18), 0.6);
        Fx.burst(ParticleTypes.WAX_OFF, x, y, z, Fx.n(10), 0.5);
        for (int i = 0; i < Fx.n(8); i++) {
            Fx.p(ParticleTypes.LAVA, x, y, z, dx / d * 0.2 + Fx.rand(0.2), 0.2, dz / d * 0.2 + Fx.rand(0.2));
        }
        Fx.burst(ParticleTypes.CRIT, x, y, z, Fx.n(10), 0.5);
    }

    public static void clear() {
        GOLEM_HURT.clear();
    }

    private CombatFx() { }
}
