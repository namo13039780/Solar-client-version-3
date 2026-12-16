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
    @Inject(method = "extractRenderState(Lnet/minecraft/world/entity/Avatar;Lnet/minecraft/client/renderer/entity/state/AvatarRenderState;F)V",
            at = @At("TAIL"), require = 0)
    private void pocketphone$phoneInHand(Avatar entity, AvatarRenderState state, float tickProgress, CallbackInfo ci) {
        if (entity != Minecraft.getInstance().player || !Phone.I.out || !PhoneConfig.on()) return;
        // the left-hand item is never drawn while the phone is out (it stays in the inventory)
        state.leftHandItemState.clear();
        state.leftHandItemStack = ItemStack.EMPTY;
        if (Minecraft.getInstance().options.getCameraType().isFirstPerson()) {
            // mods that draw your body in first person (Punchy...): just hide the left arm
            state.setData(PhoneRenderLayer.HIDE_LEFT_ARM, Boolean.TRUE);
            return;
        }
        if (PhoneConfig.I != null && !PhoneConfig.I.thirdPerson.get()) return;
        state.setData(PhoneRenderLayer.HAS_PHONE, Boolean.TRUE);
    }
}
