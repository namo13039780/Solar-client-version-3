package dev.pocketphone.net;

import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.fabricmc.fabric.api.networking.v1.PayloadTypeRegistry;
import net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents;
import net.fabricmc.fabric.api.networking.v1.ServerPlayNetworking;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.network.ServerPlayerEntity;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Server half of the phone network: it only forwards phone packets from one player to another.
 * Runs on a dedicated Fabric server that has Pocket Phone installed, and on the integrated server
 * (singleplayer / Open to LAN), so voice, video and photos work there.
 */
public final class PhoneServer {
    private static final Set<UUID> PHONES = new LinkedHashSet<>();
    private static final Map<UUID, long[]> RATE = new HashMap<>();   // {windowStartMs, packets, bytes}
    private static boolean dirty;
    private static int ticks;

    public static void init() {
        PayloadTypeRegistry.playC2S().registerLarge(PhonePacket.ID, PhonePacket.CODEC, PhonePacket.MAX_DATA + 64);
        PayloadTypeRegistry.playS2C().registerLarge(PhonePacket.ID, PhonePacket.CODEC, PhonePacket.MAX_DATA + 64);
        ServerPlayNetworking.registerGlobalReceiver(PhonePacket.ID, (p, ctx) -> onPacket(ctx.server(), ctx.player(), p));
        ServerPlayConnectionEvents.DISCONNECT.register((handler, server) -> server.execute(() -> {
            UUID id = handler.player.getUuid();
            RATE.remove(id);
            if (PHONES.remove(id)) dirty = true;
        }));
        ServerTickEvents.END_SERVER_TICK.register(PhoneServer::tick);
    }

    private static void tick(MinecraftServer server) {
        if (++ticks % 40 == 0) {
            // forget phones of players that left without a disconnect event (world switch etc.)
            if (PHONES.removeIf(id -> server.getPlayerManager().getPlayer(id) == null)) dirty = true;
        }
        if (dirty) {
            dirty = false;
            broadcastPresence(server);
        }
    }

    private static boolean allow(UUID id, int bytes) {
        long now = System.currentTimeMillis();
        long[] r = RATE.computeIfAbsent(id, k -> new long[3]);
        if (now - r[0] > 1000) {
            r[0] = now;
            r[1] = 0;
            r[2] = 0;
        }
        r[1]++;
        r[2] += bytes;
        return r[1] <= 150 && r[2] <= 4_500_000;
    }

    private static void onPacket(MinecraftServer server, ServerPlayerEntity from, PhonePacket p) {
        if (!allow(from.getUuid(), p.data().length)) return;
        if (p.kind() == Proto.HELLO) {
            PHONES.add(from.getUuid());
            dirty = true;
            return;
        }
        ServerPlayerEntity to = server.getPlayerManager().getPlayer(p.peer());
        if (to != null && to != from && ServerPlayNetworking.canSend(to, PhonePacket.ID)) {
            ServerPlayNetworking.send(to, new PhonePacket(from.getUuid(), p.kind(), p.data()));
        } else if (p.kind() == Proto.CALL || p.kind() == Proto.MSG || p.kind() == Proto.PHOTO) {
            ServerPlayNetworking.send(from, new PhonePacket(p.peer(), Proto.UNREACHABLE, new byte[]{p.kind()}));
        }
    }

    private static void broadcastPresence(MinecraftServer server) {
        List<UUID> ids = new ArrayList<>(PHONES);
        byte[] data = Proto.uuids(ids);
        for (UUID id : ids) {
            ServerPlayerEntity pl = server.getPlayerManager().getPlayer(id);
            if (pl != null && ServerPlayNetworking.canSend(pl, PhonePacket.ID)) {
                ServerPlayNetworking.send(pl, new PhonePacket(Proto.SERVER, Proto.PRESENCE, data));
            }
        }
    }

    private PhoneServer() { }
}
