package dev.pocketphone.ui;

import java.util.ArrayList;
import java.util.List;

/** Mouse state for the phone screen (phone pixels). Buttons are resolved after drawing: top-most wins. */
public final class Ui {
    private record Hit(float x1, float y1, float x2, float y2, Runnable action) { }

    public float mx = -1, my = -1;
    public boolean hasMouse;
    private float cx, cy;
    private boolean hasClick;
    private final List<Hit> hits = new ArrayList<>();

    public void mouse(float[] p) {
        hasMouse = p != null;
        if (p != null) {
            mx = p[0];
            my = p[1];
        }
    }

    public float lastClickX, lastClickY;

    public void click(float x, float y) {
        lastClickX = x;
        lastClickY = y;
        cx = x;
        cy = y;
        hasClick = true;
    }

    public boolean hover(float x1, float y1, float x2, float y2) {
        return hasMouse && mx >= x1 && mx < x2 && my >= y1 && my < y2;
    }

    public void button(float x1, float y1, float x2, float y2, Runnable action) {
        hits.add(new Hit(x1, y1, x2, y2, action));
    }

    /** Runs the click (if any) on the top-most button under it. Returns true if something was clicked. */
    public boolean resolve() {
        boolean done = false;
        if (hasClick) {
            for (int i = hits.size() - 1; i >= 0; i--) {
                Hit h = hits.get(i);
                if (cx >= h.x1 && cx < h.x2 && cy >= h.y1 && cy < h.y2) {
                    h.action.run();
                    done = true;
                    break;
                }
            }
        }
        hasClick = false;
        hits.clear();
        return done;
    }
}
