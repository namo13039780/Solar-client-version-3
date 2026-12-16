package dev.pocketphone;

import dev.pocketphone.render.PhoneRenderer;
import dev.pocketphone.ui.PhoneUi;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;

/**
 * "Mouse mode" for the phone: the game keeps running, the cursor is free and clicks / typing go to the
 * phone in your hand. Opened with Left Alt (or automatically by J).
 */
public class PhoneScreen extends Screen {
    public PhoneScreen() {
        super(Component.literal("Phone"));
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    @Override
    public void extractBackground(GuiGraphicsExtractor context, int mouseX, int mouseY, float deltaTicks) {
        // no dark overlay / blur: you look at your phone in the world
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor ctx, int mouseX, int mouseY, float delta) {
        Phone p = Phone.I;
        float[] uv = PhoneRenderer.toUi(mouseX, mouseY, width, height);
        p.ui.mouse(uv);
        String hint = p.typing ? "Typing: Enter send · Esc stop" : "Esc / " + Phone.keyFocus.getTranslatedKeyMessage().getString()
                + ": walk with phone   " + Phone.keyPhone.getTranslatedKeyMessage().getString() + ": put away   Right click: back";
        int w = font.width(hint);
        ctx.fill(width / 2 - w / 2 - 6, height - 18, width / 2 + w / 2 + 6, height - 5, 0x88000000);
        ctx.text(font, hint, width / 2 - w / 2, height - 15, 0xFFE8F1FF);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent click, boolean doubled) {
        Phone p = Phone.I;
        if (click.button() == GLFW.GLFW_MOUSE_BUTTON_RIGHT) {
            p.back();
            Phone.click();
            return true;
        }
        if (click.button() != GLFW.GLFW_MOUSE_BUTTON_LEFT) return true;
        float[] uv = PhoneRenderer.toUi(click.x(), click.y(), width, height);
        if (uv != null && uv[0] >= -6 && uv[0] <= PhoneUi.W + 6 && uv[1] >= -6 && uv[1] <= PhoneUi.H + 6) {
            if (p.typing && p.app == Phone.App.CHAT && uv[1] <= PhoneUi.H - 40) p.typing = false;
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
    public boolean keyPressed(KeyEvent input) {
        Phone p = Phone.I;
        int key = input.key();
        if (p.typing) {
            if (input.isEscape()) {
                p.typing = false;
                return true;
            }
            if (input.isConfirmation()) {
                PhoneUi.submitTyping(p);
                return true;
            }
            if (key == GLFW.GLFW_KEY_BACKSPACE) {
                if (!p.draft.isEmpty()) {
                    int cut = p.draft.offsetByCodePoints(p.draft.length(), -1);
                    p.draft = input.hasControlDown() ? "" : p.draft.substring(0, cut);
                }
                return true;
            }
            if (input.isPaste()) {
                String clip = minecraft.keyboardHandler.getClipboard();
                if (clip != null) add(clip.replace('\n', ' '));
                return true;
            }
            return true;
        }
        if (Phone.keyPhone.matches(input)) {
            p.putAway();
            return true;
        }
        if (input.isEscape() || Phone.keyFocus.matches(input)) {
            p.unfocus();
            return true;
        }
        if (key == GLFW.GLFW_KEY_BACKSPACE) {
            p.back();
            return true;
        }
        if (p.app == Phone.App.CHAT && (input.isConfirmation() || key == GLFW.GLFW_KEY_T)) {
            p.typing = true;
            return true;
        }
        return true;
    }

    @Override
    public boolean charTyped(CharacterEvent input) {
        Phone p = Phone.I;
        if (p.typing && input.isAllowedChatCharacter()) {
            add(input.codepointAsString());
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
