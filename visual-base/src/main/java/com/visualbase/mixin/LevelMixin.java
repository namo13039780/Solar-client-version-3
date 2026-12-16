package com.visualbase.mixin;

import com.llamalad7.mixinextras.injector.ModifyReturnValue;
import com.llamalad7.mixinextras.sugar.Local;
import com.visualbase.VisualBaseManager;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.material.FluidState;
import net.minecraft.world.level.material.Fluids;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/**
 * Gameplay code (targeting, clicking, block placing, "am I standing in water"...) asks the level for blocks.
 * For visual-base blocks it gets air, so they behave like air. Chunk rendering reads the chunk sections
 * directly, so the blocks are still drawn.
 */
@Mixin(Level.class)
public abstract class LevelMixin {
    @ModifyReturnValue(method = "getBlockState", at = @At("RETURN"))
    private BlockState visualbase$hideBlock(BlockState original, @Local(argsOnly = true) BlockPos pos) {
        if (!VisualBaseManager.any || !((Object) this instanceof ClientLevel)) return original;
        return VisualBaseManager.isFake(pos, original) ? Blocks.AIR.defaultBlockState() : original;
    }

    @ModifyReturnValue(method = "getFluidState", at = @At("RETURN"))
    private FluidState visualbase$hideFluid(FluidState original, @Local(argsOnly = true) BlockPos pos) {
        if (!VisualBaseManager.any || original.isEmpty() || !((Object) this instanceof ClientLevel)) return original;
        return VisualBaseManager.isFakeAt(pos) ? Fluids.EMPTY.defaultFluidState() : original;
    }
}
