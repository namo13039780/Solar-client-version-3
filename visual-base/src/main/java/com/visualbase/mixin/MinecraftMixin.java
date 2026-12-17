package com.visualbase.mixin;

import com.visualbase.AimFilter;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** After vanilla works out what the crosshair points at, stop it from reaching through the visual base. */
@Mixin(Minecraft.class)
public abstract class MinecraftMixin {
    @Inject(method = "pick(F)V", at = @At("TAIL"))
    private void visualbase$afterPick(float partialTick, CallbackInfo ci) {
        AimFilter.afterPick((Minecraft) (Object) this, partialTick);
    }
}
