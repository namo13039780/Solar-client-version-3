package com.chartbuddy

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast

/** หน้าตั้งค่า + ปุ่มเริ่ม/หยุดดูจอ */
class MainActivity : Activity() {

    companion object {
        const val PREFS = "cfg"
        val STYLES = listOf("สวิงเทรด (ไม่กี่วัน–สัปดาห์)", "เดย์เทรด", "ลงทุนระยะยาว")
        val POSITIONS = listOf("ยังไม่มีสถานะ", "ถือหุ้นอยู่ (long)", "ชอร์ตอยู่")
        val AUTO = listOf("ปิด (กดปุ่มลอยเอง)", "ทุก 1 นาที", "ทุก 3 นาที", "ทุก 5 นาที", "ทุก 15 นาที")
        val AUTO_MIN = listOf(0, 1, 3, 5, 15)
        private const val REQ_CAPTURE = 7
        private const val REQ_NOTIF = 8
    }

    private lateinit var keyField: EditText
    private lateinit var tickerField: EditText
    private lateinit var noteField: EditText
    private lateinit var styleSpin: Spinner
    private lateinit var posSpin: Spinner
    private lateinit var autoSpin: Spinner
    private lateinit var startBtn: Button
    private lateinit var statusText: TextView

    private val ink = Color.parseColor("#0B0B0B")
    private val green = Color.parseColor("#00A86B")
    private val mute = Color.parseColor("#5B6360")

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val p = getSharedPreferences(PREFS, Context.MODE_PRIVATE)

        val col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(28))
            setBackgroundColor(Color.WHITE)
        }

        col.addView(TextView(this).apply {
            text = "ส่องกราฟ"
            textSize = 34f; setTypeface(typeface, Typeface.BOLD); setTextColor(ink)
        })
        col.addView(TextView(this).apply {
            text = "กดเริ่มครั้งเดียว แล้วเปิดแอปเทรดตามปกติ จะมีปุ่มลอย “AI” อยู่บนจอ แตะเมื่อไหร่ Claude จะดูจอตอนนั้นแล้วบอกว่า ซื้อ / ขาย / รอ ลากปุ่มไปไว้ตรงไหนก็ได้ กดค้างที่ปุ่มเพื่อหยุดดูจอ"
            textSize = 15f; setTextColor(mute); setPadding(0, dp(6), 0, dp(18))
        })

        keyField = field(col, "Anthropic API key", p.getString("key", "") ?: "", "sk-ant-...").apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        col.addView(TextView(this).apply {
            text = "สมัครและสร้าง key ได้ที่ console.anthropic.com (คิดเงินแยกจากแพ็กเกจ Claude ประมาณ 1–3 บาทต่อการวิเคราะห์) key เก็บไว้ในเครื่องนี้เท่านั้น"
            textSize = 13f; setTextColor(mute); setPadding(0, 0, 0, dp(14))
        })
        tickerField = field(col, "หุ้น / สินทรัพย์ (ไม่บังคับ)", p.getString("ticker", "") ?: "", "เช่น PTT, AAPL, BTC")
        styleSpin = spinner(col, "สไตล์เทรด", STYLES, p.getInt("style", 0))
        posSpin = spinner(col, "สถานะตอนนี้", POSITIONS, p.getInt("pos", 0))
        autoSpin = spinner(col, "วิเคราะห์อัตโนมัติ", AUTO, p.getInt("auto", 0))
        noteField = field(col, "หมายเหตุถึง Claude (ไม่บังคับ)", p.getString("note", "") ?: "", "เช่น ซื้อมาที่ 34.50")

        startBtn = Button(this).apply {
            textSize = 18f; setTextColor(Color.WHITE); isAllCaps = false
            background = GradientDrawable().apply { cornerRadius = dp(10).toFloat(); setColor(ink) }
            setPadding(0, dp(14), 0, dp(14))
            setOnClickListener { onStartStop() }
        }
        col.addView(startBtn, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(10) })

        statusText = TextView(this).apply { textSize = 14f; setTextColor(mute); setPadding(0, dp(10), 0, 0) }
        col.addView(statusText)

        col.addView(TextView(this).apply {
            text = "ไม่ใช่คำแนะนำการลงทุน Claude เห็นเพียงสิ่งที่อยู่บนจอ ไม่มีข่าวหรืองบการเงิน และอาจอ่านตัวเลขผิดได้ ตั้งจุดตัดขาดทุนเองทุกครั้ง"
            textSize = 13f; setTextColor(mute); setPadding(0, dp(24), 0, 0)
        })

        setContentView(ScrollView(this).apply { addView(col); setBackgroundColor(Color.WHITE) })
    }

    override fun onResume() {
        super.onResume()
        refresh()
    }

    private fun refresh() {
        val running = ScreenService.running
        startBtn.text = if (running) "หยุดดูจอ" else "เริ่มดูจอ"
        (startBtn.background as GradientDrawable).setColor(if (running) Color.parseColor("#D6224F") else ink)
        statusText.text = if (running) "● กำลังดูจออยู่ — แตะปุ่มลอย AI บนแอปเทรดเพื่อวิเคราะห์" else "ไม่ได้ดูจออยู่"
        statusText.setTextColor(if (running) green else mute)
    }

    private fun field(parent: LinearLayout, label: String, value: String, hint: String): EditText {
        parent.addView(TextView(this).apply { text = label; textSize = 14f; setTextColor(mute) })
        val e = EditText(this).apply {
            setText(value); this.hint = hint; textSize = 16f; setSingleLine(true)
        }
        parent.addView(e, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(10) })
        return e
    }

    private fun spinner(parent: LinearLayout, label: String, items: List<String>, sel: Int): Spinner {
        parent.addView(TextView(this).apply { text = label; textSize = 14f; setTextColor(mute) })
        val s = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, items)
            setSelection(sel.coerceIn(0, items.size - 1))
        }
        parent.addView(s, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(10) })
        return s
    }

    private fun save() {
        getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("key", keyField.text.toString().trim())
            .putString("ticker", tickerField.text.toString().trim())
            .putString("note", noteField.text.toString().trim())
            .putInt("style", styleSpin.selectedItemPosition)
            .putInt("pos", posSpin.selectedItemPosition)
            .putInt("auto", autoSpin.selectedItemPosition)
            .apply()
    }

    private fun onStartStop() {
        save()
        if (ScreenService.running) {
            startService(Intent(this, ScreenService::class.java).setAction(ScreenService.ACTION_STOP))
            startBtn.postDelayed({ refresh() }, 300)
            return
        }
        if (keyField.text.isBlank()) {
            Toast.makeText(this, "ใส่ API key ก่อน", Toast.LENGTH_LONG).show(); return
        }
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIF)
            return
        }
        if (!Settings.canDrawOverlays(this)) {
            Toast.makeText(this, "อนุญาต “แสดงทับแอปอื่น” ให้ส่องกราฟ แล้วกลับมากดเริ่มอีกครั้ง", Toast.LENGTH_LONG).show()
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
            return
        }
        val mpm = getSystemService(MediaProjectionManager::class.java)
        startActivityForResult(mpm.createScreenCaptureIntent(), REQ_CAPTURE)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_NOTIF) onStartStop()
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQ_CAPTURE) return
        if (resultCode != RESULT_OK || data == null) {
            Toast.makeText(this, "ยกเลิกการแชร์จอ", Toast.LENGTH_SHORT).show(); return
        }
        val i = Intent(this, ScreenService::class.java)
            .setAction(ScreenService.ACTION_START)
            .putExtra(ScreenService.EXTRA_CODE, resultCode)
            .putExtra(ScreenService.EXTRA_DATA, data)
        startForegroundService(i)
        statusText.postDelayed({ refresh(); moveTaskToBack(true) }, 400)
    }
}
