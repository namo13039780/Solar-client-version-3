package com.clawd.pocket;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

public class MainActivity extends Activity {

    static final int BG = 0xFF17302F, INK = 0xFFF6EFE6, ORANGE = 0xFFD97757, PANEL = 0xFF21403E;
    boolean waitingForPermission;
    String pendingAction = ClawdService.ADD;
    TextView note;

    float dp;

    int px(float v) { return Math.round(v * dp); }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        dp = getResources().getDisplayMetrics().density;
        getWindow().setStatusBarColor(BG);
        getWindow().setNavigationBarColor(BG);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(px(24), px(40), px(24), px(32));
        col.setBackgroundColor(BG);

        ImageView icon = new ImageView(this);
        icon.setImageResource(R.mipmap.ic_launcher);
        col.addView(icon, new LinearLayout.LayoutParams(px(96), px(96)));

        TextView title = new TextView(this);
        title.setText("Clawd บนมือถือ");
        title.setTextColor(INK);
        title.setTextSize(32);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setPadding(0, px(16), 0, px(8));
        col.addView(title);

        TextView body = new TextView(this);
        body.setText("ปล่อย Clawd ออกไปเดินเล่นบนหน้าจอ ออกจากแอปไปแล้วก็ยังเห็นอยู่\n\n"
                + "• เดินไปมา หยิบโน้ตบุ๊กขึ้นมานั่งเขียนโค้ด งีบหลับ โบกมือ\n"
                + "• แตะ Clawd = กระโดดดีใจ\n"
                + "• กดค้างแล้วลาก = อุ้มไปวางตรงไหนของจอก็ได้\n"
                + "• สั่งงานหรือเก็บกลับบ้านได้จากแถบแจ้งเตือน");
        body.setTextColor(0xD9F6EFE6);
        body.setTextSize(16);
        body.setLineSpacing(0, 1.25f);
        col.addView(body);

        col.addView(button("ปล่อย Clawd ออกไปเดินเล่น", ORANGE, 0xFF2B120A, ClawdService.ADD), lpButton(28));
        col.addView(button("ให้ Clawd ทำงาน", PANEL, INK, ClawdService.WORK), lpButton(10));
        col.addView(button("+ เพิ่มเพื่อน Clawd", PANEL, INK, ClawdService.ADD), lpButton(10));
        col.addView(button("เก็บ Clawd กลับบ้าน", PANEL, INK, ClawdService.HOME), lpButton(10));

        note = new TextView(this);
        note.setTextColor(0xB3F6EFE6);
        note.setTextSize(14);
        note.setPadding(0, px(20), 0, 0);
        col.addView(note);

        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(BG);
        sv.setFillViewport(true);
        sv.addView(col);
        setContentView(sv);
    }

    LinearLayout.LayoutParams lpButton(int top) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, px(56));
        lp.topMargin = px(top);
        return lp;
    }

    Button button(String label, int bg, int fg, final String action) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(17);
        b.setTextColor(fg);
        b.setGravity(Gravity.CENTER);
        GradientDrawable d = new GradientDrawable();
        d.setColor(bg);
        d.setCornerRadius(px(16));
        b.setBackground(d);
        b.setStateListAnimator(null);
        b.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { act(action); }
        });
        return b;
    }

    void act(String action) {
        if (ClawdService.HOME.equals(action)) {
            if (ClawdService.running) ClawdService.send(this, action);
            note.setText("Clawd กลับบ้านแล้ว ไว้เจอกันใหม่");
            return;
        }
        if (!Settings.canDrawOverlays(this)) {
            waitingForPermission = true;
            pendingAction = action;
            note.setText("เปิดสวิตช์ \"แสดงทับแอปอื่น\" ให้ Clawd Pocket แล้วกดย้อนกลับมา");
            startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName())));
            return;
        }
        ClawdService.send(this, action);
        note.setText("Clawd ออกไปแล้ว! ลองกดปุ่มโฮมดูสิ");
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (waitingForPermission && Settings.canDrawOverlays(this)) {
            waitingForPermission = false;
            ClawdService.send(this, pendingAction);
            note.setText("Clawd ออกไปแล้ว! ลองกดปุ่มโฮมดูสิ");
        }
    }
}
