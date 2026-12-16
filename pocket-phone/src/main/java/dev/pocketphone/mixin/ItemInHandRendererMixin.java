package dev.pocketphone.mixin;

import dev.pocketphone.Phone;
import dev.pocketphone.render.PhoneRenderer;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.ItemInHandRenderer;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.entity.HumanoidArm;
import net.minecraft.world.InteractionHand;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ItemInHandRenderer.class)
public abstract class ItemInHandRendererMixin {
    /** While the phone is out, whatever is in the left hand is not drawn (it stays in your inventory). */
    @Inject(method = "renderArmWithItem", at = @At("HEAD"), cancellable = true)
    private void pocketphone$hideLeftHand(AbstractClientPlayer player, float tickProgress, float pitch, InteractionHand hand, float swingProgress,
                                    ItemStack item, float equipProgress, PoseStack matrices, SubmitNodeCollector queue, int light,
                                    CallbackInfo ci) {
        if (!Phone.I.visible()) return;
        HumanoidArm arm = hand == InteractionHand.MAIN_HAND ? player.getMainArm() : player.getMainArm().getOpposite();
        if (arm == HumanoidArm.LEFT) ci.cancel();
    }

    /** Other mods (e.g. Punchy) that draw a bare left arm: hidden while the phone is out (we draw our own). */
    @Inject(method = "renderPlayerArm", at = @At("HEAD"), cancellable = true, require = 0)
    private void pocketphone$hideOtherLeftArm(PoseStack poseStack, SubmitNodeCollector collector, int light, float inverseArmHeight,
                                              float attackValue, HumanoidArm arm, CallbackInfo ci) {
        if (arm == HumanoidArm.LEFT && Phone.I.visible() && !PhoneRenderer.drawingOwnArm) ci.cancel();
    }

    /** Draws the phone in the left hand, together with the other hand items. */
    @Inject(method = "renderHandsWithItems",
            at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/GameRenderer;getFeatureRenderDispatcher()Lnet/minecraft/client/renderer/feature/FeatureRenderDispatcher;"))
    private void pocketphone$drawPhone(float tickProgress, PoseStack matrices, SubmitNodeCollector queue, LocalPlayer player, int light, CallbackInfo ci) {
        PhoneRenderer.render(matrices, queue, light, tickProgress, true);
    }
}
