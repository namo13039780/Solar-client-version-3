package dev.pocketphone;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.reflect.TypeToken;
import dev.pocketphone.media.ImageTex;
import dev.pocketphone.media.Photos;
import dev.pocketphone.net.PhoneNet;
import dev.pocketphone.net.Proto;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.core.BlockPos;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.levelgen.Heightmap;
import net.minecraft.world.level.material.MapColor;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.Reader;
import java.io.Writer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Pixgram posts, map pins (only on your phone) and where players are. Game thread only. */
public final class Social {
    public static final Social I = new Social();

    // ================================================================= Pixgram

    public static final class Post {
        public long id;
        public UUID author;
        public String name;
        public String caption = "";
        public String photo;
        public long time;
        public int likes;
        public boolean liked;
    }

    public final List<Post> posts = new ArrayList<>();
    public int unseenPosts;
    public Path postPhoto;            // photo chosen for a new post

    public void publish(Path photo, String caption) {
        Phone p = Phone.I;
        if (!PhoneNet.relay()) {
            p.showToast("Posting needs Pocket Phone on the server");
            return;
        }
        Minecraft mc = Minecraft.getInstance();
        final String cap = caption.strip();
        Photos.readForSend(photo, jpg -> {
            long id = System.currentTimeMillis() ^ ((long) mc.player.getUUID().hashCode() << 20);
            try {
                ByteArrayOutputStream bos = new ByteArrayOutputStream(jpg.length + 300);
                DataOutputStream out = new DataOutputStream(bos);
                out.writeLong(id);
                out.writeUTF(cap);
                out.write(jpg);
                PhoneNet.send(Proto.SERVER, null, Proto.POST, bos.toByteArray());
            } catch (Exception e) {
                p.showToast("Could not post");
                return;
            }
            Post post = new Post();
            post.id = id;
            post.author = mc.player.getUUID();
            post.name = PhoneNet.myName();
            post.caption = cap;
            post.photo = photo.toString();
            post.time = System.currentTimeMillis();
            posts.add(0, post);
            postPhoto = null;
            p.showToast("Posted!");
            save();
        });
    }

    public void like(Post post) {
        post.liked = !post.liked;
        post.likes = Math.max(0, post.likes + (post.liked ? 1 : -1));
        try {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            DataOutputStream out = new DataOutputStream(bos);
            out.writeLong(post.id);
            out.writeByte(post.liked ? 1 : -1);
            if (PhoneNet.relay()) PhoneNet.send(Proto.SERVER, null, Proto.LIKE, bos.toByteArray());
        } catch (Exception ignored) { }
        if (post.liked) Phone.play(net.minecraft.sounds.SoundEvents.NOTE_BLOCK_CHIME, 2.0f, 0.3f);
        save();
    }

    void onPost(UUID from, String name, byte[] data) {
        try {
            DataInputStream in = new DataInputStream(new ByteArrayInputStream(data));
            long id = in.readLong();
            String cap = in.readUTF();
            byte[] jpg = in.readAllBytes();
            for (Post x : posts) if (x.id == id) return;
            Post post = new Post();
            post.id = id;
            post.author = from;
            post.name = name;
            post.caption = cap;
            post.photo = Photos.saveReceived(jpg).toString();
            post.time = System.currentTimeMillis();
            posts.add(0, post);
            while (posts.size() > 200) posts.remove(posts.size() - 1);
            if (Phone.I.app != Phone.App.FEED) {
                unseenPosts++;
                Phone.I.banner(name, "posted on Pixgram", from);
            }
            save();
        } catch (Exception ignored) { }
    }

    void onLike(byte[] data) {
        try {
            DataInputStream in = new DataInputStream(new ByteArrayInputStream(data));
            long id = in.readLong();
            int d = in.readByte();
            for (Post x : posts) if (x.id == id) x.likes = Math.max(0, x.likes + (d > 0 ? 1 : -1));
        } catch (Exception ignored) { }
    }

    // ================================================================= Map: pins and players

    public static final class Pin {
        public String name;
        public int x, z;
        public String dim;
    }

    public record Where(UUID id, String name, int x, int z, String dim, long time) { }

    public final List<Pin> pins = new ArrayList<>();
    public Pin selectedPin;
    public boolean pinMode;
    public int zoom = 2;                       // blocks per map pixel: 1, 2, 4, 8
    private final Map<UUID, Where> serverPositions = new HashMap<>();

    public static String dim() {
        Minecraft mc = Minecraft.getInstance();
        return mc.level == null ? "" : mc.level.dimension().identifier().toString();
    }

    public void addPin(int x, int z) {
        Pin pin = new Pin();
        pin.name = "Pin " + (pins.size() + 1);
        pin.x = x;
        pin.z = z;
        pin.dim = dim();
        pins.add(pin);
        selectedPin = pin;
        pinMode = false;
        Phone.play(net.minecraft.sounds.SoundEvents.NOTE_BLOCK_PLING, 1.6f, 0.3f);
        save();
    }

    public void deletePin(Pin pin) {
        pins.remove(pin);
        if (selectedPin == pin) selectedPin = null;
        save();
    }

    void onPositions(byte[] data) {
        try {
            DataInputStream in = new DataInputStream(new ByteArrayInputStream(data));
            int n = in.readInt();
            serverPositions.clear();
            long now = System.currentTimeMillis();
            for (int i = 0; i < n; i++) {
                UUID id = new UUID(in.readLong(), in.readLong());
                String name = in.readUTF();
                int x = in.readInt(), z = in.readInt();
                String d = in.readUTF();
                serverPositions.put(id, new Where(id, name, x, z, d, now));
            }
        } catch (Exception ignored) { }
    }

    /** Every other player we know a position for in this dimension (nearby = exact, far = from the server). */
    public List<Where> players() {
        Minecraft mc = Minecraft.getInstance();
        List<Where> out = new ArrayList<>();
        if (mc.level == null || mc.player == null) return out;
        String d = dim();
        Map<UUID, Where> seen = new HashMap<>();
        for (Player pl : mc.level.players()) {
            if (pl == mc.player) continue;
            seen.put(pl.getUUID(), new Where(pl.getUUID(), pl.getName().getString(), (int) Math.floor(pl.getX()), (int) Math.floor(pl.getZ()), d, 0));
        }
        long now = System.currentTimeMillis();
        for (Where w : serverPositions.values()) {
            if (w.id().equals(mc.player.getUUID()) || seen.containsKey(w.id()) || !w.dim().equals(d) || now - w.time() > 10000) continue;
            seen.put(w.id(), w);
        }
        out.addAll(seen.values());
        return out;
    }

    // ================================================================= Map picture

    public static final int TW = 90, TH = 161;            // map pixels (same shape as the map area)
    public final ImageTex mapTex = new ImageTex("map");
    public int mapCx, mapCz, mapZoom;
    private long lastMap;

    /** Rebuilds the top-down picture around you twice a second while the Maps app is open. */
    public void tickMap() {
        Minecraft mc = Minecraft.getInstance();
        Phone p = Phone.I;
        if (p.app != Phone.App.MAP || !p.out || mc.level == null || mc.player == null) return;
        long now = System.currentTimeMillis();
        if (now - lastMap < 500) return;
        lastMap = now;
        ClientLevel level = mc.level;
        int cx = (int) Math.floor(mc.player.getX()), cz = (int) Math.floor(mc.player.getZ());
        int z0 = zoom;
        int[] px = new int[TW * TH];
        BlockPos.MutableBlockPos pos = new BlockPos.MutableBlockPos();
        int[] prevRow = new int[TW];
        for (int j = -1; j < TH; j++) {
            for (int i = 0; i < TW; i++) {
                int x = cx + (i - TW / 2) * z0, z = cz + (j - TH / 2) * z0;
                int h = Integer.MIN_VALUE, col = 0xFF16161C;
                if (level.hasChunk(x >> 4, z >> 4)) {
                    h = level.getHeight(Heightmap.Types.WORLD_SURFACE, x, z) - 1;
                    if (h >= level.getMinY()) {
                        pos.set(x, h, z);
                        BlockState st = level.getBlockState(pos);
                        MapColor mcol = st.getMapColor(level, pos);
                        if (mcol == MapColor.NONE && h > level.getMinY()) {
                            pos.set(x, h - 1, z);
                            mcol = level.getBlockState(pos).getMapColor(level, pos);
                        }
                        if (j >= 0) {
                            MapColor.Brightness b = prevRow[i] == Integer.MIN_VALUE || h == prevRow[i] ? MapColor.Brightness.NORMAL
                                    : h > prevRow[i] ? MapColor.Brightness.HIGH : MapColor.Brightness.LOW;
                            if (mcol == MapColor.WATER) b = MapColor.Brightness.NORMAL;
                            col = mcol == MapColor.NONE ? 0xFF16161C : mcol.calculateARGBColor(b);
                        }
                    }
                }
                if (j >= 0) px[j * TW + i] = col;
                prevRow[i] = h;
            }
        }
        mapTex.set(TW, TH, px);
        mapCx = cx;
        mapCz = cz;
        mapZoom = z0;
    }

    // ================================================================= save / load (per server)

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private String key;

    private Path file(String what) {
        return FabricLoader.getInstance().getConfigDir().resolve("pocketphone_chats").resolve(key + "_" + what + ".json");
    }

    void load(String k) {
        key = k;
        posts.clear();
        pins.clear();
        serverPositions.clear();
        selectedPin = null;
        unseenPosts = 0;
        try {
            if (Files.exists(file("feed"))) {
                try (Reader r = Files.newBufferedReader(file("feed"))) {
                    List<Post> l = GSON.fromJson(r, new TypeToken<List<Post>>() { }.getType());
                    if (l != null) posts.addAll(l);
                }
            }
            if (Files.exists(file("pins"))) {
                try (Reader r = Files.newBufferedReader(file("pins"))) {
                    List<Pin> l = GSON.fromJson(r, new TypeToken<List<Pin>>() { }.getType());
                    if (l != null) pins.addAll(l);
                }
            }
        } catch (Exception e) {
            PocketPhone.LOGGER.warn("Could not read phone feed / pins", e);
        }
    }

    public void save() {
        if (key == null) return;
        try {
            Files.createDirectories(file("feed").getParent());
            try (Writer w = Files.newBufferedWriter(file("feed"))) {
                GSON.toJson(posts, w);
            }
            try (Writer w = Files.newBufferedWriter(file("pins"))) {
                GSON.toJson(pins, w);
            }
        } catch (Exception e) {
            PocketPhone.LOGGER.warn("Could not save phone feed / pins", e);
        }
    }

    private Social() { }
}
