package com.nparticle;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;

import java.io.Reader;
import java.io.Writer;
import java.nio.file.Files;
import java.nio.file.Path;

/** Settings, stored in .minecraft/config/nparticle.json. Change them in game with N. */
public class NConfig {
    public static final String[] EXPLOSION_STYLES = {"Vanilla", "Classic", "Neon", "Anime", "Pixel"};
    public static final String[] HIGHLIGHTS = {"Vanilla", "Aqua", "Pink", "Gold", "White", "Rainbow"};
    public static final String[] PLACE_STYLES = {"Off", "Smooth", "Bouncy"};
    public static final String[] AMOUNTS = {"Low", "Normal", "High"};

    // Items
    public boolean itemGlow = true;
    public boolean itemGlowCommon = true;
    public boolean rareDropSound = true;

    // World
    public String explosionStyle = "Anime";
    public String blockHighlight = "Rainbow";
    public String blockPlace = "Smooth";

    // Projectiles
    public boolean pearlTrail = true;
    public boolean eyeTrail = true;
    public boolean arrowTrail = true;
    public boolean bowFlash = true;

    // Player
    public boolean potionRings = true;
    public boolean jumpEffect = true;
    public boolean jumpSound = true;

    // Combat
    public boolean maceWind = true;
    public boolean golemSparks = true;

    // Chat
    public boolean chatKeys = true;
    public int chatVolume = 70;

    public String amount = "Normal";

    /** Particle count multiplier from the "amount" setting. */
    public float amountScale() {
        return switch (amount) {
            case "Low" -> 0.45f;
            case "High" -> 1.6f;
            default -> 1f;
        };
    }

    public static String next(String[] options, String current) {
        for (int i = 0; i < options.length; i++) if (options[i].equals(current)) return options[(i + 1) % options.length];
        return options[0];
    }

    private static String valid(String[] options, String v, String def) {
        for (String o : options) if (o.equals(v)) return v;
        return def;
    }

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final Path FILE = FabricLoader.getInstance().getConfigDir().resolve("nparticle.json");

    public static NConfig load() {
        NConfig c = null;
        if (Files.exists(FILE)) {
            try (Reader r = Files.newBufferedReader(FILE)) {
                c = GSON.fromJson(r, NConfig.class);
            } catch (Exception e) {
                NParticle.LOGGER.warn("Could not read {}, using defaults", FILE, e);
            }
        }
        if (c == null) c = new NConfig();
        c.explosionStyle = valid(EXPLOSION_STYLES, c.explosionStyle, "Anime");
        c.blockHighlight = valid(HIGHLIGHTS, c.blockHighlight, "Rainbow");
        c.blockPlace = valid(PLACE_STYLES, c.blockPlace, "Smooth");
        c.amount = valid(AMOUNTS, c.amount, "Normal");
        c.chatVolume = Math.max(0, Math.min(100, c.chatVolume));
        c.save();
        return c;
    }

    public void save() {
        try {
            Files.createDirectories(FILE.getParent());
            try (Writer w = Files.newBufferedWriter(FILE)) {
                GSON.toJson(this, w);
            }
        } catch (Exception e) {
            NParticle.LOGGER.warn("Could not save {}", FILE, e);
        }
    }
}
