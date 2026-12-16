package dev.pocketphone.net;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Message kinds used by the phone, shared by client and server. */
public final class Proto {
    public static final byte MSG = 1;          // utf-8 text
    public static final byte PHOTO = 2;        // jpeg bytes
    public static final byte CALL = 10;        // ring the other phone
    public static final byte ACCEPT = 11;
    public static final byte DECLINE = 12;
    public static final byte END = 13;
    public static final byte BUSY = 14;
    public static final byte STATE = 15;       // 1 byte: bit0 = mic on, bit1 = camera on
    public static final byte VOICE = 20;       // compressed audio frame
    public static final byte VIDEO = 21;       // jpeg video frame
    public static final byte HELLO = 30;       // client -> server: "I have the phone"
    public static final byte PRESENCE = 31;    // server -> client: list of players that have the phone
    public static final byte UNREACHABLE = 32; // server -> client: that player can't receive it
    public static final byte POST = 40;        // Pixgram post (to SERVER = everyone with the phone)
    public static final byte LIKE = 41;        // like / unlike a post (to SERVER = everyone)
    public static final byte POSITIONS = 42;   // server -> client: where every player is (for Maps)

    public static final UUID SERVER = new UUID(0L, 0L);

    public static byte[] utf8(String s) {
        return s.getBytes(StandardCharsets.UTF_8);
    }

    public static String str(byte[] b) {
        return new String(b, StandardCharsets.UTF_8);
    }

    public static byte[] uuids(List<UUID> ids) {
        ByteBuffer bb = ByteBuffer.allocate(ids.size() * 16);
        for (UUID u : ids) {
            bb.putLong(u.getMostSignificantBits());
            bb.putLong(u.getLeastSignificantBits());
        }
        return bb.array();
    }

    public static List<UUID> uuids(byte[] data) {
        List<UUID> out = new ArrayList<>();
        ByteBuffer bb = ByteBuffer.wrap(data);
        while (bb.remaining() >= 16) out.add(new UUID(bb.getLong(), bb.getLong()));
        return out;
    }

    private Proto() { }
}
