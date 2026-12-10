package com.nparticle.mixin;

import com.mojang.blaze3d.vertex.PoseStack;
import com.nparticle.fx.Highlight;
import com.nparticle.fx.PlaceAnim;
import com.nparticle.fx.Sprites;
import net.minecraft.client.renderer.LevelRenderer;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.state.level.LevelRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Recolors the outline around the block you look at, and draws the block place animation. */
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

    @Inject(method = "renderBlockOutline", at = @At("HEAD"))
    private void nparticle$placeAnimation(MultiBufferSource.BufferSource buffers, PoseStack pose, boolean translucent,
                                          LevelRenderState state, CallbackInfo ci) {
        if (!translucent && state.cameraRenderState != null && state.cameraRenderState.pos != null) {
            PlaceAnim.render(buffers, pose, state.cameraRenderState.pos);
            if (state.cameraRenderState.orientation != null) {
                Sprites.render(buffers, pose, state.cameraRenderState.pos, state.cameraRenderState.orientation);
            }
        }
    }
}
