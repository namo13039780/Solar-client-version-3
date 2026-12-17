package com.solarclient.itemswap.mixin;

import com.solarclient.itemswap.ItemSwap;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.tooltip.TooltipType;
import net.minecraft.text.Text;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

import java.util.List;

/**
 * Tooltip of a swapped item = tooltip of the item it looks like. Other tooltip mods (and our DonutSMP price tag)
 * get the swapped stack too, so the price follows the look.
 */
@Mixin(ItemStack.class)
public abstract class ItemStackMixin {
    @Inject(method = "getTooltip", at = @At("HEAD"), cancellable = true)
    private void itemswap$swapTooltip(Item.TooltipContext context, PlayerEntity player, TooltipType type,
                                   CallbackInfoReturnable<List<Text>> cir) {
        ItemStack self = (ItemStack) (Object) this;
        ItemStack shown = ItemSwap.forName(self);
        if (shown != self) {
            List<Text> realLines = ItemSwap.nested(() -> self.getTooltip(context, player, type));
            List<Text> shownLines = ItemSwap.fake(() -> shown.getTooltip(context, player, type));
            cir.setReturnValue(com.solarclient.itemswap.ServerWorth.swapLines(self, realLines, shown, shownLines));
        }
    }
}
