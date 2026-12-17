package com.solarclient.itemswap.mixin;

import com.solarclient.itemswap.ItemSwap;
import net.minecraft.client.item.ItemModelManager;
import net.minecraft.client.render.item.ItemRenderState;
import net.minecraft.util.HeldItemContext;
import net.minecraft.item.ItemDisplayContext;
import net.minecraft.item.ItemStack;
import net.minecraft.world.World;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/** Every item model (inventory, hotbar, hand, dropped, item frame, head slot) goes through update(). */
@Mixin(ItemModelManager.class)
public abstract class ItemModelManagerMixin {
    @ModifyVariable(method = "update", at = @At("HEAD"), argsOnly = true)
    private ItemStack itemswap$swapModel(ItemStack stack, ItemRenderState renderState, ItemStack stack2,
                                      ItemDisplayContext displayContext, World world,
                                      HeldItemContext heldItemContext, int seed) {
        return ItemSwap.forModel(stack, heldItemContext);
    }
}
