package com.visualbase;

import com.mojang.blaze3d.platform.InputConstants;
import com.visualbase.gui.VisualBaseScreen;
import com.visualbase.schematic.SchematicFolders;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandManager;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientChunkEvents;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.world.WorldRenderEvents;
import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.fabricmc.fabric.api.client.screen.v1.Screens;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import org.lwjgl.glfw.GLFW;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class VisualBaseClient implements ClientModInitializer {
    public static final String MOD_ID = "visualbase";
    public static final Logger LOGGER = LoggerFactory.getLogger("VisualBase");

    private static final KeyMapping.Category CATEGORY = KeyMapping.Category.register(Identifier.fromNamespaceAndPath(MOD_ID, "main"));
    private static KeyMapping toggleKey;
    private static KeyMapping openKey;
    /** Set by the chat command; the screen opens on the next tick (after chat has closed). */
    private static boolean openRequested;

    @Override
    public void onInitializeClient() {
        VisualBaseConfig.load();
        VisualBaseManager.init();
        SchematicFolders.ensureMainFolder();

        // B = switch the base ON / OFF, V = open the menu
        toggleKey = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.visualbase.switch", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_B, CATEGORY));
        openKey = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.visualbase.menu", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_V, CATEGORY));

        ClientTickEvents.END_CLIENT_TICK.register(VisualBaseClient::tick);
        ClientChunkEvents.CHUNK_LOAD.register(VisualBaseManager::onChunkLoad);
        ClientChunkEvents.CHUNK_UNLOAD.register(VisualBaseManager::onChunkUnload);
        WorldRenderEvents.BEFORE_DEBUG_RENDER.register(BuildLinesRenderer::render);

        // "Visual Base" button in the ESC menu (handy on phones without a keyboard)
        ScreenEvents.AFTER_INIT.register((client, screen, w, h) -> {
            if (screen instanceof PauseScreen pause && pause.showsPauseMenu()) {
                Screens.getButtons(screen).add(Button.builder(Component.literal("Visual Base"),
                                b -> client.setScreen(new VisualBaseScreen(screen)))
                        .bounds(6, 6, 90, 20).build());
            }
        });

        // /visualbase  (or /vb)  [on|off|toggle|remove]
        ClientCommandRegistrationCallback.EVENT.register((dispatcher, ctx) -> {
            for (String name : new String[]{"visualbase", "vb"}) {
                dispatcher.register(ClientCommandManager.literal(name)
                        .executes(c -> { openRequested = true; return 1; })
                        .then(ClientCommandManager.literal("toggle").executes(c -> { VisualBaseManager.toggleVisible(); return 1; }))
                        .then(ClientCommandManager.literal("on").executes(c -> { VisualBaseManager.setVisible(true); return 1; }))
                        .then(ClientCommandManager.literal("off").executes(c -> { VisualBaseManager.setVisible(false); return 1; }))
                        .then(ClientCommandManager.literal("remove").executes(c -> { VisualBaseManager.remove(); return 1; })));
            }
        });

        // the ON/OFF switch that pops up at the top of the screen
        HudElementRegistry.addLast(Identifier.fromNamespaceAndPath(MOD_ID, "switch"), (g, delta) -> SwitchOverlay.render(g));

        LOGGER.info("Visual Base loaded. Schematic folder: {}", SchematicFolders.mainFolder());
    }

    private static void tick(Minecraft mc) {
        VisualBaseManager.tick(mc);
        if (mc.player == null) return;
        if (openRequested && mc.screen == null) {
            openRequested = false;
            mc.setScreen(new VisualBaseScreen(null));
        }
        while (toggleKey.consumeClick()) {
            VisualBaseManager.toggleVisible();
        }
        while (openKey.consumeClick()) {
            if (mc.screen == null) mc.setScreen(new VisualBaseScreen(null));
        }
    }

    public static boolean toggleKeyMatches(KeyEvent event) {
        return toggleKey != null && toggleKey.matches(event);
    }
}
