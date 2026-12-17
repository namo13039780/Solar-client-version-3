package com.solarclient.itemswap.mixin;

import com.solarclient.itemswap.ItemSwap;
import com.solarclient.itemswap.ServerWorth;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.TooltipFlag;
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
    @Inject(method = "getTooltipLines", at = @At("HEAD"), cancellable = true)
    private void itemswap$tooltip(Item.TooltipContext context, Player player, TooltipFlag tooltipFlag,
                                  CallbackInfoReturnable<List<Component>> cir) {
        ItemStack self = (ItemStack) (Object) this;
        ItemStack shown = ItemSwap.forName(self);
        if (shown != self) {
            List<Component> realLines = ItemSwap.nested(() -> self.getTooltipLines(context, player, tooltipFlag));
            List<Component> shownLines = ItemSwap.nested(() -> shown.getTooltipLines(context, player, tooltipFlag));
            cir.setReturnValue(ServerWorth.swapLines(self, realLines, shown, shownLines));
        }
    }
}
