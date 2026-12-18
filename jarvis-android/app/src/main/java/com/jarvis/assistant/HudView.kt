package com.jarvis.assistant

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.util.AttributeSet
import android.view.View
import android.view.animation.LinearInterpolator
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/** Animated holographic HUD ring that reacts to JARVIS's state and voice level. */
class HudView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null) : View(context, attrs) {

    private val cyan = Color.parseColor("#4FD8FF")
    private val amber = Color.parseColor("#FFB300")
    private val glow = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; maskFilter = BlurMaskFilter(18f, BlurMaskFilter.Blur.NORMAL) }
    private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.BUTT }
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE; textAlign = Paint.Align.CENTER
        typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD); letterSpacing = 0.12f
        setShadowLayer(14f, 0f, 0f, cyan)
    }
    private val rect = RectF()

    var showTitle = true
    var state: JarvisState = JarvisState.OFF
        set(v) { field = v; invalidate() }
    private var level = 0f
    private var t = 0f

    private val anim = ValueAnimator.ofFloat(0f, 360f).apply {
        duration = 12000; repeatCount = ValueAnimator.INFINITE; interpolator = LinearInterpolator()
        addUpdateListener { t = it.animatedValue as Float; level *= 0.92f; invalidate() }
    }

    init { setLayerType(LAYER_TYPE_SOFTWARE, null) }

    fun setLevel(v: Float) { level = maxOf(level, v) }

    override fun onAttachedToWindow() { super.onAttachedToWindow(); anim.start() }
    override fun onDetachedFromWindow() { anim.cancel(); super.onDetachedFromWindow() }

    private fun speed(): Float = when (state) {
        JarvisState.OFF -> 0.25f
        JarvisState.STANDBY -> 1f
        JarvisState.LISTENING, JarvisState.ACKNOWLEDGING -> 2.2f
        JarvisState.THINKING -> 4f
        JarvisState.SPEAKING -> 2.6f
    }

    override fun onDraw(c: Canvas) {
        val cx = width / 2f
        val cy = height / 2f
        val r = min(width, height) / 2f * 0.92f
        val s = t * speed()
        val active = state != JarvisState.OFF
        val alpha = if (active) 255 else 110
        val pulse = 1f + level * 0.08f

        // outer thin ring + glow
        stroke.color = cyan; stroke.alpha = alpha; stroke.strokeWidth = r * 0.012f
        glow.color = cyan; glow.alpha = if (active) 120 else 40; glow.strokeWidth = r * 0.03f
        c.drawCircle(cx, cy, r, glow)
        c.drawCircle(cx, cy, r, stroke)

        // outer ticks
        stroke.strokeWidth = r * 0.012f
        for (i in 0 until 72) {
            val a = Math.toRadians((i * 5.0) - s * 0.3)
            val long = i % 6 == 0
            val r1 = r * 0.90f
            val r2 = r * (if (long) 0.82f else 0.86f)
            stroke.alpha = if (long) alpha else alpha / 2
            c.drawLine(cx + r1 * cos(a).toFloat(), cy + r1 * sin(a).toFloat(), cx + r2 * cos(a).toFloat(), cy + r2 * sin(a).toFloat(), stroke)
        }

        // thick segmented band (rotating)
        val band = r * 0.66f * pulse
        rect.set(cx - band, cy - band, cx + band, cy + band)
        stroke.strokeWidth = r * 0.16f
        for (i in 0 until 3) {
            stroke.color = cyan; stroke.alpha = (alpha * 0.55f).toInt()
            c.drawArc(rect, s + i * 120f, 95f, false, stroke)
        }
        glow.alpha = (if (active) 90 else 30); glow.strokeWidth = r * 0.16f
        c.drawArc(rect, s, 95f, false, glow)

        // amber accent arc (counter-rotating)
        val ar = r * 0.53f
        rect.set(cx - ar, cy - ar, cx + ar, cy + ar)
        stroke.color = amber; stroke.alpha = alpha; stroke.strokeWidth = r * 0.025f
        c.drawArc(rect, -s * 1.4f + 200f, 50f, false, stroke)

        // small dots on the band
        fill.color = Color.parseColor("#FFE066"); fill.alpha = alpha
        for (i in 0 until 5) {
            val a = Math.toRadians((s + 20 + i * 8).toDouble())
            c.drawCircle(cx + band * cos(a).toFloat(), cy + band * sin(a).toFloat(), r * 0.012f, fill)
        }

        // inner rings
        stroke.color = cyan; stroke.alpha = alpha; stroke.strokeWidth = r * 0.02f
        c.drawCircle(cx, cy, r * 0.46f, stroke)
        stroke.strokeWidth = r * 0.008f; stroke.alpha = alpha / 2
        c.drawCircle(cx, cy, r * 0.40f, stroke)

        // core glow reacts to voice level
        val core = r * (0.12f + level * 0.12f)
        fill.color = cyan; fill.alpha = if (active) (60 + level * 150).toInt().coerceAtMost(220) else 30
        c.drawCircle(cx, cy, core * 2.2f, fill.apply { maskFilter = BlurMaskFilter(core, BlurMaskFilter.Blur.NORMAL) })
        fill.maskFilter = null

        if (showTitle) {
            text.textSize = r * 0.15f
            text.alpha = alpha
            c.drawText("J.A.R.V.I.S.", cx, cy + text.textSize * 0.35f, text)
        }
    }
}
