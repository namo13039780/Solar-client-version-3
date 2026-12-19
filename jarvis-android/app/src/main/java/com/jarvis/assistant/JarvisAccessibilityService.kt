package com.jarvis.assistant

import android.accessibilityservice.AccessibilityService
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

/**
 * Lets JARVIS press buttons and type in other apps when there is no API for it:
 * typing a search in TikTok (or any app), and pressing answer / hang-up buttons
 * on call screens. It only acts when a command asks it to.
 */
class JarvisAccessibilityService : AccessibilityService() {

    companion object {
        @Volatile var instance: JarvisAccessibilityService? = null
            private set
        private const val TAG = "JarvisA11y"

        val SEARCH_LABELS = listOf("search", "ค้นหา", "เสิร์ช", "find")
        val ANSWER_LABELS = listOf("answer", "accept", "รับสาย", "ตอบรับ", "รับ", "join call", "join", "เข้าร่วม")
        val DECLINE_LABELS = listOf("decline", "reject", "ปฏิเสธ", "ไม่รับ")
        val HANGUP_LABELS = listOf("end call", "hang up", "leave call", "leave", "disconnect", "end", "วางสาย", "จบการโทร", "ออกจากการโทร", "ออก", "ตัดการเชื่อมต่อ", "จบ")
    }

    private val main = Handler(Looper.getMainLooper())

    override fun onServiceConnected() { instance = this }

    private var badge: android.view.View? = null

    /**
     * A small "JARVIS" badge drawn as an accessibility overlay during calls.
     * Some Android versions only let an accessibility service share the mic with
     * a call app while the service has something on screen; it also tells you
     * JARVIS is still listening.
     */
    fun showCallBadge() {
        if (badge != null) return
        val wm = getSystemService(android.view.WindowManager::class.java)
        val d = resources.displayMetrics.density
        val v = android.widget.TextView(this).apply {
            text = "◉ JARVIS"
            textSize = 11f
            setTextColor(android.graphics.Color.parseColor("#4FD8FF"))
            setPadding((8 * d).toInt(), (3 * d).toInt(), (8 * d).toInt(), (3 * d).toInt())
            background = android.graphics.drawable.GradientDrawable().apply {
                setColor(android.graphics.Color.parseColor("#B303121A")); cornerRadius = 10 * d
            }
        }
        val lp = android.view.WindowManager.LayoutParams(
            android.view.WindowManager.LayoutParams.WRAP_CONTENT, android.view.WindowManager.LayoutParams.WRAP_CONTENT,
            android.view.WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            android.view.WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
            android.graphics.PixelFormat.TRANSLUCENT,
        ).apply { gravity = android.view.Gravity.TOP or android.view.Gravity.END; x = (8 * d).toInt(); y = (90 * d).toInt() }
        try { wm.addView(v, lp); badge = v } catch (e: Exception) { Log.w(TAG, "badge", e) }
    }

    fun hideCallBadge() {
        val v = badge ?: return
        try { getSystemService(android.view.WindowManager::class.java).removeView(v) } catch (_: Exception) {}
        badge = null
    }
    override fun onAccessibilityEvent(event: AccessibilityEvent?) {}
    override fun onInterrupt() {}
    override fun onDestroy() { hideCallBadge(); instance = null; super.onDestroy() }
    override fun onUnbind(intent: android.content.Intent?): Boolean { instance = null; return super.onUnbind(intent) }

    private fun roots(): List<AccessibilityNodeInfo> {
        val list = windows.mapNotNull { it.root }.toMutableList()
        rootInActiveWindow?.let { if (list.none { r -> r == it }) list.add(0, it) }
        return list
    }

    private fun walk(node: AccessibilityNodeInfo?, out: MutableList<AccessibilityNodeInfo>, depth: Int = 0) {
        if (node == null || depth > 40) return
        out.add(node)
        for (i in 0 until node.childCount) walk(node.getChild(i), out, depth + 1)
    }

    private fun allNodes(): List<AccessibilityNodeInfo> = mutableListOf<AccessibilityNodeInfo>().also { out -> roots().forEach { walk(it, out) } }

    private fun labelOf(n: AccessibilityNodeInfo): String =
        listOfNotNull(n.contentDescription?.toString(), n.text?.toString(), n.viewIdResourceName?.substringAfter("/")?.replace('_', ' '))
            .joinToString(" | ").lowercase()

    /** Clicks the first visible node whose text/description matches one of [labels] (earlier labels win). */
    fun clickByLabels(labels: List<String>, avoid: List<String> = emptyList()): Boolean {
        val nodes = allNodes().filter { it.isVisibleToUser }
        for (label in labels) {
            val l = label.lowercase()
            val match = nodes.firstOrNull { n ->
                val text = labelOf(n)
                text.isNotEmpty() && avoid.none { text.contains(it) } &&
                    (text.split(" | ").any { part -> part == l || part.startsWith("$l ") || (l.length > 3 && part.contains(l)) })
            } ?: continue
            if (click(match)) return true
        }
        return false
    }

    private fun click(node: AccessibilityNodeInfo): Boolean {
        var n: AccessibilityNodeInfo? = node
        while (n != null) {
            if (n.isClickable && n.isEnabled) return n.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            n = n.parent
        }
        return false
    }

    private fun currentPackage(): String? = rootInActiveWindow?.packageName?.toString()

    private fun findEditable(): AccessibilityNodeInfo? =
        allNodes().firstOrNull { it.isEditable && it.isVisibleToUser && it.isFocused }
            ?: allNodes().firstOrNull { it.isEditable && it.isVisibleToUser }

    /**
     * Opens [pkg] and types [query] into its search box: tap the search icon,
     * set the text, then press enter / the "Search" button.
     */
    fun searchInApp(pkg: String, query: String) {
        val launch = packageManager.getLaunchIntentForPackage(pkg)?.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK) ?: return
        startActivity(launch)
        var step = 0
        var tries = 0
        val tick = object : Runnable {
            override fun run() {
                if (++tries > 30) { Log.w(TAG, "search timed out at step $step"); return }
                if (currentPackage() != pkg) { main.postDelayed(this, 400); return }
                when (step) {
                    0 -> { // open the search screen (or go straight on if a search box is already there)
                        if (findEditable() != null || clickByLabels(SEARCH_LABELS)) step = 1
                        main.postDelayed(this, 700)
                    }
                    1 -> {
                        val edit = findEditable()
                        if (edit == null) { main.postDelayed(this, 400); return }
                        edit.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                        val args = Bundle().apply {
                            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, query)
                        }
                        edit.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
                        step = 2
                        main.postDelayed(this, 500)
                    }
                    2 -> {
                        val edit = findEditable()
                        var done = false
                        if (edit != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            done = edit.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.id)
                        }
                        if (!done) done = clickByLabels(listOf("search", "ค้นหา"))
                        Log.i(TAG, "search submitted=$done")
                    }
                }
            }
        }
        main.postDelayed(tick, 800)
    }

    fun clickAnswer() = clickByLabels(ANSWER_LABELS, avoid = DECLINE_LABELS)
    fun clickDecline() = clickByLabels(DECLINE_LABELS)
    fun clickHangUp() = clickByLabels(HANGUP_LABELS, avoid = listOf("speaker", "ลำโพง", "mute", "ปิดเสียง", "video", "วิดีโอ"))
}
