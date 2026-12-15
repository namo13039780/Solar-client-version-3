package dev.pocketphone.mixin;

import dev.pocketphone.PhoneConfig;
import dev.pocketphone.Phone;
import dev.pocketphone.render.PhoneFeatureRenderer;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.render.entity.PlayerEntityRenderer;
import net.minecraft.client.render.entity.state.PlayerEntityRenderState;
import net.minecraft.entity.PlayerLikeEntity;
import net.minecraft.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(PlayerEntityRenderer.class)
public abstract class PlayerEntityRendererMixin {
    /** Third person: while your phone is out, your left hand shows the phone instead of its item. */
    @Inject(method = "updateRenderState(Lnet/minecraft/entity/PlayerLikeEntity;Lnet/minecraft/client/render/entity/state/PlayerEntityRenderState;F)V",
            at = @At("TAIL"), require = 0)
    private void pocketphone$phoneInHand(PlayerLikeEntity entity, PlayerEntityRenderState state, float tickProgress, CallbackInfo ci) {
        if (entity != MinecraftClient.getInstance().player || !Phone.I.out || !PhoneConfig.on()) return;
        if (PhoneConfig.I != null && !PhoneConfig.I.thirdPerson.get()) return;
        state.leftHandItemState.clear();
        state.leftHandItem = ItemStack.EMPTY;
        state.setData(PhoneFeatureRenderer.HAS_PHONE, Boolean.TRUE);
    }
}
