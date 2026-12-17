package com.solarclient.itemswap.mixin;

import com.llamalad7.mixinextras.injector.ModifyExpressionValue;
import com.llamalad7.mixinextras.sugar.Local;
import com.solarclient.itemswap.ItemSwap;
import net.minecraft.client.renderer.entity.HumanoidMobRenderer;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/**
 * Worn armor (players, armor stands, mobs): swap BEFORE the game checks if the item can be drawn as armor,
 * so a leather chestplate swapped to an elytra draws real elytra wings.
 */
@Mixin(HumanoidMobRenderer.class)
public abstract class HumanoidMobRendererMixin {
    @ModifyExpressionValue(method = "getEquipmentIfRenderable", at = @At(value = "INVOKE",
            target = "Lnet/minecraft/world/entity/LivingEntity;getItemBySlot(Lnet/minecraft/world/entity/EquipmentSlot;)Lnet/minecraft/world/item/ItemStack;"))
    private static ItemStack itemswap$armor(ItemStack original, @Local(argsOnly = true) LivingEntity entity) {
        return ItemSwap.forArmor(original, entity);
    }
}
