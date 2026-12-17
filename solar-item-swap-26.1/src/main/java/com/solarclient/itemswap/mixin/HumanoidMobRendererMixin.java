package com.solarclient.itemswap.mixin;

import com.solarclient.itemswap.ItemSwap;
import net.minecraft.client.renderer.entity.HumanoidMobRenderer;
import net.minecraft.client.renderer.entity.state.HumanoidRenderState;
import net.minecraft.client.renderer.item.ItemModelResolver;
import net.minecraft.world.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Worn armor + elytra wings: a leather chestplate swapped to an elytra draws real elytra wings. */
@Mixin(HumanoidMobRenderer.class)
public abstract class HumanoidMobRendererMixin {
    @Inject(method = "extractHumanoidRenderState", at = @At("TAIL"))
    private static void itemswap$armor(LivingEntity entity, HumanoidRenderState state, float partialTicks,
                                       ItemModelResolver itemModelResolver, CallbackInfo ci) {
        state.headEquipment = ItemSwap.forArmor(state.headEquipment, entity);
        state.chestEquipment = ItemSwap.forArmor(state.chestEquipment, entity);
        state.legsEquipment = ItemSwap.forArmor(state.legsEquipment, entity);
        state.feetEquipment = ItemSwap.forArmor(state.feetEquipment, entity);
    }
}
