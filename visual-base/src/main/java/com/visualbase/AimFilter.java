package com.visualbase;

import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;

/**
 * Makes building inside a visual base behave like you would expect.
 *
 * <p>The base's blocks are air for the game, so the crosshair used to go straight through them and hit
 * real blocks hidden behind walls: blocks got placed "in the air" in places you could not see, and the
 * outline of what you were aiming at was hidden by the base. Now:
 * <ul>
 *   <li>the crosshair stops at solid walls of the visual base (nothing behind them can be clicked;
 *       see-through blocks like glass, leaves and plants let it pass), except</li>
 *   <li>when the visual block it passes through is exactly the spot your new block would go into
 *       (you are aiming at a real block right behind it). Then that spot gets an outline, so you see
 *       where the block will be placed, like building in a Litematica schematic.</li>
 * </ul>
 */
public final class AimFilter {
    /** The visual-base block your next block would replace, or null. Read by the outline renderer. */
    private static BlockPos ghost;

    public static BlockPos ghost() {
        return ghost;
    }

    public static void afterPick(Minecraft mc, float partialTick) {
        ghost = null;
        if (!VisualBaseManager.any || mc.level == null) return;
        if (!(mc.hitResult instanceof BlockHitResult hit) || hit.getType() != HitResult.Type.BLOCK) return;
        Entity cam = mc.getCameraEntity();
        if (cam == null) return;

        Vec3 eye = cam.getEyePosition(partialTick);
        Vec3 end = hit.getLocation();
        BlockPos target = hit.getBlockPos();
        BlockPos placeCell = target.relative(hit.getDirection());

        boolean blocked = false;
        BlockPos passed = null;
        for (BlockPos cell : cellsBetween(eye, end, target)) {
            var fake = VisualBaseManager.fakeStateAt(cell);
            if (fake == null) continue;
            if (cell.equals(placeCell)) {
                passed = cell;
            } else if (fake.isSolidRender()) {
                // a solid wall of the base is in the way: you could not see what is behind it
                blocked = true;
                break;
            }
            // see-through base blocks (glass, leaves, plants, fences...) do not stop the crosshair
        }
        if (blocked) {
            mc.hitResult = BlockHitResult.miss(end, hit.getDirection(), target);
        } else {
            ghost = passed;
        }
    }

    /** Grid cells the segment eye -> end goes through, in order, not including the target cell. */
    private static Iterable<BlockPos> cellsBetween(Vec3 from, Vec3 to, BlockPos target) {
        java.util.List<BlockPos> out = new java.util.ArrayList<>();
        double dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
        int x = floor(from.x), y = floor(from.y), z = floor(from.z);
        int stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0, stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0, stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;
        double tDeltaX = stepX != 0 ? Math.abs(1 / dx) : Double.MAX_VALUE;
        double tDeltaY = stepY != 0 ? Math.abs(1 / dy) : Double.MAX_VALUE;
        double tDeltaZ = stepZ != 0 ? Math.abs(1 / dz) : Double.MAX_VALUE;
        double tMaxX = stepX > 0 ? (x + 1 - from.x) * tDeltaX : stepX < 0 ? (from.x - x) * tDeltaX : Double.MAX_VALUE;
        double tMaxY = stepY > 0 ? (y + 1 - from.y) * tDeltaY : stepY < 0 ? (from.y - y) * tDeltaY : Double.MAX_VALUE;
        double tMaxZ = stepZ > 0 ? (z + 1 - from.z) * tDeltaZ : stepZ < 0 ? (from.z - z) * tDeltaZ : Double.MAX_VALUE;
        for (int i = 0; i < 64; i++) {
            BlockPos c = new BlockPos(x, y, z);
            if (c.equals(target)) break;
            out.add(c);
            if (tMaxX < tMaxY && tMaxX < tMaxZ) {
                if (tMaxX > 1) break;
                x += stepX;
                tMaxX += tDeltaX;
            } else if (tMaxY < tMaxZ) {
                if (tMaxY > 1) break;
                y += stepY;
                tMaxY += tDeltaY;
            } else {
                if (tMaxZ > 1) break;
                z += stepZ;
                tMaxZ += tDeltaZ;
            }
        }
        return out;
    }

    private static int floor(double v) {
        return (int) Math.floor(v);
    }

    private AimFilter() { }
}
