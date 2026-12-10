package com.nparticle.fx;

import com.nparticle.NConfig;
import com.nparticle.NParticle;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.components.events.GuiEventListener;
import net.minecraft.client.gui.screens.ChatScreen;
import net.minecraft.client.gui.screens.Screen;

/** Soft mechanical keyboard sounds while you type in chat. */
public final class ChatKeys {
    private static String last = null;

    public static void tick(Minecraft mc) {
        NConfig c = NParticle.config;
        Screen s = mc.screen;
        String now = null;
        if (s instanceof ChatScreen) {
            for (GuiEventListener l : s.children()) {
                if (l instanceof EditBox box) {
                    now = box.getValue();
                    break;
                }
            }
        }
        if (c.chatKeys && last != null) {
            float vol = c.chatVolume / 100f;
            if (now == null) {
                // chat closed: with text in it, that was Enter
                if (!last.isEmpty() && !(s instanceof ChatScreen)) Fx.sound("chat.enter", vol, 1f);
            } else if (now.length() > last.length()) {
                char ch = now.charAt(now.length() - 1);
                Fx.sound(ch == ' ' ? "chat.space" : "chat.key", vol, 0.95f + Fx.RNG.nextFloat() * 0.1f);
            } else if (now.length() < last.length()) {
                Fx.sound("chat.back", vol, 1f);
            } else if (!now.equals(last)) {
                Fx.sound("chat.key", vol, 1f);
            }
        }
        last = now;
    }

    private ChatKeys() { }
}
