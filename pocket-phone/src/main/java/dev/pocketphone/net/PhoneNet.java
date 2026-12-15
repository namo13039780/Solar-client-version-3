package dev.pocketphone.net;

import com.mojang.authlib.GameProfile;
import dev.pocketphone.Phone;
import net.fabricmc.fabric.api.client.message.v1.ClientReceiveMessageEvents;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayConnectionEvents;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayNetworking;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.network.PlayerListEntry;
import net.minecraft.text.Text;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Client transport for the phone.
 * <ul>
 * <li><b>Phone network</b> (server or LAN host has Pocket Phone): custom packets, so text, calls, voice,
 * video and photos all work.</li>
 * <li><b>Basic mode</b> (any other server): text and call signals travel as hidden {@code /msg} whispers,
 * so chat and ringing work everywhere, but voice / video / photos can't.</li>
 * </ul>
 */
public final class PhoneNet {
    public static final String TAG = "[PocketPhone] @";
    private static final Deque<String> WHISPERS = new ArrayDeque<>();
    private static long lastWhisper;
    private static boolean helloSent;
    /** Developer test only: behave as if the server did not have the mod. */
    private static final boolean FORCE_BASIC = System.getProperty("pocketphone.forcebasic") != null;

    public static void init() {
        ClientPlayNetworking.registerGlobalReceiver(PhonePacket.ID, (p, ctx) ->
                Phone.I.onPacket(p.peer(), nameOf(p.peer()), p.kind(), p.data(), true));
        ClientReceiveMessageEvents.ALLOW_CHAT.register((message, signed, sender, params, ts) -> !onText(message, sender));
        ClientReceiveMessageEvents.ALLOW_GAME.register((message, overlay) -> overlay || !onText(message, null));
        ClientPlayConnectionEvents.JOIN.register((handler, sender, client) -> {
            helloSent = false;
            WHISPERS.clear();
            client.execute(() -> Phone.I.onJoin(client));
        });
        ClientPlayConnectionEvents.DISCONNECT.register((handler, client) -> client.execute(() -> Phone.I.onDisconnect()));
    }

    /** True when the server (or LAN host) runs Pocket Phone: voice, video and photos are available. */
    public static boolean relay() {
        if (FORCE_BASIC) return false;
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc.getNetworkHandler() == null) return false;
        try {
            return ClientPlayNetworking.canSend(PhonePacket.ID);
        } catch (Throwable t) {
            return false;
        }
    }

    public static boolean online() {
        return MinecraftClient.getInstance().getNetworkHandler() != null;
    }

    public static void tick() {
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc.getNetworkHandler() == null) return;
        if (!helloSent && relay()) {
            helloSent = true;
            ClientPlayNetworking.send(new PhonePacket(Proto.SERVER, Proto.HELLO, new byte[0]));
        }
        long now = System.currentTimeMillis();
        if (!WHISPERS.isEmpty() && now - lastWhisper > 650) {
            lastWhisper = now;
            String cmd = WHISPERS.pollFirst();
            try {
                mc.getNetworkHandler().sendChatCommand(cmd);
            } catch (Throwable ignored) { }
        }
        EchoBot.tick();
    }

    /** Sends a phone packet. Returns false if it can't travel on this server (e.g. a photo in basic mode). */
    public static boolean send(UUID to, String toName, byte kind, byte[] data) {
        if (EchoBot.ID.equals(to)) {
            EchoBot.receive(kind, data);
            return true;
        }
        if (!online()) return false;
        if (relay()) {
            ClientPlayNetworking.send(new PhonePacket(to, kind, data));
            return true;
        }
        return whisper(toName, kind, data);
    }

    // ------------------------------------------------------------------ basic mode (whispers)

    private static boolean whisper(String to, byte kind, byte[] data) {
        if (to == null || to.isEmpty()) return false;
        String code;
        switch (kind) {
            case Proto.MSG: {
                String text = Proto.str(data).replace('\n', ' ');
                List<String> parts = split(text, 180);
                for (String part : parts) WHISPERS.addLast(cmd(to, "m:" + part));
                return true;
            }
            case Proto.CALL: code = "c"; break;
            case Proto.ACCEPT: code = "a"; break;
            case Proto.DECLINE: code = "d"; break;
            case Proto.END: code = "e"; break;
            case Proto.BUSY: code = "b"; break;
            case Proto.STATE: code = "s" + (data.length > 0 ? data[0] : 0); break;
            default: return false;
        }
        // call signals jump the queue so ringing / hang up feel instant
        WHISPERS.addFirst(cmd(to, code + ":"));
        return true;
    }

    private static String cmd(String to, String body) {
        return "msg " + to + " " + TAG + myName() + " " + body;
    }

    private static List<String> split(String s, int max) {
        List<String> out = new ArrayList<>();
        int i = 0;
        while (i < s.length()) {
            int end = Math.min(s.length(), i + max);
            out.add(s.substring(i, end));
            i = end;
        }
        if (out.isEmpty()) out.add("");
        return out;
    }

    /** Looks for a hidden phone whisper inside a chat line. Returns true if it was one (then it is hidden). */
    private static boolean onText(Text message, GameProfile sender) {
        String s;
        try {
            s = message.getString();
        } catch (Throwable t) {
            return false;
        }
        int at = s.indexOf(TAG);
        if (at < 0) return false;
        String rest = s.substring(at + TAG.length());
        int sp = rest.indexOf(' ');
        if (sp <= 0) return true;
        String fromName = rest.substring(0, sp);
        String body = rest.substring(sp + 1);
        if (fromName.equalsIgnoreCase(myName())) return true;      // echo of our own whisper
        int colon = body.indexOf(':');
        if (colon < 1) return true;
        String code = body.substring(0, colon);
        String payload = body.substring(colon + 1);
        UUID from = sender != null && sender.id() != null && !sender.name().equalsIgnoreCase(myName()) ? sender.id() : uuidOf(fromName);
        if (from == null) return true;
        byte kind;
        byte[] data = new byte[0];
        switch (code.charAt(0)) {
            case 'm': kind = Proto.MSG; data = Proto.utf8(payload); break;
            case 'c': kind = Proto.CALL; break;
            case 'a': kind = Proto.ACCEPT; break;
            case 'd': kind = Proto.DECLINE; break;
            case 'e': kind = Proto.END; break;
            case 'b': kind = Proto.BUSY; break;
            case 's': {
                kind = Proto.STATE;
                byte f = 0;
                try {
                    f = Byte.parseByte(code.substring(1));
                } catch (Exception ignored) { }
                data = new byte[]{f};
                break;
            }
            default: return true;
        }
        final byte k = kind;
        final byte[] d = data;
        MinecraftClient.getInstance().execute(() -> Phone.I.onPacket(from, fromName, k, d, false));
        return true;
    }

    // ------------------------------------------------------------------ helpers

    public static String myName() {
        return MinecraftClient.getInstance().getSession().getUsername();
    }

    public static String nameOf(UUID id) {
        if (EchoBot.ID.equals(id)) return EchoBot.NAME;
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc.getNetworkHandler() != null) {
            PlayerListEntry e = mc.getNetworkHandler().getPlayerListEntry(id);
            if (e != null) return e.getProfile().name();
        }
        return null;
    }

    public static UUID uuidOf(String name) {
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc.getNetworkHandler() == null || name == null) return null;
        String n = name.toLowerCase(Locale.ROOT);
        for (PlayerListEntry e : mc.getNetworkHandler().getPlayerList()) {
            if (e.getProfile().name().toLowerCase(Locale.ROOT).equals(n)) return e.getProfile().id();
        }
        return null;
    }

    private PhoneNet() { }
}
