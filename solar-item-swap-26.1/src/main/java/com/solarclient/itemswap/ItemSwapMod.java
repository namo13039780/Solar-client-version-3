package com.solarclient.itemswap;

import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.minecraft.ChatFormatting;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import org.lwjgl.glfw.GLFW;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class ItemSwapMod implements ClientModInitializer {
    public static final String MOD_ID = "solaritemswap";
    public static final Logger LOGGER = LoggerFactory.getLogger("SolarItemSwap");
    public static final String VERSION = net.fabricmc.loader.api.FabricLoader.getInstance().getModContainer(MOD_ID)
            .map(c -> c.getMetadata().getVersion().getFriendlyString()).orElse("?");

    private static KeyMapping openKey, toggleKey;

    @Override
    public void onInitializeClient() {
        SwapConfig.load();
        ItemSwap.rebuild();
        DonutPrices.init();

        KeyMapping.Category cat = KeyMapping.Category.register(Identifier.fromNamespaceAndPath(MOD_ID, "main"));
        openKey = KeyMappingHelper.registerKeyMapping(new KeyMapping("key.solaritemswap.open", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_J, cat));
        toggleKey = KeyMappingHelper.registerKeyMapping(new KeyMapping("key.solaritemswap.toggle", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_UNKNOWN, cat));

        ClientTickEvents.END_CLIENT_TICK.register(ItemSwapMod::tick);
        net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents.CLIENT_STOPPING.register(mc -> SwapConfig.save());
        LOGGER.info("Solar Item Swap {} loaded ({} swaps)", VERSION, SwapConfig.I.rules.size());
    }

    private static void tick(Minecraft mc) {
        while (openKey.consumeClick()) {
            if (mc.screen == null) mc.setScreen(new ItemSwapScreen(null));
        }
        while (toggleKey.consumeClick()) {
            SwapConfig.I.enabled = !SwapConfig.I.enabled;
            SwapConfig.save();
            if (mc.player != null) {
                mc.player.sendOverlayMessage(Component.literal("Item Swap: " + (SwapConfig.I.enabled ? "ON" : "OFF"))
                        .withStyle(SwapConfig.I.enabled ? ChatFormatting.GREEN : ChatFormatting.GRAY));
            }
        }
        ItemSwap.tick(mc);
        if (++saveTimer >= 100) { // learned prices: save every 5 s at most
            saveTimer = 0;
            SwapConfig.flushIfDirty();
        }
    }

    private static int saveTimer;
}
