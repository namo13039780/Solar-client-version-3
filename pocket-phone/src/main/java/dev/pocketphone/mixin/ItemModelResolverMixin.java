package dev.pocketphone.mixin;

import dev.pocketphone.Phone;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.item.ItemModelResolver;
import net.minecraft.client.renderer.item.ItemStackRenderState;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.item.ItemDisplayContext;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Whatever draws your left-hand item in first person (vanilla, Punchy, first-person-body mods) builds it here:
 * while the phone is out it is left empty, so a shield / totem in the off hand is not drawn (it stays in the slot).
 */
@Mixin(value = ItemModelResolver.class, priority = 500)
public abstract class ItemModelResolverMixin {
    @Inject(method = "updateForLiving", at = @At("TAIL"), require = 0)
    private void pocketphone$noLeftHandItem(ItemStackRenderState output, ItemStack item, ItemDisplayContext context, LivingEntity entity, CallbackInfo ci) {
        Minecraft mc = Minecraft.getInstance();
        if (entity != mc.player || !Phone.I.visible() || !mc.options.getCameraType().isFirstPerson()) return;
        if (context == ItemDisplayContext.FIRST_PERSON_LEFT_HAND || context == ItemDisplayContext.THIRD_PERSON_LEFT_HAND) output.clear();
    }
}
