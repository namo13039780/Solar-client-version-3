package com.solarclient.itemswap;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;

import java.io.Reader;
import java.io.Writer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/** Everything the mod saves, in config/solar-item-swap.json. */
public final class SwapConfig {
    public static final class Rule {
        public String from;
        public String to;
        public boolean on = true;

        public Rule() { }

        public Rule(String from, String to, boolean on) {
            this.from = from;
            this.to = to;
            this.on = on;
        }
    }

    // ---- Item Swap
    public boolean enabled = true;
    public boolean swapItems = true;
    public boolean swapArmor = true;
    public boolean swapNames = true;
    public boolean swapPlaced = false;
    public boolean keepGlint = true;
    /** false = only my own held/worn items, true = everyone's. */
    public boolean everyone = false;
    public List<Rule> rules = new ArrayList<>(List.of(new Rule("minecraft:leather_chestplate", "minecraft:elytra", true)));

    // ---- DonutSMP price tag
    public boolean priceTag = true;
    public boolean priceAfterName = true;
    public boolean priceStackTotal = true;
    public boolean priceOnlyOnDonut = true;
    public String apiKey = "";

    // ------------------------------------------------------------------

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    public static SwapConfig I = new SwapConfig();

    private static Path file() {
        return FabricLoader.getInstance().getConfigDir().resolve("solar-item-swap.json");
    }

    public static void load() {
        Path f = file();
        if (!Files.exists(f)) {
            save();
            return;
        }
        try (Reader r = Files.newBufferedReader(f)) {
            SwapConfig c = GSON.fromJson(r, SwapConfig.class);
            if (c != null) {
                if (c.rules == null) c.rules = new ArrayList<>();
                c.rules.removeIf(rule -> rule == null || rule.from == null || rule.to == null);
                if (c.apiKey == null) c.apiKey = "";
                I = c;
            }
        } catch (Exception e) {
            ItemSwapMod.LOGGER.warn("Could not read {}", f, e);
        }
    }

    public static void save() {
        try {
            Path f = file();
            Files.createDirectories(f.getParent());
            try (Writer w = Files.newBufferedWriter(f)) {
                GSON.toJson(I, w);
            }
        } catch (Exception e) {
            ItemSwapMod.LOGGER.warn("Could not save Item Swap config", e);
        }
    }
}
