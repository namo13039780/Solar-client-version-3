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
 *
 * <p>The base appears and disappears layer by layer: a "reveal height" rises from the bottom when it is
 * built and falls from the top when it is switched off, and {@link BuildLinesRenderer} draws the white
 * outline that travels with it.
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
    /** layer (y above the origin) -> positions in that layer */
    private static final ObjectArrayList<LongArrayList> LAYERS = new ObjectArrayList<>();
    /** block pos -> fake block that is currently written into the client world */
    private static final Long2ObjectOpenHashMap<BlockState> ACTIVE = new Long2ObjectOpenHashMap<>();
    private static final LongLinkedOpenHashSet CHUNK_QUEUE = new LongLinkedOpenHashSet();
    private static final LongOpenHashSet RETRY = new LongOpenHashSet();

    // --------------------------------------------------- build / erase animation
    /** Layers [0, shownLayers) may be in the world. */
    private static int shownLayers;
    /** Animated reveal height in layers: a block in layer L is shown when L + 1 <= reveal. */
    private static float revealFrom;
    private static long animStart;
    /** +1 building up, -1 erasing down, 0 idle. */
    private static int animDir;
    private static float layersPerSecond = 4f;
    /** What to do once an erase animation reaches the bottom. */
    private static boolean removeAfterErase;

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

    /** The client itself changed a block (e.g. the player placed one). Whatever it is now, it is real. */
    public static void onClientSetBlock(BlockPos pos) {
        if (schematic == null || writing || Thread.currentThread() != clientThread) return;
        if (ACTIVE.remove(pos.asLong()) != null) any = !ACTIVE.isEmpty();
    }

    /** The visual-base block currently shown at this spot, or null. */
    public static BlockState fakeStateAt(BlockPos pos) {
        if (!any || writing || Thread.currentThread() != clientThread) return null;
        return ACTIVE.get(pos.asLong());
    }

    /** Called right before the player uses an item on a block (placing). See MultiPlayerGameModeMixin. */
    public static void beforeUseOn(net.minecraft.world.phys.BlockHitResult hit) {
        if (!any || schematic == null || hit == null || hit.getType() != net.minecraft.world.phys.HitResult.Type.BLOCK) return;
        ClientLevel level = Minecraft.getInstance().level;
        if (level == null) return;
        clearFake(level, hit.getBlockPos());
        clearFake(level, hit.getBlockPos().relative(hit.getDirection()));
    }

    /** Takes one visual block out of the world (it comes back if the spot stays empty). */
    private static void clearFake(ClientLevel level, BlockPos pos) {
        BlockState fake = ACTIVE.get(pos.asLong());
        if (fake == null) return;
        ACTIVE.remove(pos.asLong());
        int cx = pos.getX() >> 4, cz = pos.getZ() >> 4;
        if (level.hasChunk(cx, cz) && level.getChunk(cx, cz).getBlockState(pos) == fake) {
            writing = true;
            try {
                level.setBlock(pos, Blocks.AIR.defaultBlockState(), FLAGS, 512);
            } finally {
                writing = false;
            }
        }
        // if the server does not put a block here, the visual block is shown again
        RETRY.add(pos.asLong());
        any = !ACTIVE.isEmpty();
    }

    // =================================================================== info for GUI / HUD / lines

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

    public static int animDirection() {
        return animDir;
    }

    public static int height() {
        return LAYERS.size();
    }

    public static LongArrayList layer(int y) {
        return y >= 0 && y < LAYERS.size() ? LAYERS.get(y) : null;
    }

    /** Current reveal height (in layers, smooth, for rendering). */
    public static float reveal() {
        if (animDir == 0) return shownLayers;
        float t = (System.nanoTime() - animStart) / 1_000_000_000f;
        float r = revealFrom + animDir * layersPerSecond * t;
        return Math.max(0, Math.min(LAYERS.size(), r));
    }

    // =================================================================== actions

    /** How a placement shows up. */
    public enum Show {
        /** built up from the bottom with the white line */
        BUILD,
        /** appears at once (moving / rotating an existing base) */
        INSTANT,
        /** placed but switched OFF: the player turns it on with the switch (B) */
        HIDDEN
    }

    /**
     * Loads a file in the background, then anchors it to the player.
     * @param stand block of the schematic (its own coordinates) the player should be standing on, or null
     */
    public static void loadAndPlaceHere(Path file, Rotation rot, int[] stand) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.player == null || mc.level == null) return;
        loading = true;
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
            BlockPos feet = mc.player.blockPosition();
            BlockPos at = stand != null ? anchorForStand(s, rot, stand, feet) : anchorFor(s, rot, feet);
            place(s, file, at, rot, Show.HIDDEN);
        }));
    }

    /** Rotates a schematic-local x/z the same way {@link #place} does. */
    public static int[] rotateXZ(Schematic s, Rotation rot, int x, int z) {
        return switch (rot) {
            case CLOCKWISE_90 -> new int[]{s.sizeZ - 1 - z, x};
            case CLOCKWISE_180 -> new int[]{s.sizeX - 1 - x, s.sizeZ - 1 - z};
            case COUNTERCLOCKWISE_90 -> new int[]{z, s.sizeX - 1 - x};
            default -> new int[]{x, z};
        };
    }

    /** Origin so that the chosen schematic block ends up right under the player's feet. */
    public static BlockPos anchorForStand(Schematic s, Rotation rot, int[] stand, BlockPos feet) {
        int[] r = rotateXZ(s, rot, stand[0], stand[2]);
        BlockPos under = feet.below();
        return new BlockPos(under.getX() - r[0], under.getY() - stand[1], under.getZ() - r[1]);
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

    public static void place(Schematic s, Path file, BlockPos at, Rotation rot, Show show) {
        Minecraft mc = Minecraft.getInstance();
        ClientLevel level = mc.level;
        if (level == null) return;
        clearFromWorld();
        clearPlacementData();

        schematic = s;
        schematicFile = file;
        origin = at;
        rotation = rot;
        dimension = level.dimension();
        serverKey = currentServerKey();
        lastLevel = level;

        Map<BlockState, BlockState> rotated = new IdentityHashMap<>();
        int minY = level.getMinY(), maxY = level.getMaxY();
        for (int y = 0; y < s.sizeY; y++) LAYERS.add(new LongArrayList());
        for (int i = 0; i < s.states.length; i++) {
            int[] r = rotateXZ(s, rot, s.xs[i], s.zs[i]);
            int wx = at.getX() + r[0], wy = at.getY() + s.ys[i], wz = at.getZ() + r[1];
            if (wy < minY || wy > maxY) continue;
            BlockState st = rot == Rotation.NONE ? s.states[i] : rotated.computeIfAbsent(s.states[i], o -> o.rotate(rot));
            long chunk = ChunkPos.asLong(wx >> 4, wz >> 4);
            Bucket b = BUCKETS.get(chunk);
            if (b == null) {
                b = new Bucket();
                BUCKETS.put(chunk, b);
            }
            long posKey = BlockPos.asLong(wx, wy, wz);
            if (TARGETS.put(posKey, st) == null) {
                b.pos.add(posKey);
                b.states.add(st);
                LAYERS.get(s.ys[i]).add(posKey);
            } else {
                b.states.set(b.pos.indexOf(posKey), st);
            }
        }

        VisualBaseConfig cfg = VisualBaseConfig.get();
        removeAfterErase = false;
        switch (show) {
            case BUILD -> {
                cfg.visible = true;
                shownLayers = 0;
                startAnim(+1, 0);
            }
            case INSTANT -> {
                cfg.visible = true;
                shownLayers = LAYERS.size();
                animDir = 0;
                CHUNK_QUEUE.addAll(BUCKETS.keySet());
            }
            case HIDDEN -> {
                cfg.visible = false;
                shownLayers = 0;
                animDir = 0;
            }
        }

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
    }

    /** Moves the current base by a few blocks. */
    public static void nudge(int dx, int dy, int dz) {
        if (schematic == null) return;
        place(schematic, schematicFile, origin.offset(dx, dy, dz), rotation, keepShowing());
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
        place(schematic, schematicFile, at, next, keepShowing());
    }

    private static Show keepShowing() {
        return VisualBaseConfig.get().visible ? Show.INSTANT : Show.HIDDEN;
    }

    /** Removes the base (erased from the top with the white line, then forgotten for this server). */
    public static void remove() {
        if (schematic == null) return;
        VisualBaseConfig.get().placements.remove(placementKey(serverKey, dimension));
        VisualBaseConfig.save();
        if (shownLayers > 0 || animDir != 0) {
            removeAfterErase = true;
            startAnim(-1, reveal());
        } else {
            removeNow();
        }
    }

    private static void removeNow() {
        clearFromWorld();
        clearPlacementData();
        schematic = null;
        schematicFile = null;
        origin = null;
        animDir = 0;
        shownLayers = 0;
        removeAfterErase = false;
    }

    /** Shows / hides the base (the ON/OFF switch). */
    public static void setVisible(boolean v) {
        VisualBaseConfig cfg = VisualBaseConfig.get();
        boolean changed = cfg.visible != v;
        cfg.visible = v;
        VisualBaseConfig.save();
        SwitchOverlay.show(v, changed);
        if (!changed || schematic == null) return;
        removeAfterErase = false;
        startAnim(v ? +1 : -1, reveal());
    }

    public static void toggleVisible() {
        setVisible(!VisualBaseConfig.get().visible);
    }

    private static void startAnim(int dir, float from) {
        int h = Math.max(1, LAYERS.size());
        // not too fast: ~2 s for a small house, up to ~6 s for a tall base
        float seconds = Math.max(1.8f, Math.min(6f, h * 0.16f));
        if (dir < 0) seconds *= 0.85f;
        layersPerSecond = h / seconds;
        revealFrom = from;
        animStart = System.nanoTime();
        animDir = dir;
    }

    // =================================================================== events

    public static void onChunkLoad(ClientLevel level, LevelChunk chunk) {
        if (schematic == null || level != lastLevel) return;
        long key = chunk.getPos().toLong();
        Bucket b = BUCKETS.get(key);
        if (b == null) return;
        // fresh data from the server: nothing of ours is in it
        for (int i = 0; i < b.pos.size(); i++) ACTIVE.remove(b.pos.getLong(i));
        any = !ACTIVE.isEmpty();
        if (shownLayers > 0) CHUNK_QUEUE.add(key);
    }

    public static void onChunkUnload(ClientLevel level, LevelChunk chunk) {
        if (schematic == null) return;
        long key = chunk.getPos().toLong();
        Bucket b = BUCKETS.get(key);
        if (b == null) return;
        for (int i = 0; i < b.pos.size(); i++) ACTIVE.remove(b.pos.getLong(i));
        CHUNK_QUEUE.remove(key);
        any = !ACTIVE.isEmpty();
    }

    public static void tick(Minecraft mc) {
        ClientLevel level = mc.level;
        if (level != lastLevel) onLevelChanged(level);
        if (level == null || schematic == null) return;
        if (!level.dimension().equals(dimension)) return;

        // ---- animation: grow or shrink the set of shown layers
        if (animDir != 0) {
            float r = reveal();
            int want = (int) Math.floor(r + 1e-4f);
            if (want > shownLayers) {
                for (int y = shownLayers; y < want; y++) writeLayer(level, y);
                shownLayers = want;
            } else if (want < shownLayers) {
                for (int y = shownLayers - 1; y >= want; y--) eraseLayer(level, y);
                shownLayers = want;
            }
            if (animDir > 0 && r >= LAYERS.size()) {
                animDir = 0;
                shownLayers = LAYERS.size();
            } else if (animDir < 0 && r <= 0) {
                animDir = 0;
                shownLayers = 0;
                clearFromWorld();
                if (removeAfterErase) {
                    removeNow();
                    return;
                }
            }
        }

        int budget = BUDGET_PER_TICK;
        if (!RETRY.isEmpty()) {
            LongIterator it = RETRY.iterator();
            while (it.hasNext()) {
                long key = it.nextLong();
                it.remove();
                BlockState want = TARGETS.get(key);
                if (want != null && layerOf(key) < shownLayers) {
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
                if (ACTIVE.containsKey(key) || layerOf(key) >= shownLayers) continue;
                m.set(key);
                BlockState real = chunk.getBlockState(m);
                if (!real.isAir()) continue; // a real block is here: it wins
                write(level, m.immutable(), b.states.get(i));
            }
            budget -= b.pos.size();
        }
        any = !ACTIVE.isEmpty();
    }

    private static int layerOf(long posKey) {
        return BlockPos.getY(posKey) - origin.getY();
    }

    private static void writeLayer(ClientLevel level, int y) {
        LongArrayList l = LAYERS.get(y);
        BlockPos.MutableBlockPos m = new BlockPos.MutableBlockPos();
        for (int i = 0; i < l.size(); i++) {
            long key = l.getLong(i);
            if (ACTIVE.containsKey(key)) continue;
            m.set(key);
            int cx = m.getX() >> 4, cz = m.getZ() >> 4;
            if (!level.hasChunk(cx, cz)) continue;
            if (!level.getChunk(cx, cz).getBlockState(m).isAir()) continue;
            write(level, m.immutable(), TARGETS.get(key));
        }
    }

    private static void eraseLayer(ClientLevel level, int y) {
        LongArrayList l = LAYERS.get(y);
        BlockState air = Blocks.AIR.defaultBlockState();
        BlockPos.MutableBlockPos m = new BlockPos.MutableBlockPos();
        writing = true;
        try {
            for (int i = 0; i < l.size(); i++) {
                long key = l.getLong(i);
                BlockState fake = ACTIVE.remove(key);
                if (fake == null) continue;
                m.set(key);
                int cx = m.getX() >> 4, cz = m.getZ() >> 4;
                if (!level.hasChunk(cx, cz)) continue;
                if (level.getChunk(cx, cz).getBlockState(m) != fake) continue;
                level.setBlock(m.immutable(), air, FLAGS, 512);
            }
        } finally {
            writing = false;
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
            clearPlacementData();
            return;
        }
        String key = currentServerKey();
        if (schematic != null && key.equals(serverKey) && level.dimension().equals(dimension)) {
            animDir = 0;
            shownLayers = VisualBaseConfig.get().visible ? LAYERS.size() : 0;
            if (removeAfterErase) {
                removeNow();
                return;
            }
            if (shownLayers > 0) CHUNK_QUEUE.addAll(BUCKETS.keySet());
            return;
        }
        // New server or dimension: bring back the base saved for it, if any.
        schematic = null;
        clearPlacementData();
        VisualBaseConfig.Placement p = VisualBaseConfig.get().placements.get(placementKey(key, level.dimension()));
        if (p == null || p.file == null) return;
        Path file = Path.of(p.file);
        if (!Files.exists(file)) return;
        Rotation rot = Rotation.values()[Math.floorMod(p.rotation, 4)];
        BlockPos at = new BlockPos(p.x, p.y, p.z);
        boolean wasVisible = VisualBaseConfig.get().visible;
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
            // remembered as hidden: keep it hidden
            place(s, file, at, rot, wasVisible ? Show.BUILD : Show.HIDDEN);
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

    private static void clearPlacementData() {
        BUCKETS.clear();
        TARGETS.clear();
        LAYERS.clear();
        CHUNK_QUEUE.clear();
        RETRY.clear();
        BuildLinesRenderer.clearCache();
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

    /** Only used for errors (a finished base shows no message). */
    public static void say(String msg) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.player != null) mc.player.displayClientMessage(Component.literal(msg), true);
    }

    private VisualBaseManager() { }
}
