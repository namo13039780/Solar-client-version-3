package com.chessarrows;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.view.View;

/** The round floating button. Its colour shows the current mode. */
public class BubbleView extends View {
    private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private int mode = BoardView.PASS;
    private int accent = 0xFFF5A524;

    public BubbleView(Context c) { super(c); }

    public void setState(int mode, int accent) {
        this.mode = mode;
        this.accent = accent;
        invalidate();
    }

    @Override
    protected void onDraw(Canvas cv) {
        float w = getWidth(), r = w / 2f;
        p.setStyle(Paint.Style.FILL);
        p.setColor(0x55000000);
        cv.drawCircle(r, r + r * .06f, r * .92f, p);
        int bg = mode == BoardView.DRAW ? accent : mode == BoardView.CALIB ? 0xFF3B8FE0 : 0xFF2A2D35;
        p.setColor(bg);
        cv.drawCircle(r, r, r * .88f, p);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(r * .08f);
        p.setColor(0xFFFFFFFF);
        cv.drawCircle(r, r, r * .88f, p);

        if (mode == BoardView.CALIB) {
            // check mark = "done"
            p.setStrokeWidth(r * .16f);
            p.setStrokeCap(Paint.Cap.ROUND);
            path.reset();
            path.moveTo(r * .55f, r * 1.02f);
            path.lineTo(r * .88f, r * 1.32f);
            path.lineTo(r * 1.45f, r * .7f);
            cv.drawPath(path, p);
            return;
        }
        // L-shaped arrow icon
        int ic = mode == BoardView.DRAW ? 0xFFFFFFFF : accent;
        p.setColor(ic);
        p.setStrokeWidth(r * .17f);
        p.setStrokeCap(Paint.Cap.BUTT);
        p.setStrokeJoin(Paint.Join.MITER);
        path.reset();
        path.moveTo(r * .62f, r * 1.45f);
        path.lineTo(r * .62f, r * .78f);
        path.lineTo(r * 1.08f, r * .78f);
        cv.drawPath(path, p);
        p.setStyle(Paint.Style.FILL);
        path.reset();
        path.moveTo(r * 1.5f, r * .78f);
        path.lineTo(r * 1.06f, r * .5f);
        path.lineTo(r * 1.06f, r * 1.06f);
        path.close();
        cv.drawPath(path, p);
    }
}
