package dev.pocketphone;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.reflect.TypeToken;
import dev.pocketphone.PocketPhone;
import dev.pocketphone.PhoneConfig;
import dev.pocketphone.media.ImageTex;
import dev.pocketphone.media.Jpeg;
import dev.pocketphone.media.PhoneCamera;
import dev.pocketphone.media.Photos;
import dev.pocketphone.media.Voice;
import dev.pocketphone.net.EchoBot;
import dev.pocketphone.net.PhoneNet;
import dev.pocketphone.net.Proto;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.client.resources.DefaultPlayerSkin;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.core.Holder;
import net.minecraft.sounds.SoundSource;
import net.minecraft.sounds.SoundEvent;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.resources.Identifier;
import org.lwjgl.glfw.GLFW;

import java.io.Reader;
import java.io.Writer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Everything the phone knows: is it out, which app, chats, the current call. Lives on the game thread. */
public final class Phone {
    public static final Phone I = new Phone();

    public enum App { HOME, MESSAGES, CHAT, CONTACTS, CALL, CAMERA, PHOTOS, PHOTO, SETTINGS, FEED, NEW_POST, MAP }

    public static final class Msg {
        public boolean me;
        public long time;
        public String text;
        public String photo;     // file path of a photo, or null
    }

    public static final class Convo {
        public UUID id;
        public String name;
        public List<Msg> msgs = new ArrayList<>();
        public int unread;
        public long last;
    }

    public static final class Call {
        public enum S { DIALING, RINGING, ACTIVE, ENDED }

        public UUID peer;
        public String name;
        public S state;
        public boolean outgoing;
        public long started = System.currentTimeMillis(), connected, ended;
        public String endText = "";
        public boolean mic = true, cam = true, speaker = true;
        public boolean remoteMic = true, remoteCam = true;
    }

    // ---------------------------------------------------------------- keys
    public static final KeyMapping.Category KEY_CATEGORY = KeyMapping.Category.register(Identifier.fromNamespaceAndPath("pocketphone", "phone"));
    public static KeyMapping keyPhone, keyFocus;

    // ---------------------------------------------------------------- hand / screen state
    public boolean out;
    public float raise, prevRaise;           // 0 = in pocket, 1 = in hand
    public float focusAnim, prevFocusAnim;   // 0 = held low, 1 = held up in front (mouse mode)
    public float shake;                      // vibration when ringing
    public App app = App.HOME;
    public App returnApp = App.HOME;
    public UUID chatWith;
    public String draft = "";
    public boolean typing;
    public float scroll, scrollTarget;
    public Path viewing;
    public UUID sendPhotoTo;
    public boolean pickForPost;             // picking a photo for a Pixgram post                 // picking a photo from the gallery to send to this chat
    public long flashUntil;                  // camera shutter flash
    public String toast;                     // small text shown on the phone
    public long toastUntil;

    // banner (top of phone / HUD when phone is away)
    public String bannerTitle, bannerText;
    public UUID bannerPeer;
    public long bannerUntil;

    public final dev.pocketphone.ui.Ui ui = new dev.pocketphone.ui.Ui();

    // ---------------------------------------------------------------- data
    public final Map<UUID, Convo> convos = new LinkedHashMap<>();
    public final Set<UUID> phoneUsers = new HashSet<>();
    public Call call;
    private String dataKey;
    private long saveAt;

    // ---------------------------------------------------------------- media
    public final ImageTex remoteVideo = new ImageTex("remote");
    private final ConcurrentLinkedQueue<byte[]> videoOut = new ConcurrentLinkedQueue<>();
    private final ConcurrentLinkedQueue<Runnable> main = new ConcurrentLinkedQueue<>();
    private final ExecutorService decoder = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "PocketPhone-Decode");
        t.setDaemon(true);
        return t;
    });
    private volatile boolean decoding;
    private int ringTick;

    private Phone() { }

    public static void initClient() {
        keyPhone = KeyMappingHelper.registerKeyMapping(new KeyMapping("key.pocketphone.phone", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_J, KEY_CATEGORY));
        keyFocus = KeyMappingHelper.registerKeyMapping(new KeyMapping("key.pocketphone.phone_mouse", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_LEFT_ALT, KEY_CATEGORY));
        PhoneNet.init();
        net.fabricmc.fabric.api.client.rendering.v1.LivingEntityRenderLayerRegistrationCallback.EVENT.register((type, renderer, helper, ctx) -> {
            if (renderer instanceof net.minecraft.client.renderer.entity.player.AvatarRenderer<?> pr) {
                @SuppressWarnings("unchecked")
                var c = (net.minecraft.client.renderer.entity.RenderLayerParent<net.minecraft.client.renderer.entity.state.AvatarRenderState,
                        net.minecraft.client.model.player.PlayerModel>) (Object) pr;
                helper.register(new dev.pocketphone.render.PhoneRenderLayer(c));
            }
        });
    }

    // ================================================================= frame / tick

    public void tick(Minecraft mc) {
        prevRaise = raise;
        prevFocusAnim = focusAnim;
        boolean on = PhoneConfig.on() && mc.player != null;
        if (!on && out) putAway();
        if (on) {
            while (keyPhone.consumeClick()) toggle();
            while (keyFocus.consumeClick()) {
                if (out) focus();
            }
        } else {
            while (keyPhone.consumeClick()) { }
            while (keyFocus.consumeClick()) { }
        }
        boolean focused = mc.screen instanceof PhoneScreen;
        raise = approach(raise, out ? 1f : 0f, out ? 0.16f : 0.2f);
        focusAnim = approach(focusAnim, out && focused ? 1f : 0f, 0.2f);
        shake = call != null && call.state == Call.S.RINGING ? shake + 1 : 0;
        scroll += (scrollTarget - scroll) * 0.45f;

        PhoneNet.tick();
        Social.I.tickMap();
        tickCall(mc);

        // send queued voice / video
        if (call != null && call.state == Call.S.ACTIVE) {
            byte[] f;
            int n = 0;
            while (n++ < 6 && (f = Voice.pollOutgoing()) != null) PhoneNet.send(call.peer, call.name, Proto.VOICE, f);
            byte[] v = null, x;
            while ((x = videoOut.poll()) != null) v = x;
            if (v != null && call.cam) PhoneNet.send(call.peer, call.name, Proto.VIDEO, v);
        } else {
            videoOut.clear();
        }
        if (PhoneConfig.I != null) {
            Voice.volume = (float) (PhoneConfig.I.callVolume.get() / 100.0) * mc.options.getSoundSourceVolume(SoundSource.MASTER)
                    * mc.options.getSoundSourceVolume(SoundSource.VOICE) * (call != null && !call.speaker ? 0.4f : 1f);
            Voice.micGain = (float) (PhoneConfig.I.micGain.get() / 100.0);
        }
        if (saveAt != 0 && System.currentTimeMillis() > saveAt) {
            saveAt = 0;
            save();
        }
    }

    /** Called every frame on the render thread. */
    public void frame() {
        Runnable r;
        while ((r = main.poll()) != null) r.run();
        Photos.pump();
    }

    private static float approach(float v, float t, float s) {
        return v < t ? Math.min(t, v + s) : Math.max(t, v - s);
    }

    public float raise(float tick) {
        float r = prevRaise + (raise - prevRaise) * tick;
        return r * r * (3 - 2 * r);
    }

    public float focus(float tick) {
        float f = prevFocusAnim + (focusAnim - prevFocusAnim) * tick;
        return f * f * (3 - 2 * f);
    }

    public boolean visible() {
        return raise > 0.001f || prevRaise > 0.001f;
    }

    // ================================================================= hand

    public void toggle() {
        if (!out) takeOut();
        else putAway();
    }

    public void takeOut() {
        Minecraft mc = Minecraft.getInstance();
        if (!PhoneConfig.on() || mc.player == null) return;
        out = true;
        if (call != null && call.state != Call.S.ENDED) app = App.CALL;
        play(SoundEvents.ARMOR_EQUIP_GENERIC, 1.6f, 0.4f);
        if (PhoneConfig.I.focusOnOpen.get() && !(call != null && call.state == Call.S.ACTIVE)) focus();
    }

    public void putAway() {
        out = false;
        typing = false;
        Minecraft mc = Minecraft.getInstance();
        if (mc.screen instanceof PhoneScreen) mc.setScreen(null);
    }

    public void focus() {
        Minecraft mc = Minecraft.getInstance();
        if (out && mc.screen == null) mc.setScreen(new PhoneScreen());
    }

    public void unfocus() {
        Minecraft mc = Minecraft.getInstance();
        typing = false;
        if (mc.screen instanceof PhoneScreen) mc.setScreen(null);
    }

    public void open(App a) {
        if (a == App.CHAT || a == App.CAMERA || a == App.PHOTO) scrollTarget = scroll = 0;
        if (a != App.CHAT) typing = false;
        if (a == App.MESSAGES || a == App.CONTACTS || a == App.PHOTOS || a == App.HOME) {
            scrollTarget = scroll = 0;
        }
        app = a;
    }

    public void openChat(UUID id, String name) {
        chatWith = id;
        Convo c = convo(id, name);
        c.unread = 0;
        draft = "";
        open(App.CHAT);
        scroll = scrollTarget = 0;
        typing = false;
    }

    public void home() {
        if (call != null && call.state != Call.S.ENDED && app == App.CALL) {
            returnApp = App.HOME;
        }
        typing = false;
        sendPhotoTo = null;
        open(App.HOME);
    }

    public void back() {
        typing = false;
        switch (app) {
            case CHAT -> open(App.MESSAGES);
            case PHOTO -> open(App.PHOTOS);
            case PHOTOS -> {
                if (pickForPost) {
                    pickForPost = false;
                    open(App.NEW_POST);
                } else if (sendPhotoTo != null) {
                    UUID id = sendPhotoTo;
                    sendPhotoTo = null;
                    Convo c = convos.get(id);
                    openChat(id, c != null ? c.name : PhoneNet.nameOf(id));
                } else open(App.HOME);
            }
            case CONTACTS, MESSAGES, CAMERA, SETTINGS, FEED, MAP -> open(App.HOME);
            case NEW_POST -> open(App.FEED);
            case CALL -> open(returnApp == App.CALL ? App.HOME : returnApp);
            default -> { }
        }
    }

    public void shutdown() {
        if (call != null && call.state != Call.S.ENDED) hangUp();
        putAway();
    }

    // ================================================================= contacts

    public record Contact(UUID id, String name, boolean hasPhone) { }

    public List<Contact> contacts() {
        Minecraft mc = Minecraft.getInstance();
        List<Contact> out = new ArrayList<>();
        if (mc.getConnection() != null && mc.player != null) {
            for (PlayerInfo e : mc.getConnection().getOnlinePlayers()) {
                UUID id = e.getProfile().id();
                if (id == null || id.equals(mc.player.getUUID())) continue;
                out.add(new Contact(id, e.getProfile().name(), phoneUsers.contains(id)));
            }
        }
        out.sort((a, b) -> a.hasPhone != b.hasPhone ? (a.hasPhone ? -1 : 1) : a.name.compareToIgnoreCase(b.name));
        out.add(new Contact(EchoBot.ID, EchoBot.NAME, true));
        return out;
    }

    public boolean isOnline(UUID id) {
        return EchoBot.ID.equals(id) || PhoneNet.nameOf(id) != null;
    }

    public Identifier skin(UUID id) {
        Minecraft mc = Minecraft.getInstance();
        if (EchoBot.ID.equals(id) && mc.player != null) return mc.player.getSkin().body().texturePath();
        if (mc.getConnection() != null && id != null) {
            PlayerInfo e = mc.getConnection().getPlayerInfo(id);
            if (e != null) return e.getSkin().body().texturePath();
        }
        return id != null ? DefaultPlayerSkin.get(id).body().texturePath() : DefaultPlayerSkin.getDefaultTexture();
    }

    public Convo convo(UUID id, String name) {
        Convo c = convos.get(id);
        if (c == null) {
            c = new Convo();
            c.id = id;
            c.name = name != null ? name : "Unknown";
            convos.put(id, c);
        } else if (name != null) {
            c.name = name;
        }
        return c;
    }

    public List<Convo> sortedConvos() {
        List<Convo> l = new ArrayList<>(convos.values());
        l.removeIf(c -> c.msgs.isEmpty());
        l.sort((a, b) -> Long.compare(b.last, a.last));
        return l;
    }

    public int unreadTotal() {
        int n = 0;
        for (Convo c : convos.values()) n += c.unread;
        return n;
    }

    // ================================================================= messages

    public void sendText(UUID to, String name, String text) {
        text = text.strip();
        if (text.isEmpty()) return;
        if (!isOnline(to)) {
            showToast(name + " is offline");
            return;
        }
        if (!PhoneNet.send(to, name, Proto.MSG, Proto.utf8(text))) {
            showToast("Not connected");
            return;
        }
        Msg m = new Msg();
        m.me = true;
        m.time = System.currentTimeMillis();
        m.text = text;
        addMsg(to, name, m);
        play(SoundEvents.NOTE_BLOCK_HAT, 1.8f, 0.25f);
    }

    public void sendPhoto(UUID to, String name, Path photo) {
        if (!PhoneNet.relay() && !EchoBot.ID.equals(to)) {
            showToast("Photos need Pocket Phone on the server");
            return;
        }
        Photos.readForSend(photo, jpg -> {
            if (PhoneNet.send(to, name, Proto.PHOTO, jpg)) {
                Msg m = new Msg();
                m.me = true;
                m.time = System.currentTimeMillis();
                m.photo = photo.toString();
                addMsg(to, name, m);
            } else {
                showToast("Could not send photo");
            }
        });
    }

    private void addMsg(UUID id, String name, Msg m) {
        Convo c = convo(id, name);
        c.msgs.add(m);
        while (c.msgs.size() > 300) c.msgs.remove(0);
        c.last = m.time;
        if (app == App.CHAT && id.equals(chatWith)) scrollTarget = 0;
        saveSoon();
    }

    private void received(UUID from, String name, Msg m) {
        addMsg(from, name, m);
        boolean looking = out && app == App.CHAT && from.equals(chatWith);
        if (!looking) {
            convo(from, name).unread++;
            banner(name, m.photo != null ? "Photo" : m.text, from);
        }
        play(SoundEvents.NOTE_BLOCK_CHIME, 1.5f, 0.55f);
        play(SoundEvents.NOTE_BLOCK_CHIME, 2.0f, 0.45f);
    }

    public void banner(String title, String text, UUID peer) {
        bannerTitle = title;
        bannerText = text;
        bannerPeer = peer;
        bannerUntil = System.currentTimeMillis() + 4000;
    }

    public void showToast(String s) {
        toast = s;
        toastUntil = System.currentTimeMillis() + 2600;
    }

    // ================================================================= calls

    public void startCall(UUID id, String name) {
        if (call != null && call.state != Call.S.ENDED) return;
        if (!isOnline(id)) {
            showToast(name + " is offline");
            return;
        }
        Call c = new Call();
        c.peer = id;
        c.name = name;
        c.outgoing = true;
        c.state = Call.S.DIALING;
        c.cam = PhoneConfig.I.startWithCamera.get();
        c.mic = PhoneConfig.I.startWithMic.get();
        if (!PhoneNet.send(id, name, Proto.CALL, new byte[]{1})) {
            showToast("Not connected");
            return;
        }
        call = c;
        returnApp = app == App.CALL ? App.HOME : app;
        PhoneCamera.front = true;
        remoteVideo.close();
        open(App.CALL);
    }

    public void acceptCall() {
        if (call == null || call.state != Call.S.RINGING) return;
        PhoneNet.send(call.peer, call.name, Proto.ACCEPT, new byte[0]);
        connect();
        if (!out) takeOut();
        open(App.CALL);
    }

    public void declineCall() {
        if (call == null || call.state != Call.S.RINGING) return;
        PhoneNet.send(call.peer, call.name, Proto.DECLINE, new byte[0]);
        endCall("Declined");
    }

    public void hangUp() {
        if (call == null || call.state == Call.S.ENDED) return;
        PhoneNet.send(call.peer, call.name, Proto.END, new byte[0]);
        endCall(call.state == Call.S.ACTIVE ? "Call ended" : "Cancelled");
    }

    public void toggleMic() {
        if (call == null) return;
        call.mic = !call.mic;
        Voice.micOn = call.mic;
        sendState();
    }

    public void toggleCam() {
        if (call == null) return;
        call.cam = !call.cam;
        sendState();
    }

    public void toggleSpeaker() {
        if (call != null) call.speaker = !call.speaker;
    }

    private void sendState() {
        if (call == null || call.state != Call.S.ACTIVE) return;
        byte f = (byte) ((call.mic ? 1 : 0) | (call.cam ? 2 : 0));
        PhoneNet.send(call.peer, call.name, Proto.STATE, new byte[]{f});
    }

    private void connect() {
        call.state = Call.S.ACTIVE;
        call.connected = System.currentTimeMillis();
        Voice.micOn = call.mic;
        if (PhoneNet.relay() || EchoBot.ID.equals(call.peer)) Voice.start();
        sendState();
        play(SoundEvents.NOTE_BLOCK_PLING, 1.8f, 0.4f);
        // walk around while talking, like holding a phone
        if (out && !typing) unfocus();
    }

    private void endCall(String text) {
        if (call == null) return;
        call.state = Call.S.ENDED;
        call.ended = System.currentTimeMillis();
        call.endText = text;
        Voice.stop();
        remoteVideo.close();
        play(SoundEvents.NOTE_BLOCK_BASS, 0.8f, 0.5f);
    }

    private void tickCall(Minecraft mc) {
        if (call == null) return;
        long now = System.currentTimeMillis();
        ringTick++;
        float ringVol = PhoneConfig.I != null ? (float) (PhoneConfig.I.ringVolume.get() / 100.0) : 0.8f;
        switch (call.state) {
            case RINGING -> {
                // ringtone: little bell melody every 2 seconds
                int t = ringTick % 40;
                if (t == 0) play(SoundEvents.NOTE_BLOCK_BELL, 1.19f, ringVol);
                if (t == 3) play(SoundEvents.NOTE_BLOCK_BELL, 1.5f, ringVol);
                if (t == 6) play(SoundEvents.NOTE_BLOCK_BELL, 1.78f, ringVol);
                if (t == 9) play(SoundEvents.NOTE_BLOCK_BELL, 1.5f, ringVol);
                if (now - call.started > 32000) endCall("Missed call");
            }
            case DIALING -> {
                int t = ringTick % 60;
                if (t == 0 || t == 8) play(SoundEvents.NOTE_BLOCK_PLING, 0.85f, ringVol * 0.35f);
                if (now - call.started > 32000) {
                    PhoneNet.send(call.peer, call.name, Proto.END, new byte[0]);
                    endCall("No answer");
                }
            }
            case ACTIVE -> {
                if (!isOnline(call.peer)) endCall("Call lost");
            }
            case ENDED -> {
                if (now - call.ended > 1800) {
                    call = null;
                    if (app == App.CALL) open(returnApp == App.CALL ? App.HOME : returnApp);
                }
            }
        }
    }

    // ================================================================= network in

    public void onPacket(UUID from, String fromName, byte kind, byte[] data, boolean viaRelay) {
        if (from == null) return;
        if (fromName == null) fromName = PhoneNet.nameOf(from);
        if (fromName == null) fromName = "Unknown";
        if (!Proto.SERVER.equals(from) && kind != Proto.UNREACHABLE) phoneUsers.add(from);
        switch (kind) {
            case Proto.PRESENCE -> {
                phoneUsers.clear();
                phoneUsers.addAll(Proto.uuids(data));
            }
            case Proto.MSG -> {
                Msg m = new Msg();
                m.time = System.currentTimeMillis();
                m.text = Proto.str(data);
                received(from, fromName, m);
            }
            case Proto.PHOTO -> {
                Path p = Photos.saveReceived(data);
                Msg m = new Msg();
                m.time = System.currentTimeMillis();
                m.photo = p.toString();
                received(from, fromName, m);
            }
            case Proto.CALL -> {
                if (call != null && call.state != Call.S.ENDED) {
                    if (!from.equals(call.peer)) PhoneNet.send(from, fromName, Proto.BUSY, new byte[0]);
                    return;
                }
                Call c = new Call();
                c.peer = from;
                c.name = fromName;
                c.state = Call.S.RINGING;
                c.cam = PhoneConfig.I == null || PhoneConfig.I.startWithCamera.get();
                c.mic = PhoneConfig.I == null || PhoneConfig.I.startWithMic.get();
                call = c;
                ringTick = -1;
                returnApp = app == App.CALL ? App.HOME : app;
                PhoneCamera.front = true;
                remoteVideo.close();
                if (out) open(App.CALL);
                banner(fromName, "Incoming call...", from);
            }
            case Proto.ACCEPT -> {
                if (call != null && call.state == Call.S.DIALING && from.equals(call.peer)) connect();
            }
            case Proto.DECLINE -> {
                if (call != null && from.equals(call.peer) && call.state != Call.S.ENDED) endCall("Declined");
            }
            case Proto.BUSY -> {
                if (call != null && from.equals(call.peer) && call.state == Call.S.DIALING) endCall("Busy");
            }
            case Proto.END -> {
                if (call != null && from.equals(call.peer) && call.state != Call.S.ENDED) {
                    boolean missed = call.state == Call.S.RINGING;
                    endCall(missed ? "Missed call" : "Call ended");
                }
            }
            case Proto.STATE -> {
                if (call != null && from.equals(call.peer) && data.length > 0) {
                    call.remoteMic = (data[0] & 1) != 0;
                    call.remoteCam = (data[0] & 2) != 0;
                    if (!call.remoteCam) remoteVideo.close();
                }
            }
            case Proto.VOICE -> {
                if (call != null && call.state == Call.S.ACTIVE && from.equals(call.peer)) Voice.receive(data);
            }
            case Proto.VIDEO -> {
                if (call != null && call.state == Call.S.ACTIVE && from.equals(call.peer) && call.remoteCam && !decoding) {
                    decoding = true;
                    decoder.submit(() -> {
                        try {
                            Jpeg.Pixels px = Jpeg.decode(data);
                            main.add(() -> {
                                if (call != null && call.state == Call.S.ACTIVE) remoteVideo.set(px.w(), px.h(), px.argb());
                            });
                        } catch (Throwable ignored) {
                        } finally {
                            decoding = false;
                        }
                    });
                }
            }
            case Proto.POST -> Social.I.onPost(from, fromName, data);
            case Proto.LIKE -> Social.I.onLike(data);
            case Proto.POSITIONS -> Social.I.onPositions(data);
            case Proto.UNREACHABLE -> {
                byte what = data.length > 0 ? data[0] : 0;
                if (what == Proto.CALL && call != null && from.equals(call.peer)) endCall("Unavailable");
                else showToast("Can't reach " + fromName + " (no Pocket Phone mod?)");
            }
            default -> { }
        }
    }

    public void onDisconnect() {
        if (call != null) {
            Voice.stop();
            call = null;
        }
        phoneUsers.clear();
        remoteVideo.close();
        save();
        convos.clear();
        dataKey = null;
        putAway();
        app = App.HOME;
    }

    /** Called from the camera's encoder thread. */
    public void queueVideoFrame(byte[] jpg) {
        videoOut.add(jpg);
        while (videoOut.size() > 2) videoOut.poll();
    }

    // ================================================================= camera needs

    public boolean wantsCamera() {
        if (!out || raise < 0.05f) return false;
        if (app == App.CAMERA) return true;
        return app == App.CALL && call != null && call.cam
                && (call.state == Call.S.ACTIVE || (call.state == Call.S.DIALING && call.outgoing));
    }

    public boolean wantsVideoStream() {
        return call != null && call.state == Call.S.ACTIVE && call.cam && out
                && (PhoneNet.relay() || EchoBot.ID.equals(call.peer));
    }

    /** When no video arrives (basic mode), draw the other player ourselves if they are near. */
    public LivingEntity remoteEntityForLocalVideo() {
        if (call == null || call.state != Call.S.ACTIVE || !call.remoteCam || !out || app != App.CALL) return null;
        if (EchoBot.ID.equals(call.peer)) return null;
        if (remoteVideo.ready() && System.currentTimeMillis() - remoteVideo.updated < 1500) return null;
        Minecraft mc = Minecraft.getInstance();
        if (mc.level == null || mc.player == null) return null;
        Player p = mc.level.getPlayerByUUID(call.peer);
        if (p == null || p.distanceToSqr(mc.player) > 96 * 96) return null;
        return p;
    }

    public boolean remoteVideoLive() {
        return remoteVideo.ready() && System.currentTimeMillis() - remoteVideo.updated < 1500;
    }

    // ================================================================= sounds

    public static void play(Holder<SoundEvent> s, float pitch, float vol) {
        Minecraft mc = Minecraft.getInstance();
        if (vol <= 0.001f) return;
        mc.getSoundManager().play(SimpleSoundInstance.forUI(s.value(), pitch, vol));
    }

    public static void play(SoundEvent s, float pitch, float vol) {
        Minecraft mc = Minecraft.getInstance();
        if (vol <= 0.001f) return;
        mc.getSoundManager().play(SimpleSoundInstance.forUI(s, pitch, vol));
    }

    public static void click() {
        play(SoundEvents.UI_BUTTON_CLICK, 1.9f, 0.18f);
    }

    // ================================================================= save / load chats

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();

    private Path file() {
        String key = dataKey == null ? "local" : dataKey;
        return FabricLoader.getInstance().getConfigDir().resolve("pocketphone_chats").resolve(key + ".json");
    }

    /** Loads chat history for the server we just joined. */
    public void onJoin(Minecraft mc) {
        String key;
        var si = mc.getCurrentServer();
        if (si != null) key = si.ip;
        else if (mc.getSingleplayerServer() != null) key = "sp_" + mc.getSingleplayerServer().getWorldData().getLevelName();
        else key = "local";
        key = key.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9._-]", "_");
        if (key.equals(dataKey)) return;
        dataKey = key;
        Social.I.load(key);
        convos.clear();
        try {
            Path f = file();
            if (Files.exists(f)) {
                try (Reader r = Files.newBufferedReader(f)) {
                    List<Convo> list = GSON.fromJson(r, new TypeToken<List<Convo>>() { }.getType());
                    if (list != null) for (Convo c : list) if (c.id != null) convos.put(c.id, c);
                }
            }
        } catch (Exception e) {
            PocketPhone.LOGGER.warn("Could not read phone chats", e);
        }
    }

    private void saveSoon() {
        saveAt = System.currentTimeMillis() + 1500;
    }

    public void save() {
        Social.I.save();
        if (dataKey == null) return;
        try {
            Path f = file();
            Files.createDirectories(f.getParent());
            List<Convo> list = new ArrayList<>(convos.values());
            try (Writer w = Files.newBufferedWriter(f)) {
                GSON.toJson(list, w);
            }
        } catch (Exception e) {
            PocketPhone.LOGGER.warn("Could not save phone chats", e);
        }
    }

    public static Path path(String s) {
        try {
            return s == null ? null : Paths.get(s);
        } catch (Exception e) {
            return null;
        }
    }

    public static Entity cameraEntity() {
        return Minecraft.getInstance().getCameraEntity();
    }
}
