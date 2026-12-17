package com.solarclient.itemswap;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import net.minecraft.text.Text;
import net.minecraft.util.Formatting;
import net.minecraft.util.Identifier;
import org.lwjgl.glfw.GLFW;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class ItemSwapMod implements ClientModInitializer {
    public static final String MOD_ID = "solaritemswap";
    public static final Logger LOGGER = LoggerFactory.getLogger("SolarItemSwap");
    public static final String VERSION = net.fabricmc.loader.api.FabricLoader.getInstance().getModContainer(MOD_ID)
            .map(c -> c.getMetadata().getVersion().getFriendlyString()).orElse("?");

    private static KeyBinding openKey, toggleKey;

    @Override
    public void onInitializeClient() {
        SwapConfig.load();
        ItemSwap.rebuild();
        DonutPrices.init();

        KeyBinding.Category cat = KeyBinding.Category.create(Identifier.of(MOD_ID, "main"));
        openKey = KeyBindingHelper.registerKeyBinding(new KeyBinding("key.solaritemswap.open", InputUtil.Type.KEYSYM, GLFW.GLFW_KEY_J, cat));
        toggleKey = KeyBindingHelper.registerKeyBinding(new KeyBinding("key.solaritemswap.toggle", InputUtil.Type.KEYSYM, GLFW.GLFW_KEY_UNKNOWN, cat));

        ClientTickEvents.END_CLIENT_TICK.register(ItemSwapMod::tick);
        net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents.CLIENT_STOPPING.register(mc -> SwapConfig.save());
        LOGGER.info("Solar Item Swap {} loaded ({} swaps)", VERSION, SwapConfig.I.rules.size());
    }

    private static void tick(MinecraftClient mc) {
        while (openKey.wasPressed()) {
            if (mc.currentScreen == null) mc.setScreen(new ItemSwapScreen(null));
        }
        while (toggleKey.wasPressed()) {
            SwapConfig.I.enabled = !SwapConfig.I.enabled;
            SwapConfig.save();
            if (mc.player != null) {
                mc.player.sendMessage(Text.literal("Item Swap: " + (SwapConfig.I.enabled ? "ON" : "OFF"))
                        .formatted(SwapConfig.I.enabled ? Formatting.GREEN : Formatting.GRAY), true);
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
