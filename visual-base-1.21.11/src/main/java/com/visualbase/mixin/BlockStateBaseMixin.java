package com.visualbase.mixin;

import com.llamalad7.mixinextras.injector.ModifyReturnValue;
import com.llamalad7.mixinextras.sugar.Local;
import com.visualbase.VisualBaseManager;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.minecraft.world.phys.shapes.Shapes;
import net.minecraft.world.phys.shapes.VoxelShape;
import net.minecraft.world.level.BlockGetter;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/** Entity collision reads chunks directly, so visual-base blocks also need an empty collision box. */
@Mixin(BlockBehaviour.BlockStateBase.class)
public abstract class BlockStateBaseMixin {
    @ModifyReturnValue(method = "getCollisionShape(Lnet/minecraft/world/level/BlockGetter;Lnet/minecraft/core/BlockPos;Lnet/minecraft/world/phys/shapes/CollisionContext;)Lnet/minecraft/world/phys/shapes/VoxelShape;",
            at = @At("RETURN"))
    private VoxelShape visualbase$noCollision(VoxelShape original, @Local(argsOnly = true) BlockPos pos) {
        if (!VisualBaseManager.any || original.isEmpty()) return original;
        return VisualBaseManager.isFake(pos, (BlockState) (Object) this) ? Shapes.empty() : original;
    }

    @ModifyReturnValue(method = "getCollisionShape(Lnet/minecraft/world/level/BlockGetter;Lnet/minecraft/core/BlockPos;)Lnet/minecraft/world/phys/shapes/VoxelShape;",
            at = @At("RETURN"))
    private VoxelShape visualbase$noCollisionSimple(VoxelShape original, @Local(argsOnly = true) BlockPos pos) {
        if (!VisualBaseManager.any || original.isEmpty()) return original;
        return VisualBaseManager.isFake(pos, (BlockState) (Object) this) ? Shapes.empty() : original;
    }
}
