package com.solarclient.itemswap;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;

import java.io.Reader;
import java.io.Writer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import java.util.List;

/** Everything the mod saves, in config/solar-item-swap.json. */
public final class SwapConfig {
    public static final class Rule {
        public String from;
        public String to;
        public boolean on = true;
        /** Optional price of ONE "to" item, e.g. "1.2M". Empty = use the price learned from the server. */
        public String price = "";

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
    public boolean swapPlaced = true;
    /** Config format version (2 = placed blocks on by default). */
    public int version;
    public boolean keepGlint = true;
    /** false = other PLAYERS keep their real items (armor stands, mobs, ground always swap), true = everyone. */
    public boolean everyone = true;
    public List<Rule> rules = new ArrayList<>(List.of(new Rule("minecraft:leather_chestplate", "minecraft:elytra", true)));

    /** One sighting of a DonutSMP price line: stack size + price shown. */
    public static final class Seen {
        public int count;
        public double value;

        public Seen() { }

        public Seen(int count, double value) {
            this.count = count;
            this.value = value;
        }
    }

    // ---- DonutSMP server price line ("~$ 79.8") follows the swap
    public boolean serverPrice = true;
    /** item id -> last price line seen for it (learned while you play). */
    public Map<String, Seen> seen = new HashMap<>();
    public int stackVotes, itemVotes;

    // ---- DonutSMP auction-house price tag (needs a /api key)
    public boolean priceTag = false;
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
            I.version = 3;
            save();
            return;
        }
        try (Reader r = Files.newBufferedReader(f)) {
            SwapConfig c = GSON.fromJson(r, SwapConfig.class);
            if (c != null) {
                if (c.rules == null) c.rules = new ArrayList<>();
                c.rules.removeIf(rule -> rule == null || rule.from == null || rule.to == null);
                if (c.apiKey == null) c.apiKey = "";
                if (c.seen == null) c.seen = new HashMap<>();
                if (c.version < 2) { // older configs had placed blocks off by default
                    c.swapPlaced = true;
                }
                if (c.version < 3) { // older configs only swapped my own held/worn items
                    c.everyone = true;
                }
                c.version = 3;
                for (Rule rule : c.rules) if (rule.price == null) rule.price = "";
                I = c;
            }
        } catch (Exception e) {
            ItemSwapMod.LOGGER.warn("Could not read {}", f, e);
        }
    }

    private static volatile boolean dirty;

    /** Save within a few seconds (used while learning prices, which can happen every frame). */
    public static void saveSoon() {
        dirty = true;
    }

    public static void flushIfDirty() {
        if (dirty) {
            dirty = false;
            save();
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
