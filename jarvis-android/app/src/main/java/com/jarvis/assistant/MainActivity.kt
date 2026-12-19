package com.jarvis.assistant

import android.Manifest
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Activity
import android.app.AlertDialog
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.accessibility.AccessibilityManager
import android.view.inputmethod.EditorInfo
import android.widget.Button
import android.widget.EditText
import android.widget.SeekBar
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast

class MainActivity : Activity(), JarvisBus.Listener {

    private lateinit var prefs: Prefs
    private lateinit var hud: HudView
    private lateinit var status: TextView
    private lateinit var heard: TextView
    private lateinit var reply: TextView
    private var previewVoice: JarvisVoice? = null

    private val runtimePerms: Array<String> get() = buildList {
        add(Manifest.permission.RECORD_AUDIO)
        add(Manifest.permission.READ_PHONE_STATE)
        add(Manifest.permission.ANSWER_PHONE_CALLS)
        if (Build.VERSION.SDK_INT >= 33) add(Manifest.permission.POST_NOTIFICATIONS)
    }.toTypedArray()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        prefs = Prefs(this)
        hud = findViewById(R.id.hud)
        status = findViewById(R.id.status)
        heard = findViewById(R.id.heard)
        reply = findViewById(R.id.reply)

        findViewById<Button>(R.id.toggle).setOnClickListener { toggle() }
        hud.setOnClickListener { if (JarvisService.instance != null) JarvisService.start(this, JarvisService.ACTION_WAKE) else toggle() }
        findViewById<Button>(R.id.talk).setOnClickListener {
            if (ensureRunning()) JarvisService.start(this, JarvisService.ACTION_WAKE)
        }
        val typed = findViewById<EditText>(R.id.typed)
        val send = {
            val t = typed.text.toString().trim()
            if (t.isNotEmpty() && ensureRunning()) { JarvisService.start(this, JarvisService.ACTION_TEXT, t); typed.setText("") }
        }
        findViewById<Button>(R.id.send).setOnClickListener { send() }
        typed.setOnEditorActionListener { _, id, _ -> if (id == EditorInfo.IME_ACTION_SEND) { send(); true } else false }

        findViewById<Button>(R.id.perm_runtime).setOnClickListener { requestPermissions(runtimePerms, 1) }
        findViewById<Button>(R.id.perm_overlay).setOnClickListener {
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
        }
        findViewById<Button>(R.id.perm_notif).setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        findViewById<Button>(R.id.perm_a11y).setOnClickListener {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            Toast.makeText(this, "เลือก “JARVIS” แล้วเปิดใช้งาน", Toast.LENGTH_LONG).show()
        }
        findViewById<Button>(R.id.perm_battery).setOnClickListener {
            @Suppress("BatteryLife")
            startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
        }
        findViewById<Button>(R.id.perm_restricted).setOnClickListener {
            AlertDialog.Builder(this)
                .setTitle("อนุญาตการตั้งค่าที่ถูกจำกัด")
                .setMessage("Android 13 ขึ้นไปจะบล็อกสิทธิ์ “การช่วยเหลือพิเศษ” และ “อ่านการแจ้งเตือน” ของแอปที่ติดตั้งจากไฟล์ APK\n\n1. กด “เปิดข้อมูลแอป” ด้านล่าง\n2. แตะเมนู ⋮ มุมขวาบน\n3. เลือก “อนุญาตการตั้งค่าที่ถูกจำกัด” (Allow restricted settings)\n4. กลับมาเปิดข้อ 3 และ 4 อีกครั้ง")
                .setPositiveButton("เปิดข้อมูลแอป") { _, _ ->
                    startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
                }
                .setNegativeButton("ปิด", null)
                .show()
        }

        val geminiField = findViewById<EditText>(R.id.gemini_key)
        geminiField.setText(prefs.geminiKey)
        findViewById<Button>(R.id.get_gemini_key).setOnClickListener {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://aistudio.google.com/apikey")))
        }
        findViewById<Button>(R.id.save_gemini).setOnClickListener {
            prefs.geminiKey = geminiField.text.toString()
            if (prefs.geminiKey.isNotEmpty()) prefs.brain = "gemini"
            updateBrainButton()
            Toast.makeText(this, if (prefs.geminiKey.isEmpty()) "ลบ Gemini key แล้ว" else "บันทึกแล้ว ลองพูด “Jarvis สบายดีไหม”", Toast.LENGTH_SHORT).show()
        }
        findViewById<Button>(R.id.test_gemini).setOnClickListener { btn ->
            prefs.geminiKey = geminiField.text.toString()
            btn.isEnabled = false
            (btn as Button).text = "กำลังทดสอบ…"
            Thread {
                val result = GeminiBrain(prefs).test()
                runOnUiThread {
                    btn.isEnabled = true
                    btn.text = "ทดสอบการเชื่อมต่อ Gemini"
                    val hint = if (result.startsWith("✓")) "\n\nถ้าตรงนี้ใช้ได้ แต่ตอนสั่งด้วยเสียงขึ้นว่าเชื่อมต่อไม่ได้ แปลว่ามือถือบล็อกเน็ตของ JARVIS ตอนทำงานเบื้องหลัง:\n• ตั้งค่า > แอป > JARVIS > แบตเตอรี่ > ไม่จำกัด\n• Xiaomi/HyperOS: แอปความปลอดภัย > การใช้ข้อมูล > อนุญาตให้ JARVIS ใช้ Wi-Fi และอินเทอร์เน็ตมือถือ และเปิด “เริ่มอัตโนมัติ”\n• ปิด “โหมดประหยัดอินเทอร์เน็ต” หรือเพิ่ม JARVIS เป็นข้อยกเว้น"
                        else if (result.contains("Exception")) "\n\nมือถือส่งข้อมูลออกไปหา Google ไม่ได้: ลองเปิดเว็บดูว่าเน็ตใช้ได้ไหม ปิด VPN / แอปบล็อกโฆษณา / Private DNS แล้วลองใหม่"
                        else ""
                    AlertDialog.Builder(this).setTitle("ผลทดสอบ Gemini").setMessage(result + hint).setPositiveButton("ตกลง", null).show()
                }
            }.start()
        }
        findViewById<Button>(R.id.brain_choice).setOnClickListener {
            prefs.brain = if (prefs.brain == "gemini") "claude" else "gemini"
            updateBrainButton()
        }
        updateBrainButton()

        val keyField = findViewById<EditText>(R.id.api_key)
        keyField.setText(prefs.apiKey)
        findViewById<Button>(R.id.save_key).setOnClickListener {
            prefs.apiKey = keyField.text.toString()
            Toast.makeText(this, if (prefs.apiKey.isEmpty()) "ลบ API key แล้ว" else "บันทึกแล้ว", Toast.LENGTH_SHORT).show()
        }

        setupVoiceSettings()
        setupSwitches()
    }

    override fun onResume() {
        super.onResume()
        JarvisBus.add(this)
        // JARVIS was on before (e.g. the app was just updated or the phone restarted):
        // turn it back on. Android only lets the microphone start while the app is open.
        if (prefs.enabled && JarvisService.instance == null && hasMic()) startJarvis()
        refresh()
    }

    override fun onPause() {
        JarvisBus.remove(this)
        super.onPause()
    }

    override fun onDestroy() {
        previewVoice?.shutdown()
        super.onDestroy()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        refresh()
        if (requestCode == 2 && hasMic()) startJarvis()
    }

    // ------------------------------------------------------------------ start/stop

    private fun hasMic() = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    private fun ensureRunning(): Boolean {
        if (JarvisService.instance != null) return true
        toggle()
        return false
    }

    private fun toggle() {
        if (JarvisService.instance != null) {
            JarvisService.stop(this)
            prefs.enabled = false
        } else if (!hasMic()) {
            requestPermissions(runtimePerms, 2)
        } else {
            startJarvis()
        }
        hud.postDelayed({ refresh() }, 400)
    }

    private fun startJarvis() {
        prefs.enabled = true
        JarvisService.start(this)
        if (!Settings.canDrawOverlays(this)) {
            Toast.makeText(this, "แนะนำ: เปิดสิทธิ์ “แสดงทับแอปอื่น” เพื่อให้ JARVIS เปิดแอปให้ท่านได้ตอนอยู่หน้าจอหลัก", Toast.LENGTH_LONG).show()
        }
    }

    // ------------------------------------------------------------------ UI state

    private fun refresh() {
        val running = JarvisService.instance != null
        findViewById<Button>(R.id.toggle).text = if (running) "■  ปิด JARVIS" else "▶  เปิดใช้งาน JARVIS"
        onState(if (running) JarvisBus.state else JarvisState.OFF)
        if (!running) onMeter("JARVIS ปิดอยู่: กด ▶ เปิดใช้งาน แล้วไมค์จะเริ่มฟัง")

        val runtimeOk = runtimePerms.all { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
        mark(R.id.perm_runtime, runtimeOk, "1. ไมโครโฟน / โทรศัพท์ / การแจ้งเตือน")
        mark(R.id.perm_overlay, Settings.canDrawOverlays(this), "2. แสดงทับแอปอื่น (เปิดแอปจากหน้าจอหลัก + HUD ลอย)")
        mark(R.id.perm_notif, notificationAccess(), "3. อ่านการแจ้งเตือน (รับ/วางสาย LINE, Messenger, Discord)")
        mark(R.id.perm_a11y, accessibilityOn(), "4. การช่วยเหลือพิเศษ (ฟังคำสั่งระหว่างคอล Discord/LINE + พิมพ์ค้นหาใน TikTok)")
        mark(R.id.perm_battery, getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName),
            "5. ไม่จำกัดแบตเตอรี่ (ให้ฟังได้ตลอดเวลา)")
    }

    private fun mark(id: Int, ok: Boolean, label: String) {
        findViewById<Button>(id).text = if (ok) "✓  $label" else "○  $label"
    }

    private fun notificationAccess(): Boolean =
        Settings.Secure.getString(contentResolver, "enabled_notification_listeners")
            ?.contains(ComponentName(this, CallNotificationListener::class.java).flattenToString()) == true

    private fun accessibilityOn(): Boolean =
        getSystemService(AccessibilityManager::class.java)
            .getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
            .any { it.resolveInfo.serviceInfo.packageName == packageName }

    override fun onState(state: JarvisState) {
        hud.state = state
        status.text = when (state) {
            JarvisState.OFF -> "OFFLINE"
            JarvisState.STANDBY -> "ONLINE • พูดว่า “Hey Jarvis”"
            JarvisState.ACKNOWLEDGING -> "ครับท่าน?"
            JarvisState.LISTENING -> "LISTENING…"
            JarvisState.THINKING -> "PROCESSING…"
            JarvisState.SPEAKING -> "SPEAKING"
        }
    }

    override fun onHeard(text: String) { heard.text = "ท่าน: “$text”" }
    override fun onReply(text: String) { reply.text = "JARVIS: $text" }
    override fun onLevel(level: Float) { hud.setLevel(level) }
    override fun onMeter(text: String) { findViewById<TextView>(R.id.meter).text = text }

    // ------------------------------------------------------------------ settings

    private fun setupVoiceSettings() {
        val langBtn = findViewById<Button>(R.id.language)
        fun langText() { langBtn.text = "ภาษาที่ใช้สั่ง: " + if (prefs.isThai) "ไทย" else "English" }
        langText()
        langBtn.setOnClickListener { prefs.language = if (prefs.isThai) "en" else "th"; langText() }

        val pitchLabel = findViewById<TextView>(R.id.pitch_label)
        val rateLabel = findViewById<TextView>(R.id.rate_label)
        val sensLabel = findViewById<TextView>(R.id.sens_label)
        fun labels() {
            pitchLabel.text = "ระดับเสียง (ต่ำ = ทุ้มแบบ JARVIS): ${prefs.pitch}%"
            rateLabel.text = "ความเร็วในการพูด: ${prefs.rate}%"
            sensLabel.text = "ความไวในการได้ยิน “Hey Jarvis”: ${prefs.sensitivity}/9"
        }
        labels()
        bindSeek(R.id.pitch, prefs.pitch - 50) { prefs.pitch = it + 50; labels() }
        bindSeek(R.id.rate, prefs.rate - 50) { prefs.rate = it + 50; labels() }
        bindSeek(R.id.sensitivity, prefs.sensitivity - 1) { prefs.sensitivity = it + 1; labels() }

        val voice = JarvisVoice(this, prefs) { updateVoiceButtons() }
        previewVoice = voice
        findViewById<Button>(R.id.voice_th).setOnClickListener { pickVoice(true) }
        findViewById<Button>(R.id.voice_en).setOnClickListener { pickVoice(false) }
        findViewById<Button>(R.id.test_voice).setOnClickListener {
            voice.speak(if (prefs.isThai) "สวัสดีครับท่าน ผมจาร์วิส พร้อมรับใช้ครับ" else "Good evening, sir. JARVIS at your service.")
        }
    }

    private fun updateBrainButton() {
        val b = findViewById<Button>(R.id.brain_choice)
        b.text = "สมองที่ใช้คุย: " + if (prefs.brain == "gemini") "Gemini (ฟรี)" else "Claude"
    }

    private fun updateVoiceButtons() {
        findViewById<Button>(R.id.voice_th).text = "เสียงภาษาไทย: " + prefs.voiceTh.ifEmpty { "ค่าเริ่มต้น" }
        findViewById<Button>(R.id.voice_en).text = "เสียงภาษาอังกฤษ: " + prefs.voiceEn.ifEmpty { "ค่าเริ่มต้น (British)" }
    }

    private fun pickVoice(thai: Boolean) {
        val v = previewVoice ?: return
        val voices = v.voices(thai)
        if (voices.isEmpty()) {
            Toast.makeText(this, "ไม่พบเสียง ลองติดตั้ง Speech Services by Google และดาวน์โหลดเสียงภาษานี้", Toast.LENGTH_LONG).show()
            startActivity(Intent("com.android.settings.TTS_SETTINGS"))
            return
        }
        val names = voices.map { it.name + if (it.isNetworkConnectionRequired) " (ออนไลน์)" else "" }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle(if (thai) "เลือกเสียงภาษาไทย" else "Choose English voice")
            .setItems(names) { _, which ->
                if (thai) prefs.voiceTh = voices[which].name else prefs.voiceEn = voices[which].name
                updateVoiceButtons()
                v.speak(if (thai) "เสียงนี้เป็นอย่างไรบ้างครับท่าน" else "How does this sound, sir?")
            }
            .setNeutralButton("ค่าเริ่มต้น") { _, _ ->
                if (thai) prefs.voiceTh = "" else prefs.voiceEn = ""
                updateVoiceButtons()
            }
            .show()
    }

    private fun bindSeek(id: Int, value: Int, onChange: (Int) -> Unit) {
        val s = findViewById<SeekBar>(id)
        s.progress = value
        s.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(seekBar: SeekBar, progress: Int, fromUser: Boolean) { if (fromUser) onChange(progress) }
            override fun onStartTrackingTouch(seekBar: SeekBar) {}
            override fun onStopTrackingTouch(seekBar: SeekBar) {}
        })
    }

    private fun setupSwitches() {
        bindSwitch(R.id.announce, prefs.announceCalls) { prefs.announceCalls = it }
        bindSwitch(R.id.auto_answer, prefs.autoAnswer) { prefs.autoAnswer = it }
        bindSwitch(R.id.follow_up, prefs.followUp) { prefs.followUp = it }
        bindSwitch(R.id.plain_jarvis, prefs.plainJarvis) { prefs.plainJarvis = it }
    }

    private fun bindSwitch(id: Int, value: Boolean, onChange: (Boolean) -> Unit) {
        val s = findViewById<Switch>(id)
        s.isChecked = value
        s.setOnCheckedChangeListener { _, checked -> onChange(checked) }
    }
}
