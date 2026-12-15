package dev.pocketphone.render;

import net.fabricmc.fabric.api.client.rendering.v1.RenderStateDataKey;
import net.minecraft.client.gl.RenderPipelines;
import net.minecraft.client.render.RenderLayer;
import net.minecraft.client.render.RenderSetup;
import net.minecraft.client.render.VertexConsumer;
import net.minecraft.client.render.command.OrderedRenderCommandQueue;
import net.minecraft.client.render.entity.feature.FeatureRenderer;
import net.minecraft.client.render.entity.feature.FeatureRendererContext;
import net.minecraft.client.render.entity.model.PlayerEntityModel;
import net.minecraft.client.render.entity.state.PlayerEntityRenderState;
import net.minecraft.client.util.math.MatrixStack;
import net.minecraft.util.Arm;
import net.minecraft.util.math.RotationAxis;

/** Third person (F5): a small phone in the player's left hand. */
public class PhoneFeatureRenderer extends FeatureRenderer<PlayerEntityRenderState, PlayerEntityModel> {
    public static final RenderStateDataKey<Boolean> HAS_PHONE = RenderStateDataKey.create(() -> "pocketphone:has_phone");
    private static final RenderLayer LAYER = RenderLayer.of("pocketphone_body",
            RenderSetup.builder(RenderPipelines.RENDERTYPE_TEXT_BG).useLightmap().build());

    public PhoneFeatureRenderer(FeatureRendererContext<PlayerEntityRenderState, PlayerEntityModel> context) {
        super(context);
    }

    @Override
    public void render(MatrixStack ms, OrderedRenderCommandQueue queue, int light, PlayerEntityRenderState state, float limbAngle, float limbDistance) {
        if (!Boolean.TRUE.equals(state.getData(HAS_PHONE))) return;
        ms.push();
        getContextModel().setArmAngle(state, Arm.LEFT, ms);
        ms.multiply(RotationAxis.POSITIVE_X.rotationDegrees(-90.0F));
        ms.multiply(RotationAxis.POSITIVE_Y.rotationDegrees(180.0F));
        ms.translate(-1 / 16.0F, 0.125F, -0.625F);
        // here +Z points back along the arm (towards the face) and +Y points up out of the fist
        float w = 0.055f, h = 0.11f, d = 0.008f;
        final int bodyLight = light;
        queue.submitCustom(ms, LAYER, (e, vc) -> {
            box(vc, e, -w, -h * 0.35f, -d, w, h * 1.65f, d, 0xFF1A1B20, 0xFF8D95A3, bodyLight);
            // glowing screen on the side facing the player
            quad(vc, e, -w + 0.006f, -h * 0.35f + 0.006f, w - 0.006f, h * 1.65f - 0.006f, d + 0.0015f, 0xFFE6789E, 0xF000F0);
            quad(vc, e, -w + 0.006f, h * 0.85f, w - 0.006f, h * 1.65f - 0.006f, d + 0.002f, 0xFF7A5CC8, 0xF000F0);
            // camera bump on the back
            quad(vc, e, -w + 0.01f, h * 1.25f, -w + 0.045f, h * 1.6f, -d - 0.0015f, 0xFF3A3D45, bodyLight);
        });
        ms.pop();
    }

    private static void quad(VertexConsumer vc, MatrixStack.Entry e, float x1, float y1, float x2, float y2, float z, int c, int l) {
        vc.vertex(e, x1, y1, z).color(c).light(l);
        vc.vertex(e, x1, y2, z).color(c).light(l);
        vc.vertex(e, x2, y2, z).color(c).light(l);
        vc.vertex(e, x2, y1, z).color(c).light(l);
        vc.vertex(e, x2, y1, z).color(c).light(l);
        vc.vertex(e, x2, y2, z).color(c).light(l);
        vc.vertex(e, x1, y2, z).color(c).light(l);
        vc.vertex(e, x1, y1, z).color(c).light(l);
    }

    private static void box(VertexConsumer vc, MatrixStack.Entry e, float x1, float y1, float z1, float x2, float y2, float z2, int face, int side, int l) {
        quad(vc, e, x1, y1, x2, y2, z1, face, l);
        quad(vc, e, x1, y1, x2, y2, z2, 0xFF2B2E36, l);
        float[][] sides = {{x1, y1, x1, y2}, {x2, y1, x2, y2}, {x1, y1, x2, y1}, {x1, y2, x2, y2}};
        for (float[] s : sides) {
            vc.vertex(e, s[0], s[1], z1).color(side).light(l);
            vc.vertex(e, s[2], s[3], z1).color(side).light(l);
            vc.vertex(e, s[2], s[3], z2).color(side).light(l);
            vc.vertex(e, s[0], s[1], z2).color(side).light(l);
            vc.vertex(e, s[0], s[1], z2).color(side).light(l);
            vc.vertex(e, s[2], s[3], z2).color(side).light(l);
            vc.vertex(e, s[2], s[3], z1).color(side).light(l);
            vc.vertex(e, s[0], s[1], z1).color(side).light(l);
        }
    }
}
