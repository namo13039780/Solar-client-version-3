package com.solarclient.itemswap;

import net.minecraft.client.Minecraft;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.RenderShape;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.Property;

import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/**
 * Client-side look swap: an item (or block) is drawn as another one, e.g. a leather chestplate looks like an elytra.
 * Only what YOU see changes - the real item is untouched, so a fake elytra cannot fly and other players see the real item.
 */
public final class ItemSwap {
    /** Set while our own editor draws its icons, so they show the real items. */
    public static boolean bypass;
    private static final ThreadLocal<Boolean> NESTED = ThreadLocal.withInitial(() -> false);
    /** True while the tooltip of a swapped (fake) stack is being built - its copied price line must not be learned. */
    private static final ThreadLocal<Boolean> FAKE = ThreadLocal.withInitial(() -> false);

    private static volatile Map<Item, Item> itemMap = Map.of();
    private static volatile Map<Block, Block> blockMap = Map.of();
    private static final Map<BlockState, BlockState> STATE_CACHE = new ConcurrentHashMap<>();
    private static volatile boolean worldActive;
    private static String lastWorldKey = "";

    // ------------------------------------------------------------------ rules

    /** Parses "elytra", "minecraft:elytra" or "Diamond Sword" into an item, or null. */
    public static Item parseItem(String raw) {
        if (raw == null) return null;
        String s = raw.trim().toLowerCase(Locale.ROOT).replace(' ', '_');
        if (s.isEmpty()) return null;
        Identifier id = Identifier.tryParse(s.contains(":") ? s : "minecraft:" + s);
        if (id == null) return null;
        Item item = BuiltInRegistries.ITEM.getOptional(id).orElse(null);
        return item == null || item == Items.AIR ? null : item;
    }

    public static String idOf(Item item) {
        return BuiltInRegistries.ITEM.getKey(item).toString();
    }

    /** True if a block -> block rule can also change placed blocks (target must be a solid, full, visible block). */
    public static boolean canSwapPlaced(Item from, Item to) {
        if (!(from instanceof BlockItem fb) || !(to instanceof BlockItem tb)) return false;
        BlockState target = tb.getBlock().defaultBlockState();
        return !fb.getBlock().defaultBlockState().isAir()
                && target.isSolidRender()
                && target.getRenderShape() == RenderShape.MODEL;
    }

    /** Call after changing the rule list. */
    public static void rebuild() {
        Map<Item, Item> im = new HashMap<>();
        Map<Block, Block> bm = new IdentityHashMap<>();
        for (SwapConfig.Rule r : SwapConfig.I.rules) {
            if (!r.on) continue;
            Item from = parseItem(r.from), to = parseItem(r.to);
            if (from == null || to == null || from == to) continue;
            im.put(from, to);
            if (canSwapPlaced(from, to)) bm.put(((BlockItem) from).getBlock(), ((BlockItem) to).getBlock());
        }
        itemMap = im;
        blockMap = bm;
        STATE_CACHE.clear();
    }

    /** Every client tick: redraw placed blocks when the block swap turns on/off or changes. */
    public static void tick(Minecraft mc) {
        SwapConfig c = SwapConfig.I;
        boolean active = c.enabled && c.swapPlaced && !blockMap.isEmpty();
        worldActive = active;
        String key = active ? blockMap.toString() : "";
        if (!key.equals(lastWorldKey)) {
            lastWorldKey = key;
            STATE_CACHE.clear();
            if (mc.levelRenderer != null && mc.level != null) mc.levelRenderer.allChanged();
        }
    }

    // ------------------------------------------------------------------ hooks (called from mixins)

    private static boolean on() {
        return SwapConfig.I.enabled && !bypass;
    }

    /**
     * "Only me" skips items held / worn by OTHER players and mobs. Everything else always swaps:
     * GUI (null), dropped items and item frames (the game passes the item entity / frame as owner).
     */
    public static boolean allowsHolder(Object holder) {
        if (!(holder instanceof net.minecraft.world.entity.player.Player)) return true; // GUI, ground, item frames, armor stands, mobs
        return SwapConfig.I.everyone || holder == Minecraft.getInstance().player;
    }

    private static ItemStack make(ItemStack s) {
        if (s == null || s.isEmpty() || NESTED.get()) return s;
        Item to = itemMap.get(s.getItem());
        if (to == null) return s;
        ItemStack out = new ItemStack(to, s.getCount());
        // keep enchantments (their names show in the tooltip) and the server's lore lines (e.g. the ~$ price)
        copy(s, out, DataComponents.ENCHANTMENTS);
        copy(s, out, DataComponents.STORED_ENCHANTMENTS);
        copy(s, out, DataComponents.LORE);
        if (s.hasFoil()) out.set(DataComponents.ENCHANTMENT_GLINT_OVERRIDE, SwapConfig.I.keepGlint);
        if (s.isDamageableItem() && out.isDamageableItem() && s.getMaxDamage() > 0) {
            int dmg = Math.round(s.getDamageValue() / (float) s.getMaxDamage() * out.getMaxDamage());
            out.setDamageValue(Math.min(out.getMaxDamage() - 1, Math.max(0, dmg)));
        }
        return out;
    }

    /** Item models: inventory, hotbar, hand, dropped items, item frames, head slot. */
    public static ItemStack forModel(ItemStack s, Object holder) {
        if (!on() || !SwapConfig.I.swapItems || !allowsHolder(holder)) return s;
        return make(s);
    }

    /** Armor / elytra worn by an entity. */
    public static ItemStack forArmor(ItemStack s, Object holder) {
        if (!on() || !SwapConfig.I.swapArmor || !allowsHolder(holder)) return s;
        return make(s);
    }

    /** Tooltip + held item name (the price tag follows this, so a fake elytra shows the elytra price). */
    public static ItemStack forName(ItemStack s) {
        if (!on() || !SwapConfig.I.swapNames) return s;
        return make(s);
    }

    private static <T> void copy(ItemStack from, ItemStack to, net.minecraft.core.component.DataComponentType<T> type) {
        T v = from.get(type);
        if (v != null) to.set(type, v);
    }

    /** Builds the tooltip of a swapped (fake) stack. */
    public static <T> T fake(Supplier<T> body) {
        boolean prev = FAKE.get();
        FAKE.set(true);
        try {
            return nested(body);
        } finally {
            FAKE.set(prev);
        }
    }

    public static boolean buildingFake() {
        return FAKE.get();
    }

    /** Runs a tooltip build for a swapped stack without swapping it a second time. */
    public static <T> T nested(Supplier<T> body) {
        boolean prev = NESTED.get();
        NESTED.set(true);
        try {
            return body.get();
        } finally {
            NESTED.set(prev);
        }
    }

    /** Placed blocks (chunk meshing, runs on worker threads). */
    public static BlockState forWorld(BlockState s) {
        if (!worldActive || s == null || s.isAir() || !s.getFluidState().isEmpty()) return s;
        Block to = blockMap.get(s.getBlock());
        if (to == null) return s;
        return STATE_CACHE.computeIfAbsent(s, st -> copyProps(st, to.defaultBlockState()));
    }

    private static BlockState copyProps(BlockState from, BlockState to) {
        BlockState out = to;
        for (Property<?> p : from.getProperties()) {
            if (out.hasProperty(p)) out = copy(out, from, p);
        }
        // never let a copied property make the block see-through (no x-ray)
        return out.isSolidRender() ? out : to;
    }

    private static <T extends Comparable<T>> BlockState copy(BlockState to, BlockState from, Property<T> p) {
        return to.setValue(p, from.getValue(p));
    }

    private ItemSwap() { }
}
