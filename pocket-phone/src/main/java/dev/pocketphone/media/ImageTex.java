package dev.pocketphone.media;

import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.textures.AddressMode;
import com.mojang.blaze3d.textures.FilterMode;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.client.texture.NativeImageBackedTexture;
import net.minecraft.util.Identifier;

/** A CPU image shown on the phone (incoming video frame, photo, thumbnail). Render thread only. */
public final class ImageTex {
    private static int counter;

    private static final class Tex extends NativeImageBackedTexture {
        Tex(String name, NativeImage img) {
            super(() -> name, img);
            this.sampler = RenderSystem.getSamplerCache().get(AddressMode.CLAMP_TO_EDGE, AddressMode.CLAMP_TO_EDGE, FilterMode.LINEAR, FilterMode.LINEAR, false);
        }
    }

    public final Identifier id;
    private Tex tex;
    public int w, h;
    public long updated;

    public ImageTex(String name) {
        this.id = Identifier.of("pocketphone", "phone/" + name + "_" + (counter++));
    }

    public boolean ready() {
        return tex != null;
    }

    public void set(int width, int height, int[] argb) {
        if (width <= 0 || height <= 0 || argb.length < width * height) return;
        if (tex == null || width != w || height != h) {
            close();
            tex = new Tex(id.toString(), new NativeImage(width, height, false));
            MinecraftClient.getInstance().getTextureManager().registerTexture(id, tex);
            w = width;
            h = height;
        }
        NativeImage img = tex.getImage();
        if (img == null) return;
        for (int y = 0; y < height; y++) {
            int row = y * width;
            for (int x = 0; x < width; x++) img.setColorArgb(x, y, argb[row + x] | 0xFF000000);
        }
        tex.upload();
        updated = System.currentTimeMillis();
    }

    public void close() {
        if (tex != null) {
            MinecraftClient.getInstance().getTextureManager().destroyTexture(id);
            tex = null;
        }
        w = h = 0;
    }
}
