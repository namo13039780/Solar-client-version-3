package dev.pocketphone.mixin;

import dev.pocketphone.render.PhoneRenderLayer;
import net.minecraft.client.model.HumanoidModel;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(PlayerModel.class)
public abstract class PlayerModelMixin {
    private static boolean pocketphone$hidden;

    /** Left arm raised in front, like looking at a phone. */
    @Inject(method = "setupAnim(Lnet/minecraft/client/renderer/entity/state/AvatarRenderState;)V", at = @At("TAIL"), require = 0)
    private void pocketphone$phoneArm(AvatarRenderState state, CallbackInfo ci) {
        HumanoidModel<?> m = (HumanoidModel<?>) (Object) this;
        // the model is shared by every player: hide the arm only for this draw, show it again afterwards
        if (Boolean.TRUE.equals(state.getData(PhoneRenderLayer.HIDE_LEFT_ARM))) {
            m.leftArm.visible = false;
            pocketphone$hidden = true;
        } else if (pocketphone$hidden) {
            m.leftArm.visible = true;
            pocketphone$hidden = false;
        }
        if (!Boolean.TRUE.equals(state.getData(PhoneRenderLayer.HAS_PHONE))) return;
        m.leftArm.xRot = Math.max(-2.3f, Math.min(0.2f, m.head.xRot * 0.6f - 1.25f));
        m.leftArm.yRot = m.head.yRot * 0.5f + 0.42f;
        m.leftArm.zRot = 0f;
    }
}
