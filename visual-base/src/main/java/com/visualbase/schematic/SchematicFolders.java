package com.visualbase.schematic;

import net.fabricmc.loader.api.FabricLoader;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Stream;

/** Finds schematic files in the folders the mod watches. */
public final class SchematicFolders {

    public record Entry(Path path, String displayName, String folderLabel, long bytes) { }

    /** The main folder: .minecraft/visualbase (created on start). */
    public static Path mainFolder() {
        return FabricLoader.getInstance().getGameDir().resolve("visualbase");
    }

    /** Folder -> how deep to look inside it. */
    private static Map<Path, Integer> folders() {
        Path game = FabricLoader.getInstance().getGameDir();
        Map<Path, Integer> m = new LinkedHashMap<>();
        m.put(mainFolder(), 4);
        m.put(game.resolve("schematics"), 4); // Litematica's own folder
        // Android launchers (PojavLauncher, Zalith, FCL...): easy-to-reach phone folders
        m.put(Path.of("/storage/emulated/0/Download/visualbase"), 3);
        m.put(Path.of("/storage/emulated/0/Documents/visualbase"), 3);
        m.put(Path.of("/storage/emulated/0/Download"), 1);
        return m;
    }

    public static void ensureMainFolder() {
        try {
            Files.createDirectories(mainFolder());
        } catch (Exception ignored) { }
    }

    public static List<Entry> scan() {
        ensureMainFolder();
        List<Entry> out = new ArrayList<>();
        java.util.Set<Path> seen = new java.util.HashSet<>();
        for (Map.Entry<Path, Integer> f : folders().entrySet()) {
            Path dir = f.getKey();
            if (!Files.isDirectory(dir)) continue;
            String label = label(dir);
            try (Stream<Path> s = Files.walk(dir, f.getValue())) {
                s.filter(Files::isRegularFile)
                        .filter(p -> SchematicLoader.isSupported(p.getFileName().toString()))
                        .sorted()
                        .forEach(p -> {
                            Path real = p.toAbsolutePath().normalize();
                            if (!seen.add(real)) return;
                            long bytes;
                            try {
                                bytes = Files.size(p);
                            } catch (Exception e) {
                                bytes = 0;
                            }
                            String rel = dir.relativize(p).toString().replace('\\', '/');
                            out.add(new Entry(real, rel, label, bytes));
                        });
            } catch (Exception ignored) {
                // folder not readable (e.g. Android storage permission) - just skip it
            }
        }
        out.sort((a, b) -> a.displayName().toLowerCase(Locale.ROOT).compareTo(b.displayName().toLowerCase(Locale.ROOT)));
        return out;
    }

    private static String label(Path dir) {
        Path game = FabricLoader.getInstance().getGameDir();
        if (dir.startsWith(game)) return game.relativize(dir).toString().replace('\\', '/');
        return dir.toString();
    }

    private SchematicFolders() { }
}
