package com.solarclient.itemswap.mixin;

import com.llamalad7.mixinextras.injector.ModifyExpressionValue;
import com.llamalad7.mixinextras.sugar.Local;
import com.solarclient.itemswap.ItemSwap;
import net.minecraft.client.render.entity.BipedEntityRenderer;
import net.minecraft.entity.LivingEntity;
import net.minecraft.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/**
 * Worn armor (players, armor stands, mobs): swap BEFORE the game checks if the item can be drawn as armor,
 * so a leather chestplate swapped to an elytra draws real elytra wings.
 */
@Mixin(BipedEntityRenderer.class)
public abstract class BipedEntityRendererMixin {
    @ModifyExpressionValue(method = "getEquippedStack", at = @At(value = "INVOKE",
            target = "Lnet/minecraft/entity/LivingEntity;getEquippedStack(Lnet/minecraft/entity/EquipmentSlot;)Lnet/minecraft/item/ItemStack;"))
    private static ItemStack itemswap$armor(ItemStack original, @Local(argsOnly = true) LivingEntity entity) {
        return ItemSwap.forArmor(original, entity);
    }
}
