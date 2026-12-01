package com.clawd.pocket;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.os.Build;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;

import java.util.ArrayList;
import java.util.Random;

/** One Clawd living in its own small overlay window that follows it around the screen. */
public class ClawdView extends View {

    // colours
    static final int BODY = 0xFFD97757, SHADE = 0xFFB85F42, HI = 0xFFEC9A7D, EYE = 0xFF1D1210, BLUSH = 0xFFF0A08A;
    static final int LAP = 0xFF3A4049, LAP_TOP = 0xFF5B636E, LID = 0xFFAAB3BD, LID_D = 0xFF7C858F, SCREEN = 0xFF8FE3FF;

    static final int[][] LINES = {
            {0xFFC792EA, 4, 0xFF8FE3FF, 7}, {0xFFFFCB6B, 3, 0xFFF6EFE6, 9},
            {0xFF8FE3FF, 2, 0xFFC3E88D, 6, 0xFFF6EFE6, 3}, {0xFFF78C6C, 5, 0xFFF6EFE6, 5},
            {0xFFC3E88D, 8}, {0xFFC792EA, 3, 0xFFFFCB6B, 4, 0xFF8FE3FF, 3}};
    static final String[] DONE = {"✓ tests ผ่านแล้ว", "✓ แก้บั๊กเสร็จ", "✓ ship it!", "✓ commit แล้ว", "✓ refactor เรียบร้อย"};

    static final int WALK = 0, OUT = 1, WORK = 2, IN = 3, IDLE = 4, WAVE = 5, SLEEP = 6, HELD = 7;
    static final float UNITS = 36f; // window is 36 x 36 Clawd-pixels

    final WindowManager wm;
    final WindowManager.LayoutParams lp;
    final Paint paint = new Paint();
    final Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
    final Path path = new Path();
    final RectF rect = new RectF();
    final Random rnd = new Random();
    final float S;
    final int win;
    final int slop;

    int scrW, scrH;
    float x, floorY, tx;
    int state = WALK, dir = 1, lines;
    float t, p, lid, ph, jy, vy, blink = 2, dur;
    String done;
    boolean attached;

    // touch
    float downRawX, downRawY, grabDX, grabDY;
    boolean dragging;

    final ArrayList<float[]> hearts = new ArrayList<float[]>(); // x, y, vx, t
    final ArrayList<float[]> zs = new ArrayList<float[]>();     // x, y, t
    long last;

    public ClawdView(Context ctx, float startX) {
        super(ctx);
        wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
        float density = getResources().getDisplayMetrics().density;
        S = Math.round(4 * density);
        win = (int) (UNITS * S);
        slop = ViewConfiguration.get(ctx).getScaledTouchSlop();
        paint.setAntiAlias(false);
        text.setTextAlign(Paint.Align.CENTER);
        text.setFakeBoldText(true);
        readScreen();
        x = clampX(startX < 0 ? scrW * (0.25f + rnd.nextFloat() * 0.5f) : startX);
        floorY = scrH - 48 * density;
        int type = Build.VERSION.SDK_INT >= 26 ? 2038 /* TYPE_APPLICATION_OVERLAY */ : WindowManager.LayoutParams.TYPE_PHONE;
        lp = new WindowManager.LayoutParams(win, win, type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.LEFT;
        place();
        pick();
    }

    void readScreen() {
        DisplayMetrics dm = new DisplayMetrics();
        wm.getDefaultDisplay().getMetrics(dm);
        scrW = dm.widthPixels;
        scrH = dm.heightPixels;
    }

    void screenChanged() {
        readScreen();
        x = clampX(x);
        floorY = Math.min(floorY, scrH - 8 * S);
        if (state == WALK) tx = clampX(tx);
    }

    float clampX(float v) { return Math.max(win / 2f - 6 * S, Math.min(scrW - win / 2f + 6 * S, v)); }

    float r(float a, float b) { return a + rnd.nextFloat() * (b - a); }

    void show() {
        wm.addView(this, lp);
        attached = true;
        last = System.nanoTime();
        postOnAnimation(tick);
    }

    void hide() {
        attached = false;
        removeCallbacks(tick);
        try { wm.removeView(this); } catch (Exception ignored) { }
    }

    final Runnable tick = new Runnable() {
        public void run() {
            if (!attached) return;
            long now = System.nanoTime();
            float dt = Math.min(0.05f, (now - last) / 1e9f);
            last = now;
            update(dt);
            place();
            invalidate();
            postOnAnimation(this);
        }
    };

    void place() {
        int nx = Math.round(x - win / 2f);
        int ny = Math.round(floorY - (win - 4 * S));
        if (nx != lp.x || ny != lp.y) {
            lp.x = nx;
            lp.y = ny;
            if (attached) try { wm.updateViewLayout(this, lp); } catch (Exception ignored) { }
        }
    }

    boolean busy() { return state == OUT || state == WORK || state == IN; }

    void pick() {
        float q = rnd.nextFloat();
        if (q < .38f) go(OUT);
        else if (q < .52f) go(IDLE);
        else if (q < .62f) go(WAVE);
        else if (q < .72f) go(SLEEP);
        else go(WALK);
    }

    void go(int s) {
        state = s;
        t = 0;
        if (s == WALK) {
            float range = scrW / S;
            tx = clampX(x + (rnd.nextBoolean() ? 1 : -1) * r(range * 0.2f, range * 0.6f) * S);
            if (Math.abs(tx - x) < 8 * S) tx = clampX(x < scrW / 2f ? x + 30 * S : x - 30 * S);
            dir = tx > x ? 1 : -1;
        } else if (s == OUT) {
            p = 0; lid = 0;
        } else if (s == WORK) {
            dur = r(8, 13); lines = 0; done = null;
        } else if (s == IDLE) {
            dur = r(1.6f, 3.2f);
        } else if (s == WAVE) {
            dur = 2.2f;
        } else if (s == SLEEP) {
            dur = r(6, 10);
        }
    }

    void walkTo(float px) { if (!busy() && state != HELD) { go(WALK); tx = clampX(px); dir = tx > x ? 1 : -1; } }

    void startWork() { if (!busy() && state != HELD) go(OUT); }

    void hop() {
        if (jy == 0) vy = -34;
        hearts.add(new float[]{0, -16, r(-3, 3), 0});
    }

    void update(float dt) {
        t += dt; ph += dt; blink -= dt;
        if (blink < -.12f) blink = r(2, 5);
        if (vy != 0 || jy != 0) {
            vy += 120 * dt; jy += vy * dt;
            if (jy >= 0) { jy = 0; vy = 0; }
        }
        switch (state) {
            case WALK: {
                float d = tx - x, sp = 16 * S * dt;
                if (Math.abs(d) <= sp) { x = tx; pick(); } else x += Math.signum(d) * sp;
                break;
            }
            case OUT:
                if (p < 1) p = Math.min(1, p + dt * 1.6f);
                else { lid = Math.min(1, lid + dt * 1.4f); if (lid >= 1) go(WORK); }
                break;
            case WORK:
                lines = Math.min(LINES.length, (int) (t * 1.3f));
                if (t > dur && done == null) done = DONE[rnd.nextInt(DONE.length)];
                if (t > dur + 1.6f) { state = IN; t = 0; }
                break;
            case IN:
                if (lid > 0) lid = Math.max(0, lid - dt * 1.8f);
                else { p = Math.max(0, p - dt * 1.8f); if (p <= 0) go(WALK); }
                break;
            case HELD:
                break;
            default:
                if (t > dur) pick();
        }
        for (int i = hearts.size() - 1; i >= 0; i--) { float[] h = hearts.get(i); h[3] += dt; if (h[3] > 1.4f) hearts.remove(i); }
        for (int i = zs.size() - 1; i >= 0; i--) { float[] z = zs.get(i); z[2] += dt; if (z[2] > 2.5f) zs.remove(i); }
        if (state == SLEEP && rnd.nextFloat() < dt * 1.2f) zs.add(new float[]{2, -12, 0});
    }

    // ---------- drawing ----------
    float ox, oy;

    void R(float dx, float x0, float y0, float w, float h, int c) {
        paint.setColor(c);
        float l = Math.round(ox + dx + x0 * S), tp = Math.round(oy + y0 * S);
        canvasRef.drawRect(l, tp, l + (float) Math.ceil(w * S), tp + (float) Math.ceil(h * S), paint);
    }

    Canvas canvasRef;

    @Override
    protected void onDraw(Canvas c) {
        canvasRef = c;
        float W = getWidth(), H = getHeight();
        ox = W / 2f;
        float ground = H - 4 * S;
        int s = state;
        boolean sit = s == WORK || s == OUT || s == IN || s == SLEEP;
        boolean walking = s == WALK;
        float wph = ph * 10;
        float bob = walking ? (Math.sin(wph * 2) > 0 ? -.5f : 0)
                : (s == IDLE || s == WAVE) ? (Math.sin(ph * 3) > .6 ? -.5f : 0) : 0;
        float yb = (sit ? 2 : 0) + bob + (s == SLEEP ? (float) Math.sin(ph * 2) * .3f : 0);

        // shadow on the ground
        if (s != HELD) {
            paint.setColor(0x38000000);
            paint.setAntiAlias(true);
            float sw = S * (8 - Math.min(4, -jy / 4));
            rect.set(ox - sw, ground - S * 1.2f, ox + sw, ground + S * 1.2f);
            c.drawOval(rect, paint);
            paint.setAntiAlias(false);
        }
        oy = ground + jy * S + (s == HELD ? -2 * S : 0);

        // legs
        if (s == HELD) {
            int[] lx = {-6, -3, 2, 5};
            for (int i = 0; i < 4; i++) {
                float wig = Math.sin(ph * 18 + i * 1.7) > 0 ? 1 : 0;
                R(0, lx[i], -4, 1, 4 + wig, SHADE);
            }
        } else if (!sit) {
            int[] lx = {-6, -3, 2, 5};
            for (int i = 0; i < 4; i++) {
                boolean up = walking && ((i % 2 == 0) == (Math.sin(wph) > 0));
                R(0, lx[i], -4, 1, up ? 3 : 4, SHADE);
            }
        } else R(0, -6, -2, 12, 2, SHADE);

        // body
        R(0, -7, -12 + yb, 14, 8, BODY);
        R(0, -7, -12 + yb, 14, 1, HI);
        R(0, -7, -5 + yb, 14, 1, SHADE);

        // arms
        int front = dir;
        if (s == WORK) {
            int tap = Math.sin(ph * 22) > 0 ? 1 : 0, tap2 = Math.sin(ph * 22 + 2) > 0 ? 1 : 0;
            R(0, front > 0 ? 7 : -11, -7 + yb + tap, 4, 1.5f, BODY);
            R(0, front > 0 ? -9 : 7, -8 + yb + tap2, 2, 1.5f, BODY);
        } else if (s == WAVE) {
            boolean up = Math.sin(t * 14) > 0;
            R(0, -9, -9 + yb, 2, 2, BODY);
            R(0, 7, up ? -15 + yb : -13 + yb, 2, 4, BODY);
        } else if (s == HELD) {
            boolean up = Math.sin(ph * 12) > 0;
            R(0, -9, (up ? -12 : -11) + yb, 2, 3, BODY);
            R(0, 7, (up ? -11 : -12) + yb, 2, 3, BODY);
        } else {
            R(0, -9, -9 + yb, 2, 2, BODY);
            R(0, 7, -9 + yb, 2, 2, BODY);
        }

        // eyes
        int look = (s == WALK || s == WORK) ? front : 0;
        float ey = -10 + yb + (s == WORK ? 1 : 0);
        if (s == SLEEP) {
            R(0, -4 + look, ey + 1, 2, .5f, EYE); R(0, 2 + look, ey + 1, 2, .5f, EYE);
        } else if (s == HELD) {
            R(0, -5, ey - .5f, 2, 2, EYE); R(0, 3, ey - .5f, 2, 2, EYE);
        } else if (blink < 0) {
            R(0, -4 + look, ey + 1, 1, .5f, EYE); R(0, 3 + look, ey + 1, 1, .5f, EYE);
        } else {
            R(0, -4 + look, ey, 1, 2, EYE); R(0, 3 + look, ey, 1, 2, EYE);
        }
        if (s == WAVE || s == HELD || jy < 0) { R(0, -6, ey + 2, 1, .6f, BLUSH); R(0, 5, ey + 2, 1, .6f, BLUSH); }

        // laptop
        if (p > 0) drawLaptop(c, front, yb);

        if (s == WORK) drawBubble(c, W, oy + (-14 + yb) * S);

        // hearts
        for (float[] h : hearts) {
            float a = 1 - h[3] / 1.4f;
            heart(c, ox + (h[0] + h[2] * h[3]) * S, ground + (h[1] - h[3] * 10) * S, a);
        }
        // z's
        text.setTextSize(S * 3);
        for (float[] z : zs) {
            text.setColor(argb(1 - z[2] / 2.5f, 0xF6EFE6));
            text.setShadowLayer(S * .6f, 0, 0, argb(.8f * (1 - z[2] / 2.5f), 0x17302F));
            c.drawText("z", ox + (z[0] + z[2] * 3 + (float) Math.sin(z[2] * 3)) * S, ground + (z[1] - z[2] * 5) * S, text);
        }
        text.clearShadowLayer();
    }

    static int argb(float a, int rgb) { return ((int) (Math.max(0, Math.min(1, a)) * 255) << 24) | (rgb & 0xFFFFFF); }

    static float easeOut(float v) { float u = 1 - v; return 1 - u * u * u; }

    void drawLaptop(Canvas c, int front, float yb) {
        float slide = (1 - easeOut(p)) * -front * 9 * S;
        int alpha = (int) (Math.min(1, p * 2) * 255);
        int save = c.saveLayerAlpha(0, 0, getWidth(), getHeight(), alpha, Canvas.ALL_SAVE_FLAG);
        float b0 = front > 0 ? 6 : -15, hx = front > 0 ? 15 : -15;
        R(slide, b0, -2, 9, 2, LAP);
        R(slide, b0, -2, 9, .5f, LAP_TOP);
        double a = lid * 1.72;
        float L = 9, ux = (float) (-front * Math.cos(a)), uy = (float) -Math.sin(a);
        float nx = uy, ny = -ux;
        if (Math.signum(nx) != -front && nx != 0) { nx = -nx; ny = -ny; }
        if (lid > .3f && state == WORK) {
            paint.setColor(0x1A8FE3FF);
            paint.setAntiAlias(true);
            path.reset();
            path.moveTo(ox + slide + hx * S, oy - 2 * S);
            path.lineTo(ox + slide + (hx + ux * L) * S, oy + (-2 + uy * L) * S);
            path.lineTo(ox + front * 4 * S, oy + (-9 + yb) * S);
            path.close();
            c.drawPath(path, paint);
            paint.setAntiAlias(false);
        }
        for (float i = 0; i <= L; i += .5f) {
            float px = hx + ux * i, py = -2 + uy * i;
            R(slide, px - .5f, py - .5f, 1.1f, 1.1f, LID);
            if (lid > .25f && i > 1 && i < L - .5f)
                R(slide, px + nx * .8f - .4f, py + ny * .8f - .4f, .9f, .9f, state == WORK ? SCREEN : LID_D);
        }
        c.restoreToCount(save);
    }

    void drawBubble(Canvas c, float W, float by) {
        float bw = S * 22, lh = S * 1.6f;
        float bh = done != null ? S * 5 : Math.max(1, Math.min(4, lines)) * lh * 1.5f + S * 2;
        float bx = Math.max(2, Math.min(W - bw - 2, ox - bw / 2));
        float y = by - bh - S * 2;
        paint.setAntiAlias(true);
        paint.setColor(0xFF0F1E26);
        paint.setStyle(Paint.Style.FILL);
        rect.set(bx, y, bx + bw, y + bh);
        c.drawRoundRect(rect, S * 1.2f, S * 1.2f, paint);
        path.reset();
        path.moveTo(ox - S, y + bh - 1); path.lineTo(ox, y + bh + S * 1.6f); path.lineTo(ox + S, y + bh - 1); path.close();
        c.drawPath(path, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(2, S / 2));
        paint.setColor(SCREEN);
        c.drawRoundRect(rect, S * 1.2f, S * 1.2f, paint);
        paint.setStyle(Paint.Style.FILL);
        paint.setAntiAlias(false);
        if (done != null) {
            text.setColor(0xFFC3E88D);
            text.setTextSize(S * 2.4f);
            c.drawText(done, bx + bw / 2, y + bh / 2 + S * .85f, text);
            return;
        }
        int start = Math.max(0, lines - 4);
        for (int i = start; i < lines; i++) {
            int[] row = LINES[i % LINES.length];
            float xx = bx + S * 1.5f + (i % 3 == 1 ? S * 2 : 0);
            float yy = y + S + (i - start) * lh * 1.5f;
            boolean typing = i == lines - 1;
            float frac = typing ? Math.min(1, ((t * 1.3f) % 1) * 1.4f) : 1;
            float tot = 0;
            for (int k = 1; k < row.length; k += 2) tot += row[k];
            float left = tot * frac;
            for (int k = 0; k < row.length; k += 2) {
                float w = Math.min(row[k + 1], left);
                if (w <= 0) break;
                paint.setColor(row[k]);
                c.drawRect(xx, yy, xx + w * S * .9f, yy + lh * .75f, paint);
                xx += row[k + 1] * S * .9f + S * .6f;
                left -= row[k + 1];
            }
            if (typing && Math.sin(ph * 12) > 0) {
                paint.setColor(0xFFF6EFE6);
                c.drawRect(xx, yy, xx + S * .5f, yy + lh * .75f, paint);
            }
        }
    }

    void heart(Canvas c, float hx, float hy, float a) {
        paint.setColor(argb(a, 0xFF6B8B));
        float u = S * .7f;
        int[][] px = {{0, 0, 1, 1}, {2, 0, 1, 1}, {-1, 1, 5, 1}, {0, 2, 3, 1}, {1, 3, 1, 1}};
        for (int[] q : px) c.drawRect(hx + (q[0] - 1) * u, hy + q[1] * u, hx + (q[0] - 1 + q[2]) * u, hy + (q[1] + q[3]) * u, paint);
    }

    // ---------- touch: tap to play, drag to carry ----------
    @Override
    public boolean onTouchEvent(MotionEvent e) {
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                downRawX = e.getRawX(); downRawY = e.getRawY();
                grabDX = x - downRawX; grabDY = floorY - downRawY;
                dragging = false;
                return true;
            case MotionEvent.ACTION_MOVE:
                if (!dragging && Math.hypot(e.getRawX() - downRawX, e.getRawY() - downRawY) > slop) {
                    dragging = true;
                    if (busy()) { p = 0; lid = 0; }
                    state = HELD; t = 0; jy = 0; vy = 0;
                }
                if (dragging) {
                    x = clampX(e.getRawX() + grabDX);
                    floorY = Math.max(win - 4 * S, Math.min(scrH - 4 * S, e.getRawY() + grabDY));
                }
                return true;
            case MotionEvent.ACTION_UP:
                if (dragging) { dragging = false; go(IDLE); hop(); }
                else if (state == SLEEP) { go(WAVE); hop(); }
                else hop();
                return true;
            case MotionEvent.ACTION_CANCEL:
                if (dragging) { dragging = false; go(IDLE); }
                return true;
        }
        return super.onTouchEvent(e);
    }
}
