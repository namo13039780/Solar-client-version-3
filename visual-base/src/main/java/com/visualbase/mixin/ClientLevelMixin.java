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

/** Listens to block changes coming from the server so real blocks always win over the visual base. */
@Mixin(ClientLevel.class)
public abstract class ClientLevelMixin {
    @Inject(method = "setServerVerifiedBlockState", at = @At("TAIL"))
    private void visualbase$serverBlock(BlockPos pos, BlockState state, int flags, CallbackInfo ci) {
        VisualBaseManager.onServerBlock(pos, state);
    }

    @Inject(method = "syncBlockState", at = @At("TAIL"))
    private void visualbase$syncBlock(BlockPos pos, BlockState state, Vec3 playerPos, CallbackInfo ci) {
        VisualBaseManager.onServerBlock(pos, state);
    }
}
