package dev.pocketphone.render;

import net.fabricmc.fabric.api.client.rendering.v1.RenderStateDataKey;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.rendertype.RenderSetup;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.world.entity.HumanoidArm;
import com.mojang.math.Axis;

/** Third person (F5): a small phone in the player's left hand. */
public class PhoneRenderLayer extends RenderLayer<AvatarRenderState, PlayerModel> {
    public static final RenderStateDataKey<Boolean> HIDE_LEFT_ARM = RenderStateDataKey.create(() -> "pocketphone:hide_left_arm");
    public static final RenderStateDataKey<Boolean> HAS_PHONE = RenderStateDataKey.create(() -> "pocketphone:has_phone");
    private static final RenderType LAYER = RenderType.create("pocketphone_body",
            RenderSetup.builder(RenderPipelines.TEXT_BACKGROUND).useLightmap().createRenderSetup());

    public PhoneRenderLayer(RenderLayerParent<AvatarRenderState, PlayerModel> context) {
        super(context);
    }

    @Override
    public void submit(PoseStack ms, SubmitNodeCollector queue, int light, AvatarRenderState state, float limbAngle, float limbDistance) {
        if (!Boolean.TRUE.equals(state.getData(HAS_PHONE))) return;
        ms.pushPose();
        getParentModel().translateToHand(state, HumanoidArm.LEFT, ms);
        ms.mulPose(Axis.XP.rotationDegrees(-90.0F));
        ms.mulPose(Axis.YP.rotationDegrees(180.0F));
        ms.translate(-1 / 16.0F, 0.125F, -0.625F);
        // here +Z points back along the arm (towards the face) and +Y points up out of the fist
        float w = 0.055f, h = 0.11f, d = 0.008f;
        final int bodyLight = light;
        queue.submitCustomGeometry(ms, LAYER, (e, vc) -> {
            box(vc, e, -w, -h * 0.35f, -d, w, h * 1.65f, d, 0xFF1A1B20, 0xFF8D95A3, bodyLight);
            // glowing screen on the side facing the player
            quad(vc, e, -w + 0.006f, -h * 0.35f + 0.006f, w - 0.006f, h * 1.65f - 0.006f, d + 0.0015f, 0xFFE6789E, 0xF000F0);
            quad(vc, e, -w + 0.006f, h * 0.85f, w - 0.006f, h * 1.65f - 0.006f, d + 0.002f, 0xFF7A5CC8, 0xF000F0);
            // camera bump on the back
            quad(vc, e, -w + 0.01f, h * 1.25f, -w + 0.045f, h * 1.6f, -d - 0.0015f, 0xFF3A3D45, bodyLight);
        });
        ms.popPose();
    }

    private static void quad(VertexConsumer vc, PoseStack.Pose e, float x1, float y1, float x2, float y2, float z, int c, int l) {
        vc.addVertex(e, x1, y1, z).setColor(c).setLight(l);
        vc.addVertex(e, x1, y2, z).setColor(c).setLight(l);
        vc.addVertex(e, x2, y2, z).setColor(c).setLight(l);
        vc.addVertex(e, x2, y1, z).setColor(c).setLight(l);
        vc.addVertex(e, x2, y1, z).setColor(c).setLight(l);
        vc.addVertex(e, x2, y2, z).setColor(c).setLight(l);
        vc.addVertex(e, x1, y2, z).setColor(c).setLight(l);
        vc.addVertex(e, x1, y1, z).setColor(c).setLight(l);
    }

    private static void box(VertexConsumer vc, PoseStack.Pose e, float x1, float y1, float z1, float x2, float y2, float z2, int face, int side, int l) {
        quad(vc, e, x1, y1, x2, y2, z1, face, l);
        quad(vc, e, x1, y1, x2, y2, z2, 0xFF2B2E36, l);
        float[][] sides = {{x1, y1, x1, y2}, {x2, y1, x2, y2}, {x1, y1, x2, y1}, {x1, y2, x2, y2}};
        for (float[] s : sides) {
            vc.addVertex(e, s[0], s[1], z1).setColor(side).setLight(l);
            vc.addVertex(e, s[2], s[3], z1).setColor(side).setLight(l);
            vc.addVertex(e, s[2], s[3], z2).setColor(side).setLight(l);
            vc.addVertex(e, s[0], s[1], z2).setColor(side).setLight(l);
            vc.addVertex(e, s[0], s[1], z2).setColor(side).setLight(l);
            vc.addVertex(e, s[2], s[3], z2).setColor(side).setLight(l);
            vc.addVertex(e, s[2], s[3], z1).setColor(side).setLight(l);
            vc.addVertex(e, s[0], s[1], z1).setColor(side).setLight(l);
        }
    }
}
