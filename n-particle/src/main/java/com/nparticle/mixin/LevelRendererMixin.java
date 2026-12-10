package com.nparticle.mixin;

import com.nparticle.fx.Highlight;
import net.minecraft.client.renderer.LevelRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/** Recolors the outline drawn around the block you are looking at. */
@Mixin(LevelRenderer.class)
public abstract class LevelRendererMixin {
    @ModifyVariable(method = "renderHitOutline", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private int nparticle$outlineColor(int color) {
        return Highlight.color(color);
    }

    @ModifyVariable(method = "renderHitOutline", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private float nparticle$outlineWidth(float width) {
        return Highlight.width(width);
    }
}
