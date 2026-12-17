package com.solarclient.itemswap.mixin;

import com.solarclient.itemswap.ItemSwap;
import net.minecraft.client.gui.hud.InGameHud;
import net.minecraft.item.ItemStack;
import net.minecraft.text.Text;
import net.minecraft.util.Rarity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/** The item name that pops up above the hotbar when you switch items. */
@Mixin(InGameHud.class)
public abstract class InGameHudMixin {
    @Redirect(method = "renderHeldItemTooltip",
            at = @At(value = "INVOKE", target = "Lnet/minecraft/item/ItemStack;getName()Lnet/minecraft/text/Text;"),
            require = 0)
    private Text itemswap$heldName(ItemStack stack) {
        return ItemSwap.forName(stack).getName();
    }

    @Redirect(method = "renderHeldItemTooltip",
            at = @At(value = "INVOKE", target = "Lnet/minecraft/item/ItemStack;getRarity()Lnet/minecraft/util/Rarity;"),
            require = 0)
    private Rarity itemswap$heldRarity(ItemStack stack) {
        return ItemSwap.forName(stack).getRarity();
    }
}
