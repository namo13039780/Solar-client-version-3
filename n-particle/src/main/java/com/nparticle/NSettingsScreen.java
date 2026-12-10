package com.nparticle;

import net.minecraft.client.gui.components.AbstractSliderButton;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.StringWidget;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

import java.util.function.Consumer;
import java.util.function.Supplier;

/** N Particle settings. Open with N (change the key in Options > Controls). */
public class NSettingsScreen extends Screen {
    private static final String[] TABS = {"Overview", "Items", "Projectiles", "Player", "Combat", "Chat"};
    private static int tab = 0;

    private final Screen parent;

    public NSettingsScreen(Screen parent) {
        super(Component.literal("N Particle"));
        this.parent = parent;
    }

    @Override
    protected void init() {
        addRenderableWidget(new StringWidget(width / 2 - 100, 8, 200, 12, Component.literal("§d§lN §f§lParticle §7settings"), font));

        // tabs on the left
        int ty = 30;
        for (int i = 0; i < TABS.length; i++) {
            int index = i;
            String label = (i == tab ? "§b> " : "") + TABS[i];
            addRenderableWidget(Button.builder(Component.literal(label), b -> {
                tab = index;
                rebuildWidgets();
            }).bounds(10, ty, 90, 20).build());
            ty += 24;
        }

        NConfig c = NParticle.config;
        x = 112;
        y = 30;
        w = Math.min(260, width - x - 10);
        switch (tab) {
            case 0 -> {
                cycle("Explosion style", NConfig.EXPLOSION_STYLES, () -> c.explosionStyle, v -> c.explosionStyle = v);
                cycle("Block highlight", NConfig.HIGHLIGHTS, () -> c.blockHighlight, v -> c.blockHighlight = v);
                if (com.nparticle.fx.PlaceAnim.A_GOOD_PLACE) {
                    addRenderableWidget(Button.builder(Component.literal("Block place animation: §eA Good Place"), b -> { })
                            .bounds(x, y, w, 20).build()).active = false;
                    y += 24;
                } else {
                    cycle("Block place animation", NConfig.PLACE_STYLES, () -> c.blockPlace, v -> c.blockPlace = v);
                }
                cycle("Particle amount", NConfig.AMOUNTS, () -> c.amount, v -> c.amount = v);
            }
            case 1 -> {
                toggle("Dropped item glow", () -> c.itemGlow, v -> c.itemGlow = v);
                toggle("Glow for normal (white) items", () -> c.itemGlowCommon, v -> c.itemGlowCommon = v);
                toggle("Chime when a rare item lands", () -> c.rareDropSound, v -> c.rareDropSound = v);
            }
            case 2 -> {
                toggle("Ender pearl trail", () -> c.pearlTrail, v -> c.pearlTrail = v);
                toggle("Eye of ender trail", () -> c.eyeTrail, v -> c.eyeTrail = v);
                toggle("Arrow trail", () -> c.arrowTrail, v -> c.arrowTrail = v);
                toggle("Flash when shooting a bow", () -> c.bowFlash, v -> c.bowFlash = v);
            }
            case 3 -> {
                toggle("Potion rings", () -> c.potionRings, v -> c.potionRings = v);
                toggle("Jump effect", () -> c.jumpEffect, v -> c.jumpEffect = v);
                toggle("Jump sound", () -> c.jumpSound, v -> c.jumpSound = v);
            }
            case 4 -> {
                toggle("Wind Burst mace effect", () -> c.maceWind, v -> c.maceWind = v);
                toggle("Iron golem hit sparks", () -> c.golemSparks, v -> c.golemSparks = v);
            }
            case 5 -> {
                toggle("Keyboard sounds in chat", () -> c.chatKeys, v -> c.chatKeys = v);
                addRenderableWidget(new AbstractSliderButton(x, y, w, 20, Component.empty(), c.chatVolume / 100.0) {
                    {
                        updateMessage();
                    }

                    @Override
                    protected void updateMessage() {
                        setMessage(Component.literal("Keyboard volume: " + Math.round(value * 100) + "%"));
                    }

                    @Override
                    protected void applyValue() {
                        NParticle.config.chatVolume = (int) Math.round(value * 20) * 5;
                    }
                });
                y += 24;
            }
            default -> { }
        }

        addRenderableWidget(Button.builder(Component.literal("Done"), b -> onClose()).bounds(width / 2 - 100, height - 28, 200, 20).build());
    }

    private int x, y, w;

    private void toggle(String label, Supplier<Boolean> get, Consumer<Boolean> set) {
        addRenderableWidget(Button.builder(onOff(label, get.get()), b -> {
            boolean v = !get.get();
            set.accept(v);
            b.setMessage(onOff(label, v));
        }).bounds(x, y, w, 20).build());
        y += 24;
    }

    private void cycle(String label, String[] options, Supplier<String> get, Consumer<String> set) {
        addRenderableWidget(Button.builder(choice(label, get.get()), b -> {
            String v = NConfig.next(options, get.get());
            set.accept(v);
            b.setMessage(choice(label, v));
        }).bounds(x, y, w, 20).build());
        y += 24;
    }

    private static Component onOff(String label, boolean on) {
        return Component.literal(label + ": " + (on ? "§aON" : "§cOFF"));
    }

    private static Component choice(String label, String value) {
        return Component.literal(label + ": §b" + value);
    }

    @Override
    public void onClose() {
        NParticle.config.save();
        if (minecraft != null) minecraft.setScreen(parent);
    }
}
