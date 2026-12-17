package com.visualbase.mixin;

import com.visualbase.AimFilter;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.GameRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** (1.21.11: the crosshair target is computed in GameRenderer.pick.) After vanilla works out what the crosshair points at, stop it from reaching through the visual base. */
@Mixin(GameRenderer.class)
public abstract class MinecraftMixin {
    @Inject(method = "pick(F)V", at = @At("TAIL"))
    private void visualbase$afterPick(float partialTick, CallbackInfo ci) {
        AimFilter.afterPick(Minecraft.getInstance(), partialTick);
    }
}
