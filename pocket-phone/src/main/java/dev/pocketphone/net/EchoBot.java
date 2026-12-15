package dev.pocketphone.net;

import dev.pocketphone.Phone;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.UUID;

/**
 * A built-in test contact. It answers calls, sends your own voice and camera back to you and replies to
 * messages, so you can try the phone (microphone, camera, chat) alone in singleplayer.
 */
public final class EchoBot {
    public static final UUID ID = UUID.fromString("5017a7c1-0000-4000-8000-00000000ec40");
    public static final String NAME = "Echo Test";

    private record Pending(long at, byte kind, byte[] data) { }

    private static final List<Pending> QUEUE = new ArrayList<>();
    private static boolean inCall;

    static void receive(byte kind, byte[] data) {
        long now = System.currentTimeMillis();
        switch (kind) {
            case Proto.MSG -> QUEUE.add(new Pending(now + 900, Proto.MSG, Proto.utf8("echo: " + Proto.str(data))));
            case Proto.PHOTO -> {
                QUEUE.add(new Pending(now + 900, Proto.MSG, Proto.utf8("nice photo! sending it back")));
                QUEUE.add(new Pending(now + 1400, Proto.PHOTO, data));
            }
            case Proto.CALL -> {
                inCall = true;
                QUEUE.add(new Pending(now + 1800, Proto.ACCEPT, new byte[0]));
                QUEUE.add(new Pending(now + 1900, Proto.STATE, new byte[]{3}));
            }
            case Proto.END, Proto.DECLINE -> inCall = false;
            case Proto.ACCEPT -> {
                inCall = true;
                QUEUE.add(new Pending(now + 100, Proto.STATE, new byte[]{3}));
            }
            // your own voice and camera come straight back, like a mirror
            case Proto.VOICE, Proto.VIDEO -> {
                if (inCall) Phone.I.onPacket(ID, NAME, kind, data, true);
            }
            default -> { }
        }
    }

    static void tick() {
        if (QUEUE.isEmpty()) return;
        long now = System.currentTimeMillis();
        List<Pending> due = new ArrayList<>();
        for (Iterator<Pending> it = QUEUE.iterator(); it.hasNext(); ) {
            Pending p = it.next();
            if (p.at <= now) {
                due.add(p);
                it.remove();
            }
        }
        for (Pending p : due) {
            if ((p.kind == Proto.ACCEPT || p.kind == Proto.STATE) && !inCall) continue;
            Phone.I.onPacket(ID, NAME, p.kind, p.data, true);
        }
    }

    private EchoBot() { }
}
