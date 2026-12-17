package com.solarclient.itemswap;

import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.client.gui.widget.TextFieldWidget;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.registry.Registries;
import net.minecraft.text.Text;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Supplier;

/** Item Swap editor: the swap list ("this item looks like that item"), the settings and the DonutSMP API key. Key: J. */
public class ItemSwapScreen extends Screen {
    private static final int PANEL = 0xC0101520, ROW = 0xFF1A2130, ROW_HOVER = 0xFF263047, TEXT = 0xFFE8F1FF, DIM = 0xFF8C9AB0;
    private static final int ACCENT = 0xFFA78BFA, GREEN = 0xFF4ADE80, RED = 0xFFEF4444, GOLD = 0xFFFFC857, TRACK = 0xFF3A4458;
    private static final int ROW_H = 22;

    private record Hit(int x, int y, int w, int h, Runnable action) {
        boolean contains(double mx, double my) {
            return mx >= x && mx < x + w && my >= y && my < y + h;
        }
    }

    private final Screen parent;
    private boolean settingsPage;
    private final List<Hit> hits = new ArrayList<>();
    private final List<ButtonWidget> swapWidgets = new ArrayList<>();
    private final List<ButtonWidget> settingWidgets = new ArrayList<>();

    private TextFieldWidget fromBox, toBox, priceBox, keyBox;
    private TextFieldWidget suggestFor;
    private List<Item> suggestions = new ArrayList<>();
    private boolean quiet;
    private String status = "";
    private int statusColor = DIM;
    private double scroll;
    private int listTop, listBottom;
    private ButtonWidget onOffButton;

    public ItemSwapScreen(Screen parent) {
        super(Text.literal("Item Swap"));
        this.parent = parent;
    }

    // ---------------------------------------------------------------- layout

    @Override
    protected void init() {
        swapWidgets.clear();
        settingWidgets.clear();
        int x1 = 10, x2 = width - 10;

        // top bar
        addDrawableChild(ButtonWidget.builder(Text.literal("Swaps"), b -> settingsPage = false).dimensions(x1, 6, 56, 20).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Settings"), b -> settingsPage = true).dimensions(x1 + 60, 6, 64, 20).build());
        addDrawableChild(ButtonWidget.builder(Text.literal("Done"), b -> close()).dimensions(x2 - 50, 6, 50, 20).build());
        onOffButton = addDrawableChild(ButtonWidget.builder(onOffLabel(), b -> {
            SwapConfig.I.enabled = !SwapConfig.I.enabled;
            SwapConfig.save();
            b.setMessage(onOffLabel());
        }).dimensions(x2 - 50 - 4 - 84, 6, 84, 20).build());

        // swaps page: [from] -> [to] [Add] [Held]
        int btnW = 40, priceW = 52, y = 32;
        int fieldW = Math.max(60, (x2 - x1 - 2 * 20 - 18 - priceW - 4 - 2 * (btnW + 4)) / 2);
        fromBox = addDrawableChild(new TextFieldWidget(textRenderer, x1 + 20, y, fieldW, 18, Text.literal("From")));
        fromBox.setMaxLength(80);
        fromBox.setPlaceholder(Text.literal("Item to change"));
        fromBox.setChangedListener(t -> updateSuggestions(fromBox));
        int toX = x1 + 20 + fieldW + 18 + 20;
        toBox = addDrawableChild(new TextFieldWidget(textRenderer, toX, y, fieldW, 18, Text.literal("To")));
        toBox.setMaxLength(80);
        toBox.setPlaceholder(Text.literal("Looks like"));
        toBox.setChangedListener(t -> updateSuggestions(toBox));
        priceBox = addDrawableChild(new TextFieldWidget(textRenderer, toX + fieldW + 4, y, priceW, 18, Text.literal("Price")));
        priceBox.setMaxLength(12);
        priceBox.setPlaceholder(Text.literal("$ auto"));
        int bx = toX + fieldW + 4 + priceW + 4;
        swapWidgets.add(addDrawableChild(ButtonWidget.builder(Text.literal("Add"), b -> addRule()).dimensions(bx, y - 1, btnW, 20).build()));
        swapWidgets.add(addDrawableChild(ButtonWidget.builder(Text.literal("Held"), b -> useHeld()).dimensions(bx + btnW + 4, y - 1, btnW, 20).build()));

        // swaps page bottom: DonutSMP API key
        int ky = height - 24;
        keyBox = addDrawableChild(new TextFieldWidget(textRenderer, x1 + 70, ky, x2 - x1 - 70 - 54, 18, Text.literal("API key")));
        keyBox.setMaxLength(64);
        keyBox.setPlaceholder(Text.literal("Optional: DonutSMP AH API key (not needed for the ~$ price)"));
        swapWidgets.add(addDrawableChild(ButtonWidget.builder(Text.literal("Save"), b -> saveKey()).dimensions(x2 - 50, ky - 1, 50, 20).build()));

        // settings page
        SwapConfig c = SwapConfig.I;
        int colW = Math.min(200, (x2 - x1 - 10) / 2), sx1 = width / 2 - colW - 5, sx2 = width / 2 + 5, sy = 40;
        toggle(sx1, sy, colW, "Swap items (inventory, hand, ground)", () -> c.swapItems, v -> c.swapItems = v);
        toggle(sx2, sy, colW, "Swap worn armor / elytra", () -> c.swapArmor, v -> c.swapArmor = v);
        toggle(sx1, sy + 24, colW, "Swap name + tooltip", () -> c.swapNames, v -> c.swapNames = v);
        toggle(sx2, sy + 24, colW, "Swap placed blocks", () -> c.swapPlaced, v -> c.swapPlaced = v);
        toggle(sx1, sy + 48, colW, "Keep enchant glint", () -> c.keepGlint, v -> c.keepGlint = v);
        toggle(sx2, sy + 48, colW, "Other players' items", () -> c.everyone, v -> c.everyone = v);
        toggle(sx1, sy + 92, colW, "Server price follows swap", () -> c.serverPrice, v -> c.serverPrice = v);
        toggle(sx2, sy + 92, colW, "Only on DonutSMP", () -> c.priceOnlyOnDonut, v -> c.priceOnlyOnDonut = v);
        toggle(sx1, sy + 116, colW, "AH price tag (/api key)", () -> c.priceTag, v -> c.priceTag = v);
        toggle(sx2, sy + 116, colW, "AH tag after the name", () -> c.priceAfterName, v -> c.priceAfterName = v);
        toggle(sx1, sy + 140, colW, "AH tag stack total", () -> c.priceStackTotal, v -> c.priceStackTotal = v);
        settingWidgets.add(addDrawableChild(ButtonWidget.builder(Text.literal("Forget learned prices"), b -> {
            c.seen.clear();
            c.stackVotes = 0;
            c.itemVotes = 0;
            DonutPrices.clear();
            SwapConfig.save();
            say("Learned prices cleared - hover items again", DIM);
        }).dimensions(sx2, sy + 140, colW, 20).build()));

        setInitialFocus(fromBox);
        applyPage();
    }

    private void toggle(int x, int y, int w, String label, Supplier<Boolean> get, java.util.function.Consumer<Boolean> set) {
        ButtonWidget b = ButtonWidget.builder(toggleLabel(label, get.get()), btn -> {
            set.accept(!get.get());
            SwapConfig.save();
            ItemSwap.rebuild();
            btn.setMessage(toggleLabel(label, get.get()));
        }).dimensions(x, y, w, 20).build();
        settingWidgets.add(addDrawableChild(b));
    }

    private static Text toggleLabel(String label, boolean on) {
        return Text.literal(label + ": " + (on ? "ON" : "OFF"));
    }

    private static Text onOffLabel() {
        return Text.literal("Swap: " + (SwapConfig.I.enabled ? "ON" : "OFF"));
    }

    private void applyPage() {
        boolean swaps = !settingsPage;
        for (ButtonWidget b : swapWidgets) b.visible = b.active = swaps;
        for (ButtonWidget b : settingWidgets) b.visible = b.active = !swaps;
        for (TextFieldWidget e : List.of(fromBox, toBox, priceBox, keyBox)) {
            e.visible = swaps;
            e.active = swaps;
        }
    }

    @Override
    public void close() {
        SwapConfig.save();
        client.setScreen(parent);
    }

    @Override
    public boolean shouldPause() {
        return false;
    }

    // ---------------------------------------------------------------- actions

    private void say(String msg, int col) {
        status = msg;
        statusColor = col;
    }

    private static String nameOf(Item item) {
        return item.getDefaultStack().getName().getString();
    }

    private void setQuiet(TextFieldWidget box, String s) {
        quiet = true;
        box.setText(s);
        quiet = false;
    }

    private void updateSuggestions(TextFieldWidget box) {
        if (quiet) return;
        suggestFor = box;
        suggestions = search(box.getText());
    }

    private static List<Item> search(String raw) {
        List<Item> starts = new ArrayList<>(), contains = new ArrayList<>();
        String q = raw.trim().toLowerCase(Locale.ROOT);
        if (q.startsWith("minecraft:")) q = q.substring(10);
        if (q.isEmpty()) return starts;
        String qid = q.replace(' ', '_');
        for (Item item : Registries.ITEM) {
            if (item == Items.AIR) continue;
            String path = Registries.ITEM.getId(item).getPath();
            String name = nameOf(item).toLowerCase(Locale.ROOT);
            if (path.startsWith(qid) || name.startsWith(q)) starts.add(item);
            else if (path.contains(qid) || name.contains(q)) contains.add(item);
            if (starts.size() >= 8) break;
        }
        starts.addAll(contains);
        return starts.size() > 8 ? new ArrayList<>(starts.subList(0, 8)) : starts;
    }

    private Item resolve(TextFieldWidget box) {
        Item it = ItemSwap.parseItem(box.getText());
        if (it == null) {
            List<Item> s = search(box.getText());
            if (!s.isEmpty()) it = s.get(0);
        }
        return it;
    }

    private void addRule() {
        Item from = resolve(fromBox), to = resolve(toBox);
        if (from == null) { say("Unknown \"From\" item - pick one from the list", RED); return; }
        if (to == null) { say("Unknown \"To\" item - pick one from the list", RED); return; }
        if (from == to) { say("From and To are the same item", RED); return; }
        String price = priceBox.getText().trim();
        if (!price.isEmpty() && Double.isNaN(ServerWorth.parseAmount(price))) {
            say("Price must look like 950, 1.2K, 3.5M or 1B (empty = auto)", RED);
            return;
        }
        String fromId = ItemSwap.idOf(from), toId = ItemSwap.idOf(to);
        boolean replaced = false;
        for (SwapConfig.Rule r : SwapConfig.I.rules) {
            Item rf = ItemSwap.parseItem(r.from);
            if (rf == from) {
                r.to = toId;
                r.on = true;
                r.price = price;
                replaced = true;
            }
        }
        if (!replaced) {
            SwapConfig.Rule rule = new SwapConfig.Rule(fromId, toId, true);
            rule.price = price;
            SwapConfig.I.rules.add(rule);
        }
        SwapConfig.I.enabled = true;
        onOffButton.setMessage(onOffLabel());
        ItemSwap.rebuild();
        SwapConfig.save();
        String hint = ItemSwap.canSwapPlaced(from, to) && !SwapConfig.I.swapPlaced ? "  (Settings: turn on placed blocks)" : "";
        say((replaced ? "Updated: " : "Added: ") + nameOf(from) + " -> " + nameOf(to) + hint, GREEN);
        setQuiet(fromBox, "");
        setQuiet(toBox, "");
        setQuiet(priceBox, "");
        suggestions = new ArrayList<>();
        suggestFor = null;
    }

    private void useHeld() {
        if (client.player == null) { say("Join a world and hold the item first", RED); return; }
        ItemStack held = client.player.getMainHandStack();
        if (held.isEmpty()) { say("Your hand is empty - hold the item you want to change", RED); return; }
        setQuiet(fromBox, ItemSwap.idOf(held.getItem()));
        suggestions = new ArrayList<>();
        suggestFor = null;
        setFocused(toBox);
        say("From = " + nameOf(held.getItem()) + ". Now type what it should look like.", DIM);
    }

    private void saveKey() {
        if (DonutPrices.setKey(keyBox.getText())) {
            setQuiet(keyBox, "");
            say("DonutSMP API key saved", GREEN);
        } else {
            say("Not a DonutSMP API key (32 letters/numbers). Type /api on DonutSMP.", RED);
        }
    }

    // ---------------------------------------------------------------- input

    @Override
    public boolean mouseClicked(Click event, boolean doubleClick) {
        if (event.button() == 0) {
            for (Hit h : List.copyOf(hits)) {
                if (h.contains(event.x(), event.y())) {
                    h.action.run();
                    return true;
                }
            }
        }
        return super.mouseClicked(event, doubleClick);
    }

    @Override
    public boolean mouseScrolled(double x, double y, double scrollX, double scrollY) {
        if (!settingsPage && y >= listTop && y < listBottom) {
            scroll -= scrollY * ROW_H;
            return true;
        }
        return super.mouseScrolled(x, y, scrollX, scrollY);
    }

    // ---------------------------------------------------------------- render

    @Override
    public void render(DrawContext g, int mx, int my, float a) {
        applyPage();
        hits.clear();
        ItemSwap.bypass = true; // our icons show the real items
        try {
            int x1 = 10, x2 = width - 10;
            g.fill(x1 - 4, 2, x2 + 4, height - 2, PANEL);
            g.drawCenteredTextWithShadow(textRenderer, "Item Swap v" + ItemSwapMod.VERSION, width / 2, 12, ACCENT);
            if (settingsPage) drawSettings(g, x1);
            else drawSwaps(g, mx, my, x1, x2);
            super.render(g, mx, my, a);
        } finally {
            ItemSwap.bypass = false;
        }
    }

    private void drawSettings(DrawContext g, int x1) {
        int colW = Math.min(200, (width - 30) / 2), sx1 = width / 2 - colW - 5;
        g.drawText(textRenderer, "Look (only you see it - a fake elytra can't fly)", sx1, 30, DIM, false);
        g.drawText(textRenderer, "DonutSMP price (~$ line) - learned from items you hover: " + SwapConfig.I.seen.size(), sx1, 122, DIM, false);
        boolean hasKey = DonutPrices.validKey(DonutPrices.key());
        g.drawText(textRenderer, hasKey ? "AH API key: saved" : "AH API key: none (optional)", sx1, 186, hasKey ? GREEN : DIM, false);
        if (!status.isEmpty()) g.drawText(textRenderer, status, sx1, 198, statusColor, false);
    }

    private void drawSwaps(DrawContext g, int mx, int my, int x1, int x2) {
        // icons in front of the two fields
        icon(g, ItemSwap.parseItem(fromBox.getText()), x1, 33);
        g.drawText(textRenderer, "->", fromBox.getX() + fromBox.getWidth() + 4, 37, ACCENT, false);
        icon(g, ItemSwap.parseItem(toBox.getText()), toBox.getX() - 20, 33);

        // suggestions / status line
        int y = 56;
        TextFieldWidget sf = suggestFor;
        if (sf != null && !suggestions.isEmpty() && sf.getText().length() > 0) {
            int sx = sf == fromBox ? x1 : toBox.getX() - 20;
            int cx = sx, cy = y;
            for (Item it : suggestions) {
                String label = textRenderer.trimToWidth(nameOf(it), 110);
                int cw = 22 + textRenderer.getWidth(label);
                if (cx + cw > x2) {
                    cx = sx;
                    cy += 22;
                    if (cy > y + 22) break;
                }
                boolean hov = mx >= cx && mx < cx + cw && my >= cy && my < cy + 20;
                g.fill(cx, cy, cx + cw, cy + 20, hov ? ROW_HOVER : ROW);
                g.drawItem(new ItemStack(it), cx + 2, cy + 2);
                g.drawText(textRenderer, label, cx + 20, cy + 6, hov ? 0xFFFFFFFF : TEXT, false);
                final Item pick = it;
                final TextFieldWidget target = sf;
                hits.add(new Hit(cx, cy, cw, 20, () -> {
                    setQuiet(target, ItemSwap.idOf(pick));
                    suggestions = new ArrayList<>();
                    suggestFor = null;
                    if (target == fromBox) setFocused(toBox);
                }));
                cx += cw + 4;
            }
            y = cy + 24;
        } else {
            String line = !status.isEmpty() ? status
                    : "Pick From + To, press Add. $ = price of one To item (empty = learned from the server).";
            g.drawText(textRenderer, textRenderer.trimToWidth(line, x2 - x1), x1, y + 2, status.isEmpty() ? DIM : statusColor, false);
            y += 16;
        }

        // swap list
        List<SwapConfig.Rule> rules = SwapConfig.I.rules;
        g.drawText(textRenderer, "Swaps (" + rules.size() + ")", x1, y, TEXT, false);
        String placed = SwapConfig.I.swapPlaced ? "Placed blocks: ON (solid blocks)" : "Placed blocks: off (Settings)";
        g.drawText(textRenderer, placed, x2 - textRenderer.getWidth(placed), y, SwapConfig.I.swapPlaced ? GREEN : DIM, false);
        listTop = y + 12;
        listBottom = height - 32;
        double maxScroll = Math.max(0, rules.size() * ROW_H - (listBottom - listTop));
        scroll = Math.max(0, Math.min(maxScroll, scroll));
        if (rules.isEmpty()) {
            g.drawText(textRenderer, "No swaps yet. Example: leather chestplate -> elytra", x1, listTop + 6, DIM, false);
        } else if (listBottom > listTop) {
            g.enableScissor(x1, listTop, x2, listBottom);
            int half = (x2 - x1 - 150) / 2;
            for (int i = 0; i < rules.size(); i++) {
                int ry = listTop + i * ROW_H - (int) scroll;
                if (ry + ROW_H < listTop || ry > listBottom) continue;
                SwapConfig.Rule r = rules.get(i);
                Item from = ItemSwap.parseItem(r.from), to = ItemSwap.parseItem(r.to);
                boolean hov = my >= Math.max(ry, listTop) && my < Math.min(ry + ROW_H - 2, listBottom) && mx >= x1 && mx < x2;
                g.fill(x1, ry, x2, ry + ROW_H - 2, hov ? ROW_HOVER : ROW);
                int col = r.on ? TEXT : DIM;
                icon(g, from, x1 + 3, ry + 2);
                g.drawText(textRenderer, textRenderer.trimToWidth(from == null ? r.from + " (unknown)" : nameOf(from), half - 26), x1 + 24, ry + 7, from == null ? RED : col, false);
                g.drawText(textRenderer, "->", x1 + half, ry + 7, ACCENT, false);
                icon(g, to, x1 + half + 14, ry + 2);
                g.drawText(textRenderer, textRenderer.trimToWidth(to == null ? r.to + " (unknown)" : nameOf(to), half - 26), x1 + half + 35, ry + 7, to == null ? RED : col, false);
                if (to != null) {
                    double unit = ServerWorth.unitPrice(to);
                    boolean manual = ServerWorth.isManual(to);
                    String p = Double.isNaN(unit) ? "$?" : "$" + DonutPrices.format(unit);
                    g.drawText(textRenderer, p, x2 - 138, ry + 7, Double.isNaN(unit) ? GOLD : manual ? TEXT : GREEN, false);
                }
                if (from != null && to != null && ItemSwap.canSwapPlaced(from, to)) {
                    g.drawText(textRenderer, "block", x2 - 84, ry + 7, SwapConfig.I.swapPlaced ? GOLD : DIM, false);
                }
                boolean visible = ry + ROW_H - 2 > listTop && ry < listBottom;
                // on/off switch
                int swx = x2 - 52;
                g.fill(swx, ry + 5, swx + 24, ry + 15, r.on ? ACCENT : TRACK);
                int knob = r.on ? swx + 15 : swx + 1;
                g.fill(knob, ry + 6, knob + 8, ry + 14, 0xFFFFFFFF);
                if (visible) {
                    hits.add(new Hit(swx - 2, Math.max(ry, listTop), 28, ROW_H - 2, () -> {
                        r.on = !r.on;
                        ItemSwap.rebuild();
                        SwapConfig.save();
                    }));
                }
                // delete
                int dx = x2 - 20;
                boolean dh = mx >= dx && mx < dx + 16 && my >= ry + 2 && my < ry + 18;
                g.fill(dx, ry + 2, dx + 16, ry + 18, dh ? 0xFFB83232 : 0x30FFFFFF);
                g.drawText(textRenderer, "x", dx + 5, ry + 6, 0xFFFFFFFF, false);
                if (visible) {
                    hits.add(new Hit(dx, Math.max(ry + 2, listTop), 16, 16, () -> {
                        rules.remove(r);
                        ItemSwap.rebuild();
                        SwapConfig.save();
                        say("Removed swap", DIM);
                    }));
                }
            }
            g.disableScissor();
        }

        // API key row
        boolean hasKey = DonutPrices.validKey(DonutPrices.key());
        g.drawText(textRenderer, hasKey ? "Key saved" : "AH key", x1, height - 19, hasKey ? GREEN : DIM, false);
    }

    private void icon(DrawContext g, Item item, int x, int y) {
        g.fill(x - 1, y - 1, x + 17, y + 17, 0x30FFFFFF);
        if (item != null) g.drawItem(new ItemStack(item), x, y);
        else g.drawText(textRenderer, "?", x + 6, y + 4, RED, false);
    }
}
