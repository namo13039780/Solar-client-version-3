package dev.pocketphone.mixin;

import com.mojang.blaze3d.vertex.PoseStack;
import dev.pocketphone.Phone;
import dev.pocketphone.render.PhoneRenderer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Any first-person left arm drawn by another mod is skipped while the phone is out; our arm holds the phone. */
@Mixin(AvatarRenderer.class)
public abstract class AvatarRendererHandMixin {
    @Inject(method = "renderLeftHand", at = @At("HEAD"), cancellable = true, require = 0)
    private void pocketphone$onlyOurLeftHand(PoseStack poseStack, SubmitNodeCollector collector, int light, Identifier skin,
                                            boolean sleeve, CallbackInfo ci) {
        if (Phone.I.visible() && !PhoneRenderer.drawingOwnArm && Minecraft.getInstance().options.getCameraType().isFirstPerson()) ci.cancel();
    }
}
