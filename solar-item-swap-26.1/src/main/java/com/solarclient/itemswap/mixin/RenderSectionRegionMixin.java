package com.solarclient.itemswap.mixin;

import com.solarclient.itemswap.ItemSwap;
import net.minecraft.client.renderer.chunk.RenderSectionRegion;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Placed blocks: only the chunk mesh sees the swapped block (targets are always solid, so no x-ray). */
@Mixin(RenderSectionRegion.class)
public abstract class RenderSectionRegionMixin {
    @Inject(method = "getBlockState", at = @At("RETURN"), cancellable = true)
    private void itemswap$block(BlockPos pos, CallbackInfoReturnable<BlockState> cir) {
        BlockState real = cir.getReturnValue();
        BlockState shown = ItemSwap.forWorld(real);
        if (shown != real) cir.setReturnValue(shown);
    }
}
