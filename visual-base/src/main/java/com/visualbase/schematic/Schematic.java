package com.visualbase.schematic;

import net.minecraft.world.level.block.state.BlockState;

/**
 * A loaded schematic: every non-air block, stored relative to the minimum corner of its enclosing box.
 * Arrays are parallel: block i is at (xs[i], ys[i], zs[i]) with state states[i].
 */
public final class Schematic {
    public final String name;
    public final int sizeX, sizeY, sizeZ;
    public final int[] xs, ys, zs;
    public final BlockState[] states;

    public Schematic(String name, int sizeX, int sizeY, int sizeZ, int[] xs, int[] ys, int[] zs, BlockState[] states) {
        this.name = name;
        this.sizeX = sizeX;
        this.sizeY = sizeY;
        this.sizeZ = sizeZ;
        this.xs = xs;
        this.ys = ys;
        this.zs = zs;
        this.states = states;
    }

    public int blockCount() {
        return states.length;
    }

    public String sizeText() {
        return sizeX + " x " + sizeY + " x " + sizeZ;
    }
}
