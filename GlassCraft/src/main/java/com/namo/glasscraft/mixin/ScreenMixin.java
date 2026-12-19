package com.namo.glasscraft.mixin;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Prototype hook for screen-wide Liquid Glass treatment.
 * Minecraft 26.1 renamed Screen#renderBackground to Screen#extractBackground and
 * GuiGraphics to GuiGraphicsExtractor. This first milestone only
 * adds a restrained translucent wash behind vanilla screen content.
 */
@Mixin(Screen.class)
public abstract class ScreenMixin {
    @Inject(method = "extractBackground", at = @At("TAIL"))
    private void glasscraft$addGlassTint(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float delta, CallbackInfo ci) {
        // Subtle cool translucent tint. This is a backdrop prototype, not a full
        // replacement of every vanilla widget yet.
        int width = graphics.guiWidth();
        int height = graphics.guiHeight();
        graphics.fill(0, 0, width, height, 0x160D1B2A);
    }
}
