package dev.pocketphone.media;

import com.mojang.blaze3d.buffers.GpuBufferSlice;
import com.mojang.blaze3d.systems.CommandEncoder;
import com.mojang.blaze3d.systems.ProjectionType;
import com.mojang.blaze3d.systems.RenderPass;
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.textures.FilterMode;
import com.mojang.blaze3d.textures.GpuTexture;
import com.mojang.blaze3d.textures.GpuTextureView;
import com.mojang.blaze3d.textures.TextureFormat;
import dev.pocketphone.PocketPhone;
import dev.pocketphone.Phone;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gl.Framebuffer;
import net.minecraft.client.gl.RenderPipelines;
import net.minecraft.client.gl.SimpleFramebuffer;
import net.minecraft.client.render.DiffuseLighting;
import net.minecraft.client.render.RawProjectionMatrix;
import net.minecraft.client.render.command.RenderDispatcher;
import net.minecraft.client.render.entity.EntityRenderManager;
import net.minecraft.client.render.entity.state.EntityRenderState;
import net.minecraft.client.render.entity.state.PlayerEntityRenderState;
import net.minecraft.client.render.state.CameraRenderState;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.client.util.ScreenshotRecorder;
import net.minecraft.client.util.math.MatrixStack;
import net.minecraft.entity.LivingEntity;
import net.minecraft.item.ItemStack;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.MathHelper;
import org.joml.Matrix4f;
import org.joml.Matrix4fStack;
import org.joml.Vector3f;

import java.util.OptionalInt;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The phone camera. Every frame it needs to, it copies what you see (the "back camera") and, for the
 * front camera, draws your player in front of it, all into an offscreen texture shown on the phone.
 * The same picture becomes photos and the video you send in a call.
 */
public final class PhoneCamera {
    public static final int W = 360, H = 780;            // same shape as the phone screen (180 x 390)
    public static final int PHOTO_W = 720, PHOTO_H = 1560;
    public static final int STREAM_W = 180, STREAM_H = 390;
    public static final Identifier CAM_ID = Identifier.of("pocketphone", "phone/camera");
    public static final Identifier REMOTE_ID = Identifier.of("pocketphone", "phone/remote_view");

    private static final ExecutorService ENCODER = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "PocketPhone-Video");
        t.setDaemon(true);
        return t;
    });

    private static SimpleFramebuffer cam, remote, photo, stream;
    private static GpuTexture view;
    private static GpuTextureView viewView;
    private static int viewW, viewH;
    private static GpuTex camTex, remoteTex;
    private static RawProjectionMatrix proj;
    private static boolean broken;

    public static boolean front = true;                  // selfie camera
    public static volatile boolean camReady, remoteReady;
    private static boolean photoRequested;
    private static java.util.function.Consumer<java.nio.file.Path> photoDone;
    private static long lastStream;
    private static volatile boolean streamBusy;

    public static void takePhoto(java.util.function.Consumer<java.nio.file.Path> done) {
        photoRequested = true;
        photoDone = done;
    }

    /** Called from the game renderer after the world is drawn and before the hand is drawn. */
    public static void beforeHand(float tickProgress, GpuBufferSlice noFog) {
        if (broken) return;
        MinecraftClient mc = MinecraftClient.getInstance();
        Phone ph = Phone.I;
        boolean wantCam = ph.wantsCamera() || photoRequested;
        LivingEntity remoteEntity = ph.remoteEntityForLocalVideo();
        if (!wantCam && remoteEntity == null) {
            camReady = false;
            remoteReady = false;
            return;
        }
        try {
            Framebuffer main = mc.getFramebuffer();
            if (main.getColorAttachment() == null) return;
            ensure(main);
            int mw = main.textureWidth, mh = main.textureHeight;
            CommandEncoder enc = RenderSystem.getDevice().createCommandEncoder();
            enc.copyTextureToTexture(main.getColorAttachment(), view, 0, 0, 0, (mw - viewW) / 2, (mh - viewH) / 2, viewW, viewH);

            if (wantCam) {
                draw(cam, front ? mc.player : null, tickProgress, noFog, false);
                camReady = true;
                if (photoRequested) {
                    photoRequested = false;
                    draw(photo, front ? mc.player : null, tickProgress, noFog, false);
                    java.util.function.Consumer<java.nio.file.Path> done = photoDone;
                    ScreenshotRecorder.takeScreenshot(photo, img -> Photos.save(img, done));
                }
                long now = System.currentTimeMillis();
                if (ph.wantsVideoStream() && !streamBusy && now - lastStream >= 120) {
                    lastStream = now;
                    blit(cam.getColorAttachmentView(), stream);
                    streamBusy = true;
                    ScreenshotRecorder.takeScreenshot(stream, PhoneCamera::encodeFrame);
                }
            } else {
                camReady = false;
            }
            if (remoteEntity != null) {
                draw(remote, remoteEntity, tickProgress, noFog, true);
                remoteReady = true;
            } else {
                remoteReady = false;
            }
        } catch (Throwable t) {
            broken = true;
            PocketPhone.LOGGER.error("Pocket phone camera disabled after an error", t);
        }
    }

    private static void encodeFrame(NativeImage img) {
        int w = img.getWidth(), h = img.getHeight();
        int[] px = new int[w * h];
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) px[y * w + x] = img.getColorArgb(x, y);
        img.close();
        ENCODER.submit(() -> {
            try {
                byte[] jpg = Jpeg.encode(px, w, h, 0.55f);
                Phone.I.queueVideoFrame(jpg);
            } catch (Throwable t) {
                PocketPhone.LOGGER.warn("Video frame encode failed", t);
            } finally {
                streamBusy = false;
            }
        });
    }

    private static void ensure(Framebuffer main) {
        MinecraftClient mc = MinecraftClient.getInstance();
        if (cam == null) {
            cam = new SimpleFramebuffer("Pocket phone camera", W, H, true);
            remote = new SimpleFramebuffer("Pocket phone remote", W, H, true);
            photo = new SimpleFramebuffer("Pocket phone photo", PHOTO_W, PHOTO_H, true);
            stream = new SimpleFramebuffer("Pocket phone stream", STREAM_W, STREAM_H, false);
            proj = new RawProjectionMatrix("pocket phone camera");
            camTex = new GpuTex();
            camTex.set(cam.getColorAttachment(), cam.getColorAttachmentView());
            mc.getTextureManager().registerTexture(CAM_ID, camTex);
            remoteTex = new GpuTex();
            remoteTex.set(remote.getColorAttachment(), remote.getColorAttachmentView());
            mc.getTextureManager().registerTexture(REMOTE_ID, remoteTex);
        }
        int mw = main.textureWidth, mh = main.textureHeight;
        int cw = Math.min(mw, Math.round(mh * W / (float) H));
        int ch = Math.min(mh, Math.round(cw * H / (float) W));
        if (view == null || cw != viewW || ch != viewH) {
            if (viewView != null) viewView.close();
            if (view != null) view.close();
            view = RenderSystem.getDevice().createTexture(() -> "Pocket phone view copy",
                    GpuTexture.USAGE_COPY_DST | GpuTexture.USAGE_COPY_SRC | GpuTexture.USAGE_TEXTURE_BINDING | GpuTexture.USAGE_RENDER_ATTACHMENT,
                    TextureFormat.RGBA8, cw, ch, 1, 1);
            viewView = RenderSystem.getDevice().createTextureView(view);
            viewW = cw;
            viewH = ch;
        }
    }

    private static void blit(GpuTextureView src, Framebuffer dst) {
        CommandEncoder enc = RenderSystem.getDevice().createCommandEncoder();
        try (RenderPass pass = enc.createRenderPass(() -> "Pocket phone blit", dst.getColorAttachmentView(), OptionalInt.empty())) {
            pass.setPipeline(RenderPipelines.TRACY_BLIT);
            RenderSystem.bindDefaultUniforms(pass);
            pass.bindTexture("InSampler", src, RenderSystem.getSamplerCache().get(FilterMode.LINEAR));
            pass.draw(0, 3);
        }
    }

    /** Background = what you see, then (front camera) the player drawn facing the lens. */
    private static void draw(SimpleFramebuffer fb, LivingEntity subject, float tick, GpuBufferSlice noFog, boolean remoteView) {
        blit(viewView, fb);
        if (subject == null) return;
        MinecraftClient mc = MinecraftClient.getInstance();
        EntityRenderManager erm = mc.getEntityRenderDispatcher();
        EntityRenderState st = erm.getAndUpdateRenderState(subject, tick);
        st.displayName = null;
        st.shadowPieces.clear();
        st.shadowRadius = 0;
        st.outlineColor = 0;
        if (st instanceof PlayerEntityRenderState ps && (subject == mc.player || remoteView)) {
            // the phone is the camera, so the left hand holds nothing visible
            ps.leftHandItemState.clear();
            ps.leftHandItem = ItemStack.EMPTY;
            ps.setData(dev.pocketphone.render.PhoneFeatureRenderer.HAS_PHONE, Boolean.FALSE);
        }
        RenderDispatcher rd = mc.gameRenderer.getEntityRenderDispatcher();
        rd.render();
        mc.getBufferBuilders().getEntityVertexConsumers().draw();

        CommandEncoder enc = RenderSystem.getDevice().createCommandEncoder();
        enc.clearDepthTexture(fb.getDepthAttachment(), 1.0);
        GpuTextureView oldColor = RenderSystem.outputColorTextureOverride;
        GpuTextureView oldDepth = RenderSystem.outputDepthTextureOverride;
        GpuBufferSlice oldFog = RenderSystem.getShaderFog();
        GpuBufferSlice oldLights = RenderSystem.getShaderLights();
        RenderSystem.backupProjectionMatrix();
        Matrix4fStack mv = RenderSystem.getModelViewStack();
        mv.pushMatrix();
        mv.identity();
        try {
            RenderSystem.outputColorTextureOverride = fb.getColorAttachmentView();
            RenderSystem.outputDepthTextureOverride = fb.getDepthAttachmentView();
            float aspect = fb.textureWidth / (float) fb.textureHeight;
            RenderSystem.setProjectionMatrix(proj.set(new Matrix4f().perspective((float) Math.toRadians(62), aspect, 0.05f, 64f)), ProjectionType.PERSPECTIVE);
            if (noFog != null) RenderSystem.setShaderFog(noFog);
            mc.gameRenderer.getDiffuseLighting().setShaderLights(DiffuseLighting.Type.ENTITY_IN_UI);

            float yaw = subject == mc.player ? subject.getYaw(tick) : MathHelper.lerpAngleDegrees(tick, subject.lastHeadYaw, subject.headYaw);
            double rad = Math.toRadians(yaw);
            float eye = subject.getStandingEyeHeight();
            // the lens is ~1 block in front of the face, a bit higher, looking back at it
            Vector3f dir = new Vector3f((float) -Math.sin(rad), 0f, (float) Math.cos(rad));
            Vector3f camPos = new Vector3f(dir).mul(1.75f).add(0f, eye + 0.25f, 0f);
            Vector3f target = new Vector3f(0f, eye - 0.35f, 0f);
            Matrix4f viewM = new Matrix4f().lookAt(camPos, target, new Vector3f(0, 1, 0));
            MatrixStack ms = new MatrixStack();
            ms.multiplyPositionMatrix(viewM);
            erm.render(st, new CameraRenderState(), 0, 0, 0, ms, rd.getQueue());
            rd.render();
            mc.getBufferBuilders().getEntityVertexConsumers().draw();
        } finally {
            RenderSystem.outputColorTextureOverride = oldColor;
            RenderSystem.outputDepthTextureOverride = oldDepth;
            RenderSystem.restoreProjectionMatrix();
            mv.popMatrix();
            if (oldFog != null) RenderSystem.setShaderFog(oldFog);
            if (oldLights != null) RenderSystem.setShaderLights(oldLights);
        }
    }

    private PhoneCamera() { }
}
