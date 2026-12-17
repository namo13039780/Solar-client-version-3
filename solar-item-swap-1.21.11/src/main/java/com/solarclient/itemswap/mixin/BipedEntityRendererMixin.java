package com.solarclient.itemswap.mixin;

import com.solarclient.itemswap.ItemSwap;
import net.minecraft.client.item.ItemModelManager;
import net.minecraft.client.render.entity.BipedEntityRenderer;
import net.minecraft.client.render.entity.state.BipedEntityRenderState;
import net.minecraft.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Worn armor + elytra wings: a leather chestplate swapped to an elytra draws real elytra wings. */
@Mixin(BipedEntityRenderer.class)
public abstract class BipedEntityRendererMixin {
    @Inject(method = "updateBipedRenderState", at = @At("TAIL"))
    private static void itemswap$swapArmor(LivingEntity entity, BipedEntityRenderState state, float tickProgress,
                                        ItemModelManager itemModelResolver, CallbackInfo ci) {
        state.equippedHeadStack = ItemSwap.forArmor(state.equippedHeadStack, entity);
        state.equippedChestStack = ItemSwap.forArmor(state.equippedChestStack, entity);
        state.equippedLegsStack = ItemSwap.forArmor(state.equippedLegsStack, entity);
        state.equippedFeetStack = ItemSwap.forArmor(state.equippedFeetStack, entity);
    }
}
