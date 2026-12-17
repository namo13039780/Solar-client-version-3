package com.solarclient.itemswap.mixin;

import com.solarclient.itemswap.ItemSwap;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Placed blocks with Sodium installed: Sodium builds chunk meshes from its own LevelSlice instead of the
 * vanilla RenderSectionRegion. Only applied when Sodium is present.
 */
@Pseudo
@Mixin(targets = "net.caffeinemc.mods.sodium.client.world.LevelSlice", remap = false)
public abstract class SodiumLevelSliceMixin {
    @Inject(method = "getBlockState*", at = @At("RETURN"), cancellable = true, require = 0)
    private void itemswap$block(CallbackInfoReturnable<BlockState> cir) {
        BlockState real = cir.getReturnValue();
        BlockState shown = ItemSwap.forWorld(real);
        if (shown != real) cir.setReturnValue(shown);
    }
}
