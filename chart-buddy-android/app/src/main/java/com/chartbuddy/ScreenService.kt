package com.chartbuddy

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.DisplayMetrics
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.max

/**
 * ดูจอแบบสดผ่าน MediaProjection + ปุ่มลอย "AI"
 * จอจะถูกส่งให้ Claude เฉพาะตอนแตะปุ่ม (หรือตามรอบอัตโนมัติที่ผู้ใช้ตั้งเอง)
 */
class ScreenService : Service() {

    companion object {
        const val ACTION_START = "start"
        const val ACTION_STOP = "stop"
        const val EXTRA_CODE = "code"
        const val EXTRA_DATA = "data"
        private const val CHANNEL = "watch"
        private const val NOTIF_ID = 1
        @Volatile var running = false
    }

    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()

    private var projection: MediaProjection? = null
    private var display: VirtualDisplay? = null
    private var reader: ImageReader? = null
    private var latest: Image? = null

    private lateinit var wm: WindowManager
    private var bubble: TextView? = null
    private var bubbleParams: WindowManager.LayoutParams? = null
    private var panel: View? = null

    private var busy = false
    private var last: Verdict? = null
    private var autoMinutes = 0

    private val green = Color.parseColor("#00A86B")
    private val red = Color.parseColor("#D6224F")
    private val amber = Color.parseColor("#B7791F")
    private val ink = Color.parseColor("#0B0B0B")

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> { stopEverything(); return START_NOT_STICKY }
            ACTION_START -> start(intent)
        }
        return START_NOT_STICKY
    }

    private fun start(intent: Intent) {
        if (running) return
        createChannel()
        val notif = notification("กำลังดูจอ — แตะปุ่มลอย AI เพื่อวิเคราะห์")
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
        } else {
            startForeground(NOTIF_ID, notif)
        }

        val code = intent.getIntExtra(EXTRA_CODE, 0)
        @Suppress("DEPRECATION")
        val data: Intent? = if (Build.VERSION.SDK_INT >= 33)
            intent.getParcelableExtra(EXTRA_DATA, Intent::class.java) else intent.getParcelableExtra(EXTRA_DATA)
        if (data == null) { stopEverything(); return }

        val mpm = getSystemService(MediaProjectionManager::class.java)
        val mp = mpm.getMediaProjection(code, data) ?: run { stopEverything(); return }
        projection = mp
        mp.registerCallback(object : MediaProjection.Callback() {
            override fun onStop() { main.post { stopEverything() } }
        }, main)

        // ขนาดภาพ: ย่อให้ด้านยาวไม่เกิน ~1600px ประหยัดแรมและค่า API
        wm = getSystemService(WindowManager::class.java)
        val metrics = DisplayMetrics()
        @Suppress("DEPRECATION")
        wm.defaultDisplay.getRealMetrics(metrics)
        val scale = minOf(1f, 1600f / max(metrics.widthPixels, metrics.heightPixels))
        val w = (metrics.widthPixels * scale).toInt()
        val h = (metrics.heightPixels * scale).toInt()

        val r = ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 3)
        r.setOnImageAvailableListener({ rd ->
            val img = try { rd.acquireLatestImage() } catch (e: Exception) { null }
            if (img != null) { latest?.close(); latest = img }
        }, main)
        reader = r
        display = mp.createVirtualDisplay(
            "chartbuddy", w, h, metrics.densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, r.surface, null, main
        )

        val p = getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE)
        autoMinutes = MainActivity.AUTO_MIN.getOrElse(p.getInt("auto", 0)) { 0 }

        running = true
        showBubble()
        scheduleAuto()
    }

    // ---------- ปุ่มลอย ----------

    @SuppressLint("ClickableViewAccessibility")
    private fun showBubble() {
        val size = dp(58)
        val b = TextView(this).apply {
            text = "AI"; textSize = 18f; setTextColor(Color.WHITE); gravity = Gravity.CENTER
            setTypeface(typeface, Typeface.BOLD)
            background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(ink); setStroke(dp(3), green) }
            elevation = dp(6).toFloat()
        }
        val lp = WindowManager.LayoutParams(
            size, size,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        ).apply { gravity = Gravity.TOP or Gravity.START; x = dp(12); y = dp(220) }

        var downX = 0f; var downY = 0f; var startX = 0; var startY = 0; var moved = false
        val longPress = Runnable { if (!moved) stopEverything() }
        b.setOnTouchListener { _, e ->
            when (e.action) {
                MotionEvent.ACTION_DOWN -> {
                    downX = e.rawX; downY = e.rawY; startX = lp.x; startY = lp.y; moved = false
                    main.postDelayed(longPress, 900)
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = e.rawX - downX; val dy = e.rawY - downY
                    if (abs(dx) > dp(8) || abs(dy) > dp(8)) { moved = true; main.removeCallbacks(longPress) }
                    if (moved) { lp.x = startX + dx.toInt(); lp.y = startY + dy.toInt(); wm.updateViewLayout(b, lp) }
                }
                MotionEvent.ACTION_UP -> {
                    main.removeCallbacks(longPress)
                    if (!moved && running) {
                        if (panel != null) hidePanel() else captureAndAnalyze()
                    }
                }
            }
            true
        }
        wm.addView(b, lp)
        bubble = b; bubbleParams = lp
    }

    private fun setBubble(label: String, ring: Int) {
        bubble?.text = label
        (bubble?.background as? GradientDrawable)?.setStroke(dp(3), ring)
    }

    // ---------- จับภาพ + วิเคราะห์ ----------

    private fun captureAndAnalyze() {
        if (busy || !running) return
        busy = true
        hidePanel()
        bubble?.visibility = View.INVISIBLE
        // รอให้เฟรมใหม่ (ที่ไม่มีปุ่มลอย) มาถึงก่อน
        main.postDelayed({
            val jpeg = grabJpeg()
            bubble?.visibility = View.VISIBLE
            if (jpeg == null) {
                busy = false
                showError("ยังไม่ได้ภาพจอ ลองแตะอีกครั้ง"); return@postDelayed
            }
            setBubble("…", amber)
            updateNotif("Claude กำลังอ่านกราฟ…")
            val p = getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE)
            val key = p.getString("key", "") ?: ""
            val ticker = p.getString("ticker", "") ?: ""
            val note = p.getString("note", "") ?: ""
            val style = MainActivity.STYLES.getOrElse(p.getInt("style", 0)) { "" }
            val pos = MainActivity.POSITIONS.getOrElse(p.getInt("pos", 0)) { "" }
            val prev = last
            worker.execute {
                val result = try {
                    Result.success(ClaudeAnalyzer(key).analyze(jpeg, ticker, style, pos, note, prev))
                } catch (e: AnalyzeException) {
                    Result.failure(e)
                } catch (e: Exception) {
                    Result.failure(AnalyzeException("เชื่อมต่อไม่ได้: ${e.javaClass.simpleName}"))
                }
                main.post {
                    busy = false
                    if (!running) return@post
                    result.onSuccess { v ->
                        last = v
                        setBubble(v.thai, colorFor(v.signal))
                        updateNotif("${v.thai} · มั่นใจ ${v.confidence}% ${v.asset}".trim())
                        showPanel(v)
                    }.onFailure { e ->
                        setBubble("AI", green)
                        updateNotif("กำลังดูจอ — แตะปุ่มลอย AI เพื่อวิเคราะห์")
                        showError(e.message ?: "เกิดข้อผิดพลาด")
                    }
                }
            }
        }, 350)
    }

    private fun grabJpeg(): ByteArray? {
        val img = latest ?: return null
        return try {
            val plane = img.planes[0]
            val pixelStride = plane.pixelStride
            val rowPadding = plane.rowStride - pixelStride * img.width
            val full = Bitmap.createBitmap(img.width + rowPadding / pixelStride, img.height, Bitmap.Config.ARGB_8888)
            plane.buffer.rewind()
            full.copyPixelsFromBuffer(plane.buffer)
            val bmp = Bitmap.createBitmap(full, 0, 0, img.width, img.height)
            val out = ByteArrayOutputStream()
            bmp.compress(Bitmap.CompressFormat.JPEG, 85, out)
            if (bmp !== full) bmp.recycle()
            full.recycle()
            out.toByteArray()
        } catch (e: Exception) {
            null
        }
    }

    private fun scheduleAuto() {
        if (autoMinutes <= 0) return
        main.postDelayed(object : Runnable {
            override fun run() {
                if (!running) return
                if (!busy) captureAndAnalyze()
                main.postDelayed(this, autoMinutes * 60_000L)
            }
        }, autoMinutes * 60_000L)
    }

    // ---------- แผงผลลัพธ์ ----------

    private fun colorFor(sig: String) = when (sig) { "BUY" -> green; "SELL" -> red; else -> amber }

    private fun text(s: String, size: Float, color: Int = ink, bold: Boolean = false) = TextView(this).apply {
        text = s; textSize = size; setTextColor(color)
        if (bold) setTypeface(typeface, Typeface.BOLD)
    }

    private fun showPanel(v: Verdict) {
        hidePanel()
        val c = colorFor(v.signal)
        val col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(16), dp(18), dp(16))
            background = GradientDrawable().apply { cornerRadius = dp(14).toFloat(); setColor(Color.WHITE); setStroke(dp(3), c) }
        }
        val head = listOf(v.asset, v.timeframe).filter { it.isNotBlank() }.joinToString(" · ")
        if (head.isNotBlank()) col.addView(text(head, 14f, Color.parseColor("#5B6360")))
        col.addView(text(v.thai, 44f, c, true))
        col.addView(text("ความมั่นใจ ${v.confidence}%", 14f))
        if (v.change.isNotBlank()) col.addView(text("เทียบครั้งก่อน: ${v.change}", 14f, ink, true).apply { setPadding(0, dp(6), 0, 0) })

        val levels = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; setPadding(0, dp(10), 0, dp(6)) }
        listOf("จุดเข้า" to v.entry, "ตัดขาดทุน" to v.stop, "เป้าหมาย" to v.target).forEach { (k, value) ->
            val cell = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            cell.addView(text(k, 12f, Color.parseColor("#5B6360")))
            cell.addView(text(value.ifBlank { "—" }, 15f, ink, true))
            levels.addView(cell, LinearLayout.LayoutParams(0, -2, 1f))
        }
        col.addView(levels)

        if (v.seen.isNotBlank()) col.addView(text(v.seen, 14f).apply { setPadding(0, dp(4), 0, dp(4)) })
        if (v.reasons.isNotEmpty()) {
            col.addView(text("เหตุผล", 14f, ink, true))
            v.reasons.forEach { col.addView(text("• $it", 14f)) }
        }
        if (v.risks.isNotEmpty()) {
            col.addView(text("ความเสี่ยง", 14f, ink, true).apply { setPadding(0, dp(6), 0, 0) })
            v.risks.forEach { col.addView(text("• $it", 14f)) }
        }
        col.addView(text("แตะเพื่อปิด · ไม่ใช่คำแนะนำการลงทุน", 12f, Color.parseColor("#5B6360")).apply { setPadding(0, dp(10), 0, 0) })

        val scroll = ScrollView(this).apply { addView(col); setOnClickListener { hidePanel() } }
        col.setOnClickListener { hidePanel() }
        addPanel(scroll)
    }

    private fun showError(msg: String) {
        hidePanel()
        val t = text("$msg\n\nแตะเพื่อปิด", 15f).apply {
            setPadding(dp(18), dp(16), dp(18), dp(16))
            background = GradientDrawable().apply { cornerRadius = dp(14).toFloat(); setColor(Color.WHITE); setStroke(dp(3), red) }
            setOnClickListener { hidePanel() }
        }
        addPanel(t)
    }

    private fun addPanel(v: View) {
        val screenH = resources.displayMetrics.heightPixels
        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.BOTTOM
            horizontalMargin = 0.03f; verticalMargin = 0.02f
        }
        v.layoutParams = android.view.ViewGroup.LayoutParams(-1, -2)
        // จำกัดความสูงไม่เกิน 60% ของจอ
        v.addOnLayoutChangeListener { view, _, _, _, _, _, _, _, _ ->
            val maxH = (screenH * 0.6f).toInt()
            if (view.height > maxH && lp.height != maxH) { lp.height = maxH; wm.updateViewLayout(view, lp) }
        }
        wm.addView(v, lp)
        panel = v
    }

    private fun hidePanel() {
        panel?.let { try { wm.removeView(it) } catch (_: Exception) {} }
        panel = null
    }

    // ---------- การแจ้งเตือน / หยุด ----------

    private fun createChannel() {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "ดูจอ", NotificationManager.IMPORTANCE_LOW))
    }

    private fun notification(msg: String): Notification {
        val stop = PendingIntent.getService(
            this, 1, Intent(this, ScreenService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_IMMUTABLE
        )
        val open = PendingIntent.getActivity(
            this, 2, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_view)
            .setContentTitle("ส่องกราฟ")
            .setContentText(msg)
            .setOngoing(true)
            .setContentIntent(open)
            .addAction(Notification.Action.Builder(null, "หยุดดูจอ", stop).build())
            .build()
    }

    private fun updateNotif(msg: String) {
        if (!running) return
        getSystemService(NotificationManager::class.java).notify(NOTIF_ID, notification(msg))
    }

    private fun stopEverything() {
        running = false
        main.removeCallbacksAndMessages(null)
        hidePanel()
        bubble?.let { try { wm.removeView(it) } catch (_: Exception) {} }
        bubble = null
        latest?.close(); latest = null
        display?.release(); display = null
        reader?.close(); reader = null
        projection?.stop(); projection = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        if (running) stopEverything()
        worker.shutdownNow()
        super.onDestroy()
    }
}
