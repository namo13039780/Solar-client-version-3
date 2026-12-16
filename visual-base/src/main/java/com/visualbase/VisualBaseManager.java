package com.visualbase;

import com.visualbase.schematic.Schematic;
import com.visualbase.schematic.SchematicLoader;
import it.unimi.dsi.fastutil.longs.Long2ObjectMap;
import it.unimi.dsi.fastutil.longs.Long2ObjectOpenHashMap;
import it.unimi.dsi.fastutil.longs.LongArrayList;
import it.unimi.dsi.fastutil.longs.LongIterator;
import it.unimi.dsi.fastutil.longs.LongLinkedOpenHashSet;
import it.unimi.dsi.fastutil.longs.LongOpenHashSet;
import it.unimi.dsi.fastutil.objects.ObjectArrayList;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceKey;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.Rotation;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.chunk.LevelChunk;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.IdentityHashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Shows a schematic as client-side blocks ("visual base").
 *
 * <p>Blocks are written straight into the client's copy of the world, so they render exactly like real
 * blocks (textures, lighting, chests...). Nothing is ever sent to the server, so only you can see them.
 * A fake block is only placed where the server says there is air: wherever a real block exists, the real
 * block wins and that part of the base is not shown (that is why bases are built in the sky).
 *
 * <p>Mixins make the fake blocks "not there" for gameplay: no collision, they can't be targeted or
 * clicked, and they are not seen as fluids, so you walk and fly through them like air.
 */
public final class VisualBaseManager {
    private static final int FLAGS = Block.UPDATE_CLIENTS | Block.UPDATE_KNOWN_SHAPE | Block.UPDATE_SKIP_ALL_SIDEEFFECTS;
    /** How many blocks may be written per client tick (keeps the game smooth with big bases). */
    private static final int BUDGET_PER_TICK = 40_000;

    /** Render (client) thread: the only thread that may look at the maps below. */
    private static Thread clientThread;

    // --------------------------------------------------- current placement
    private static Schematic schematic;
    private static Path schematicFile;
    private static BlockPos origin;
    private static Rotation rotation = Rotation.NONE;
    private static ResourceKey<Level> dimension;
    private static String serverKey;

    /** chunk -> fake blocks inside that chunk */
    private static final Long2ObjectOpenHashMap<Bucket> BUCKETS = new Long2ObjectOpenHashMap<>();
    /** block pos -> fake block wanted there (whether shown or not) */
    private static final Long2ObjectOpenHashMap<BlockState> TARGETS = new Long2ObjectOpenHashMap<>();
    /** block pos -> fake block that is currently written into the client world */
    private static final Long2ObjectOpenHashMap<BlockState> ACTIVE = new Long2ObjectOpenHashMap<>();
    private static final LongLinkedOpenHashSet CHUNK_QUEUE = new LongLinkedOpenHashSet();
    private static final LongOpenHashSet RETRY = new LongOpenHashSet();

    /** Fast check used by the mixins (hot paths): false whenever no fake block exists. */
    public static volatile boolean any;
    /** True while this class itself is writing blocks, so the mixins don't hide them from vanilla. */
    private static boolean writing;

    private static ClientLevel lastLevel;
    private static boolean loading;

    private static final ExecutorService IO = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "VisualBase-loader");
        t.setDaemon(true);
        return t;
    });

    private static final class Bucket {
        final LongArrayList pos = new LongArrayList();
        final ObjectArrayList<BlockState> states = new ObjectArrayList<>();
    }

    public static void init() {
        clientThread = Thread.currentThread();
    }

    // =================================================================== queries for mixins

    /** Is a fake block from the visual base currently shown at this position? (client thread only) */
    public static boolean isFake(BlockPos pos, BlockState state) {
        if (!any || writing || Thread.currentThread() != clientThread) return false;
        BlockState fake = ACTIVE.get(pos.asLong());
        return fake != null && fake == state;
    }

    public static boolean isFakeAt(BlockPos pos) {
        if (!any || writing || Thread.currentThread() != clientThread) return false;
        return ACTIVE.containsKey(pos.asLong());
    }

    /** Called (from a mixin) whenever the server tells us the real block at a position. */
    public static void onServerBlock(BlockPos pos, BlockState state) {
        if (schematic == null || Thread.currentThread() != clientThread) return;
        long key = pos.asLong();
        if (!TARGETS.containsKey(key)) return;
        ACTIVE.remove(key);
        // Air again (block broken, or server re-sent air) -> show the fake block again next tick.
        if (state.isAir()) RETRY.add(key);
        any = !ACTIVE.isEmpty();
    }

    // =================================================================== info for GUI / HUD

    public static boolean hasPlacement() {
        return schematic != null;
    }

    public static Schematic schematic() {
        return schematic;
    }

    public static BlockPos origin() {
        return origin;
    }

    public static Rotation rotation() {
        return rotation;
    }

    public static int shownBlocks() {
        return ACTIVE.size();
    }

    public static boolean isLoading() {
        return loading;
    }

    public static boolean visible() {
        return VisualBaseConfig.get().visible;
    }

    // =================================================================== actions

    /** Loads a file in the background, then places it around the player. */
    public static void loadAndPlaceHere(Path file, Rotation rot) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.player == null || mc.level == null) return;
        loading = true;
        say("Loading " + file.getFileName() + "...");
        CompletableFuture.supplyAsync(() -> {
            try {
                return SchematicLoader.load(file);
            } catch (Exception e) {
                throw new RuntimeException(e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage(), e);
            }
        }, IO).whenComplete((s, err) -> mc.execute(() -> {
            loading = false;
            if (err != null) {
                Throwable c = err.getCause() != null ? err.getCause() : err;
                say("Could not load file: " + c.getMessage());
                VisualBaseClient.LOGGER.warn("Could not load {}", file, err);
                return;
            }
            if (s.blockCount() == 0) {
                say("This file has no blocks.");
                return;
            }
            if (mc.player == null) return;
            place(s, file, anchorFor(s, rot, mc.player.blockPosition()), rot);
        }));
    }

    /** Where the minimum corner goes when placing around the player. */
    public static BlockPos anchorFor(Schematic s, Rotation rot, BlockPos feet) {
        VisualBaseConfig cfg = VisualBaseConfig.get();
        boolean swap = rot == Rotation.CLOCKWISE_90 || rot == Rotation.COUNTERCLOCKWISE_90;
        int sx = swap ? s.sizeZ : s.sizeX, sz = swap ? s.sizeX : s.sizeZ;
        int y = feet.getY() + cfg.yOffset;
        if ("corner".equals(cfg.anchor)) return new BlockPos(feet.getX(), y, feet.getZ());
        return new BlockPos(feet.getX() - sx / 2, y, feet.getZ() - sz / 2);
    }

    public static void place(Schematic s, Path file, BlockPos at, Rotation rot) {
        Minecraft mc = Minecraft.getInstance();
        ClientLevel level = mc.level;
        if (level == null) return;
        clearFromWorld();
        BUCKETS.clear();
        TARGETS.clear();
        CHUNK_QUEUE.clear();
        RETRY.clear();

        schematic = s;
        schematicFile = file;
        origin = at;
        rotation = rot;
        dimension = level.dimension();
        serverKey = currentServerKey();
        lastLevel = level;

        Map<BlockState, BlockState> rotated = new IdentityHashMap<>();
        int minY = level.getMinY(), maxY = level.getMaxY();
        for (int i = 0; i < s.states.length; i++) {
            int x = s.xs[i], z = s.zs[i];
            int rx, rz;
            switch (rot) {
                case CLOCKWISE_90 -> { rx = s.sizeZ - 1 - z; rz = x; }
                case CLOCKWISE_180 -> { rx = s.sizeX - 1 - x; rz = s.sizeZ - 1 - z; }
                case COUNTERCLOCKWISE_90 -> { rx = z; rz = s.sizeX - 1 - x; }
                default -> { rx = x; rz = z; }
            }
            int wx = at.getX() + rx, wy = at.getY() + s.ys[i], wz = at.getZ() + rz;
            if (wy < minY || wy > maxY) continue;
            BlockState st = rot == Rotation.NONE ? s.states[i] : rotated.computeIfAbsent(s.states[i], o -> o.rotate(rot));
            long chunk = ChunkPos.pack(wx >> 4, wz >> 4);
            Bucket b = BUCKETS.get(chunk);
            if (b == null) {
                b = new Bucket();
                BUCKETS.put(chunk, b);
            }
            long posKey = BlockPos.asLong(wx, wy, wz);
            if (TARGETS.put(posKey, st) == null) {
                b.pos.add(posKey);
                b.states.add(st);
            } else {
                b.states.set(b.pos.indexOf(posKey), st);
            }
        }

        if (VisualBaseConfig.get().visible) CHUNK_QUEUE.addAll(BUCKETS.keySet());

        VisualBaseConfig cfg = VisualBaseConfig.get();
        VisualBaseConfig.Placement p = new VisualBaseConfig.Placement();
        p.file = file.toString();
        p.x = at.getX();
        p.y = at.getY();
        p.z = at.getZ();
        p.rotation = rot.ordinal();
        cfg.placements.put(placementKey(serverKey, dimension), p);
        cfg.lastFile = file.toString();
        cfg.rotation = rot.ordinal();
        VisualBaseConfig.save();
        say("Visual Base placed: " + s.name + " (" + s.sizeText() + ")");
    }

    /** Moves the current base by a few blocks. */
    public static void nudge(int dx, int dy, int dz) {
        if (schematic == null) return;
        place(schematic, schematicFile, origin.offset(dx, dy, dz), rotation);
    }

    /** Rotates the current base 90 degrees around its centre. */
    public static void rotateCurrent() {
        if (schematic == null) return;
        Rotation next = rotation.getRotated(Rotation.CLOCKWISE_90);
        boolean swapOld = rotation == Rotation.CLOCKWISE_90 || rotation == Rotation.COUNTERCLOCKWISE_90;
        int oldX = swapOld ? schematic.sizeZ : schematic.sizeX, oldZ = swapOld ? schematic.sizeX : schematic.sizeZ;
        int cx = origin.getX() + oldX / 2, cz = origin.getZ() + oldZ / 2;
        // new footprint swaps X/Z; keep the same centre
        BlockPos at = new BlockPos(cx - oldZ / 2, origin.getY(), cz - oldX / 2);
        place(schematic, schematicFile, at, next);
    }

    /** Removes the base completely (and forgets it for this server). */
    public static void remove() {
        if (schematic != null) {
            VisualBaseConfig.get().placements.remove(placementKey(serverKey, dimension));
            VisualBaseConfig.save();
            say("Visual Base removed");
        }
        clearFromWorld();
        BUCKETS.clear();
        TARGETS.clear();
        CHUNK_QUEUE.clear();
        RETRY.clear();
        schematic = null;
        schematicFile = null;
        origin = null;
    }

    /** Shows / hides the base without forgetting it (like the LARP ON/OFF switch). */
    public static void setVisible(boolean v) {
        VisualBaseConfig cfg = VisualBaseConfig.get();
        if (cfg.visible == v) return;
        cfg.visible = v;
        VisualBaseConfig.save();
        if (v) {
            CHUNK_QUEUE.addAll(BUCKETS.keySet());
        } else {
            clearFromWorld();
            CHUNK_QUEUE.clear();
            RETRY.clear();
        }
        say("Visual Base: " + (v ? "ON" : "OFF"));
    }

    public static void toggleVisible() {
        setVisible(!VisualBaseConfig.get().visible);
    }

    // =================================================================== events

    public static void onChunkLoad(ClientLevel level, LevelChunk chunk) {
        if (schematic == null || level != lastLevel) return;
        long key = chunk.getPos().pack();
        Bucket b = BUCKETS.get(key);
        if (b == null) return;
        // fresh data from the server: nothing of ours is in it
        for (int i = 0; i < b.pos.size(); i++) ACTIVE.remove(b.pos.getLong(i));
        any = !ACTIVE.isEmpty();
        if (VisualBaseConfig.get().visible) CHUNK_QUEUE.add(key);
    }

    public static void onChunkUnload(ClientLevel level, LevelChunk chunk) {
        if (schematic == null) return;
        long key = chunk.getPos().pack();
        Bucket b = BUCKETS.get(key);
        if (b == null) return;
        for (int i = 0; i < b.pos.size(); i++) ACTIVE.remove(b.pos.getLong(i));
        CHUNK_QUEUE.remove(key);
        any = !ACTIVE.isEmpty();
    }

    public static void tick(Minecraft mc) {
        ClientLevel level = mc.level;
        if (level != lastLevel) onLevelChanged(level);
        if (level == null || schematic == null || !VisualBaseConfig.get().visible) return;
        if (!level.dimension().equals(dimension)) return;

        int budget = BUDGET_PER_TICK;
        if (!RETRY.isEmpty()) {
            LongIterator it = RETRY.iterator();
            while (it.hasNext()) {
                long key = it.nextLong();
                it.remove();
                BlockState want = TARGETS.get(key);
                if (want != null) {
                    writeIfAir(level, BlockPos.of(key), want);
                    budget--;
                }
            }
        }
        while (budget > 0 && !CHUNK_QUEUE.isEmpty()) {
            long chunkKey = CHUNK_QUEUE.removeFirstLong();
            Bucket b = BUCKETS.get(chunkKey);
            if (b == null) continue;
            int cx = ChunkPos.getX(chunkKey), cz = ChunkPos.getZ(chunkKey);
            if (!level.hasChunk(cx, cz)) continue; // will come back through onChunkLoad
            LevelChunk chunk = level.getChunk(cx, cz);
            BlockPos.MutableBlockPos m = new BlockPos.MutableBlockPos();
            for (int i = 0; i < b.pos.size(); i++) {
                long key = b.pos.getLong(i);
                if (ACTIVE.containsKey(key)) continue;
                m.set(key);
                BlockState real = chunk.getBlockState(m);
                if (!real.isAir()) continue; // a real block is here: it wins
                write(level, m.immutable(), b.states.get(i));
            }
            budget -= b.pos.size();
        }
        any = !ACTIVE.isEmpty();
    }

    private static void onLevelChanged(ClientLevel level) {
        // the old client world is gone, and so are the fake blocks in it
        ACTIVE.clear();
        any = false;
        CHUNK_QUEUE.clear();
        RETRY.clear();
        lastLevel = level;
        if (level == null) {
            schematic = null;
            BUCKETS.clear();
        TARGETS.clear();
            return;
        }
        String key = currentServerKey();
        if (schematic != null && key.equals(serverKey) && level.dimension().equals(dimension)) {
            if (VisualBaseConfig.get().visible) CHUNK_QUEUE.addAll(BUCKETS.keySet());
            return;
        }
        // New server or dimension: bring back the base saved for it, if any.
        schematic = null;
        BUCKETS.clear();
        TARGETS.clear();
        VisualBaseConfig.Placement p = VisualBaseConfig.get().placements.get(placementKey(key, level.dimension()));
        if (p == null || p.file == null) return;
        Path file = Path.of(p.file);
        if (!Files.exists(file)) return;
        Rotation rot = Rotation.values()[Math.floorMod(p.rotation, 4)];
        BlockPos at = new BlockPos(p.x, p.y, p.z);
        Minecraft mc = Minecraft.getInstance();
        loading = true;
        CompletableFuture.supplyAsync(() -> {
            try {
                return SchematicLoader.load(file);
            } catch (Exception e) {
                throw new RuntimeException(e);
            }
        }, IO).whenComplete((s, err) -> mc.execute(() -> {
            loading = false;
            if (err != null || mc.level != level) return;
            place(s, file, at, rot);
        }));
    }

    // =================================================================== world writes

    private static void writeIfAir(ClientLevel level, BlockPos pos, BlockState state) {
        int cx = pos.getX() >> 4, cz = pos.getZ() >> 4;
        if (!level.hasChunk(cx, cz) || ACTIVE.containsKey(pos.asLong())) return;
        if (!level.getChunk(cx, cz).getBlockState(pos).isAir()) return;
        write(level, pos, state);
    }

    private static void write(ClientLevel level, BlockPos pos, BlockState state) {
        writing = true;
        try {
            level.setBlock(pos, state, FLAGS, 512);
        } finally {
            writing = false;
        }
        ACTIVE.put(pos.asLong(), state);
        any = true;
    }

    /** Takes every fake block out of the client world again. */
    private static void clearFromWorld() {
        ClientLevel level = Minecraft.getInstance().level;
        if (level != null && level == lastLevel && !ACTIVE.isEmpty()) {
            BlockState air = Blocks.AIR.defaultBlockState();
            BlockPos.MutableBlockPos m = new BlockPos.MutableBlockPos();
            writing = true;
            try {
                for (Long2ObjectMap.Entry<BlockState> e : ACTIVE.long2ObjectEntrySet()) {
                    m.set(e.getLongKey());
                    int cx = m.getX() >> 4, cz = m.getZ() >> 4;
                    if (!level.hasChunk(cx, cz)) continue;
                    if (level.getChunk(cx, cz).getBlockState(m) != e.getValue()) continue;
                    level.setBlock(m.immutable(), air, FLAGS, 512);
                }
            } finally {
                writing = false;
            }
        }
        ACTIVE.clear();
        any = false;
    }

    // =================================================================== helpers

    private static String currentServerKey() {
        Minecraft mc = Minecraft.getInstance();
        if (mc.getCurrentServer() != null) return "server:" + mc.getCurrentServer().ip;
        if (mc.getSingleplayerServer() != null) return "world:" + mc.getSingleplayerServer().getWorldData().getLevelName();
        return "unknown";
    }

    private static String placementKey(String server, ResourceKey<Level> dim) {
        return server + "|" + (dim == null ? "?" : dim.identifier().toString());
    }

    public static void say(String msg) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.player != null) mc.player.sendOverlayMessage(Component.literal(msg));
    }

    private VisualBaseManager() { }
}
