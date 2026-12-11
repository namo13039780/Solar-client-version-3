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
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.util.DisplayMetrics;
import android.widget.Toast;
import java.nio.ByteBuffer;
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
    public static final String ACTION_DETECT = "com.chessarrows.DETECT";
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
        if (ACTION_DETECT.equals(action) && board != null) {
            startDetect(intent);
            return START_STICKY;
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

    private void startAsForeground() { startAsForeground(false); }

    private void startAsForeground(boolean capturing) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel("overlay", "ปุ่มลอยวาดลูกศร", NotificationManager.IMPORTANCE_LOW);
        nm.createNotificationChannel(ch);
        PendingIntent stop = PendingIntent.getService(this, 1,
                new Intent(this, OverlayService.class).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent open = PendingIntent.getActivity(this, 2,
                new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, "overlay")
                .setSmallIcon(android.R.drawable.ic_menu_edit)
                .setContentTitle("Solar Arrow เปิดอยู่")
                .setContentText("แตะปุ่มลอยเพื่อวาด · กดค้างเพื่อเปิดเมนู")
                .setContentIntent(open)
                .addAction(new Notification.Action.Builder(null, "ปิด", stop).build())
                .setOngoing(true)
                .build();
        if (Build.VERSION.SDK_INT >= 34)
            startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                    | (capturing ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION : 0));
        else if (Build.VERSION.SDK_INT >= 29)
            startForeground(1, n, capturing ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION : 0);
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

        menu.addView(item("🔍  ตรวจจับกระดานอัตโนมัติ", () -> { closeMenu(); findBoardByViews(); }));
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
        menu.addView(item("📷  ตรวจจับจากภาพหน้าจอ (แอปอื่น)", () -> { closeMenu(); requestDetect(); }));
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

    // ---------- automatic board detection ----------
    private MediaProjection projection;
    private VirtualDisplay vdisplay;
    private ImageReader reader;
    private int[] frame;
    private int frameW, frameH;
    private boolean detecting;
    private final Runnable finishRunnable = this::finishCapture;
    private int frameCount, blackCount;
    private long lastConvert;
    private View ticker;
    private boolean tickOn;
    // Some phones only send a new screenshot frame when something on screen changes,
    // and the very first frame is often black. A 2px dot that flickers keeps frames coming.
    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (ticker == null) return;
            tickOn = !tickOn;
            ticker.setBackgroundColor(tickOn ? 0x03000000 : 0x02000000);
            handler.postDelayed(this, 60);
        }
    };

    /** Main detection: ask Android where the board view is (works in apps that block screenshots). */
    private void findBoardByViews() {
        BoardFinderService f = BoardFinderService.instance;
        if (f == null) {
            toast("ต้องเปิด \"Solar Arrow ตรวจจับกระดาน\" ในการช่วยเหลือพิเศษก่อน (ทำครั้งเดียว)");
            try {
                startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (Exception ignored) { }
            return;
        }
        DisplayMetrics dm = new DisplayMetrics();
        wm.getDefaultDisplay().getRealMetrics(dm);
        BoardFinderService.Result r;
        try {
            r = f.findBoard(dm.widthPixels, dm.heightPixels);
        } catch (Exception e) {
            toast("ตรวจจับไม่สำเร็จ: " + e.getMessage());
            return;
        }
        if (r.board != null) {
            board.setScreenRect(r.board.left, r.board.top, r.board.width());
            setMode(BoardView.CALIB);
            toast("เจอกระดานแล้ว ✓ ถ้าตรงแล้วแตะปุ่มลอยเพื่อยืนยัน");
        } else {
            String saved = saveReport(r.report);
            toast("หากระดานไม่เจอ เปิดเกมให้เห็นกระดานแล้วลองใหม่ หรือลากกรอบเอง"
                    + (saved != null ? "\nบันทึกรายงานไว้ที่ " + saved + " ส่งให้ผู้พัฒนาได้" : ""));
            setMode(BoardView.CALIB);
        }
    }

    private String saveReport(String text) {
        if (Build.VERSION.SDK_INT < 29) return null;
        try {
            android.content.ContentValues cv = new android.content.ContentValues();
            cv.put(android.provider.MediaStore.Downloads.DISPLAY_NAME, "solar-arrow-report-" + System.currentTimeMillis() + ".txt");
            cv.put(android.provider.MediaStore.Downloads.MIME_TYPE, "text/plain");
            cv.put(android.provider.MediaStore.Downloads.RELATIVE_PATH, "Download/SolarArrowDebug");
            android.net.Uri uri = getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
            if (uri == null) return null;
            try (java.io.OutputStream os = getContentResolver().openOutputStream(uri)) {
                os.write(text.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            }
            return "ดาวน์โหลด/SolarArrowDebug";
        } catch (Exception e) {
            return null;
        }
    }

    private void requestDetect() {
        if (detecting) return;
        Intent i = new Intent(this, CaptureActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(i);
        } catch (Exception e) {
            toast("เปิดหน้าขออนุญาตจับภาพหน้าจอไม่ได้");
        }
    }

    private void startDetect(Intent data) {
        if (detecting) return;
        detecting = true;
        try {
            startAsForeground(true);
        } catch (Exception e) {
            detecting = false;
            toast("ระบบไม่อนุญาตให้จับภาพหน้าจอ");
            return;
        }
        // hide our own drawings so they are not in the screenshot
        board.setVisibility(View.INVISIBLE);
        bubble.setVisibility(View.INVISIBLE);
        int code = data.getIntExtra("code", 0);
        Intent result = data.getParcelableExtra("data");
        // wait for the permission dialog to disappear
        handler.postDelayed(() -> beginCapture(code, result), 1000);
    }

    private void beginCapture(int code, Intent result) {
        try {
            MediaProjectionManager mpm = getSystemService(MediaProjectionManager.class);
            projection = mpm.getMediaProjection(code, result);
            projection.registerCallback(new MediaProjection.Callback() {
                @Override
                public void onStop() { handler.post(OverlayService.this::endCapture); }
            }, handler);
            DisplayMetrics dm = new DisplayMetrics();
            wm.getDefaultDisplay().getRealMetrics(dm);
            frameW = dm.widthPixels;
            frameH = dm.heightPixels;
            frame = null;
            frameCount = blackCount = 0;
            lastConvert = 0;
            reader = ImageReader.newInstance(frameW, frameH, PixelFormat.RGBA_8888, 2);
            reader.setOnImageAvailableListener(r -> {
                Image img = null;
                try {
                    img = r.acquireLatestImage();
                    long now = android.os.SystemClock.uptimeMillis();
                    if (img != null && now - lastConvert > 150) {
                        lastConvert = now;
                        int[] pxs = toPixels(img);
                        frameCount++;
                        if (isMostlyBlack(pxs)) blackCount++;
                        else frame = pxs;
                    }
                } catch (Exception ignored) {
                } finally {
                    if (img != null) img.close();
                }
            }, handler);
            vdisplay = projection.createVirtualDisplay("chess-detect", frameW, frameH, dm.densityDpi,
                    DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, reader.getSurface(), null, handler);
            startTicker();
            handler.postDelayed(finishRunnable, 1800);
        } catch (Exception e) {
            toast("จับภาพหน้าจอไม่สำเร็จ: " + e.getMessage());
            endCapture();
        }
    }

    private int[] toPixels(Image img) {
        Image.Plane p = img.getPlanes()[0];
        ByteBuffer buf = p.getBuffer();
        int ps = p.getPixelStride(), rs = p.getRowStride();
        int w = img.getWidth(), h = img.getHeight();
        int[] out = new int[w * h];
        byte[] row = new byte[rs];
        for (int y = 0; y < h; y++) {
            buf.position(y * rs);
            buf.get(row, 0, Math.min(rs, buf.remaining()));
            int o = y * w;
            for (int x = 0; x < w; x++) {
                int i = x * ps;
                out[o + x] = 0xFF000000 | ((row[i] & 255) << 16) | ((row[i + 1] & 255) << 8) | (row[i + 2] & 255);
            }
        }
        frameW = w;
        frameH = h;
        return out;
    }

    private void startTicker() {
        ticker = new View(this);
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(2, 2, overlayType(),
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        try { wm.addView(ticker, lp); } catch (Exception e) { ticker = null; return; }
        handler.post(tick);
    }

    private void stopTicker() {
        handler.removeCallbacks(tick);
        if (ticker != null) {
            try { wm.removeView(ticker); } catch (Exception ignored) { }
            ticker = null;
        }
    }

    private void finishCapture() {
        final int[] px = frame;
        final int w = frameW, h = frameH;
        final int frames = frameCount, blacks = blackCount;
        endCapture();
        if (px == null) {
            if (frames == 0) toast("ไม่ได้ภาพหน้าจอเลย ลองใหม่อีกครั้ง");
            else toast("ได้ภาพหน้าจอเป็นสีดำทั้งหมด (" + blacks + " ภาพ) แอปที่เปิดอยู่อาจห้ามจับภาพหน้าจอ ให้ลากกรอบเองแทน");
            setMode(BoardView.CALIB);
            return;
        }
        new Thread(() -> {
            int[] r = null;
            try { r = BoardDetector.detect(px, w, h); } catch (Exception ignored) { }
            final int[] res = r;
            final String saved = res == null ? saveDebugImage(px, w, h) : null;
            handler.post(() -> {
                if (board == null) return;
                if (res == null) {
                    String msg = "หากระดานไม่เจอ ลากกรอบเองได้";
                    if (saved != null) msg += "\nบันทึกภาพไว้ที่ " + saved + " ส่งภาพนี้ให้ผู้พัฒนาได้";
                    toast(msg);
                } else {
                    board.setScreenRect(res[0], res[1], res[2]);
                    toast("เจอกระดานแล้ว ✓ ถ้าตรงแล้วแตะปุ่มลอยเพื่อยืนยัน");
                }
                setMode(BoardView.CALIB);
            });
        }).start();
    }

    private static boolean isMostlyBlack(int[] px) {
        int dark = 0, n = 0;
        for (int i = 0; i < px.length; i += 97) {
            int c = px[i];
            if (((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255) < 36) dark++;
            n++;
        }
        return dark > n * .97f;
    }

    /** Saves the screenshot that failed detection to Pictures/SolarArrowDebug so the user can send it. */
    private String saveDebugImage(int[] px, int w, int h) {
        if (Build.VERSION.SDK_INT < 29) return null;
        try {
            android.graphics.Bitmap bmp = android.graphics.Bitmap.createBitmap(px, w, h, android.graphics.Bitmap.Config.ARGB_8888);
            android.content.ContentValues cv = new android.content.ContentValues();
            String name = "solar-arrow-debug-" + System.currentTimeMillis() + ".png";
            cv.put(android.provider.MediaStore.Images.Media.DISPLAY_NAME, name);
            cv.put(android.provider.MediaStore.Images.Media.MIME_TYPE, "image/png");
            cv.put(android.provider.MediaStore.Images.Media.RELATIVE_PATH, "Pictures/SolarArrowDebug");
            android.net.Uri uri = getContentResolver().insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
            if (uri == null) return null;
            try (java.io.OutputStream os = getContentResolver().openOutputStream(uri)) {
                bmp.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, os);
            }
            bmp.recycle();
            return "รูปภาพ/SolarArrowDebug";
        } catch (Exception e) {
            return null;
        }
    }

    private void endCapture() {
        handler.removeCallbacks(finishRunnable);
        stopTicker();
        try { if (vdisplay != null) vdisplay.release(); } catch (Exception ignored) { }
        try { if (reader != null) reader.close(); } catch (Exception ignored) { }
        try { if (projection != null) projection.stop(); } catch (Exception ignored) { }
        vdisplay = null;
        reader = null;
        projection = null;
        if (board != null) board.setVisibility(View.VISIBLE);
        if (bubble != null) bubble.setVisibility(View.VISIBLE);
        if (detecting) {
            detecting = false;
            try { startAsForeground(false); } catch (Exception ignored) { }
        }
    }

    private void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_LONG).show(); }

    @Override
    public void onDestroy() {
        endCapture();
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
