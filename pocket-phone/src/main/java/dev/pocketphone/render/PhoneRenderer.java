package dev.pocketphone.render;

import dev.pocketphone.PhoneConfig;
import dev.pocketphone.Phone;
import dev.pocketphone.ui.PhoneUi;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.SubmitNodeCollector;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.math.Axis;
import org.joml.Matrix4f;
import org.joml.Quaternionf;
import org.joml.Vector4f;

import java.util.ArrayList;
import java.util.List;

/** Draws the phone as a real 3D object held in the left hand, and maps the mouse onto its screen. */
public final class PhoneRenderer {
    public static final float W = PhoneUi.W, H = PhoneUi.H;   // screen size in phone pixels
    private static final float BEZEL = 7f, BODY_R = 24f, DEPTH = 11f;
    private static final int FULL_BRIGHT = 0xF000F0;

    private static final Matrix4f lastUiToView = new Matrix4f();
    private static float lastFov = 70f;
    private static long lastFrameNanos;

    /** First-person: called while the hands are drawn (matrices already include bobbing / sway). */
    /** True while we draw our own left arm, so the arm blockers let it through. */
    public static boolean drawingOwnArm;
    // where the left hand grips the phone, in the phone's frame (blocks, +z towards you)
    public static float armX = Float.parseFloat(System.getProperty("pocketphone.armx", "-0.14"));
    public static float armY = Float.parseFloat(System.getProperty("pocketphone.army", "-0.26"));
    public static float armZ = Float.parseFloat(System.getProperty("pocketphone.armz", "0.02"));
    public static float armYaw = Float.parseFloat(System.getProperty("pocketphone.armyaw", "-40"));

    public static void render(PoseStack ms, SubmitNodeCollector queue, int light, float tick) {
        render(ms, queue, light, tick, false);
    }

    public static void render(PoseStack ms, SubmitNodeCollector queue, int light, float tick, boolean withArm) {
        Minecraft mc = Minecraft.getInstance();
        Phone ph = Phone.I;
        if (!ph.visible() || mc.player == null) return;
        float raise = ph.raise(tick);
        float focus = 0f;   // the phone stays in the hand, also in mouse mode
        float size = switch (PhoneConfig.I != null ? PhoneConfig.I.size.get() : "Normal") {
            case "Small" -> 0.84f;
            case "Big" -> 1.16f;
            default -> 1f;
        };
        float u = 0.00192f * size;                 // blocks per phone pixel

        ms.pushPose();
        // held low in the left hand -> lifted in front of you when using the mouse
        float hx = lerp(-0.54f, -0.21f, focus), hy = lerp(-0.15f, 0.0f, focus), hz = lerp(-0.80f, -0.70f, focus);
        float ry = lerp(15f, 6f, focus), rx = lerp(-5f, 0f, focus), rz = lerp(-3.5f, 0f, focus);
        // pocket -> hand animation
        float down = 1f - raise;
        hy -= down * 0.85f;
        hx -= down * 0.15f;
        rx -= down * 45f;
        if (ph.shake > 0 && ph.out) rz += (float) Math.sin(ph.shake * 2.7) * 2.2f;
        ms.translate(hx, hy, hz);
        ms.mulPose(Axis.YP.rotationDegrees(ry));
        ms.mulPose(Axis.XP.rotationDegrees(rx));
        ms.mulPose(Axis.ZP.rotationDegrees(rz));
        if (withArm && !mc.player.isInvisible()) drawArm(ms, queue, light);
        // phone pixel space: origin = screen top-left, y down, z towards you
        ms.translate(-W / 2f * u, H / 2f * u, 0f);
        ms.scale(u, -u, u);

        // remember the transform so the mouse can be mapped onto the screen next frame
        Matrix4f camRot = new Matrix4f().rotation(mc.gameRenderer.getMainCamera().rotation().conjugate(new Quaternionf()));
        lastUiToView.set(camRot).mul(ms.last().pose());
        lastFov = handFov(tick);
        lastFrameNanos = System.nanoTime();

        Gfx body = new Gfx(queue, ms, light);
        drawBody(body);
        body.flush();

        Gfx g = new Gfx(queue, ms, FULL_BRIGHT);
        g.setZ(0.05f);
        PhoneUi.draw(g, ph, tick);
        g.flush();
        ms.popPose();
    }

    /** The player's own left arm reaching up to hold the phone (vanilla first-person arm model). */
    private static void drawArm(PoseStack ms, SubmitNodeCollector queue, int light) {
        Minecraft mc = Minecraft.getInstance();
        ms.pushPose();
        drawingOwnArm = true;
        try {
            ms.translate(armX, armY, armZ);
            ms.mulPose(Axis.YP.rotationDegrees(armYaw));
            ms.translate(1.0F, 3.6F, 3.5F);
            ms.mulPose(Axis.ZP.rotationDegrees(-120.0F));
            ms.mulPose(Axis.XP.rotationDegrees(200.0F));
            ms.mulPose(Axis.YP.rotationDegrees(135.0F));
            ms.translate(-5.6F, 0.0F, 0.0F);
            var renderer = mc.getEntityRenderDispatcher().getPlayerRenderer(mc.player);
            renderer.renderLeftHand(ms, queue, light, mc.player.getSkin().body().texturePath(),
                    mc.player.isModelPartShown(net.minecraft.world.entity.player.PlayerModelPart.LEFT_SLEEVE));
        } finally {
            drawingOwnArm = false;
            ms.popPose();
        }
    }

    private static float handFov(float tick) {
        try {
            return Minecraft.getInstance().gameRenderer.getGameRenderState().levelRenderState.cameraRenderState.hudFov;
        } catch (Throwable t) {
            return 70f;
        }
    }

    private static float lerp(float a, float b, float t) {
        return a + (b - a) * t;
    }

    private static void drawBody(Gfx g) {
        float x1 = -BEZEL, y1 = -BEZEL, x2 = W + BEZEL, y2 = H + BEZEL;
        List<float[]> pts = outline(x1, y1, x2, y2, BODY_R);
        int n = pts.size();
        // back
        g.setZ(-DEPTH);
        g.rrect(x1, y1, x2, y2, BODY_R, 0xFF2B2E36);
        // metal sides, lit from the top-right
        for (int i = 0; i < n; i++) {
            float[] a = pts.get(i), b = pts.get((i + 1) % n);
            float nx = b[1] - a[1], ny = -(b[0] - a[0]);
            float len = (float) Math.sqrt(nx * nx + ny * ny);
            if (len < 1e-4f) continue;
            nx /= len;
            ny /= len;
            float lit = 0.62f + 0.38f * Math.max(0f, nx * 0.6f - ny * 0.8f);
            int c = shade(0xFF8D95A3, lit);
            g.quadZ(new float[]{a[0], a[1], b[0], b[1], b[0], b[1], a[0], a[1], 0f, 0f, -DEPTH, -DEPTH}, c);
        }
        // side buttons (left: volume, right: power)
        g.setZ(-DEPTH * 0.5f);
        g.rect(x1 - 1.2f, 70, x1 + 0.5f, 92, 0xFF6D7480);
        g.rect(x1 - 1.2f, 98, x1 + 0.5f, 120, 0xFF6D7480);
        g.rect(x2 - 0.5f, 88, x2 + 1.2f, 122, 0xFF6D7480);
        // front glass with black bezel
        g.setZ(0f);
        g.rrect(x1, y1, x2, y2, BODY_R, 0xFF0B0B0E);
        g.rrect(x1 + 1.2f, y1 + 1.2f, x2 - 1.2f, y2 - 1.2f, BODY_R - 1.2f, 0xFF16161B);
    }

    private static int shade(int c, float f) {
        int r = Math.min(255, (int) (((c >> 16) & 0xFF) * f));
        int gg = Math.min(255, (int) (((c >> 8) & 0xFF) * f));
        int b = Math.min(255, (int) ((c & 0xFF) * f));
        return 0xFF000000 | r << 16 | gg << 8 | b;
    }

    private static List<float[]> outline(float x1, float y1, float x2, float y2, float r) {
        List<float[]> pts = new ArrayList<>();
        arc(pts, x1 + r, y1 + r, r, 180, 270);
        arc(pts, x2 - r, y1 + r, r, 270, 360);
        arc(pts, x2 - r, y2 - r, r, 0, 90);
        arc(pts, x1 + r, y2 - r, r, 90, 180);
        return pts;
    }

    private static void arc(List<float[]> pts, float cx, float cy, float r, float a0, float a1) {
        int seg = 6;
        for (int i = 0; i <= seg; i++) {
            double a = Math.toRadians(a0 + (a1 - a0) * i / seg);
            pts.add(new float[]{cx + (float) Math.cos(a) * r, cy + (float) Math.sin(a) * r});
        }
    }

    /**
     * Maps a mouse position (GUI pixels) to phone-screen pixels by casting a ray through the last drawn
     * phone. Returns null when the phone was not drawn recently.
     */
    public static float[] toUi(double mouseX, double mouseY, int screenW, int screenH) {
        if (System.nanoTime() - lastFrameNanos > 500_000_000L || screenW <= 0 || screenH <= 0) return null;
        Minecraft mc = Minecraft.getInstance();
        float aspect = mc.getWindow().getWidth() / (float) Math.max(1, mc.getWindow().getHeight());
        float ndcX = (float) (2.0 * mouseX / screenW - 1.0);
        float ndcY = (float) (1.0 - 2.0 * mouseY / screenH);
        float t = (float) Math.tan(Math.toRadians(lastFov) / 2.0);
        Matrix4f inv = new Matrix4f(lastUiToView).invert();
        Vector4f o = inv.transform(new Vector4f(0, 0, 0, 1));
        Vector4f d = inv.transform(new Vector4f(ndcX * t * aspect, ndcY * t, -1f, 0f));
        if (Math.abs(d.z) < 1e-6f) return null;
        float k = -o.z / d.z;
        if (k <= 0) return null;
        return new float[]{o.x + d.x * k, o.y + d.y * k};
    }

    private PhoneRenderer() { }
}
