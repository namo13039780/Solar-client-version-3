package com.chessarrows;

import android.accessibilityservice.AccessibilityService;
import android.graphics.Rect;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;

import java.util.ArrayDeque;
import java.util.List;
import java.util.Locale;

/**
 * Finds the chess board by asking Android where the board's view is on screen.
 * Works even in apps that block screenshots. Reads only view positions, ids and class names, never text,
 * and only when the user taps "detect" in the menu.
 */
public class BoardFinderService extends AccessibilityService {
    static BoardFinderService instance;

    @Override
    protected void onServiceConnected() { instance = this; }

    @Override
    public boolean onUnbind(android.content.Intent i) {
        instance = null;
        return super.onUnbind(i);
    }

    @Override
    public void onDestroy() {
        instance = null;
        super.onDestroy();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent e) { }

    @Override
    public void onInterrupt() { }

    /** Result of a search: the board in screen pixels (or null) and a short report for debugging. */
    public static final class Result {
        public Rect board;
        public String report = "";
    }

    public Result findBoard(int screenW, int screenH) {
        Result res = new Result();
        StringBuilder rep = new StringBuilder();
        float bestScore = 0;
        int minSide = (int) (Math.min(screenW, screenH) * .45f);

        List<AccessibilityWindowInfo> windows = null;
        try { windows = getWindows(); } catch (Exception ignored) { }
        ArrayDeque<AccessibilityNodeInfo> roots = new ArrayDeque<>();
        if (windows != null)
            for (AccessibilityWindowInfo w : windows) {
                AccessibilityNodeInfo r = w.getRoot();
                if (r != null) roots.add(r);
            }
        if (roots.isEmpty()) {
            AccessibilityNodeInfo r = getRootInActiveWindow();
            if (r != null) roots.add(r);
        }

        Rect b = new Rect();
        int visited = 0;
        for (AccessibilityNodeInfo root : roots) {
            CharSequence pkg = root.getPackageName();
            if (pkg != null && pkg.toString().equals(getPackageName())) continue;
            rep.append("window ").append(pkg).append('\n');
            ArrayDeque<AccessibilityNodeInfo> q = new ArrayDeque<>();
            q.add(root);
            while (!q.isEmpty() && visited < 5000) {
                AccessibilityNodeInfo n = q.poll();
                visited++;
                n.getBoundsInScreen(b);
                int w = b.width(), h = b.height();
                String id = n.getViewIdResourceName();
                String cls = n.getClassName() == null ? "" : n.getClassName().toString();
                if (w >= minSide && h >= minSide * .8f) {
                    rep.append("  ").append(cls).append(' ').append(id).append(' ').append(b.toShortString()).append('\n');
                }
                float squareness = Math.min(w, h) / (float) Math.max(1, Math.max(w, h));
                if (Math.min(w, h) >= minSide && squareness > .96f) {
                    String name = ((id == null ? "" : id) + " " + cls).toLowerCase(Locale.ROOT);
                    float score = Math.min(w, h) / (float) screenW;
                    if (name.contains("board") || name.contains("chess")) score += 2;
                    if (name.contains("recycler") || name.contains("scroll") || name.contains("pager")) score -= 1;
                    if (score > bestScore) {
                        bestScore = score;
                        int side = Math.min(w, h);
                        res.board = new Rect(b.left + (w - side) / 2, b.top + (h - side) / 2,
                                b.left + (w - side) / 2 + side, b.top + (h - side) / 2 + side);
                    }
                }
                for (int i = 0; i < n.getChildCount(); i++) {
                    AccessibilityNodeInfo c = n.getChild(i);
                    if (c != null) q.add(c);
                }
            }
        }
        rep.append("visited ").append(visited).append(" nodes, picked ")
                .append(res.board == null ? "none" : res.board.toShortString());
        res.report = rep.toString();
        return res;
    }
}
