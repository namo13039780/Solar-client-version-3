package dev.pocketphone.mixin;

import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.vertex.PoseStack;
import dev.pocketphone.Phone;
import dev.pocketphone.media.PhoneCamera;
import dev.pocketphone.render.PhoneRenderer;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.GameRenderer;
import net.minecraft.client.renderer.fog.FogRenderer;
import net.minecraft.client.renderer.state.level.CameraRenderState;
import net.minecraft.world.level.GameType;
import org.joml.Matrix4f;
import org.joml.Matrix4fStack;
import org.joml.Matrix4fc;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(GameRenderer.class)
public abstract class GameRendererMixin {
    @Inject(method = "render", at = @At("HEAD"))
    private void pocketphone$frame(DeltaTracker deltaTracker, boolean advanceGameTime, CallbackInfo ci) {
        Phone.I.frame();
    }

    /** The world is drawn but the hand is not yet: perfect moment to film the phone camera picture. */
    @Inject(method = "renderLevel", at = @At(value = "INVOKE",
            target = "Lnet/minecraft/client/renderer/GameRenderer;renderItemInHand(Lnet/minecraft/client/renderer/state/level/CameraRenderState;FLorg/joml/Matrix4fc;)V"),
            require = 0)
    private void pocketphone$camera(DeltaTracker deltaTracker, CallbackInfo ci) {
        GameRenderer self = (GameRenderer) (Object) this;
        PhoneCamera.beforeHand(deltaTracker.getGameTimeDeltaPartialTick(false),
                ((GameRendererAccessor) self).pocketphone$fogRenderer().getBuffer(FogRenderer.FogMode.NONE));
    }

    /** Draws the phone once per frame after the hands (works with mods that draw the hands again, e.g. Punchy). */
    @Inject(method = "renderItemInHand", at = @At("TAIL"), require = 0)
    private void pocketphone$otherViews(CameraRenderState cameraState, float partialTick, Matrix4fc modelView, CallbackInfo ci) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.player == null || cameraState.isPanoramicMode || !Phone.I.visible()) return;
        if (cameraState.entityRenderState.isSleeping || mc.options.hideGui || mc.gameMode == null
                || mc.gameMode.getPlayerMode() == GameType.SPECTATOR) return;
        GameRenderer self = (GameRenderer) (Object) this;
        PoseStack ps = new PoseStack();
        ps.mulPose(modelView.invert(new Matrix4f()));
        Matrix4fStack mv = RenderSystem.getModelViewStack();
        mv.pushMatrix().mul(modelView);
        try {
            if (mc.options.bobView().get()) ((GameRendererAccessor) self).pocketphone$bobView(cameraState, ps);
            if (mc.options.getCameraType().isFirstPerson()) {
                // the same gentle lag behind the camera that hand items have
                float xBob = net.minecraft.util.Mth.lerp(partialTick, mc.player.xBobO, mc.player.xBob);
                float yBob = net.minecraft.util.Mth.lerp(partialTick, mc.player.yBobO, mc.player.yBob);
                ps.mulPose(com.mojang.math.Axis.XP.rotationDegrees((mc.player.getViewXRot(partialTick) - xBob) * 0.1F));
                ps.mulPose(com.mojang.math.Axis.YP.rotationDegrees((mc.player.getViewYRot(partialTick) - yBob) * 0.1F));
            }
            int light = mc.getEntityRenderDispatcher().getPackedLightCoords(mc.player, partialTick);
            PhoneRenderer.render(ps, self.getSubmitNodeStorage(), light, partialTick);
            self.getFeatureRenderDispatcher().renderAllFeatures();
            mc.renderBuffers().bufferSource().endBatch();
        } finally {
            mv.popMatrix();
        }
    }
}
