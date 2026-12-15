package dev.pocketphone;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.fabricmc.loader.api.FabricLoader;

import java.io.Reader;
import java.io.Writer;
import java.nio.file.Files;
import java.nio.file.Path;

/** Phone settings, saved to .minecraft/config/pocketphone.json. Edited in the phone's Settings app. */
public final class PhoneConfig {
    public static final PhoneConfig I = new PhoneConfig();

    public static final class Num {
        public final String key;
        public final double min, max, step;
        private double value;

        Num(String key, double def, double min, double max, double step) {
            this.key = key;
            this.min = min;
            this.max = max;
            this.step = step;
            this.value = def;
        }

        public double get() { return value; }
        public int getInt() { return (int) Math.round(value); }

        public void set(double v) {
            value = Math.max(min, Math.min(max, Math.round(v / step) * step));
            I.save();
        }
    }

    public static final class Bool {
        public final String key;
        private boolean value;

        Bool(String key, boolean def) {
            this.key = key;
            this.value = def;
        }

        public boolean get() { return value; }

        public void toggle() {
            value = !value;
            I.save();
        }
    }

    public static final class Mode {
        public final String key;
        public final String[] modes;
        private int index;

        Mode(String key, String def, String... modes) {
            this.key = key;
            this.modes = modes;
            for (int i = 0; i < modes.length; i++) if (modes[i].equals(def)) index = i;
        }

        public String get() { return modes[index]; }

        public void next() {
            index = (index + 1) % modes.length;
            I.save();
        }
    }

    public final Num ringVolume = new Num("ringVolume", 80, 0, 100, 5);
    public final Num callVolume = new Num("callVolume", 100, 0, 200, 5);
    public final Num micGain = new Num("micBoost", 100, 25, 400, 25);
    public final Bool startWithCamera = new Bool("cameraOnInCalls", true);
    public final Bool startWithMic = new Bool("micOnInCalls", true);
    public final Bool focusOnOpen = new Bool("mouseOnOpen", true);
    public final Bool thirdPerson = new Bool("phoneInThirdPerson", true);
    public final Mode wallpaper = new Mode("wallpaper", "Sunset", "Sunset", "Ocean", "Night", "Mint", "Galaxy");
    public final Mode size = new Mode("size", "Normal", "Small", "Normal", "Big");

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private boolean loading;

    public static boolean on() {
        return true;
    }

    private Path file() {
        return FabricLoader.getInstance().getConfigDir().resolve("pocketphone.json");
    }

    public void load() {
        Path f = file();
        if (!Files.exists(f)) return;
        loading = true;
        try (Reader r = Files.newBufferedReader(f)) {
            JsonObject o = JsonParser.parseReader(r).getAsJsonObject();
            for (Num n : new Num[]{ringVolume, callVolume, micGain}) if (o.has(n.key)) n.value = Math.max(n.min, Math.min(n.max, o.get(n.key).getAsDouble()));
            for (Bool b : new Bool[]{startWithCamera, startWithMic, focusOnOpen, thirdPerson}) if (o.has(b.key)) b.value = o.get(b.key).getAsBoolean();
            for (Mode m : new Mode[]{wallpaper, size}) {
                if (!o.has(m.key)) continue;
                String v = o.get(m.key).getAsString();
                for (int i = 0; i < m.modes.length; i++) if (m.modes[i].equals(v)) m.index = i;
            }
        } catch (Exception e) {
            PocketPhone.LOGGER.warn("Could not read pocketphone.json", e);
        } finally {
            loading = false;
        }
    }

    public void save() {
        if (loading) return;
        JsonObject o = new JsonObject();
        for (Num n : new Num[]{ringVolume, callVolume, micGain}) o.addProperty(n.key, n.value);
        for (Bool b : new Bool[]{startWithCamera, startWithMic, focusOnOpen, thirdPerson}) o.addProperty(b.key, b.value);
        for (Mode m : new Mode[]{wallpaper, size}) o.addProperty(m.key, m.get());
        try {
            Files.createDirectories(file().getParent());
            try (Writer w = Files.newBufferedWriter(file())) {
                GSON.toJson(o, w);
            }
        } catch (Exception e) {
            PocketPhone.LOGGER.warn("Could not save pocketphone.json", e);
        }
    }

    private PhoneConfig() { }
}
