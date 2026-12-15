package dev.pocketphone.mixin;

import net.minecraft.client.render.Camera;
import net.minecraft.client.render.GameRenderer;
import net.minecraft.client.render.fog.FogRenderer;
import net.minecraft.client.util.math.MatrixStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;
import org.spongepowered.asm.mixin.gen.Invoker;

@Mixin(GameRenderer.class)
public interface GameRendererAccessor {
    @Invoker("getFov")
    float pocketphone$getFov(Camera camera, float tickProgress, boolean changingFov);

    @Invoker("bobView")
    void pocketphone$bobView(MatrixStack matrices, float tickProgress);

    @Invoker("tiltViewWhenHurt")
    void pocketphone$tiltViewWhenHurt(MatrixStack matrices, float tickProgress);

    @Accessor("fogRenderer")
    FogRenderer pocketphone$fogRenderer();
}
