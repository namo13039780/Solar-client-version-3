package com.nparticle;

import com.nparticle.fx.Anim;
import com.nparticle.fx.ChatKeys;
import com.nparticle.fx.CombatFx;
import com.nparticle.fx.ExplosionFx;
import com.nparticle.fx.ItemGlow;
import com.nparticle.fx.MovementFx;
import com.nparticle.fx.PlaceAnim;
import com.nparticle.fx.Sprites;
import com.nparticle.fx.TrailFx;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayConnectionEvents;
import net.fabricmc.fabric.api.event.player.AttackEntityCallback;
import net.fabricmc.fabric.api.event.player.UseBlockCallback;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;
import net.minecraft.world.InteractionResult;
import org.lwjgl.glfw.GLFW;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** N Particle: client-side visual effects. It only draws particles and plays sounds for you; it sends nothing to the server. */
public class NParticle implements ClientModInitializer {
    public static final String MOD_ID = "nparticle";
    public static final Logger LOGGER = LoggerFactory.getLogger("N Particle");

    public static NConfig config;
    private static KeyMapping menuKey;

    @Override
    public void onInitializeClient() {
        config = NConfig.load();

        menuKey = KeyMappingHelper.registerKeyMapping(new KeyMapping("key.nparticle.menu", GLFW.GLFW_KEY_N,
                KeyMapping.Category.register(Identifier.fromNamespaceAndPath(MOD_ID, "main"))));

        ClientTickEvents.END_CLIENT_TICK.register(mc -> {
            while (menuKey.consumeClick()) mc.setScreen(new NSettingsScreen(mc.screen));
            ChatKeys.tick(mc);
            if (mc.level == null || mc.player == null || mc.isPaused()) return;
            try {
                ItemGlow.tick(mc);
                ExplosionFx.tick(mc);
                TrailFx.tick(mc);
                MovementFx.tick(mc);
                CombatFx.tick(mc);
                PlaceAnim.tick(mc);
                Anim.tick();
                Sprites.tick();
            } catch (RuntimeException e) {
                LOGGER.error("Effect tick failed", e);
            }
        });

        ClientPlayConnectionEvents.JOIN.register((listener, sender, mc) -> reset());
        ClientPlayConnectionEvents.DISCONNECT.register((listener, mc) -> reset());

        AttackEntityCallback.EVENT.register((player, level, hand, entity, hit) -> {
            if (level.isClientSide() && player == Minecraft.getInstance().player) CombatFx.onAttack(player, entity);
            return InteractionResult.PASS;
        });
        UseBlockCallback.EVENT.register((player, level, hand, hit) -> {
            Minecraft mc = Minecraft.getInstance();
            if (level.isClientSide() && player == mc.player) PlaceAnim.onUseBlock(mc, player.getItemInHand(hand), hit);
            return InteractionResult.PASS;
        });
        LOGGER.info("N Particle loaded");
    }

    private static void reset() {
        Anim.clear();
        ItemGlow.clear();
        ExplosionFx.clear();
        TrailFx.clear();
        MovementFx.clear();
        CombatFx.clear();
        PlaceAnim.clear();
        Sprites.clear();
    }
}
