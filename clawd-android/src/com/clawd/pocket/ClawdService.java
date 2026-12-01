package com.clawd.pocket;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.os.IBinder;
import android.provider.Settings;

import java.util.ArrayList;

/** Keeps the Clawds on screen while you use other apps. */
public class ClawdService extends Service {

    static final String ADD = "com.clawd.pocket.ADD";
    static final String WORK = "com.clawd.pocket.WORK";
    static final String HOME = "com.clawd.pocket.HOME";
    static final int MAX = 5;

    final ArrayList<ClawdView> pals = new ArrayList<ClawdView>();
    static boolean running;

    static void send(Context ctx, String action) {
        ctx.startService(new Intent(ctx, ClawdService.class).setAction(action));
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        startForeground(1, buildNotification());
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent != null && intent.getAction() != null ? intent.getAction() : ADD;
        if (!Settings.canDrawOverlays(this)) { stopSelf(); return START_NOT_STICKY; }
        if (HOME.equals(a)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (WORK.equals(a)) {
            if (pals.isEmpty()) addPal();
            for (ClawdView c : pals) c.startWork();
        } else {
            if (pals.size() < MAX) addPal();
            else for (ClawdView c : pals) c.hop();
        }
        return START_STICKY;
    }

    void addPal() {
        ClawdView c = new ClawdView(this, -1);
        c.show();
        c.hop();
        pals.add(c);
    }

    @Override
    public void onConfigurationChanged(Configuration cfg) {
        super.onConfigurationChanged(cfg);
        for (ClawdView c : pals) c.screenChanged();
    }

    @Override
    public void onDestroy() {
        for (ClawdView c : pals) c.hide();
        pals.clear();
        running = false;
        super.onDestroy();
    }

    PendingIntent pi(String action, int code) {
        Intent i = new Intent(this, ClawdService.class).setAction(action);
        return PendingIntent.getService(this, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @SuppressWarnings("deprecation")
    Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        PendingIntent openPi = PendingIntent.getActivity(this, 9, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("Clawd กำลังเดินเล่นบนจอ")
                .setContentText("แตะเพื่อเปิดแอป · ลาก Clawd ไปวางตรงไหนก็ได้")
                .setColor(0xFFD97757)
                .setOngoing(true)
                .setPriority(Notification.PRIORITY_LOW)
                .setContentIntent(openPi)
                .addAction(0, "ทำงาน", pi(WORK, 1))
                .addAction(0, "+ เพื่อน", pi(ADD, 2))
                .addAction(0, "เก็บกลับบ้าน", pi(HOME, 3))
                .build();
    }
}
