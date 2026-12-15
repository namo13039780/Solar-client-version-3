package dev.pocketphone.net;

import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.Identifier;

import java.util.UUID;

/**
 * One phone message.
 * Client -> server: {@code peer} is the player it is meant for.
 * Server -> client: {@code peer} is the player who sent it.
 */
public record PhonePacket(UUID peer, byte kind, byte[] data) implements CustomPacketPayload {
    public static final int MAX_DATA = 3 * 1024 * 1024;
    public static final CustomPacketPayload.Type<PhonePacket> ID = new CustomPacketPayload.Type<>(Identifier.fromNamespaceAndPath("pocketphone", "phone"));
    public static final StreamCodec<RegistryFriendlyByteBuf, PhonePacket> CODEC = CustomPacketPayload.codec(PhonePacket::write, PhonePacket::read);

    private void write(RegistryFriendlyByteBuf buf) {
        buf.writeUUID(peer);
        buf.writeByte(kind);
        buf.writeByteArray(data);
    }

    private static PhonePacket read(RegistryFriendlyByteBuf buf) {
        UUID peer = buf.readUUID();
        byte kind = buf.readByte();
        byte[] data = buf.readByteArray(MAX_DATA);
        return new PhonePacket(peer, kind, data);
    }

    @Override
    public CustomPacketPayload.Type<? extends CustomPacketPayload> type() {
        return ID;
    }
}
