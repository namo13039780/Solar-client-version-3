package dev.pocketphone.mixin;

import dev.pocketphone.PhoneConfig;
import dev.pocketphone.Phone;
import dev.pocketphone.render.PhoneRenderLayer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.world.entity.Avatar;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(AvatarRenderer.class)
public abstract class AvatarRendererMixin {
    /** Third person: while your phone is out, your left hand shows the phone instead of its item. */
    @Inject(method = "updateRenderState(Lnet/minecraft/entity/Avatar;Lnet/minecraft/client/render/entity/state/AvatarRenderState;F)V",
            at = @At("TAIL"), require = 0)
    private void pocketphone$phoneInHand(Avatar entity, AvatarRenderState state, float tickProgress, CallbackInfo ci) {
        if (entity != Minecraft.getInstance().player || !Phone.I.out || !PhoneConfig.on()) return;
        if (PhoneConfig.I != null && !PhoneConfig.I.thirdPerson.get()) return;
        state.leftHandItemState.clear();
        state.leftHandItemStack = ItemStack.EMPTY;
        state.setData(PhoneRenderLayer.HAS_PHONE, Boolean.TRUE);
    }
}
