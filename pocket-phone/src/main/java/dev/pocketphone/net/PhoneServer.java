package dev.pocketphone.net;

import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.fabricmc.fabric.api.networking.v1.PayloadTypeRegistry;
import net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents;
import net.fabricmc.fabric.api.networking.v1.ServerPlayNetworking;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;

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
        PayloadTypeRegistry.serverboundPlay().registerLarge(PhonePacket.ID, PhonePacket.CODEC, PhonePacket.MAX_DATA + 64);
        PayloadTypeRegistry.clientboundPlay().registerLarge(PhonePacket.ID, PhonePacket.CODEC, PhonePacket.MAX_DATA + 64);
        ServerPlayNetworking.registerGlobalReceiver(PhonePacket.ID, (p, ctx) -> onPacket(ctx.server(), ctx.player(), p));
        ServerPlayConnectionEvents.DISCONNECT.register((handler, server) -> server.execute(() -> {
            UUID id = handler.player.getUUID();
            RATE.remove(id);
            if (PHONES.remove(id)) dirty = true;
        }));
        ServerTickEvents.END_SERVER_TICK.register(PhoneServer::tick);
    }

    private static void tick(MinecraftServer server) {
        if (++ticks % 40 == 0) {
            // forget phones of players that left without a disconnect event (world switch etc.)
            if (PHONES.removeIf(id -> server.getPlayerList().getPlayer(id) == null)) dirty = true;
        }
        if (dirty) {
            dirty = false;
            broadcastPresence(server);
        }
        if (ticks % 20 == 0 && !PHONES.isEmpty()) broadcastPositions(server);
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

    private static void onPacket(MinecraftServer server, ServerPlayer from, PhonePacket p) {
        if (!allow(from.getUUID(), p.data().length)) return;
        if (p.kind() == Proto.HELLO) {
            PHONES.add(from.getUUID());
            dirty = true;
            return;
        }
        if (Proto.SERVER.equals(p.peer()) && (p.kind() == Proto.POST || p.kind() == Proto.LIKE)) {
            // a Pixgram post / like goes to everybody who has the phone
            for (UUID id : PHONES) {
                ServerPlayer pl = server.getPlayerList().getPlayer(id);
                if (pl != null && pl != from && ServerPlayNetworking.canSend(pl, PhonePacket.ID)) {
                    ServerPlayNetworking.send(pl, new PhonePacket(from.getUUID(), p.kind(), p.data()));
                }
            }
            return;
        }
        ServerPlayer to = server.getPlayerList().getPlayer(p.peer());
        if (to != null && to != from && ServerPlayNetworking.canSend(to, PhonePacket.ID)) {
            ServerPlayNetworking.send(to, new PhonePacket(from.getUUID(), p.kind(), p.data()));
        } else if (p.kind() == Proto.CALL || p.kind() == Proto.MSG || p.kind() == Proto.PHOTO) {
            ServerPlayNetworking.send(from, new PhonePacket(p.peer(), Proto.UNREACHABLE, new byte[]{p.kind()}));
        }
    }

    /** Once a second: where every player is, so the Maps app can show far-away friends. */
    private static void broadcastPositions(MinecraftServer server) {
        try {
            java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
            java.io.DataOutputStream out = new java.io.DataOutputStream(bos);
            List<ServerPlayer> all = server.getPlayerList().getPlayers();
            out.writeInt(all.size());
            for (ServerPlayer pl : all) {
                out.writeLong(pl.getUUID().getMostSignificantBits());
                out.writeLong(pl.getUUID().getLeastSignificantBits());
                out.writeUTF(pl.getGameProfile().name());
                out.writeInt((int) Math.floor(pl.getX()));
                out.writeInt((int) Math.floor(pl.getZ()));
                out.writeUTF(pl.level().dimension().identifier().toString());
            }
            byte[] data = bos.toByteArray();
            for (UUID id : PHONES) {
                ServerPlayer pl = server.getPlayerList().getPlayer(id);
                if (pl != null && ServerPlayNetworking.canSend(pl, PhonePacket.ID)) {
                    ServerPlayNetworking.send(pl, new PhonePacket(Proto.SERVER, Proto.POSITIONS, data));
                }
            }
        } catch (Exception ignored) { }
    }

    private static void broadcastPresence(MinecraftServer server) {
        List<UUID> ids = new ArrayList<>(PHONES);
        byte[] data = Proto.uuids(ids);
        for (UUID id : ids) {
            ServerPlayer pl = server.getPlayerList().getPlayer(id);
            if (pl != null && ServerPlayNetworking.canSend(pl, PhonePacket.ID)) {
                ServerPlayNetworking.send(pl, new PhonePacket(Proto.SERVER, Proto.PRESENCE, data));
            }
        }
    }

    private PhoneServer() { }
}
