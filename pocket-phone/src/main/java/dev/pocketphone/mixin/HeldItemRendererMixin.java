package dev.pocketphone.mixin;

import dev.pocketphone.Phone;
import dev.pocketphone.render.PhoneRenderer;
import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.client.network.ClientPlayerEntity;
import net.minecraft.client.render.command.OrderedRenderCommandQueue;
import net.minecraft.client.render.item.HeldItemRenderer;
import net.minecraft.client.util.math.MatrixStack;
import net.minecraft.item.ItemStack;
import net.minecraft.util.Arm;
import net.minecraft.util.Hand;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(HeldItemRenderer.class)
public abstract class HeldItemRendererMixin {
    /** While the phone is out, whatever is in the left hand is not drawn (it stays in your inventory). */
    @Inject(method = "renderFirstPersonItem", at = @At("HEAD"), cancellable = true)
    private void pocketphone$hideLeftHand(AbstractClientPlayerEntity player, float tickProgress, float pitch, Hand hand, float swingProgress,
                                    ItemStack item, float equipProgress, MatrixStack matrices, OrderedRenderCommandQueue queue, int light,
                                    CallbackInfo ci) {
        if (!Phone.I.visible()) return;
        Arm arm = hand == Hand.MAIN_HAND ? player.getMainArm() : player.getMainArm().getOpposite();
        if (arm == Arm.LEFT) ci.cancel();
    }

    /** Draws the phone in the left hand, together with the other hand items. */
    @Inject(method = "renderItem(FLnet/minecraft/client/util/math/MatrixStack;Lnet/minecraft/client/render/command/OrderedRenderCommandQueue;Lnet/minecraft/client/network/ClientPlayerEntity;I)V",
            at = @At(value = "INVOKE", target = "Lnet/minecraft/client/render/GameRenderer;getEntityRenderDispatcher()Lnet/minecraft/client/render/command/RenderDispatcher;"))
    private void pocketphone$drawPhone(float tickProgress, MatrixStack matrices, OrderedRenderCommandQueue queue, ClientPlayerEntity player, int light, CallbackInfo ci) {
        PhoneRenderer.render(matrices, queue, light, tickProgress);
    }
}
