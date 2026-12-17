package com.solarclient.itemswap.mixin;

import com.solarclient.itemswap.ItemSwap;
import net.minecraft.block.BlockState;
import net.minecraft.client.render.chunk.ChunkRendererRegion;
import net.minecraft.util.math.BlockPos;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Placed blocks: only the chunk mesh sees the swapped block (targets are always solid, so no x-ray). */
@Mixin(ChunkRendererRegion.class)
public abstract class ChunkRendererRegionMixin {
    @Inject(method = "getBlockState", at = @At("RETURN"), cancellable = true, require = 0)
    private void itemswap$swapBlock(BlockPos pos, CallbackInfoReturnable<BlockState> cir) {
        BlockState real = cir.getReturnValue();
        BlockState shown = ItemSwap.forWorld(real);
        if (shown != real) cir.setReturnValue(shown);
    }
}
