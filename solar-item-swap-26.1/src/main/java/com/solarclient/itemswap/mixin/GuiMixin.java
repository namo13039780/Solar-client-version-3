package com.solarclient.itemswap.mixin;

import com.solarclient.itemswap.ItemSwap;
import net.minecraft.client.gui.Gui;
import net.minecraft.network.chat.Component;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Rarity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/** The item name that pops up above the hotbar when you switch items. */
@Mixin(Gui.class)
public abstract class GuiMixin {
    @Redirect(method = "extractSelectedItemName",
            at = @At(value = "INVOKE", target = "Lnet/minecraft/world/item/ItemStack;getHoverName()Lnet/minecraft/network/chat/Component;"),
            require = 0)
    private Component itemswap$heldName(ItemStack stack) {
        return ItemSwap.forName(stack).getHoverName();
    }

    @Redirect(method = "extractSelectedItemName",
            at = @At(value = "INVOKE", target = "Lnet/minecraft/world/item/ItemStack;getRarity()Lnet/minecraft/world/item/Rarity;"),
            require = 0)
    private Rarity itemswap$heldRarity(ItemStack stack) {
        return ItemSwap.forName(stack).getRarity();
    }
}
