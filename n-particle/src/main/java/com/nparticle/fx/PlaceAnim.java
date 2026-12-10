package com.nparticle.fx;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import com.nparticle.NParticle;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.ShapeRenderer;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.core.BlockPos;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.phys.shapes.Shapes;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Block place animation: when you place a block, a glowing frame snaps onto it, either easing in (Smooth)
 * or overshooting and springing back (Bouncy), with a puff of light from its edges.
 */
public final class PlaceAnim {
    private record Pending(BlockPos pos, BlockState before, int ticksLeft) { }

    private record Playing(BlockPos pos, long start, boolean bouncy) { }

    private static final List<Pending> PENDING = new ArrayList<>();
    private static final List<Playing> PLAYING = new ArrayList<>();
    private static final long LENGTH_MS = 380;
    /** A Good Place has real block place animations; when it is installed, N Particle leaves placing to it. */
    public static final boolean A_GOOD_PLACE = net.fabricmc.loader.api.FabricLoader.getInstance().isModLoaded("a_good_place");

    /** Called when you right-click a block: remember where a placed block would go. */
    public static void onUseBlock(Minecraft mc, ItemStack held, BlockHitResult hit) {
        if ("Off".equals(NParticle.config.blockPlace) || mc.level == null || A_GOOD_PLACE) return;
        if (!(held.getItem() instanceof BlockItem)) return;
        BlockPos on = hit.getBlockPos(), next = on.relative(hit.getDirection());
        PENDING.add(new Pending(on, mc.level.getBlockState(on), 6));
        PENDING.add(new Pending(next, mc.level.getBlockState(next), 6));
    }

    public static void tick(Minecraft mc) {
        List<Pending> next = new ArrayList<>();
        Set<BlockPos> started = new HashSet<>();
        for (Pending p : PENDING) {
            if (started.contains(p.pos())) continue;
            BlockState now = mc.level.getBlockState(p.pos());
            boolean placed = now != p.before() && !now.isAir() && (p.before().isAir() || p.before().canBeReplaced());
            if (placed) {
                start(p.pos());
                started.add(p.pos());
            } else if (p.ticksLeft() > 1) {
                next.add(new Pending(p.pos(), p.before(), p.ticksLeft() - 1));
            }
        }
        next.removeIf(o -> started.contains(o.pos()));
        PENDING.clear();
        PENDING.addAll(next);
        PLAYING.removeIf(p -> System.currentTimeMillis() - p.start() > LENGTH_MS);
    }

    private static void start(BlockPos pos) {
        boolean bouncy = "Bouncy".equals(NParticle.config.blockPlace);
        PLAYING.removeIf(p -> p.pos().equals(pos));
        if (PLAYING.size() > 32) PLAYING.remove(0);
        PLAYING.add(new Playing(pos, System.currentTimeMillis(), bouncy));
        // light puffs from the block's edges
        int col = Highlight.rgb() == -1 ? 0xFFFFFF : Highlight.rgb();
        double x = pos.getX(), y = pos.getY(), z = pos.getZ();
        for (int i = 0; i < Fx.n(12); i++) {
            double ex = Fx.RNG.nextBoolean() ? 0 : 1, ez = Fx.RNG.nextBoolean() ? 0 : 1;
            Fx.p(Fx.dust(col, 0.7f), x + ex, y + Fx.RNG.nextDouble(), z + ez);
        }
        for (int i = 0; i < Fx.n(6); i++) {
            Fx.p(Fx.dust(0xFFFFFF, 0.6f), x + Fx.RNG.nextDouble(), y + 1.02, z + Fx.RNG.nextDouble());
        }
    }

    /** Size of the frame (1 = the block's size) at time t from 0 to 1. */
    private static double scale(double t, boolean bouncy) {
        if (bouncy) {
            // a spring: starts small, overshoots, settles
            return 1 - 0.55 * Math.exp(-5 * t) * Math.cos(t * Math.PI * 3.2);
        }
        double e = 1 - Math.pow(1 - t, 3); // ease out
        return 1.35 - 0.35 * e;
    }

    public static void render(MultiBufferSource.BufferSource buffers, PoseStack pose, Vec3 cam) {
        if (PLAYING.isEmpty()) return;
        long now = System.currentTimeMillis();
        VertexConsumer lines = buffers.getBuffer(RenderTypes.lines());
        int rgb = Highlight.rgb() == -1 ? 0xFFFFFF : Highlight.rgb();
        for (Playing p : PLAYING) {
            double t = Math.min(1, (now - p.start()) / (double) LENGTH_MS);
            double s = scale(t, p.bouncy()) * 0.5;
            int alpha = (int) (255 * (1 - t * t));
            if (alpha <= 4) continue;
            int color = (alpha << 24) | rgb;
            double cx = p.pos().getX() + 0.5, cy = p.pos().getY() + 0.5, cz = p.pos().getZ() + 0.5;
            // the shape is placed relative to the camera, like the game's own outline
            ShapeRenderer.renderShape(pose, lines, Shapes.create(-s, -s, -s, s, s, s),
                    cx - cam.x, cy - cam.y, cz - cam.z, color, 3.0f);
        }
    }

    public static void clear() {
        PENDING.clear();
        PLAYING.clear();
    }

    private PlaceAnim() { }
}
