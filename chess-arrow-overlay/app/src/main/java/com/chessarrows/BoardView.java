package com.chessarrows;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Canvas;
import android.graphics.DashPathEffect;
import android.graphics.Paint;
import android.graphics.Path;
import android.view.MotionEvent;
import android.view.View;

import java.util.ArrayList;
import java.util.HashMap;

/** Full-screen transparent layer that draws arrows and square marks lined up with the chess board. */
public class BoardView extends View {
    public static final int PASS = 0, DRAW = 1, CALIB = 2;

    public interface Listener {
        void onRequestMode(int mode);
    }

    private final SharedPreferences prefs;
    private final float dp;
    private Listener listener;

    int mode = PASS;
    int arrowColor = 0xFFF5A524;
    int markColor = 0xFFE0533F;

    // board rectangle in this window's pixels
    float bl, bt, bs;
    boolean hasRect;

    private final ArrayList<int[]> arrows = new ArrayList<>(); // {from, to, color}
    private final HashMap<Integer, Integer> marks = new HashMap<>();
    private final ArrayList<Object[]> undo = new ArrayList<>();

    // touch state
    private int startSq = -1, curSq = -1;
    private int calibDrag = 0; // 1 move, 2 resize
    private float lastX, lastY;

    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();

    public BoardView(Context c) {
        super(c);
        dp = c.getResources().getDisplayMetrics().density;
        prefs = c.getSharedPreferences("board", Context.MODE_PRIVATE);
        hasRect = prefs.contains("bs");
        bl = prefs.getFloat("bl", 0);
        bt = prefs.getFloat("bt", 0);
        bs = prefs.getFloat("bs", 0);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeJoin(Paint.Join.MITER);
        stroke.setStrokeCap(Paint.Cap.BUTT);
        text.setColor(0xFFFFFFFF);
        text.setTextSize(15 * dp);
        text.setTextAlign(Paint.Align.CENTER);
        text.setShadowLayer(4 * dp, 0, 0, 0xFF000000);
    }

    public void setListener(Listener l) { listener = l; }

    public boolean hasSavedRect() { return hasRect; }

    @Override
    protected void onSizeChanged(int w, int h, int ow, int oh) {
        if (!hasRect || bs <= 0) {
            bs = Math.min(w, h);
            bl = (w - bs) / 2f;
            bt = (h - bs) / 2f;
        }
        clampRect();
        if (!prefs.getBoolean("preset1", false)) {
            prefs.edit().putBoolean("preset1", true).apply();
            post(this::applyChessComPreset);
        }
    }

    /**
     * Where the board sits in the chess.com app during a game, measured from a real screenshot
     * (1080x2400 phone: board at x 0, y 697, 1080 px wide). Stored as fractions of the screen.
     */
    public void applyChessComPreset() {
        android.util.DisplayMetrics dm = new android.util.DisplayMetrics();
        ((android.view.WindowManager) getContext().getSystemService(Context.WINDOW_SERVICE))
                .getDefaultDisplay().getRealMetrics(dm);
        int sw = dm.widthPixels, sh = dm.heightPixels;
        if (sw < sh) setScreenRect(0, Math.round(sh * (697f / 2400f)), sw);
        else {
            int s = sh;
            setScreenRect((sw - s) / 2, 0, s);
        }
    }

    private void clampRect() {
        int w = getWidth(), h = getHeight();
        if (w == 0 || h == 0) return;
        bs = Math.max(120 * dp, Math.min(bs, Math.max(w, h)));
        bl = Math.max(-bs / 2, Math.min(bl, w - bs / 2));
        bt = Math.max(-bs / 2, Math.min(bt, h - bs / 2));
    }

    private void saveRect() {
        hasRect = true;
        prefs.edit().putFloat("bl", bl).putFloat("bt", bt).putFloat("bs", bs).apply();
    }

    // ---------- annotations ----------
    private void snapshot() {
        ArrayList<int[]> a = new ArrayList<>();
        for (int[] x : arrows) a.add(x.clone());
        undo.add(new Object[]{a, new HashMap<>(marks)});
        if (undo.size() > 50) undo.remove(0);
    }

    @SuppressWarnings("unchecked")
    public void undo() {
        if (undo.isEmpty()) return;
        Object[] s = undo.remove(undo.size() - 1);
        arrows.clear();
        arrows.addAll((ArrayList<int[]>) s[0]);
        marks.clear();
        marks.putAll((HashMap<Integer, Integer>) s[1]);
        invalidate();
    }

    public boolean isEmpty() { return arrows.isEmpty() && marks.isEmpty(); }

    public void clearAll() {
        if (isEmpty()) return;
        snapshot();
        arrows.clear();
        marks.clear();
        invalidate();
    }

    private void toggleArrow(int a, int b) {
        snapshot();
        for (int i = 0; i < arrows.size(); i++) {
            int[] x = arrows.get(i);
            if (x[0] == a && x[1] == b) {
                arrows.remove(i);
                if (x[2] == arrowColor) { invalidate(); return; }
                break;
            }
        }
        arrows.add(new int[]{a, b, arrowColor});
        invalidate();
    }

    private void toggleMark(int sq) {
        snapshot();
        Integer c = marks.get(sq);
        if (c != null && c == markColor) marks.remove(sq);
        else marks.put(sq, markColor);
        invalidate();
    }

    private int squareAt(float x, float y) {
        float s = bs / 8f;
        int c = (int) Math.floor((x - bl) / s), r = (int) Math.floor((y - bt) / s);
        if (c < 0 || c > 7 || r < 0 || r > 7) return -1;
        return r * 8 + c;
    }

    // ---------- drawing ----------
    @Override
    protected void onDraw(Canvas cv) {
        float s = bs / 8f;

        if (mode == CALIB) {
            for (int r = 0; r < 8; r++)
                for (int c = 0; c < 8; c++) {
                    fill.setColor(((r + c) & 1) == 0 ? 0x66FFFFFF : 0x664B73A8);
                    cv.drawRect(bl + c * s, bt + r * s, bl + (c + 1) * s, bt + (r + 1) * s, fill);
                }
            stroke.setPathEffect(null);
            stroke.setColor(0xFFF5A524);
            stroke.setStrokeWidth(3 * dp);
            cv.drawRect(bl, bt, bl + bs, bt + bs, stroke);
            fill.setColor(0xFFF5A524);
            cv.drawCircle(bl + bs, bt + bs, 16 * dp, fill);
            fill.setColor(0xFFFFFFFF);
            cv.drawCircle(bl + bs, bt + bs, 6 * dp, fill);
            float ty = bt > 60 * dp ? bt - 14 * dp : bt + bs + 34 * dp;
            cv.drawText("ลากกรอบให้ตรงกระดาน · ลากจุดมุมขวาล่างเพื่อย่อ/ขยาย", getWidth() / 2f, ty, text);
            cv.drawText("เสร็จแล้วแตะปุ่มลอย · กดค้างที่ปุ่มลอยเพื่อตรวจจับอัตโนมัติ", getWidth() / 2f, ty + 20 * dp, text);
            return;
        }

        for (java.util.Map.Entry<Integer, Integer> e : marks.entrySet()) {
            int sq = e.getKey();
            fill.setColor((e.getValue() & 0x00FFFFFF) | 0xC0000000);
            float x = bl + (sq % 8) * s, y = bt + (sq / 8) * s;
            cv.drawRect(x, y, x + s, y + s, fill);
        }
        for (int[] a : arrows) drawArrow(cv, a[0], a[1], a[2], 0xF0);
        if (mode == DRAW && startSq >= 0 && curSq >= 0 && curSq != startSq)
            drawArrow(cv, startSq, curSq, arrowColor, 0x90);

        if (mode == DRAW) {
            stroke.setColor(arrowColor);
            stroke.setStrokeWidth(2.5f * dp);
            stroke.setPathEffect(new DashPathEffect(new float[]{10 * dp, 6 * dp}, 0));
            cv.drawRect(bl, bt, bl + bs, bt + bs, stroke);
            stroke.setPathEffect(null);
        }
    }

    private void drawArrow(Canvas cv, int a, int b, int color, int alpha) {
        float s = bs / 8f;
        float x1 = a % 8 + .5f, y1 = a / 8 + .5f, x2 = b % 8 + .5f, y2 = b / 8 + .5f;
        float dx = x2 - x1, dy = y2 - y1;
        boolean knight = (Math.abs(dx) == 1 && Math.abs(dy) == 2) || (Math.abs(dx) == 2 && Math.abs(dy) == 1);
        float[][] pts = knight
                ? new float[][]{{x1, y1}, Math.abs(dy) > Math.abs(dx) ? new float[]{x1, y2} : new float[]{x2, y1}, {x2, y2}}
                : new float[][]{{x1, y1}, {x2, y2}};
        int n = pts.length;
        float px = pts[n - 2][0], py = pts[n - 2][1];
        float len = (float) Math.hypot(x2 - px, y2 - py), ux = (x2 - px) / len, uy = (y2 - py) / len;
        float head = .42f, hw = .27f;
        float tipX = x2 - ux * .12f, tipY = y2 - uy * .12f, bx = tipX - ux * head, by = tipY - uy * head;
        float sl = (float) Math.hypot(pts[1][0] - x1, pts[1][1] - y1);
        float sx = x1 + (pts[1][0] - x1) / sl * .22f, sy = y1 + (pts[1][1] - y1) / sl * .22f;

        path.reset();
        path.moveTo(bl + sx * s, bt + sy * s);
        if (knight) path.lineTo(bl + pts[1][0] * s, bt + pts[1][1] * s);
        path.lineTo(bl + bx * s, bt + by * s);
        int c = (color & 0x00FFFFFF) | (alpha << 24);
        stroke.setPathEffect(null);
        stroke.setColor(c);
        stroke.setStrokeWidth(.17f * s);
        cv.drawPath(path, stroke);

        path.reset();
        path.moveTo(bl + tipX * s, bt + tipY * s);
        path.lineTo(bl + (bx - uy * hw) * s, bt + (by + ux * hw) * s);
        path.lineTo(bl + (bx + uy * hw) * s, bt + (by - ux * hw) * s);
        path.close();
        fill.setColor(c);
        cv.drawPath(path, fill);
    }

    // ---------- touch ----------
    @Override
    public boolean onTouchEvent(MotionEvent e) {
        float x = e.getX(), y = e.getY();
        if (mode == CALIB) return calibTouch(e, x, y);
        if (mode != DRAW) return false;
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                startSq = squareAt(x, y);
                curSq = startSq;
                return true;
            case MotionEvent.ACTION_MOVE: {
                int sq = squareAt(x, y);
                if (sq >= 0 && sq != curSq) { curSq = sq; invalidate(); }
                return true;
            }
            case MotionEvent.ACTION_UP: {
                int end = squareAt(x, y);
                if (startSq < 0 && end < 0) {
                    // tap outside the board: back to playing
                    if (listener != null) listener.onRequestMode(PASS);
                } else if (startSq >= 0 && end >= 0) {
                    if (end == startSq) toggleMark(end);
                    else toggleArrow(startSq, end);
                }
                startSq = curSq = -1;
                invalidate();
                return true;
            }
            case MotionEvent.ACTION_CANCEL:
                startSq = curSq = -1;
                invalidate();
                return true;
        }
        return true;
    }

    private boolean calibTouch(MotionEvent e, float x, float y) {
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                if (Math.hypot(x - (bl + bs), y - (bt + bs)) < 36 * dp) calibDrag = 2;
                else if (x >= bl && x <= bl + bs && y >= bt && y <= bt + bs) calibDrag = 1;
                else calibDrag = 0;
                lastX = x;
                lastY = y;
                return true;
            case MotionEvent.ACTION_MOVE: {
                float dx = x - lastX, dy = y - lastY;
                lastX = x;
                lastY = y;
                if (calibDrag == 1) { bl += dx; bt += dy; }
                else if (calibDrag == 2) bs += (dx + dy) / 2f;
                clampRect();
                invalidate();
                return true;
            }
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL:
                if (calibDrag != 0) saveRect();
                calibDrag = 0;
                return true;
        }
        return true;
    }

    /** Set the board from screen coordinates (e.g. from automatic detection). */
    public void setScreenRect(int x, int y, int size) {
        int[] loc = new int[2];
        getLocationOnScreen(loc);
        bl = x - loc[0];
        bt = y - loc[1];
        bs = size;
        clampRect();
        saveRect();
        invalidate();
    }

    public void finishCalibration() { saveRect(); }
}
