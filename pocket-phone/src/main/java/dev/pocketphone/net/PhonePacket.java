package dev.pocketphone.net;

import net.minecraft.network.RegistryByteBuf;
import net.minecraft.network.codec.PacketCodec;
import net.minecraft.network.packet.CustomPayload;
import net.minecraft.util.Identifier;

import java.util.UUID;

/**
 * One phone message.
 * Client -> server: {@code peer} is the player it is meant for.
 * Server -> client: {@code peer} is the player who sent it.
 */
public record PhonePacket(UUID peer, byte kind, byte[] data) implements CustomPayload {
    public static final int MAX_DATA = 3 * 1024 * 1024;
    public static final Id<PhonePacket> ID = new Id<>(Identifier.of("pocketphone", "phone"));
    public static final PacketCodec<RegistryByteBuf, PhonePacket> CODEC = PacketCodec.of(PhonePacket::write, PhonePacket::read);

    private void write(RegistryByteBuf buf) {
        buf.writeUuid(peer);
        buf.writeByte(kind);
        buf.writeByteArray(data);
    }

    private static PhonePacket read(RegistryByteBuf buf) {
        UUID peer = buf.readUuid();
        byte kind = buf.readByte();
        byte[] data = buf.readByteArray(MAX_DATA);
        return new PhonePacket(peer, kind, data);
    }

    @Override
    public Id<? extends CustomPayload> getId() {
        return ID;
    }
}
