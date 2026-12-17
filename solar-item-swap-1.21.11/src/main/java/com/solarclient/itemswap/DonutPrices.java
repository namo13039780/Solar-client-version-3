package com.solarclient.itemswap;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.fabricmc.fabric.api.client.item.v1.ItemTooltipCallback;
import net.fabricmc.fabric.api.client.message.v1.ClientReceiveMessageEvents;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.text.MutableText;
import net.minecraft.text.Text;
import net.minecraft.util.Formatting;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * DonutSMP auction-house price lookups (official API: api.donutsmp.net, key from typing /api on the server).
 * The price is looked up for the stack the tooltip is built for - with Item Swap that is the swapped item,
 * so a leather chestplate that looks like an elytra shows the elytra price.
 */
public final class DonutPrices {
    private static final String API = "https://api.donutsmp.net/v1/auction/list/";
    private static final Pattern TOKEN = Pattern.compile("Your API Token is: (\\w{32})");
    private static final Pattern KEY_FORMAT = Pattern.compile("\\w{32}");
    private static final long TTL_MS = 5 * 60_000L, RETRY_MS = 60_000L;
    private static final int MAX_PAGES = 3, PAGE_SIZE = 44;

    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
    private static final ExecutorService POOL = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "ItemSwap-DonutPrices");
        t.setDaemon(true);
        return t;
    });

    private enum State { OK, NONE, ERROR, BAD_KEY }

    private static final class Entry {
        volatile double price = Double.NaN;
        volatile State state;
        volatile long time;
        volatile boolean loading;
    }

    private static final Map<String, Entry> CACHE = new ConcurrentHashMap<>();

    public static void init() {
        ClientReceiveMessageEvents.GAME.register((text, overlay) -> {
            if (overlay || !onDonutSmp()) return; // other servers must not be able to change the key
            Matcher m = TOKEN.matcher(text.getString());
            if (m.find()) {
                setKey(m.group(1));
                MinecraftClient mc = MinecraftClient.getInstance();
                if (mc.player != null) {
                    mc.player.sendMessage(Text.literal("[Item Swap] DonutSMP API key saved - price tags are on.").formatted(Formatting.GREEN), false);
                }
            }
        });
        ItemTooltipCallback.EVENT.register((stack, context, type, lines) -> appendTag(stack, lines));
    }

    // ------------------------------------------------------------------ key

    public static String key() {
        return SwapConfig.I.apiKey == null ? "" : SwapConfig.I.apiKey.trim();
    }

    public static boolean validKey(String k) {
        return k != null && KEY_FORMAT.matcher(k.trim()).matches();
    }

    /** Saves a key; returns false if it does not look like a DonutSMP key (32 letters/digits). */
    public static boolean setKey(String k) {
        if (!validKey(k)) return false;
        SwapConfig.I.apiKey = k.trim();
        CACHE.clear();
        SwapConfig.save();
        return true;
    }

    public static void clear() {
        CACHE.clear();
    }

    public static boolean onDonutSmp() {
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc.getCurrentServerEntry() == null || mc.getCurrentServerEntry().address == null) return false;
        String host = mc.getCurrentServerEntry().address.toLowerCase(Locale.ROOT).trim();
        int colon = host.lastIndexOf(':');
        if (colon > 0) host = host.substring(0, colon);
        if (host.endsWith(".")) host = host.substring(0, host.length() - 1);
        return host.equals("donutsmp.net") || host.endsWith(".donutsmp.net");
    }

    // ------------------------------------------------------------------ tooltip

    private static void appendTag(ItemStack stack, List<Text> lines) {
        SwapConfig m = SwapConfig.I;
        if (stack == null || stack.isEmpty() || lines.isEmpty()) return;
        ServerWorth.learn(stack, lines);
        if (!m.priceTag) return;
        if (m.priceOnlyOnDonut && !onDonutSmp()) return;
        try {
            Text tag = tag(stack, m);
            if (tag == null) return;
            if (m.priceAfterName) {
                lines.set(0, lines.get(0).copy().append(Text.literal("  ")).append(tag));
            } else {
                lines.add(1, Text.literal("AH: ").formatted(Formatting.GRAY).append(tag));
            }
        } catch (UnsupportedOperationException ignored) {
            // someone handed us an immutable list - skip the tag
        }
    }

    private static Text tag(ItemStack stack, SwapConfig m) {
        if (!validKey(key())) return null; // no key: show nothing
        String id = Registries.ITEM.getId(stack.getItem()).getPath();
        Entry e = lookup(id);
        if (e.state == null || (e.state == State.ERROR && Double.isNaN(e.price))) {
            return Text.literal(e.state == State.ERROR ? "[$ ?]" : "[$ ...]").formatted(Formatting.DARK_GRAY);
        }
        return switch (e.state) {
            case BAD_KEY -> Text.literal("[$ bad key - /api]").formatted(Formatting.RED);
            case NONE -> Text.literal("[$ no listings]").formatted(Formatting.DARK_GRAY);
            default -> {
                MutableText t = Text.literal("[$" + format(e.price)).formatted(Formatting.GREEN);
                int n = stack.getCount();
                if (n > 1 && m.priceStackTotal) {
                    t.append(Text.literal(" x" + n + " = $" + format(e.price * n)).formatted(Formatting.DARK_GREEN));
                }
                yield t.append(Text.literal("]").formatted(Formatting.GREEN));
            }
        };
    }

    /** Returns the cached entry and starts a background refresh when it is missing or old. */
    private static Entry lookup(String id) {
        Entry e = CACHE.computeIfAbsent(id, k -> new Entry());
        long now = System.currentTimeMillis();
        boolean stale = e.state == null
                || now - e.time > (e.state == State.OK || e.state == State.NONE ? TTL_MS : RETRY_MS);
        if (stale && !e.loading) {
            e.loading = true;
            String k = key();
            POOL.submit(() -> fetch(id, k, e));
        }
        return e;
    }

    private static void fetch(String id, String key, Entry e) {
        try {
            double best = Double.POSITIVE_INFINITY;
            JsonObject body = new JsonObject();
            body.addProperty("search", id);
            body.addProperty("sort", "lowest_price");
            String bodyText = body.toString();

            for (int page = 1; page <= MAX_PAGES; page++) {
                HttpRequest req = HttpRequest.newBuilder(URI.create(API + page))
                        .timeout(Duration.ofSeconds(10))
                        .header("Authorization", "Bearer " + key)
                        .header("Accept", "application/json")
                        .header("Content-Type", "application/json")
                        .method("GET", HttpRequest.BodyPublishers.ofString(bodyText))
                        .build();
                HttpResponse<String> res = HTTP.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                if (res.statusCode() == 401 || res.statusCode() == 403) {
                    finish(e, Double.NaN, State.BAD_KEY);
                    return;
                }
                if (res.statusCode() != 200) break; // e.g. page past the end
                JsonElement root = JsonParser.parseString(res.body());
                if (!root.isJsonObject() || !root.getAsJsonObject().has("result")) break;
                JsonArray arr = root.getAsJsonObject().getAsJsonArray("result");
                int real = 0;
                for (JsonElement el : arr) {
                    if (el == null || !el.isJsonObject()) continue;
                    real++;
                    JsonObject listing = el.getAsJsonObject();
                    JsonObject item = listing.getAsJsonObject("item");
                    if (item == null || !item.has("id") || !listing.has("price")) continue;
                    String got = item.get("id").getAsString();
                    if (got.contains(":")) got = got.substring(got.indexOf(':') + 1);
                    if (!got.equalsIgnoreCase(id)) continue;
                    int count = item.has("count") ? Math.max(1, item.get("count").getAsInt()) : 1;
                    best = Math.min(best, listing.get("price").getAsDouble() / count);
                }
                if (real < PAGE_SIZE) break;
            }
            if (best == Double.POSITIVE_INFINITY) finish(e, Double.NaN, State.NONE);
            else finish(e, best, State.OK);
        } catch (Exception ex) {
            ItemSwapMod.LOGGER.debug("DonutSMP price lookup failed for {}", id, ex);
            finish(e, e.price, State.ERROR); // keep the old price if we had one
        }
    }

    private static void finish(Entry e, double price, State state) {
        e.price = price;
        e.state = state == State.ERROR && !Double.isNaN(price) ? State.OK : state;
        long now = System.currentTimeMillis();
        // a failed refresh that kept an old price is retried after RETRY_MS instead of the full TTL
        e.time = state == State.ERROR && !Double.isNaN(price) ? now - TTL_MS + RETRY_MS : now;
        e.loading = false;
    }

    /** 1234 -> 1.2K, 2500000 -> 2.5M ... (the way DonutSMP writes money). */
    public static String format(double v) {
        String[] units = {"", "K", "M", "B", "T"};
        int u = 0;
        double r = Math.round(v * 10) / 10.0;
        while (Math.abs(r) >= 1000 && u < units.length - 1) {
            v /= 1000;
            u++;
            r = Math.round(v * 10) / 10.0; // 999.96 -> 1000.0 -> next unit, so it prints 1K not 1000
        }
        String s = String.format(Locale.ROOT, "%.1f", r);
        if (s.endsWith(".0")) s = s.substring(0, s.length() - 2);
        return s + units[u];
    }

    private DonutPrices() { }
}
