package com.chessarrows;

import android.app.Activity;
import android.content.Intent;
import android.media.projection.MediaProjectionManager;
import android.os.Bundle;

/** Invisible activity that asks Android for permission to take one screenshot, then hands it to the service. */
public class CaptureActivity extends Activity {
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        MediaProjectionManager mpm = getSystemService(MediaProjectionManager.class);
        try {
            startActivityForResult(mpm.createScreenCaptureIntent(), 1);
        } catch (Exception e) {
            finish();
        }
    }

    @Override
    protected void onActivityResult(int req, int code, Intent data) {
        if (code == RESULT_OK && data != null) {
            startService(new Intent(this, OverlayService.class)
                    .setAction(OverlayService.ACTION_DETECT)
                    .putExtra("code", code)
                    .putExtra("data", data));
        }
        finish();
        overridePendingTransition(0, 0);
    }
}
