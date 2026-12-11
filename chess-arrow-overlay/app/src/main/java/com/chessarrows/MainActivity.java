package com.chessarrows;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private float dp;
    private Button finder, appInfo;
    private Button perm, start, calib, stop, chess;
    private TextView status;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        dp = getResources().getDisplayMetrics().density;

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (20 * dp);
        col.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("Solar Arrow");
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 28);
        title.setTypeface(null, android.graphics.Typeface.BOLD);
        col.addView(title);

        TextView sub = new TextView(this);
        sub.setText("วาดลูกศรทับกระดานในแอป chess.com แบบสตรีมเมอร์");
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        sub.setPadding(0, (int) (4 * dp), 0, (int) (16 * dp));
        col.addView(sub);

        status = new TextView(this);
        status.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        status.setPadding(0, 0, 0, (int) (10 * dp));
        col.addView(status);

        perm = button("1. อนุญาตให้แสดงทับแอปอื่น", 0xFF3B8FE0, v -> {
            startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getPackageName())));
        });
        start = button("2. เปิดปุ่มลอย", 0xFFF5A524, v -> startOverlay(null));
        calib = button("ปรับกรอบให้ตรงกระดานใหม่", 0xFF5D6069, v -> startOverlay(OverlayService.ACTION_CALIB));
        chess = button("เปิดแอป chess.com", 0xFF3FAE5A, v -> {
            Intent i = getPackageManager().getLaunchIntentForPackage("com.chess");
            if (i != null) startActivity(i);
            else Toast.makeText(this, "ไม่พบแอป chess.com ในเครื่อง", Toast.LENGTH_SHORT).show();
        });
        stop = button("ปิดปุ่มลอย", 0xFFE0533F, v -> {
            startService(new Intent(this, OverlayService.class).setAction(OverlayService.ACTION_STOP));
            refresh();
        });
        col.addView(perm);
        finder = button("3. เปิดการตรวจจับกระดาน (การช่วยเหลือพิเศษ)", 0xFF7A5AF5, v -> {
            Toast.makeText(this, "เลือก \"Solar Arrow ตรวจจับกระดาน\" แล้วเปิดสวิตช์", Toast.LENGTH_LONG).show();
            startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
        });
        appInfo = button("ถ้าเปิดสวิตช์ไม่ได้: ไปหน้าข้อมูลแอป", 0xFF5D6069, v ->
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + getPackageName()))));
        col.addView(finder);
        col.addView(appInfo);
        col.addView(start);
        col.addView(calib);
        col.addView(chess);
        col.addView(stop);

        TextView help = new TextView(this);
        help.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        help.setLineSpacing(0, 1.25f);
        help.setPadding(0, (int) (18 * dp), 0, 0);
        help.setText(
                "วิธีใช้\n" +
                "• ครั้งแรก: กดข้อ 3 แล้วเปิด \"Solar Arrow ตรวจจับกระดาน\" (Android 13 ขึ้นไปถ้าสวิตช์กดไม่ได้ ให้ไปหน้าข้อมูลแอป > ⋮ มุมขวาบน > อนุญาตการตั้งค่าที่จำกัด แล้วกลับไปเปิดใหม่)\n" +
                "• เปิดเกมใน chess.com ให้เห็นกระดาน แล้วกดปุ่มลอยค้าง > ตรวจจับกระดานอัตโนมัติ แอปจะหากระดานเองและขึ้นตารางให้ดู ถ้าตรงแล้วแตะปุ่มลอยเพื่อยืนยัน\n" +
                "• ถ้าไม่ตรง ลากกรอบเองได้ ลากจุดมุมขวาล่างเพื่อย่อ/ขยาย\n" +
                "• แตะปุ่มลอย = เริ่มวาด (ปุ่มเป็นสีส้ม) ลากนิ้วจากช่องไปช่อง = ลูกศร ม้าได้ลูกศรตัว L อัตโนมัติ แตะช่องเดียว = ทำช่องสีแดง\n" +
                "• แตะปุ่มลอยอีกที หรือแตะนอกกระดาน = กลับไปเดินหมาก ลูกศรยังอยู่\n" +
                "• พอแตะเดินหมาก ลูกศรจะหายเองเหมือนในคลิป (ปิดได้ในเมนู)\n" +
                "• กดปุ่มลอยค้าง = เมนู: ย้อน ลบทั้งหมด เปลี่ยนสี ปรับกรอบ ปิดแอป\n" +
                "• ลากปุ่มลอยไปไว้ตรงไหนก็ได้\n\n" +
                "ลูกศรเห็นแค่บนจอเราเท่านั้น คู่แข่งไม่เห็น และแอปนี้ไม่ได้ช่วยคิดหมาก");
        col.addView(help);

        ScrollView sv = new ScrollView(this);
        sv.addView(col);
        setContentView(sv);

        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
    }

    private Button button(String label, int color, android.view.View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextColor(Color.WHITE);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(color);
        bg.setCornerRadius(14 * dp);
        b.setBackground(bg);
        b.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, (int) (56 * dp));
        lp.topMargin = (int) (10 * dp);
        b.setLayoutParams(lp);
        b.setOnClickListener(l);
        return b;
    }

    private void startOverlay(String action) {
        if (!Settings.canDrawOverlays(this)) {
            Toast.makeText(this, "กดข้อ 1 อนุญาตก่อน", Toast.LENGTH_SHORT).show();
            return;
        }
        Intent i = new Intent(this, OverlayService.class);
        if (action != null) i.setAction(action);
        startForegroundService(i);
        Intent chessApp = getPackageManager().getLaunchIntentForPackage("com.chess");
        if (chessApp != null) startActivity(chessApp);
        else moveTaskToBack(true);
    }

    @Override
    protected void onResume() {
        super.onResume();
        refresh();
    }

    private void refresh() {
        boolean ok = Settings.canDrawOverlays(this);
        perm.setEnabled(!ok);
        perm.setAlpha(ok ? .45f : 1f);
        perm.setText(ok ? "1. อนุญาตแล้ว ✓" : "1. อนุญาตให้แสดงทับแอปอื่น");
        start.setAlpha(ok ? 1f : .45f);
        status.setText((OverlayService.running ? "สถานะ: ปุ่มลอยเปิดอยู่" : "สถานะ: ปิดอยู่")
                + (BoardFinderService.instance != null ? " · ตรวจจับกระดานพร้อมใช้" : ""));
        boolean f = BoardFinderService.instance != null;
        finder.setText(f ? "3. การตรวจจับกระดานเปิดแล้ว ✓" : "3. เปิดการตรวจจับกระดาน (การช่วยเหลือพิเศษ)");
        finder.setAlpha(f ? .45f : 1f);
    }
}
