package com.visualbase;

import com.mojang.blaze3d.platform.InputConstants;
import com.visualbase.gui.VisualBaseScreen;
import com.visualbase.schematic.SchematicFolders;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
import net.fabricmc.fabric.api.client.command.v2.ClientCommands;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientChunkEvents;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.fabricmc.fabric.api.client.screen.v1.Screens;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import org.lwjgl.glfw.GLFW;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class VisualBaseClient implements ClientModInitializer {
    public static final String MOD_ID = "visualbase";
    public static final Logger LOGGER = LoggerFactory.getLogger("VisualBase");
    public static final Identifier LOGO = Identifier.fromNamespaceAndPath(MOD_ID, "textures/gui/logo.png");

    private static final KeyMapping.Category CATEGORY = KeyMapping.Category.register(Identifier.fromNamespaceAndPath(MOD_ID, "main"));
    private static KeyMapping openKey;
    private static KeyMapping toggleKey;
    /** Set by the chat command; the screen opens on the next tick (after chat has closed). */
    private static boolean openRequested;

    @Override
    public void onInitializeClient() {
        VisualBaseConfig.load();
        VisualBaseManager.init();
        SchematicFolders.ensureMainFolder();

        openKey = KeyMappingHelper.registerKeyMapping(new KeyMapping("key.visualbase.open", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_B, CATEGORY));
        toggleKey = KeyMappingHelper.registerKeyMapping(new KeyMapping("key.visualbase.toggle", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_V, CATEGORY));

        ClientTickEvents.END_CLIENT_TICK.register(VisualBaseClient::tick);
        ClientChunkEvents.CHUNK_LOAD.register(VisualBaseManager::onChunkLoad);
        ClientChunkEvents.CHUNK_UNLOAD.register(VisualBaseManager::onChunkUnload);

        // "Visual Base" button in the ESC menu (handy on phones without a keyboard)
        ScreenEvents.AFTER_INIT.register((client, screen, w, h) -> {
            if (screen instanceof PauseScreen pause && pause.showsPauseMenu()) {
                Screens.getWidgets(screen).add(Button.builder(Component.literal("Visual Base"),
                                b -> client.setScreen(new VisualBaseScreen(screen)))
                        .bounds(6, 6, 90, 20).build());
            }
        });

        // /visualbase  (or /vb)  [on|off|toggle|remove]
        ClientCommandRegistrationCallback.EVENT.register((dispatcher, ctx) -> {
            for (String name : new String[]{"visualbase", "vb"}) {
                dispatcher.register(ClientCommands.literal(name)
                        .executes(c -> { openRequested = true; return 1; })
                        .then(ClientCommands.literal("toggle").executes(c -> { VisualBaseManager.toggleVisible(); return 1; }))
                        .then(ClientCommands.literal("on").executes(c -> { VisualBaseManager.setVisible(true); return 1; }))
                        .then(ClientCommands.literal("off").executes(c -> { VisualBaseManager.setVisible(false); return 1; }))
                        .then(ClientCommands.literal("remove").executes(c -> { VisualBaseManager.remove(); return 1; })));
            }
        });

        HudElementRegistry.addLast(Identifier.fromNamespaceAndPath(MOD_ID, "status"), (g, delta) -> renderHud(g));

        LOGGER.info("Visual Base loaded. Schematic folder: {}", SchematicFolders.mainFolder());
    }

    private static void tick(Minecraft mc) {
        VisualBaseManager.tick(mc);
        if (mc.player == null) return;
        if (openRequested && mc.screen == null) {
            openRequested = false;
            mc.setScreen(new VisualBaseScreen(null));
        }
        while (openKey.consumeClick()) {
            if (mc.screen == null) mc.setScreen(new VisualBaseScreen(null));
        }
        while (toggleKey.consumeClick()) {
            VisualBaseManager.toggleVisible();
        }
    }

    /** Small "VISUAL BASE : ON/OFF" tag at the top of the screen while a base is placed. */
    private static void renderHud(GuiGraphicsExtractor g) {
        Minecraft mc = Minecraft.getInstance();
        if (!VisualBaseConfig.get().showHud || !VisualBaseManager.hasPlacement() || mc.options.hideGui) return;
        boolean on = VisualBaseConfig.get().visible;
        String label = "VISUAL BASE : ";
        String state = on ? "ON" : "OFF";
        int w = 12 + mc.font.width(label + state);
        int x = (g.guiWidth() - w) / 2, y = 4;
        g.blit(RenderPipelines.GUI_TEXTURED, LOGO, x, y - 1, 0f, 0f, 10, 10, 256, 256, 256, 256);
        g.text(mc.font, label, x + 12, y, 0xFFFFFFFF, true);
        g.text(mc.font, state, x + 12 + mc.font.width(label), y, on ? 0xFF4ADE80 : 0xFFEF4444, true);
    }
}
