package com.chessarrows;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

public class OverlayService extends Service implements BoardView.Listener {
    public static final String ACTION_STOP = "com.chessarrows.STOP";
    public static final String ACTION_CALIB = "com.chessarrows.CALIB";
    static boolean running;

    private static final int[] COLORS = {0xFFF5A524, 0xFFE0533F, 0xFF3FAE5A, 0xFF3B8FE0};
    private static final String[] COLOR_NAMES = {"ส้ม", "แดง", "เขียว", "ฟ้า"};

    private WindowManager wm;
    private SharedPreferences prefs;
    private BoardView board;
    private BubbleView bubble;
    private LinearLayout menu;
    private WindowManager.LayoutParams boardLp, bubbleLp;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private float dp;
    private int colorIdx;
    private boolean autoClear;

    @Override
    public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_STOP.equals(action)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        startAsForeground();
        if (!Settings.canDrawOverlays(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (board == null) createOverlay();
        if (ACTION_CALIB.equals(action)) setMode(BoardView.CALIB);
        return START_STICKY;
    }

    private void startAsForeground() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel("overlay", "ปุ่มลอยวาดลูกศร", NotificationManager.IMPORTANCE_LOW);
        nm.createNotificationChannel(ch);
        PendingIntent stop = PendingIntent.getService(this, 1,
                new Intent(this, OverlayService.class).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent open = PendingIntent.getActivity(this, 2,
                new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, "overlay")
                .setSmallIcon(android.R.drawable.ic_menu_edit)
                .setContentTitle("ลูกศรหมากรุกเปิดอยู่")
                .setContentText("แตะปุ่มลอยเพื่อวาด · กดค้างเพื่อเปิดเมนู")
                .setContentIntent(open)
                .addAction(new Notification.Action.Builder(null, "ปิด", stop).build())
                .setOngoing(true)
                .build();
        if (Build.VERSION.SDK_INT >= 34)
            startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else
            startForeground(1, n);
    }

    private static int overlayType() { return WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY; }

    private void createOverlay() {
        running = true;
        wm = getSystemService(WindowManager.class);
        prefs = getSharedPreferences("board", Context.MODE_PRIVATE);
        dp = getResources().getDisplayMetrics().density;
        colorIdx = prefs.getInt("color", 0);
        autoClear = prefs.getBoolean("autoClear", true);

        // ---- full-screen drawing layer ----
        board = new BoardView(this);
        board.setListener(this);
        board.arrowColor = COLORS[colorIdx];
        boardLp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
                overlayType(),
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        boardLp.gravity = Gravity.TOP | Gravity.START;
        // Android 12+: a window that lets touches through must be at most 80% opaque.
        boardLp.alpha = 0.8f;
        if (Build.VERSION.SDK_INT >= 30)
            boardLp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        else
            boardLp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        wm.addView(board, boardLp);

        // ---- floating button ----
        bubble = new BubbleView(this);
        int size = (int) (54 * dp);
        bubbleLp = new WindowManager.LayoutParams(size, size, overlayType(),
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        bubbleLp.gravity = Gravity.TOP | Gravity.START;
        bubbleLp.x = prefs.getInt("bx", (int) (8 * dp));
        bubbleLp.y = prefs.getInt("by", (int) (160 * dp));
        bubble.setOnTouchListener(new BubbleTouch());
        wm.addView(bubble, bubbleLp);

        setMode(board.hasSavedRect() ? BoardView.PASS : BoardView.CALIB);
    }

    @Override
    public void onRequestMode(int mode) { setMode(mode); }

    private void setMode(int m) {
        if (board == null) return;
        if (board.mode == BoardView.CALIB && m != BoardView.CALIB) board.finishCalibration();
        board.mode = m;
        if (m == BoardView.PASS) boardLp.flags |= WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        else boardLp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        wm.updateViewLayout(board, boardLp);
        board.invalidate();
        bubble.setState(m, COLORS[colorIdx]);
    }

    private void buzz() {
        try {
            Vibrator v = getSystemService(Vibrator.class);
            if (v != null) v.vibrate(VibrationEffect.createOneShot(18, VibrationEffect.DEFAULT_AMPLITUDE));
        } catch (Exception ignored) { }
    }

    /** Tap: draw on/off. Long press: menu. Drag: move the button. Touch elsewhere while playing: auto clear. */
    private class BubbleTouch implements View.OnTouchListener {
        float downX, downY;
        int startX, startY;
        boolean moved, longFired;
        final int slop = ViewConfiguration.get(OverlayService.this).getScaledTouchSlop();
        final Runnable longPress = () -> {
            longFired = true;
            buzz();
            showMenu();
        };

        @Override
        public boolean onTouch(View v, MotionEvent e) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_OUTSIDE:
                    if (autoClear && board.mode == BoardView.PASS && menu == null) board.clearAll();
                    return false;
                case MotionEvent.ACTION_DOWN:
                    downX = e.getRawX();
                    downY = e.getRawY();
                    startX = bubbleLp.x;
                    startY = bubbleLp.y;
                    moved = longFired = false;
                    handler.postDelayed(longPress, 450);
                    return true;
                case MotionEvent.ACTION_MOVE:
                    float dx = e.getRawX() - downX, dy = e.getRawY() - downY;
                    if (!moved && Math.hypot(dx, dy) > slop && !longFired) {
                        moved = true;
                        handler.removeCallbacks(longPress);
                    }
                    if (moved) {
                        bubbleLp.x = startX + (int) dx;
                        bubbleLp.y = startY + (int) dy;
                        wm.updateViewLayout(bubble, bubbleLp);
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                    handler.removeCallbacks(longPress);
                    if (moved) prefs.edit().putInt("bx", bubbleLp.x).putInt("by", bubbleLp.y).apply();
                    else if (!longFired) {
                        closeMenu();
                        setMode(board.mode == BoardView.PASS ? BoardView.DRAW : BoardView.PASS);
                    }
                    return true;
                case MotionEvent.ACTION_CANCEL:
                    handler.removeCallbacks(longPress);
                    return true;
            }
            return false;
        }
    }

    // ---------- menu ----------
    private TextView item(String label, Runnable r) {
        TextView t = new TextView(this);
        t.setText(label);
        t.setTextColor(0xFF1D1F24);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        int ph = (int) (18 * dp), pv = (int) (13 * dp);
        t.setPadding(ph, pv, ph, pv);
        t.setMinHeight((int) (48 * dp));
        t.setGravity(Gravity.CENTER_VERTICAL);
        t.setOnClickListener(v -> r.run());
        return t;
    }

    private void showMenu() {
        closeMenu();
        menu = new LinearLayout(this);
        menu.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xFFFFFFFF);
        bg.setCornerRadius(18 * dp);
        menu.setBackground(bg);
        menu.setElevation(12 * dp);
        int pad = (int) (6 * dp);
        menu.setPadding(0, pad, 0, pad);

        menu.addView(item("↶  ย้อนลูกศรล่าสุด", () -> { board.undo(); closeMenu(); }));
        menu.addView(item("✕  ลบลูกศรทั้งหมด", () -> { board.clearAll(); closeMenu(); }));
        menu.addView(item("●  สีลูกศร: " + COLOR_NAMES[colorIdx] + "  (แตะเพื่อเปลี่ยน)", () -> {
            colorIdx = (colorIdx + 1) % COLORS.length;
            board.arrowColor = COLORS[colorIdx];
            prefs.edit().putInt("color", colorIdx).apply();
            bubble.setState(board.mode, COLORS[colorIdx]);
            showMenu();
        }));
        menu.addView(item((autoClear ? "☑" : "☐") + "  ลบลูกศรเองเมื่อแตะเดินหมาก", () -> {
            autoClear = !autoClear;
            prefs.edit().putBoolean("autoClear", autoClear).apply();
            showMenu();
        }));
        menu.addView(item("⊞  ปรับกรอบให้ตรงกระดาน", () -> { closeMenu(); setMode(BoardView.CALIB); }));
        menu.addView(item("⏻  ปิดแอป", () -> { closeMenu(); stopSelf(); }));

        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
                overlayType(),
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.CENTER;
        menu.setOnTouchListener((v, e) -> {
            if (e.getActionMasked() == MotionEvent.ACTION_OUTSIDE) { closeMenu(); return true; }
            return false;
        });
        wm.addView(menu, lp);
    }

    private void closeMenu() {
        if (menu != null) {
            try { wm.removeView(menu); } catch (Exception ignored) { }
            menu = null;
        }
    }

    @Override
    public void onDestroy() {
        running = false;
        handler.removeCallbacksAndMessages(null);
        closeMenu();
        try { if (board != null) wm.removeView(board); } catch (Exception ignored) { }
        try { if (bubble != null) wm.removeView(bubble); } catch (Exception ignored) { }
        board = null;
        bubble = null;
        super.onDestroy();
    }
}
