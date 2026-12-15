package dev.pocketphone.media;

import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.textures.AddressMode;
import com.mojang.blaze3d.textures.FilterMode;
import com.mojang.blaze3d.textures.GpuTexture;
import com.mojang.blaze3d.textures.GpuTextureView;
import net.minecraft.client.renderer.texture.AbstractTexture;

/** Lets a GPU texture we own elsewhere (an offscreen framebuffer) be drawn by Identifier. */
public final class GpuTex extends AbstractTexture {
    public GpuTex() {
        this.sampler = RenderSystem.getSamplerCache().getSampler(AddressMode.CLAMP_TO_EDGE, AddressMode.CLAMP_TO_EDGE, FilterMode.LINEAR, FilterMode.LINEAR, false);
    }

    public void set(GpuTexture tex, GpuTextureView view) {
        this.texture = tex;
        this.textureView = view;
    }

    public boolean ready() {
        return texture != null && textureView != null && !texture.isClosed();
    }

    /** The real owner closes the texture; never free it from here. */
    @Override
    public void close() {
        this.texture = null;
        this.textureView = null;
    }
}
