package com.visualbase;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;

import java.io.Reader;
import java.io.Writer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;

/** Saved in .minecraft/config/visualbase.json */
public final class VisualBaseConfig {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();

    /** Remembered placement: one per server + dimension, so the base comes back when you rejoin. */
    public static final class Placement {
        public String file;
        public int x, y, z;
        public int rotation;
    }

    public boolean visible = true;
    public boolean showHud = true;
    /** "center" = the base is centred on you, "corner" = its corner starts at your feet. */
    public String anchor = "center";
    /** Added to your feet height when placing. -1 puts the base floor where the block under you is. */
    public int yOffset = -1;
    public int rotation = 0;
    public String lastFile = "";
    public Map<String, Placement> placements = new LinkedHashMap<>();
    /** file -> the block of that schematic you chose to stand on (its own x, y, z) */
    public Map<String, int[]> standPoints = new LinkedHashMap<>();

    private static VisualBaseConfig instance = new VisualBaseConfig();

    public static VisualBaseConfig get() {
        return instance;
    }

    private static Path file() {
        return FabricLoader.getInstance().getConfigDir().resolve("visualbase.json");
    }

    public static void load() {
        Path f = file();
        if (!Files.exists(f)) return;
        try (Reader r = Files.newBufferedReader(f)) {
            VisualBaseConfig c = GSON.fromJson(r, VisualBaseConfig.class);
            if (c != null) {
                if (c.placements == null) c.placements = new LinkedHashMap<>();
                if (c.standPoints == null) c.standPoints = new LinkedHashMap<>();
                if (c.anchor == null) c.anchor = "center";
                if (c.lastFile == null) c.lastFile = "";
                instance = c;
            }
        } catch (Exception e) {
            VisualBaseClient.LOGGER.warn("Could not read visualbase.json", e);
        }
    }

    public static void save() {
        try {
            Path f = file();
            Files.createDirectories(f.getParent());
            try (Writer w = Files.newBufferedWriter(f)) {
                GSON.toJson(instance, w);
            }
        } catch (Exception e) {
            VisualBaseClient.LOGGER.warn("Could not save visualbase.json", e);
        }
    }
}
