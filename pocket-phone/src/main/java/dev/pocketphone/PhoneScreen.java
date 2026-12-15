package dev.pocketphone;

import dev.pocketphone.render.PhoneRenderer;
import dev.pocketphone.ui.PhoneUi;
import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.input.CharInput;
import net.minecraft.client.input.KeyInput;
import net.minecraft.text.Text;
import org.lwjgl.glfw.GLFW;

/**
 * "Mouse mode" for the phone: the game keeps running, the cursor is free and clicks / typing go to the
 * phone in your hand. Opened with Left Alt (or automatically by J).
 */
public class PhoneScreen extends Screen {
    public PhoneScreen() {
        super(Text.literal("Phone"));
    }

    @Override
    public boolean shouldPause() {
        return false;
    }

    @Override
    public void renderBackground(DrawContext context, int mouseX, int mouseY, float deltaTicks) {
        // no dark overlay / blur: you look at your phone in the world
    }

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        Phone p = Phone.I;
        float[] uv = PhoneRenderer.toUi(mouseX, mouseY, width, height);
        p.ui.mouse(uv);
        String hint = p.typing ? "Typing: Enter send · Esc stop" : "Esc / " + Phone.keyFocus.getBoundKeyLocalizedText().getString()
                + ": walk with phone   " + Phone.keyPhone.getBoundKeyLocalizedText().getString() + ": put away   Right click: back";
        int w = textRenderer.getWidth(hint);
        ctx.fill(width / 2 - w / 2 - 6, height - 18, width / 2 + w / 2 + 6, height - 5, 0x88000000);
        ctx.drawTextWithShadow(textRenderer, hint, width / 2 - w / 2, height - 15, 0xFFE8F1FF);
    }

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        Phone p = Phone.I;
        if (click.button() == GLFW.GLFW_MOUSE_BUTTON_RIGHT) {
            p.back();
            Phone.click();
            return true;
        }
        if (click.button() != GLFW.GLFW_MOUSE_BUTTON_LEFT) return true;
        float[] uv = PhoneRenderer.toUi(click.x(), click.y(), width, height);
        if (uv != null && uv[0] >= -6 && uv[0] <= PhoneUi.W + 6 && uv[1] >= -6 && uv[1] <= PhoneUi.H + 6) {
            if (p.typing && !(p.app == Phone.App.CHAT && uv[1] > PhoneUi.H - 40)) p.typing = false;
            p.ui.click(uv[0], uv[1]);
        } else {
            p.typing = false;
        }
        return true;
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontalAmount, double verticalAmount) {
        PhoneUi.scroll(Phone.I, verticalAmount);
        return true;
    }

    @Override
    public boolean keyPressed(KeyInput input) {
        Phone p = Phone.I;
        int key = input.key();
        if (p.typing) {
            if (input.isEscape()) {
                p.typing = false;
                return true;
            }
            if (input.isEnter()) {
                PhoneUi.sendDraft(p);
                return true;
            }
            if (key == GLFW.GLFW_KEY_BACKSPACE) {
                if (!p.draft.isEmpty()) {
                    int cut = p.draft.offsetByCodePoints(p.draft.length(), -1);
                    p.draft = input.hasCtrlOrCmd() ? "" : p.draft.substring(0, cut);
                }
                return true;
            }
            if (input.isPaste()) {
                String clip = client.keyboard.getClipboard();
                if (clip != null) add(clip.replace('\n', ' '));
                return true;
            }
            return true;
        }
        if (Phone.keyPhone.matchesKey(input)) {
            p.putAway();
            return true;
        }
        if (input.isEscape() || Phone.keyFocus.matchesKey(input)) {
            p.unfocus();
            return true;
        }
        if (key == GLFW.GLFW_KEY_BACKSPACE) {
            p.back();
            return true;
        }
        if (p.app == Phone.App.CHAT && (input.isEnter() || key == GLFW.GLFW_KEY_T)) {
            p.typing = true;
            return true;
        }
        return true;
    }

    @Override
    public boolean charTyped(CharInput input) {
        Phone p = Phone.I;
        if (p.typing && input.isValidChar()) {
            add(input.asString());
            return true;
        }
        return false;
    }

    private void add(String s) {
        Phone p = Phone.I;
        StringBuilder b = new StringBuilder(p.draft);
        s.codePoints().filter(cp -> cp >= 32 && cp != 167 && cp != 127).forEach(b::appendCodePoint);
        p.draft = b.length() > 256 ? b.substring(0, 256) : b.toString();
    }

    @Override
    public void removed() {
        Phone.I.typing = false;
        Phone.I.ui.mouse(null);
    }
}
