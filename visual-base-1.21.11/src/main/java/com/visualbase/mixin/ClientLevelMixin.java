package com.visualbase.mixin;

import com.visualbase.VisualBaseManager;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.Vec3;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Listens to block changes coming from the server so real blocks always win over the visual base. */
@Mixin(ClientLevel.class)
public abstract class ClientLevelMixin {
    @Inject(method = "setServerVerifiedBlockState", at = @At("TAIL"))
    private void visualbase$serverBlock(BlockPos pos, BlockState state, int flags, CallbackInfo ci) {
        VisualBaseManager.onServerBlock(pos, state);
    }

    /**
     * Any block the client itself puts at a visual-base spot (e.g. the block you just placed, before the
     * server has answered) is real from that moment: it can be aimed at and built on right away.
     */
    @Inject(method = "setBlock(Lnet/minecraft/core/BlockPos;Lnet/minecraft/world/level/block/state/BlockState;II)Z", at = @At("RETURN"))
    private void visualbase$clientSetBlock(BlockPos pos, BlockState state, int flags, int recursion, CallbackInfoReturnable<Boolean> cir) {
        VisualBaseManager.onClientSetBlock(pos);
    }

    @Inject(method = "syncBlockState", at = @At("TAIL"))
    private void visualbase$syncBlock(BlockPos pos, BlockState state, Vec3 playerPos, CallbackInfo ci) {
        VisualBaseManager.onServerBlock(pos, state);
    }
}
