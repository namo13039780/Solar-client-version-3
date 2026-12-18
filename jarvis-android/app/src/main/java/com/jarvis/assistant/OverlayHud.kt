package com.jarvis.assistant

import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.provider.Settings
import android.view.Gravity
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView

/** A small floating HUD shown over any app while JARVIS is awake. */
class OverlayHud(private val context: Context) : JarvisBus.Listener {

    private val wm = context.getSystemService(WindowManager::class.java)
    private var root: LinearLayout? = null
    private var hud: HudView? = null
    private var label: TextView? = null

    private fun dp(v: Int) = (v * context.resources.displayMetrics.density).toInt()

    fun show() {
        if (root != null || !Settings.canDrawOverlays(context)) return
        val h = HudView(context).apply { showTitle = false; state = JarvisBus.state }
        val l = TextView(context).apply {
            setTextColor(Color.parseColor("#D8F6FF")); textSize = 14f; gravity = Gravity.CENTER
            setPadding(dp(14), dp(6), dp(14), dp(6)); maxLines = 3
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#CC03121A")); cornerRadius = dp(10).toFloat()
                setStroke(dp(1), Color.parseColor("#4FD8FF"))
            }
        }
        val box = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL
            addView(h, LinearLayout.LayoutParams(dp(110), dp(110)))
            addView(l, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        }
        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT,
        ).apply { gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL; y = dp(60) }
        try {
            wm.addView(box, lp)
            root = box; hud = h; label = l
            l.text = statusText(JarvisBus.state)
            JarvisBus.add(this)
        } catch (_: Exception) {}
    }

    fun hide() {
        val r = root ?: return
        JarvisBus.remove(this)
        try { wm.removeView(r) } catch (_: Exception) {}
        root = null; hud = null; label = null
    }

    private fun statusText(s: JarvisState) = when (s) {
        JarvisState.ACKNOWLEDGING -> "ครับท่าน?"
        JarvisState.LISTENING -> "กำลังฟัง…"
        JarvisState.THINKING -> "กำลังประมวลผล…"
        JarvisState.SPEAKING -> JarvisBus.lastReply
        else -> ""
    }

    override fun onState(state: JarvisState) {
        hud?.state = state
        label?.text = statusText(state)
    }

    override fun onHeard(text: String) {
        if (JarvisBus.state == JarvisState.LISTENING || JarvisBus.state == JarvisState.THINKING) label?.text = "“$text”"
    }

    override fun onReply(text: String) { label?.text = text }
    override fun onLevel(level: Float) { hud?.setLevel(level) }
}
