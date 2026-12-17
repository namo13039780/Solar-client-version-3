package com.solarclient.itemswap.mixin;

import com.solarclient.itemswap.ItemSwap;
import net.minecraft.block.BlockState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Placed blocks with Sodium installed: Sodium builds chunk meshes from its own LevelSlice instead of the
 * vanilla ChunkRendererRegion. Only applied when Sodium is present. "getBlockState" is Sodium's own name for
 * getBlockState(int, int, int) and is not remapped; "*" also hooks the getBlockState(BlockPos) overload in dev.
 */
@Pseudo
@Mixin(targets = "net.caffeinemc.mods.sodium.client.world.LevelSlice", remap = false)
public abstract class SodiumLevelSliceMixin {
    @Inject(method = "getBlockState*", at = @At("RETURN"), cancellable = true, require = 0)
    private void solar(CallbackInfoReturnable<BlockState> cir) {
        BlockState real = cir.getReturnValue();
        BlockState shown = ItemSwap.forWorld(real);
        if (shown != real) cir.setReturnValue(shown);
    }
}
