package com.nparticle.fx;

import net.minecraft.client.CameraType;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.player.Player;

/** Plays effects on demand. Used by the screenshot test; the effects themselves are triggered by the game. */
public final class Demo {
    public static void explosion(boolean crystal) {
        Player p = Minecraft.getInstance().player;
        ExplosionFx.demo(crystal, p.getX(), p.getY() + 1, p.getZ() + 9);
    }

    public static void potion(int color) {
        MovementFx.potion(Minecraft.getInstance().player, color);
    }

    public static void jump() {
        MovementFx.jump(Minecraft.getInstance().player);
    }

    public static void thirdPerson(boolean front) {
        Minecraft.getInstance().options.setCameraType(front ? CameraType.THIRD_PERSON_FRONT : CameraType.FIRST_PERSON);
    }

    public static void maceAndGolem() {
        Minecraft mc = Minecraft.getInstance();
        Player p = mc.player;
        mc.level.entitiesForRendering().forEach(e -> {
            if (e instanceof net.minecraft.world.entity.LivingEntity le && e.getType() == net.minecraft.world.entity.EntityType.IRON_GOLEM) {
                CombatFx.wind(e);
                CombatFx.sparks(mc, le);
            }
        });
    }


    private Demo() { }
}
