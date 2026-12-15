package dev.pocketphone.mixin;

import dev.pocketphone.render.PhoneFeatureRenderer;
import net.minecraft.client.render.entity.model.BipedEntityModel;
import net.minecraft.client.render.entity.model.PlayerEntityModel;
import net.minecraft.client.render.entity.state.PlayerEntityRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(PlayerEntityModel.class)
public abstract class PlayerEntityModelMixin {
    /** Left arm raised in front, like looking at a phone. */
    @Inject(method = "setAngles(Lnet/minecraft/client/render/entity/state/PlayerEntityRenderState;)V", at = @At("TAIL"), require = 0)
    private void pocketphone$phoneArm(PlayerEntityRenderState state, CallbackInfo ci) {
        if (!Boolean.TRUE.equals(state.getData(PhoneFeatureRenderer.HAS_PHONE))) return;
        BipedEntityModel<?> m = (BipedEntityModel<?>) (Object) this;
        m.leftArm.pitch = Math.max(-2.3f, Math.min(0.2f, m.head.pitch * 0.6f - 1.25f));
        m.leftArm.yaw = m.head.yaw * 0.5f + 0.42f;
        m.leftArm.roll = 0f;
    }
}
