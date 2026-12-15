package dev.pocketphone;

import dev.pocketphone.dev.PhoneAutoTest;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
import net.minecraft.resources.Identifier;

/** Client side: keys (J / Left Alt), the phone in your hand, notifications. */
public class PocketPhoneClient implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        PhoneConfig.I.load();
        Phone.initClient();
        ClientTickEvents.END_CLIENT_TICK.register(mc -> {
            Phone.I.tick(mc);
            PhoneAutoTest.tick(mc);
        });
        HudElementRegistry.attachElementBefore(VanillaHudElements.CHAT, Identifier.fromNamespaceAndPath(PocketPhone.MOD_ID, "notifications"),
                (context, tickCounter) -> PhoneHud.render(context));
        ClientLifecycleEvents.CLIENT_STOPPING.register(mc -> Phone.I.save());
        PocketPhone.LOGGER.info("Pocket Phone ready: press J to take out your phone");
    }
}
