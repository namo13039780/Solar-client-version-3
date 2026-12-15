package dev.pocketphone.media;

import dev.pocketphone.PocketPhone;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.texture.NativeImage;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Stream;

/** The phone's gallery: .minecraft/screenshots/PocketPhone (photos you take and photos you receive). */
public final class Photos {
    public static final ExecutorService IO = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "PocketPhone-IO");
        t.setDaemon(true);
        return t;
    });

    private static final List<Path> LIST = new ArrayList<>();
    private static boolean scanned;
    private static final Map<Path, ImageTex> THUMBS = new LinkedHashMap<>(32, 0.75f, true);
    private static final Map<Path, Boolean> LOADING = new LinkedHashMap<>();
    private static final ConcurrentLinkedQueue<Runnable> MAIN = new ConcurrentLinkedQueue<>();
    private static ImageTex full;
    private static Path fullPath;
    private static boolean fullLoading;

    public static Path dir() {
        Path d = MinecraftClient.getInstance().runDirectory.toPath().resolve("screenshots").resolve("PocketPhone");
        try {
            Files.createDirectories(d);
        } catch (IOException ignored) { }
        return d;
    }

    /** Runs finished background work on the render thread. Call every frame. */
    public static void pump() {
        Runnable r;
        int n = 0;
        while (n++ < 4 && (r = MAIN.poll()) != null) r.run();
    }

    public static synchronized List<Path> list() {
        if (!scanned) {
            scanned = true;
            LIST.clear();
            try (Stream<Path> s = Files.list(dir())) {
                s.filter(p -> {
                    String n = p.getFileName().toString().toLowerCase(Locale.ROOT);
                    return n.endsWith(".png") || n.endsWith(".jpg");
                }).sorted((a, b) -> {
                    try {
                        return Files.getLastModifiedTime(b).compareTo(Files.getLastModifiedTime(a));
                    } catch (IOException e) {
                        return 0;
                    }
                }).forEach(LIST::add);
            } catch (IOException ignored) { }
        }
        return LIST;
    }

    private static synchronized void added(Path p) {
        list();
        LIST.remove(p);
        LIST.add(0, p);
    }

    private static String stamp() {
        return new SimpleDateFormat("yyyy-MM-dd_HH.mm.ss.SSS", Locale.ROOT).format(new Date());
    }

    /** Saves a photo from the camera. Takes ownership of the image. */
    public static void save(NativeImage img, java.util.function.Consumer<Path> done) {
        Path p = dir().resolve("IMG_" + stamp() + ".png");
        IO.submit(() -> {
            try {
                img.writeTo(p);
                MAIN.add(() -> {
                    added(p);
                    if (done != null) done.accept(p);
                });
            } catch (Throwable t) {
                PocketPhone.LOGGER.warn("Could not save phone photo", t);
            } finally {
                img.close();
            }
        });
    }

    /** Stores a photo somebody sent us. Returns the file it will be written to. */
    public static Path saveReceived(byte[] jpeg) {
        Path p = dir().resolve("RECV_" + stamp() + ".jpg");
        IO.submit(() -> {
            try {
                Files.write(p, jpeg);
                MAIN.add(() -> added(p));
            } catch (Throwable t) {
                PocketPhone.LOGGER.warn("Could not save received photo", t);
            }
        });
        return p;
    }

    /** Reads a photo as JPEG bytes for sending (scaled so it stays small). Runs on the IO thread. */
    public static void readForSend(Path p, java.util.function.Consumer<byte[]> done) {
        IO.submit(() -> {
            try {
                Jpeg.Pixels px = Jpeg.decode(Files.readAllBytes(p));
                Jpeg.Pixels small = scale(px, 720, 1560);
                byte[] jpg = Jpeg.encode(small.argb(), small.w(), small.h(), 0.82f);
                MAIN.add(() -> done.accept(jpg));
            } catch (Throwable t) {
                PocketPhone.LOGGER.warn("Could not read photo", t);
            }
        });
    }

    /** Small preview texture for the gallery / chat. Null while loading. */
    public static ImageTex thumb(Path p) {
        if (p == null) return null;
        ImageTex t = THUMBS.get(p);
        if (t != null) return t;
        if (LOADING.containsKey(p)) return null;
        LOADING.put(p, true);
        IO.submit(() -> {
            try {
                Jpeg.Pixels px = scale(Jpeg.decode(Files.readAllBytes(p)), 120, 260);
                MAIN.add(() -> {
                    LOADING.remove(p);
                    ImageTex tex = new ImageTex("thumb");
                    tex.set(px.w(), px.h(), px.argb());
                    THUMBS.put(p, tex);
                    while (THUMBS.size() > 40) {
                        Path oldest = THUMBS.keySet().iterator().next();
                        THUMBS.remove(oldest).close();
                    }
                });
            } catch (Throwable err) {
                MAIN.add(() -> LOADING.remove(p));
            }
        });
        return null;
    }

    /** Full size texture of one photo. */
    public static ImageTex full(Path p) {
        if (p == null) return null;
        if (p.equals(fullPath) && !fullLoading && full != null && full.ready()) return full;
        if (!p.equals(fullPath) && !fullLoading) {
            fullLoading = true;
            fullPath = p;
            IO.submit(() -> {
                try {
                    Jpeg.Pixels px = scale(Jpeg.decode(Files.readAllBytes(p)), 720, 1560);
                    MAIN.add(() -> {
                        fullLoading = false;
                        if (full == null) full = new ImageTex("photo");
                        full.set(px.w(), px.h(), px.argb());
                    });
                } catch (Throwable t) {
                    MAIN.add(() -> fullLoading = false);
                }
            });
        }
        return full != null && full.ready() && p.equals(fullPath) && !fullLoading ? full : null;
    }

    public static void delete(Path p) {
        synchronized (Photos.class) {
            LIST.remove(p);
        }
        ImageTex t = THUMBS.remove(p);
        if (t != null) t.close();
        IO.submit(() -> {
            try {
                Files.deleteIfExists(p);
            } catch (IOException ignored) { }
        });
    }

    static Jpeg.Pixels scale(Jpeg.Pixels in, int maxW, int maxH) {
        double s = Math.min(1.0, Math.min(maxW / (double) in.w(), maxH / (double) in.h()));
        if (s >= 1.0) return in;
        int w = Math.max(1, (int) Math.round(in.w() * s)), h = Math.max(1, (int) Math.round(in.h() * s));
        int[] out = new int[w * h];
        for (int y = 0; y < h; y++) {
            int sy0 = (int) (y / s), sy1 = Math.min(in.h(), (int) ((y + 1) / s));
            for (int x = 0; x < w; x++) {
                int sx0 = (int) (x / s), sx1 = Math.min(in.w(), (int) ((x + 1) / s));
                long r = 0, g = 0, b = 0, n = 0;
                for (int yy = sy0; yy < Math.max(sy0 + 1, sy1); yy++) {
                    for (int xx = sx0; xx < Math.max(sx0 + 1, sx1); xx++) {
                        int c = in.argb()[yy * in.w() + xx];
                        r += (c >> 16) & 0xFF;
                        g += (c >> 8) & 0xFF;
                        b += c & 0xFF;
                        n++;
                    }
                }
                out[y * w + x] = 0xFF000000 | (int) (r / n) << 16 | (int) (g / n) << 8 | (int) (b / n);
            }
        }
        return new Jpeg.Pixels(w, h, out);
    }

    private Photos() { }
}
