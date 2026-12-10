package com.nparticle.test;

import com.nparticle.NParticle;
import com.nparticle.fx.Demo;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;

/** Plays every effect in a flat test world and takes a screenshot of each, so they can be checked without playing. */
public class EffectScreenshots implements FabricClientGameTest {
    @Override
    public void runTest(ClientGameTestContext context) {
        try (TestSingleplayerContext sp = context.worldBuilder().create()) {
            sp.getClientLevel().waitForChunksRender();
            cmd(sp, "time set noon");
            cmd(sp, "weather clear");
            look(sp, context, 0, -60, 0, 25);

            // dropped items of every rarity
            cmd(sp, "execute at @p run summon item ~ ~3 ~4 {Item:{id:\"minecraft:stone\",count:1}}");
            cmd(sp, "execute at @p run summon item ~-1 ~3 ~4 {Item:{id:\"minecraft:golden_apple\",count:1}}");
            cmd(sp, "execute at @p run summon item ~1 ~3 ~4 {Item:{id:\"minecraft:enchanted_golden_apple\",count:1}}");
            cmd(sp, "execute at @p run summon item ~2 ~3 ~5 {Item:{id:\"minecraft:diamond_sword\",count:1,components:{\"minecraft:enchantments\":{\"minecraft:sharpness\":5}}}}");
            cmd(sp, "execute at @p run summon item ~-2 ~3 ~5 {Item:{id:\"minecraft:nether_star\",count:1}}");
            context.waitTicks(30);
            context.takeScreenshot("01_item_glow");
            cmd(sp, "kill @e[type=item]");

            // which render type shows the sprite colors as drawn
            context.runOnClient(mc -> NParticle.config.explosionStyle = "Anime");
            for (int mode = 0; mode <= 4; mode++) {
                int m = mode;
                context.runOnClient(mc -> com.nparticle.fx.Sprites.renderMode = m);
                context.runOnClient(mc -> Demo.explosion(false));
                context.waitTicks(4);
                context.takeScreenshot("00_rendermode_" + m);
                context.waitTicks(30);
            }
            context.runOnClient(mc -> com.nparticle.fx.Sprites.renderMode = 0);

            // explosion styles
            for (String style : new String[]{"Classic", "Neon", "Anime", "Pixel"}) {
                context.runOnClient(mc -> NParticle.config.explosionStyle = style);
                context.runOnClient(mc -> Demo.explosion(false));
                context.waitTicks(4);
                context.takeScreenshot("02_explosion_" + style.toLowerCase() + "_a");
                context.waitTicks(6);
                context.takeScreenshot("02_explosion_" + style.toLowerCase() + "_b");
                context.waitTicks(30);
            }

            // potion rings and jump ring on the player, seen from the front in third person
            context.runOnClient(mc -> Demo.thirdPerson(true));
            context.runOnClient(mc -> Demo.potion(0x3FA9FF));
            context.waitTicks(8);
            context.takeScreenshot("03_potion");
            context.waitTicks(30);
            context.runOnClient(mc -> Demo.jump());
            context.waitTicks(2);
            context.takeScreenshot("04_jump");
            context.runOnClient(mc -> Demo.thirdPerson(false));
            context.waitTicks(20);

            // mace wind and iron golem sparks
            cmd(sp, "execute at @p run summon iron_golem ~ ~ ~4 {NoAI:1b}");
            context.waitTicks(10);
            context.runOnClient(mc -> Demo.maceAndGolem());
            context.waitTicks(3);
            context.takeScreenshot("05_mace_golem");
            cmd(sp, "kill @e[type=iron_golem]");

            // trails
            cmd(sp, "execute at @p run summon ender_pearl ~-2 ~1.5 ~3 {Motion:[0.25,0.55,0.35]}");
            cmd(sp, "execute at @p run summon eye_of_ender ~1.5 ~1.5 ~4");
            cmd(sp, "execute at @p run summon arrow ~3 ~1.5 ~3 {Motion:[-0.9,0.3,0.6]}");
            context.waitTicks(8);
            context.takeScreenshot("06_trails");
            context.waitTicks(40);

            // block outline colors
            look(sp, context, 0, -60, 0, 60);
            for (String h : new String[]{"Aqua", "Rainbow"}) {
                context.runOnClient(mc -> NParticle.config.blockHighlight = h);
                context.waitTicks(3);
                context.takeScreenshot("07_highlight_" + h.toLowerCase());
            }
        }
    }

    private static void cmd(TestSingleplayerContext sp, String command) {
        sp.getServer().runCommand(command);
    }

    private static void look(TestSingleplayerContext sp, ClientGameTestContext context, double x, double y, double z, float pitch) {
        cmd(sp, "tp @p " + x + " " + y + " " + z + " 0 " + pitch);
        context.waitTicks(5);
    }
}
