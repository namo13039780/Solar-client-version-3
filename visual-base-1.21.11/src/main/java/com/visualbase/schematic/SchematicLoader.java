package com.visualbase.schematic;

import com.mojang.serialization.Dynamic;
import com.visualbase.VisualBaseClient;
import net.minecraft.SharedConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.NbtAccounter;
import net.minecraft.nbt.NbtIo;
import net.minecraft.nbt.NbtOps;
import net.minecraft.nbt.NbtUtils;
import net.minecraft.nbt.Tag;
import net.minecraft.util.datafix.fixes.References;
import net.minecraft.world.level.block.state.BlockState;

import java.io.IOException;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Locale;

/**
 * Reads Litematica (.litematic) and vanilla structure (.nbt) files.
 * Block palettes from older Minecraft versions are upgraded with the game's own data fixer.
 */
public final class SchematicLoader {

    public static Schematic load(Path file) throws IOException {
        String fileName = file.getFileName().toString();
        String lower = fileName.toLowerCase(Locale.ROOT);
        CompoundTag root = NbtIo.readCompressed(file, NbtAccounter.unlimitedHeap());
        String name = stripExtension(fileName);
        if (lower.endsWith(".nbt")) return readStructure(name, root);
        return readLitematic(name, root);
    }

    public static boolean isSupported(String fileName) {
        String n = fileName.toLowerCase(Locale.ROOT);
        return n.endsWith(".litematic") || n.endsWith(".nbt");
    }

    private static String stripExtension(String n) {
        int dot = n.lastIndexOf('.');
        return dot > 0 ? n.substring(0, dot) : n;
    }

    // ------------------------------------------------------------------ litematic

    private static Schematic readLitematic(String name, CompoundTag root) throws IOException {
        int dataVersion = root.getIntOr("MinecraftDataVersion", currentDataVersion());
        CompoundTag regions = root.getCompoundOrEmpty("Regions");
        if (regions.keySet().isEmpty()) throw new IOException("not a litematic file (no regions)");

        // First pass: region boxes, to find the enclosing box of all regions.
        int minX = Integer.MAX_VALUE, minY = Integer.MAX_VALUE, minZ = Integer.MAX_VALUE;
        int maxX = Integer.MIN_VALUE, maxY = Integer.MIN_VALUE, maxZ = Integer.MIN_VALUE;
        for (String key : regions.keySet()) {
            CompoundTag r = regions.getCompoundOrEmpty(key);
            int[] box = regionBox(r);
            minX = Math.min(minX, box[0]);
            minY = Math.min(minY, box[1]);
            minZ = Math.min(minZ, box[2]);
            maxX = Math.max(maxX, box[0] + box[3] - 1);
            maxY = Math.max(maxY, box[1] + box[4] - 1);
            maxZ = Math.max(maxZ, box[2] + box[5] - 1);
        }

        Builder out = new Builder();
        for (String key : regions.keySet()) {
            CompoundTag r = regions.getCompoundOrEmpty(key);
            int[] box = regionBox(r);
            int sx = box[3], sy = box[4], sz = box[5];
            long volume = (long) sx * sy * sz;
            if (volume <= 0) continue;

            BlockState[] palette = readPalette(r.getListOrEmpty("BlockStatePalette"), dataVersion);
            long[] data = r.getLongArray("BlockStates").orElse(new long[0]);
            int bits = Math.max(2, 32 - Integer.numberOfLeadingZeros(Math.max(1, palette.length - 1)));
            long needed = (volume * bits + 63) / 64;
            if (data.length < needed) throw new IOException("region '" + key + "' has truncated block data");
            long mask = (1L << bits) - 1L;

            int ox = box[0] - minX, oy = box[1] - minY, oz = box[2] - minZ;
            long index = 0;
            for (int y = 0; y < sy; y++) {
                for (int z = 0; z < sz; z++) {
                    for (int x = 0; x < sx; x++, index++) {
                        int id = (int) readPacked(data, index, bits, mask);
                        if (id <= 0 || id >= palette.length) continue;
                        BlockState s = palette[id];
                        if (s == null || s.isAir()) continue;
                        out.add(ox + x, oy + y, oz + z, s);
                    }
                }
            }
        }
        return out.build(name, maxX - minX + 1, maxY - minY + 1, maxZ - minZ + 1);
    }

    /** {minX, minY, minZ, sizeX, sizeY, sizeZ} of a region. Litematica sizes may be negative. */
    private static int[] regionBox(CompoundTag r) {
        CompoundTag p = r.getCompoundOrEmpty("Position");
        CompoundTag s = r.getCompoundOrEmpty("Size");
        int px = p.getIntOr("x", 0), py = p.getIntOr("y", 0), pz = p.getIntOr("z", 0);
        int sx = s.getIntOr("x", 0), sy = s.getIntOr("y", 0), sz = s.getIntOr("z", 0);
        return new int[]{
                sx < 0 ? px + sx + 1 : px,
                sy < 0 ? py + sy + 1 : py,
                sz < 0 ? pz + sz + 1 : pz,
                Math.abs(sx), Math.abs(sy), Math.abs(sz)
        };
    }

    /** Litematica's bit array: entries are packed tightly and may span two longs. */
    private static long readPacked(long[] data, long index, int bits, long mask) {
        long startOffset = index * bits;
        int startArr = (int) (startOffset >>> 6);
        int endArr = (int) (((index + 1) * bits - 1) >>> 6);
        int startBit = (int) (startOffset & 63);
        if (startArr == endArr) {
            return (data[startArr] >>> startBit) & mask;
        }
        int endOffset = 64 - startBit;
        return ((data[startArr] >>> startBit) | (data[endArr] << endOffset)) & mask;
    }

    // ------------------------------------------------------------------ vanilla structure (.nbt)

    private static Schematic readStructure(String name, CompoundTag root) throws IOException {
        int dataVersion = root.getIntOr("DataVersion", currentDataVersion());
        ListTag size = root.getListOrEmpty("size");
        if (size.size() < 3) throw new IOException("not a structure file (no size)");
        int sx = size.getIntOr(0, 0), sy = size.getIntOr(1, 0), sz = size.getIntOr(2, 0);

        ListTag paletteTag = root.getListOrEmpty("palette");
        if (paletteTag.isEmpty()) {
            ListTag palettes = root.getListOrEmpty("palettes");
            if (!palettes.isEmpty() && palettes.get(0) instanceof ListTag first) paletteTag = first;
        }
        BlockState[] palette = readPalette(paletteTag, dataVersion);

        Builder out = new Builder();
        ListTag blocks = root.getListOrEmpty("blocks");
        for (int i = 0; i < blocks.size(); i++) {
            CompoundTag b = blocks.getCompoundOrEmpty(i);
            int id = b.getIntOr("state", -1);
            if (id < 0 || id >= palette.length) continue;
            BlockState s = palette[id];
            if (s == null || s.isAir()) continue;
            ListTag pos = b.getListOrEmpty("pos");
            if (pos.size() < 3) continue;
            out.add(pos.getIntOr(0, 0), pos.getIntOr(1, 0), pos.getIntOr(2, 0), s);
        }
        return out.build(name, sx, sy, sz);
    }

    // ------------------------------------------------------------------ shared

    private static BlockState[] readPalette(ListTag list, int dataVersion) {
        BlockState[] out = new BlockState[list.size()];
        int current = currentDataVersion();
        for (int i = 0; i < list.size(); i++) {
            CompoundTag entry = list.getCompoundOrEmpty(i);
            if (dataVersion < current) entry = upgrade(entry, dataVersion, current);
            out[i] = NbtUtils.readBlockState(BuiltInRegistries.BLOCK, entry);
        }
        return out;
    }

    private static CompoundTag upgrade(CompoundTag entry, int from, int to) {
        try {
            Tag fixed = Minecraft.getInstance().getFixerUpper()
                    .update(References.BLOCK_STATE, new Dynamic<>(NbtOps.INSTANCE, (Tag) entry), from, to)
                    .getValue();
            if (fixed instanceof CompoundTag c) return c;
        } catch (Exception e) {
            VisualBaseClient.LOGGER.debug("Could not upgrade block state {}", entry, e);
        }
        return entry;
    }

    private static int currentDataVersion() {
        return SharedConstants.getCurrentVersion().dataVersion().version();
    }

    /** Growable parallel arrays. */
    private static final class Builder {
        int n;
        int[] xs = new int[1024], ys = new int[1024], zs = new int[1024];
        BlockState[] states = new BlockState[1024];

        void add(int x, int y, int z, BlockState s) {
            if (n == xs.length) {
                int cap = n * 2;
                xs = Arrays.copyOf(xs, cap);
                ys = Arrays.copyOf(ys, cap);
                zs = Arrays.copyOf(zs, cap);
                states = Arrays.copyOf(states, cap);
            }
            xs[n] = x;
            ys[n] = y;
            zs[n] = z;
            states[n] = s;
            n++;
        }

        Schematic build(String name, int sx, int sy, int sz) {
            return new Schematic(name, sx, sy, sz,
                    Arrays.copyOf(xs, n), Arrays.copyOf(ys, n), Arrays.copyOf(zs, n), Arrays.copyOf(states, n));
        }
    }

    private SchematicLoader() { }
}
