package dev.pocketphone.mixin;

import com.mojang.blaze3d.vertex.PoseStack;
import dev.pocketphone.Phone;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.LivingEntityRenderer;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** While the phone is out (first person), no bare left arm is drawn, also not by other mods such as Punchy. */
@Mixin(value = AvatarRenderer.class, priority = 500)
public abstract class AvatarRendererHandMixin {
    private static boolean hide() {
        return Phone.I.visible() && Minecraft.getInstance().options.getCameraType().isFirstPerson();
    }

    @Inject(method = "renderLeftHand", at = @At("HEAD"), cancellable = true, require = 0)
    private void pocketphone$noLeftHand(PoseStack poseStack, SubmitNodeCollector collector, int light, Identifier skin,
                                       boolean sleeve, CallbackInfo ci) {
        if (hide()) ci.cancel();
    }

    @Inject(method = "renderHand", at = @At("HEAD"), cancellable = true, require = 0)
    private void pocketphone$noLeftArmPart(PoseStack poseStack, SubmitNodeCollector collector, int light, Identifier skin,
                                          ModelPart arm, boolean sleeve, CallbackInfo ci) {
        if (!hide()) return;
        Object model = ((LivingEntityRenderer<?, ?, ?>) (Object) this).getModel();
        if (model instanceof PlayerModel pm && arm == pm.leftArm) ci.cancel();
    }
}
