package dev.pocketphone.mixin;

import com.mojang.blaze3d.systems.RenderSystem;
import dev.pocketphone.Phone;
import dev.pocketphone.media.PhoneCamera;
import dev.pocketphone.render.PhoneRenderer;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.render.GameRenderer;
import net.minecraft.client.render.RenderTickCounter;
import net.minecraft.client.render.fog.FogRenderer;
import net.minecraft.client.util.math.MatrixStack;
import net.minecraft.world.GameMode;
import org.joml.Matrix4f;
import org.joml.Matrix4fStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(GameRenderer.class)
public abstract class GameRendererMixin {
    @Inject(method = "render", at = @At("HEAD"))
    private void pocketphone$phoneFrame(RenderTickCounter tickCounter, boolean tick, CallbackInfo ci) {
        Phone.I.frame();
    }

    /** The world is drawn but the hand is not yet: perfect moment to film the phone camera picture. */
    @Inject(method = "renderWorld", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/render/GameRenderer;renderHand(FZLorg/joml/Matrix4f;)V"), require = 0)
    private void pocketphone$phoneCamera(RenderTickCounter counter, CallbackInfo ci) {
        GameRenderer self = (GameRenderer) (Object) this;
        PhoneCamera.beforeHand(counter.getTickProgress(true),
                ((GameRendererAccessor) self).pocketphone$fogRenderer().getFogBuffer(FogRenderer.FogType.NONE));
    }

    /** In third person there is no first-person hand, but the phone screen should still be usable. */
    @Inject(method = "renderHand", at = @At("TAIL"), require = 0)
    private void pocketphone$phoneOtherViews(float tickProgress, boolean sleeping, Matrix4f positionMatrix, CallbackInfo ci) {
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc.player == null || mc.options.getPerspective().isFirstPerson() || !Phone.I.visible()) return;
        if (sleeping || mc.options.hudHidden || mc.interactionManager == null
                || mc.interactionManager.getCurrentGameMode() == GameMode.SPECTATOR) return;
        GameRenderer self = (GameRenderer) (Object) this;
        MatrixStack ms = new MatrixStack();
        ms.multiplyPositionMatrix(new Matrix4f(positionMatrix).invert());
        Matrix4fStack mv = RenderSystem.getModelViewStack();
        mv.pushMatrix().mul(positionMatrix);
        try {
            if (mc.options.getBobView().getValue()) ((GameRendererAccessor) self).pocketphone$bobView(ms, tickProgress);
            int light = mc.getEntityRenderDispatcher().getLight(mc.player, tickProgress);
            PhoneRenderer.render(ms, self.getEntityRenderCommandQueue(), light, tickProgress);
            self.getEntityRenderDispatcher().render();
            mc.getBufferBuilders().getEntityVertexConsumers().draw();
        } finally {
            mv.popMatrix();
        }
    }
}
