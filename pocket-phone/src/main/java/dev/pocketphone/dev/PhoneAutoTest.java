package dev.pocketphone.dev;

import dev.pocketphone.PocketPhone;
import dev.pocketphone.Phone;
import dev.pocketphone.media.PhoneCamera;
import dev.pocketphone.media.Photos;
import dev.pocketphone.media.Voice;
import dev.pocketphone.net.EchoBot;
import dev.pocketphone.net.PhoneNet;
import net.minecraft.client.Minecraft;
import net.minecraft.client.CameraType;
import net.minecraft.client.Screenshot;

import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

/**
 * Developer self-test, only active with -Dpocketphone.autotest=solo|alice|bob (never in normal play).
 * Drives the phone through every app and saves screenshots.
 */
public final class PhoneAutoTest {
    private static final String MODE = System.getProperty("pocketphone.autotest");
    private static int t = -1;

    public static boolean active() {
        return MODE != null;
    }

    private static void shot(Minecraft mc, String name) {
        Screenshot.grab(mc.gameDirectory, "phonetest_" + MODE + "_" + name + ".png", mc.getMainRenderTarget(), 1, m -> { });
        PocketPhone.LOGGER.info("[phonetest] shot {} app={} call={} relay={} voiceSent={} voiceRecv={} users={}",
                name, Phone.I.app, Phone.I.call == null ? "-" : Phone.I.call.state, PhoneNet.relay(), Voice.framesSent, Voice.framesReceived, Phone.I.phoneUsers.size());
    }

    private static UUID other(Minecraft mc, String name) {
        UUID id = PhoneNet.uuidOf(name);
        return id;
    }

    public static void tick(Minecraft mc) {
        if (MODE == null || mc.player == null || mc.getConnection() == null) return;
        t++;
        Phone p = Phone.I;
        // Alice waits for Bob before starting her script
        if ("alice".equals(MODE) && t > 30 && PhoneNet.uuidOf("Bob") == null) t = 30;
        switch (MODE) {
            case "solo" -> solo(mc, p);
            case "alice" -> alice(mc, p);
            case "bob" -> bob(mc, p);
            case "arm" -> arm(mc, p);
            default -> { }
        }
    }

    private static final float[][] ARMS = {
            {-0.12f, -0.30f, -0.04f, -55}, {-0.14f, -0.26f, 0.02f, -40}, {-0.10f, -0.34f, 0.04f, -30}, {-0.16f, -0.22f, -0.06f, -60},
            {-0.08f, -0.28f, 0.06f, -20}, {-0.20f, -0.30f, 0.00f, -45}, {-0.12f, -0.38f, 0.08f, -50}, {-0.18f, -0.18f, -0.02f, -35}};

    private static void arm(Minecraft mc, Phone p) {
        if (t == 20) cmd(mc, "item replace entity @s weapon.offhand with minecraft:torch");
        if (t == 40) {
            p.takeOut();
            p.unfocus();
        }
        int i = (t - 70) / 20;
        if (t >= 70 && i < ARMS.length && (t - 70) % 20 == 0) {
            float[] a = ARMS[i];
            dev.pocketphone.render.PhoneRenderer.armX = a[0];
            dev.pocketphone.render.PhoneRenderer.armY = a[1];
            dev.pocketphone.render.PhoneRenderer.armZ = a[2];
            dev.pocketphone.render.PhoneRenderer.armYaw = a[3];
        }
        if (t >= 70 && i < ARMS.length && (t - 70) % 20 == 15) shot(mc, "arm" + i);
        if (t == 70 + ARMS.length * 20 + 10) mc.stop();
    }

    private static void cmd(Minecraft mc, String c) {
        mc.getConnection().sendCommand(c);
    }

    private static void solo(Minecraft mc, Phone p) {
        switch (t) {
            case 20 -> {
                cmd(mc, "item replace entity @s weapon.offhand with minecraft:torch");
                cmd(mc, "item replace entity @s weapon.mainhand with minecraft:diamond_sword");
                cmd(mc, "time set 1000");
            }
            case 60 -> shot(mc, "00_before");
            case 70 -> p.takeOut();
            case 100 -> shot(mc, "01_home_mouse");
            case 105 -> p.unfocus();
            case 125 -> shot(mc, "02_held");
            case 130 -> {
                p.focus();
                p.open(Phone.App.CONTACTS);
            }
            case 150 -> shot(mc, "03_contacts");
            case 155 -> {
                p.openChat(EchoBot.ID, EchoBot.NAME);
                p.sendText(EchoBot.ID, EchoBot.NAME, "hi from the phone! สวัสดี");
            }
            case 165 -> p.sendText(EchoBot.ID, EchoBot.NAME, "this is a longer message to check that the bubbles wrap nicely over lines");
            case 200 -> shot(mc, "04_chat");
            case 205 -> {
                p.open(Phone.App.CAMERA);
                PhoneCamera.front = true;
            }
            case 230 -> shot(mc, "05_selfie");
            case 232 -> PhoneCamera.takePhoto(path -> PocketPhone.LOGGER.info("[phonetest] photo saved {}", path));
            case 240 -> PhoneCamera.front = false;
            case 260 -> shot(mc, "06_rear");
            case 265 -> p.open(Phone.App.PHOTOS);
            case 290 -> shot(mc, "07_photos");
            case 295 -> {
                List<Path> l = Photos.list();
                if (!l.isEmpty()) {
                    p.openChat(EchoBot.ID, EchoBot.NAME);
                    p.sendPhoto(EchoBot.ID, EchoBot.NAME, l.get(0));
                }
            }
            case 340 -> shot(mc, "08_chat_photo");
            case 345 -> p.startCall(EchoBot.ID, EchoBot.NAME);
            case 360 -> shot(mc, "09_dialing");
            case 345 + 70 -> shot(mc, "10_call");
            case 345 + 75 -> p.focus();
            case 345 + 110 -> shot(mc, "11_call_mouse");
            case 345 + 115 -> p.hangUp();
            case 345 + 125 -> shot(mc, "12_ended");
            case 500 -> {
                p.open(Phone.App.SETTINGS);
            }
            case 520 -> shot(mc, "13_settings");
            case 525 -> p.putAway();
            case 560 -> shot(mc, "14_away");
            case 565 -> {
                mc.options.setCameraType(CameraType.THIRD_PERSON_BACK);
                p.takeOut();
                p.unfocus();
            }
            case 600 -> shot(mc, "15_third_person");
            case 605 -> mc.options.setCameraType(CameraType.THIRD_PERSON_FRONT);
            case 625 -> shot(mc, "16_third_person_front");
            case 630 -> {
                mc.options.setCameraType(CameraType.FIRST_PERSON);
                p.putAway();
            }
            case 660 -> mc.stop();
            default -> { }
        }
    }

    private static void alice(Minecraft mc, Phone p) {
        UUID bob = other(mc, "Bob");
        switch (t) {
            case 20 -> {
                cmd(mc, "item replace entity @s weapon.offhand with minecraft:shield");
                cmd(mc, "time set 6000");
            }
            case 200 -> {
                if (bob == null) PocketPhone.LOGGER.warn("[phonetest] Bob not online");
                p.takeOut();
            }
            case 220 -> {
                if (bob != null) {
                    p.openChat(bob, "Bob");
                    p.sendText(bob, "Bob", "Hey Bob! wanna duel?");
                }
            }
            case 240 -> p.open(Phone.App.CAMERA);
            case 262 -> PhoneCamera.takePhoto(path -> PocketPhone.LOGGER.info("[phonetest] photo {}", path));
            case 285 -> {
                List<Path> l = Photos.list();
                if (bob != null && !l.isEmpty()) {
                    p.sendPhoto(bob, "Bob", l.get(0));
                    p.openChat(bob, "Bob");
                }
            }
            case 300 -> shot(mc, "01_chat");
            case 310 -> {
                if (bob != null) p.startCall(bob, "Bob");
            }
            case 330 -> shot(mc, "02_dialing");
            case 450 -> shot(mc, "03_in_call");
            case 520 -> shot(mc, "04_in_call_later");
            case 530 -> p.toggleCam();
            case 560 -> shot(mc, "05_my_cam_off");
            case 600 -> p.hangUp();
            case 620 -> shot(mc, "06_ended");
            case 700 -> mc.stop();
            default -> { }
        }
    }

    private static int ringingSince = -1, msgAt = -1, activeAt = -1, camOffAt = -1, endedAt = -1;

    private static void bob(Minecraft mc, Phone p) {
        if (t == 20) cmd(mc, "item replace entity @s weapon.offhand with minecraft:torch");
        if (t == 40) {
            p.takeOut();
            p.unfocus();
        }
        if (msgAt < 0 && p.unreadTotal() > 0) msgAt = t;
        if (msgAt >= 0 && t == msgAt + 15) shot(mc, "01_message_banner");
        if (msgAt >= 0 && t == msgAt + 20) p.open(Phone.App.MESSAGES);
        if (msgAt >= 0 && t == msgAt + 40) shot(mc, "02_messages");
        if (p.call != null && p.call.state == Phone.Call.S.RINGING && ringingSince < 0) ringingSince = t;
        if (ringingSince >= 0 && t == ringingSince + 20) shot(mc, "03_incoming");
        if (ringingSince >= 0 && t == ringingSince + 40) p.acceptCall();
        if (p.call != null && p.call.state == Phone.Call.S.ACTIVE && activeAt < 0) activeAt = t;
        if (activeAt >= 0 && t == activeAt + 80) shot(mc, "04_in_call");
        if (activeAt >= 0 && t == activeAt + 85) p.focus();
        if (activeAt >= 0 && t == activeAt + 110) shot(mc, "05_in_call_mouse");
        if (p.call != null && p.call.state == Phone.Call.S.ACTIVE && !p.call.remoteCam && camOffAt < 0) camOffAt = t;
        if (camOffAt >= 0 && t == camOffAt + 25) shot(mc, "06_alice_cam_off");
        if (p.call != null && p.call.state == Phone.Call.S.ENDED && endedAt < 0) endedAt = t;
        if (endedAt >= 0 && t == endedAt + 10) shot(mc, "07_ended");
        if (endedAt >= 0 && t == endedAt + 80) mc.stop();
        if (t > 4000) mc.stop();
    }


    private PhoneAutoTest() { }
}
