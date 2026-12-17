package com.solarclient.itemswap;

import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.text.MutableText;
import net.minecraft.text.Style;
import net.minecraft.text.Text;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * DonutSMP puts its own price line in item tooltips (e.g. "~$ 79.8", "~$ 1.2K").
 * We learn the price of every real item you hover, and when an item is swapped we show the same line
 * with the price of the item it looks like (a leather chestplate that looks like an elytra shows the elytra price).
 */
public final class ServerWorth {
    /** "~$ 79.8", "~ $1.2K", "$ 3M", "~<glyph> 950" - the number must be the last thing on the line. */
    private static final Pattern LINE = Pattern.compile(
            "^\\s*(~?)\\s*([^\\s0-9]{0,2})\\s*([0-9][0-9,]*(?:\\.[0-9]+)?)\\s*([kKmMbBtT]?)\\s*$");

    private ServerWorth() { }

    /** Parsed price line: where the number sits in the plain text, and its value. */
    private record Found(int index, int start, int end, double value, boolean lowerSuffix) { }

    private static Found find(List<Text> lines) {
        for (int i = 1; i < lines.size(); i++) { // line 0 is the item name
            String plain = lines.get(i).getString();
            Matcher m = LINE.matcher(plain);
            if (!m.matches()) continue;
            boolean tilde = !m.group(1).isEmpty();
            if (!tilde && !m.group(2).contains("$")) continue; // a bare number is not a price
            double v;
            try {
                v = Double.parseDouble(m.group(3).replace(",", ""));
            } catch (NumberFormatException e) {
                continue;
            }
            String suf = m.group(4);
            v *= switch (suf.toUpperCase(Locale.ROOT)) {
                case "K" -> 1e3;
                case "M" -> 1e6;
                case "B" -> 1e9;
                case "T" -> 1e12;
                default -> 1;
            };
            int start = m.start(3), end = suf.isEmpty() ? m.end(3) : m.end(4);
            return new Found(i, start, end, v, !suf.isEmpty() && Character.isLowerCase(suf.charAt(0)));
        }
        return null;
    }

    private static boolean active() {
        SwapConfig c = SwapConfig.I;
        return c.serverPrice && (!c.priceOnlyOnDonut || DonutPrices.onDonutSmp());
    }

    // ------------------------------------------------------------------ learning

    /** Called for every real (not swapped) tooltip: remember the price per item. */
    public static void learn(ItemStack stack, List<Text> lines) {
        if (!active() || stack.isEmpty() || ItemSwap.buildingFake()) return;
        Found f = find(lines);
        if (f == null) return;
        SwapConfig c = SwapConfig.I;
        String id = Registries.ITEM.getId(stack.getItem()).toString();
        int count = Math.max(1, stack.getCount());

        // Is the server price for the whole stack or for one item? Compare two sightings with different counts.
        SwapConfig.Seen prev = c.seen.get(id);
        if (prev != null && prev.count != count && prev.value > 0 && f.value > 0) {
            double perA = prev.value / prev.count, perB = f.value / count;
            if (Math.abs(perA - perB) <= 0.03 * Math.max(perA, perB)) c.stackVotes++;
            else if (Math.abs(prev.value - f.value) <= 0.03 * Math.max(prev.value, f.value)) c.itemVotes++;
        }
        boolean changed = prev == null || prev.count != count || prev.value != f.value;
        c.seen.put(id, new SwapConfig.Seen(count, f.value));
        if (changed) SwapConfig.saveSoon();
    }

    private static boolean perStack() {
        return SwapConfig.I.itemVotes <= SwapConfig.I.stackVotes; // default: price is for the whole stack
    }

    /** Price of ONE item: your own number from the swap list first, then what we learned. NaN = unknown. */
    public static double unitPrice(Item item) {
        String id = Registries.ITEM.getId(item).toString();
        for (SwapConfig.Rule r : SwapConfig.I.rules) {
            if (r.on && r.price != null && !r.price.isBlank() && item == ItemSwap.parseItem(r.to)) {
                double v = parseAmount(r.price);
                if (!Double.isNaN(v)) return v;
            }
        }
        SwapConfig.Seen s = SwapConfig.I.seen.get(id);
        if (s == null) return Double.NaN;
        return perStack() ? s.value / Math.max(1, s.count) : s.value;
    }

    /** True if the unit price comes from the swap list (typed by you). */
    public static boolean isManual(Item item) {
        for (SwapConfig.Rule r : SwapConfig.I.rules) {
            if (r.on && r.price != null && !Double.isNaN(parseAmount(r.price)) && item == ItemSwap.parseItem(r.to)) return true;
        }
        return false;
    }

    /** "1.2k", "3M", "950", "$2.5b" -> number, or NaN. */
    public static double parseAmount(String raw) {
        if (raw == null) return Double.NaN;
        String s = raw.trim().replace("$", "").replace(",", "").replace(" ", "");
        if (s.isEmpty()) return Double.NaN;
        double mul = 1;
        char last = Character.toUpperCase(s.charAt(s.length() - 1));
        switch (last) {
            case 'K' -> mul = 1e3;
            case 'M' -> mul = 1e6;
            case 'B' -> mul = 1e9;
            case 'T' -> mul = 1e12;
            default -> { }
        }
        if (mul != 1) s = s.substring(0, s.length() - 1);
        try {
            double v = Double.parseDouble(s) * mul;
            return v >= 0 ? v : Double.NaN;
        } catch (NumberFormatException e) {
            return Double.NaN;
        }
    }

    // ------------------------------------------------------------------ swapped tooltip

    /**
     * Builds the tooltip of a swapped item: the look item's lines + the server price line from the real item,
     * with the number changed to the look item's price.
     */
    public static List<Text> swapLines(ItemStack real, List<Text> realLines, ItemStack shown, List<Text> shownLines) {
        List<Text> out = new ArrayList<>(shownLines);
        if (!active()) return out;
        Found f = find(realLines);
        if (f == null) return out;
        double unit = unitPrice(shown.getItem());
        String text;
        if (Double.isNaN(unit)) {
            text = "?";
        } else {
            double total = perStack() ? unit * Math.max(1, shown.getCount()) : unit;
            text = DonutPrices.format(total);
            if (f.lowerSuffix) text = text.toLowerCase(Locale.ROOT);
        }
        Found here = find(out); // the lore (with the price line) is copied onto the swapped item
        if (here != null) {
            out.set(here.index, replaceRange(out.get(here.index), here.start, here.end, text));
        } else {
            out.add(Math.min(Math.max(1, f.index), out.size()), replaceRange(realLines.get(f.index), f.start, f.end, text));
        }
        return out;
    }

    /** Rebuilds a line with the characters [start, end) of its plain text replaced, keeping every style/glyph. */
    private static Text replaceRange(Text line, int start, int end, String with) {
        MutableText out = Text.empty();
        int[] pos = {0};
        boolean[] inserted = {false};
        line.visit((style, text) -> {
            int a = pos[0], b = a + text.length();
            pos[0] = b;
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < text.length(); i++) {
                int p = a + i;
                if (p >= start && p < end) {
                    if (!inserted[0]) {
                        sb.append(with);
                        inserted[0] = true;
                    }
                } else {
                    sb.append(text.charAt(i));
                }
            }
            if (!sb.isEmpty()) out.append(Text.literal(sb.toString()).setStyle(style));
            return Optional.empty();
        }, Style.EMPTY);
        return out;
    }
}
