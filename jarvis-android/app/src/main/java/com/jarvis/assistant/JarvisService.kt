package com.jarvis.assistant

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * The always-on part of JARVIS. Runs as a foreground service so it keeps
 * listening for "Hey Jarvis" while you use other apps or are on the home screen.
 *
 * Flow: wake word -> JARVIS answers ("ครับท่าน?") -> listens for the command ->
 * runs it (or asks Claude) -> speaks the reply -> back to standby.
 */
class JarvisService : Service() {

    companion object {
        const val ACTION_STOP = "com.jarvis.assistant.STOP"
        const val ACTION_WAKE = "com.jarvis.assistant.WAKE"
        const val ACTION_TEXT = "com.jarvis.assistant.TEXT"
        const val EXTRA_TEXT = "text"
        private const val CHANNEL = "jarvis_standby"
        private const val NOTIF_ID = 7
        private const val TAG = "JarvisService"
        private const val JARVIS_EXTRA = 0.3f
        private const val JARVIS_PATIENCE = 3

        @Volatile var instance: JarvisService? = null
            private set

        fun start(context: Context, action: String? = null, text: String? = null) {
            val i = Intent(context, JarvisService::class.java).setAction(action)
            if (text != null) i.putExtra(EXTRA_TEXT, text)
            context.startForegroundService(i)
        }

        fun stop(context: Context) {
            context.startService(Intent(context, JarvisService::class.java).setAction(ACTION_STOP))
        }
    }

    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private lateinit var prefs: Prefs
    private lateinit var voice: JarvisVoice
    private lateinit var listener: CommandListener
    private lateinit var claude: JarvisBrain
    private lateinit var gemini: GeminiBrain
    private lateinit var actions: AppActions
    private lateinit var calls: CallController
    private lateinit var overlay: OverlayHud
    private var detector: WakeWordDetector? = null
    private var wakeLock: PowerManager.WakeLock? = null
    @Volatile private var busy = false
    /** Actions to run once JARVIS has finished speaking (e.g. answering a call). */
    private val afterSpeech = mutableListOf<() -> Unit>()

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        prefs = Prefs(this)
        if (!goForeground()) { stopSelf(); return }
        instance = this
        voice = JarvisVoice(this, prefs)
        listener = CommandListener(this)
        claude = JarvisBrain(prefs)
        gemini = GeminiBrain(prefs)
        actions = AppActions(this)
        calls = CallController(this)
        overlay = OverlayHud(this)
        try {
            detector = WakeWordDetector(this, ::thresholdFor, ::patienceFor,
                onWake = { word, _ -> main.post { onWake(word) } },
                onCommandAudio = { pcm -> main.post { onWakeAudio(pcm) } },
            ).also { it.start() }
        } catch (e: Exception) {
            Log.e(TAG, "wake word engine failed", e)
        }
        CallNotificationListener.onRinging = { info -> main.post { onIncomingCall(info) } }
        wakeLock = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "jarvis:standby").apply { setReferenceCounted(false); acquire() }
        JarvisBus.state(JarvisState.STANDBY)
        main.post(callMonitor)
    }

    // ---------------------------------------------------------------- in-call listening

    private var lastCallStatus = ""

    /** Every few seconds: while in a call, keep the accessibility badge up and tell the user if the mic is blocked. */
    private val callMonitor = object : Runnable {
        override fun run() {
            if (instance !== this@JarvisService) return
            val inCall = calls.inCallNow()
            val a11y = JarvisAccessibilityService.instance
            if (inCall) a11y?.showCallBadge() else a11y?.hideCallBadge()
            val status = when {
                !inCall -> ""
                detector?.silenced != true -> "ระหว่างคอล: JARVIS ยังฟังอยู่ พูด “Jarvis” ได้เลย"
                a11y == null -> "ระหว่างคอล JARVIS ไม่ได้ยิน: เปิดสิทธิ์ “การช่วยเหลือพิเศษ” ให้ JARVIS"
                else -> "มือถือรุ่นนี้ไม่ให้แอปอื่นใช้ไมค์ระหว่างคอล"
            }
            if (status != lastCallStatus) { lastCallStatus = status; updateNotification(status) }
            main.postDelayed(this, 3000)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (instance == null) return START_NOT_STICKY
        when (intent?.action) {
            ACTION_STOP -> { prefs.enabled = false; stopSelf() }
            ACTION_WAKE -> main.post { if (busy) { interrupt(); acknowledge() } else if (begin()) acknowledge() }
            ACTION_TEXT -> intent.getStringExtra(EXTRA_TEXT)?.let { t -> main.post { onTypedCommand(t) } }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        if (instance === this) {
            instance = null
            CallNotificationListener.onRinging = null
            calls.cancelScheduled()
            main.removeCallbacks(watchdog)
            main.removeCallbacks(callMonitor)
            JarvisAccessibilityService.instance?.hideCallBadge()
            listener.cancel()
            overlay.hide()
            voice.shutdown()
            detector?.stop()
            worker.shutdownNow()
            wakeLock?.let { if (it.isHeld) it.release() }
        }
        JarvisBus.state(JarvisState.OFF)
        super.onDestroy()
    }

    // ---------------------------------------------------------------- notification

    private fun buildNotification(text: String): Notification {
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(this, 1, Intent(this, JarvisService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
        val wake = PendingIntent.getService(this, 2, Intent(this, JarvisService::class.java).setAction(ACTION_WAKE), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_jarvis)
            .setContentTitle("J.A.R.V.I.S. พร้อมรับคำสั่ง")
            .setContentText(text.ifEmpty { "พูดว่า “Jarvis” หรือ “Hey Jarvis” ได้ทุกเมื่อ" })
            .setContentIntent(open)
            .setOngoing(true)
            .addAction(Notification.Action.Builder(null, "สั่งงาน", wake).build())
            .addAction(Notification.Action.Builder(null, "ปิด JARVIS", stop).build())
            .build()
    }

    private fun updateNotification(text: String) {
        getSystemService(NotificationManager::class.java).notify(NOTIF_ID, buildNotification(text))
    }

    private fun goForeground(): Boolean {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "JARVIS standby", NotificationManager.IMPORTANCE_LOW))
        val n = buildNotification("")
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
            } else {
                startForeground(NOTIF_ID, n)
            }
            true
        } catch (e: Exception) {
            // Android 14+ only allows microphone services started from the open app.
            Log.e(TAG, "cannot start in foreground", e)
            false
        }
    }

    // ---------------------------------------------------------------- conversation

    /**
     * Wake word thresholds. While JARVIS is speaking or thinking only a clear
     * "Hey Jarvis" may interrupt it: plain "Jarvis" is off then, because JARVIS's
     * own voice may say its name.
     */
    private fun thresholdFor(word: WakeWord): Float {
        if (word == WakeWord.JARVIS && !prefs.plainJarvis) return 2f
        if (busy) return if (word == WakeWord.HEY_JARVIS) maxOf(prefs.wakeThreshold, 0.8f) else 2f
        // A single word is easier to confuse with others than "Hey Jarvis", so it needs a higher score.
        return if (word == WakeWord.JARVIS) (prefs.wakeThreshold + JARVIS_EXTRA).coerceAtMost(0.97f) else prefs.wakeThreshold
    }

    private fun patienceFor(word: WakeWord): Int =
        if (word == WakeWord.JARVIS) (if (prefs.sensitivity >= 7) JARVIS_PATIENCE - 1 else JARVIS_PATIENCE) else 1

    /** Set when plain "Jarvis" woke JARVIS: if nobody speaks after it, it was probably a false wake. */
    private var wokeByPlainWord = false

    /** The chat brain the user picked; falls back to whichever has a key. */
    private val brain: Brain get() = when {
        prefs.brain == "claude" && claude.configured -> claude
        gemini.configured -> gemini
        else -> claude
    }

    private fun th(thai: String, english: String) = if (prefs.isThai) thai else english
    private val langTag get() = if (prefs.isThai) "th-TH" else "en-US"

    /**
     * Every conversation (and every interruption) gets a new number. Callbacks
     * from speech, the recognizer or Claude check it, so a late callback from an
     * earlier turn can never leave JARVIS stuck or talking over itself.
     */
    private var session = 0
    private val watchdog = Runnable { Log.w(TAG, "watchdog: conversation stalled, back to standby"); finish() }

    /** If nothing moves the conversation on within [ms], go back to standby. */
    private fun kick(ms: Long = 45_000) {
        main.removeCallbacks(watchdog)
        main.postDelayed(watchdog, ms)
    }

    private fun begin(): Boolean {
        if (busy) return false
        busy = true
        session++
        detector?.pause()
        overlay.show()
        kick()
        return true
    }

    /** "Hey Jarvis" said while JARVIS is talking or thinking: stop and listen again. */
    private fun interrupt() {
        session++
        awaitingWakeAudio = false
        afterSpeech.clear()
        listener.cancel()
        voice.stop()
        detector?.pause()
        kick()
    }

    private fun acknowledge() {
        JarvisBus.state(JarvisState.ACKNOWLEDGING)
        detector?.pause()
        kick()
        val ack = if (prefs.isThai) listOf("ครับท่าน?", "ว่าไงครับท่าน", "ผมฟังอยู่ครับ", "ครับ มีอะไรให้รับใช้ครับ")
        else listOf("Yes, sir?", "At your service, sir.", "I'm listening, sir.", "Sir?")
        val s = session
        voice.speak(ack.random()) { if (s == session) listen() }
    }

    private fun onWake(word: WakeWord) {
        Log.i(TAG, "wake by ${word.name}, busy=$busy state=${JarvisBus.state}")
        if (busy) {
            // Only allowed while speaking or thinking (the detector is paused otherwise).
            val st = JarvisBus.state
            if (st != JarvisState.SPEAKING && st != JarvisState.THINKING) return
            interrupt()
        } else if (!begin()) return
        wokeByPlainWord = word == WakeWord.JARVIS
        // The detector keeps recording for a moment: if the user goes straight on
        // ("Jarvis, open YouTube") we get that audio in onWakeAudio.
        awaitingWakeAudio = true
        JarvisBus.state(JarvisState.LISTENING)
        kick(15_000)
    }

    private var awaitingWakeAudio = false

    private fun onWakeAudio(pcm: ShortArray?) {
        if (!awaitingWakeAudio) return
        awaitingWakeAudio = false
        if (pcm == null || !listener.canTranscribe) { acknowledge(); return }
        JarvisBus.state(JarvisState.THINKING)
        kick(40_000)
        val s = session
        listener.transcribe(pcm, langTag) { text ->
            if (s != session) return@transcribe
            if (text == null) {
                JarvisBus.heard("(ฟังคำสั่งไม่ออก: ${listener.lastErrors.joinToString()})")
                JarvisBus.state(JarvisState.SPEAKING)
                voice.speak(th("ขออภัยครับ ผมฟังไม่ทัน พูดอีกครั้งได้เลยครับ", "Sorry sir, once more please?")) { if (s == session) listen() }
            } else {
                wokeByPlainWord = false
                JarvisBus.heard(text)
                handle(text)
            }
        }
    }

    private fun onTypedCommand(text: String) {
        if (busy) interrupt() else if (!begin()) return
        JarvisBus.heard(text)
        handle(text)
    }

    private fun listen(followUp: Boolean = false) {
        JarvisBus.state(JarvisState.LISTENING)
        detector?.pause()
        kick()
        if (!listener.available) {
            respond(th("เครื่องนี้ยังไม่มีระบบแปลงเสียงเป็นข้อความครับ กรุณาติดตั้งแอป Google", "Speech recognition isn't available on this phone, sir."))
            return
        }
        val s = session
        // Give the wake word recorder a moment to let go of the microphone.
        main.postDelayed({
            if (s != session) return@postDelayed
            val onText: (String?) -> Unit = onText@{ text ->
                if (s != session) return@onText
                if (text == null) {
                    if (listener.lastErrors.isNotEmpty()) JarvisBus.heard("(ไม่ได้ยินคำสั่ง: ${listener.lastErrors.joinToString()})")
                    // After a plain "Jarvis" wake, silence most likely means a false wake: stay quiet.
                    if (followUp || wokeByPlainWord) finish() else respond(th("ขออภัยครับ ผมไม่ได้ยิน", "Sorry sir, I didn't catch that."))
                } else {
                    wokeByPlainWord = false
                    JarvisBus.heard(text)
                    handle(text)
                }
            }
            // During a Discord / LINE / Messenger call the recognizer's own mic only gets
            // silence, so JARVIS records the command itself and has it transcribed.
            if (calls.inCallNow() && listener.canTranscribe) {
                listener.listenRecorded(langTag, detector?.vad ?: Vad(), onText)
            } else {
                listener.listen(langTag, onPartial = { if (s == session) JarvisBus.heard(it) }, onResult = onText)
            }
        }, 150)
    }

    private fun respond(text: String, followUp: Boolean = false) {
        JarvisBus.state(JarvisState.SPEAKING)
        JarvisBus.reply(text)
        kick(90_000)
        detector?.resume() // so "Hey Jarvis" can interrupt
        val s = session
        voice.speak(text) {
            if (s != session) return@speak
            val todo = afterSpeech.toList(); afterSpeech.clear()
            todo.forEach { runCatching(it) }
            if (followUp) listen(followUp = true) else finish()
        }
    }

    private fun finish() {
        awaitingWakeAudio = false
        main.removeCallbacks(watchdog)
        session++
        listener.cancel()
        overlay.hide()
        busy = false
        JarvisBus.state(JarvisState.STANDBY)
        detector?.resume()
    }

    private fun handle(text: String) {
        when (val cmd = CommandRouter.parse(text)) {
            // "Hey Jarvis" said again (e.g. while JARVIS waited for a follow-up): answer and listen.
            Command.WakeOnly -> acknowledge()
            is Command.Chat -> {
                if (!brain.configured) {
                    respond(th("ถ้าอยากคุยเล่นกับผม ใส่ Gemini key ฟรีในแอปก่อนนะครับท่าน", "To chat with me, please add a free Gemini key in the app, sir."))
                    return
                }
                JarvisBus.state(JarvisState.THINKING)
                kick(60_000)
                detector?.resume() // so "Hey Jarvis" can interrupt
                val s = session
                worker.execute {
                    val b = brain
                    val reply = b.ask(cmd.text) { call -> runOnMain { runTool(call) } }
                    b.lastErrorDetail.takeIf { it.isNotEmpty() }?.let { JarvisBus.heard("(${if (b is GeminiBrain) "Gemini" else "Claude"}: $it)") }
                    main.post { if (s == session) respond(reply, followUp = prefs.followUp) }
                }
            }
            Command.Cancel -> respond(th("ครับท่าน", "Very well, sir."))
            else -> respond(execute(cmd))
        }
    }

    private fun <T> runOnMain(block: () -> T): T {
        if (Looper.myLooper() == Looper.getMainLooper()) return block()
        var result: Result<T>? = null
        val latch = CountDownLatch(1)
        main.post { result = runCatching(block); latch.countDown() }
        latch.await(10, TimeUnit.SECONDS)
        return result?.getOrThrow() ?: throw IllegalStateException("timeout")
    }

    /** Runs a command on the phone and returns what JARVIS says about it. */
    private fun execute(cmd: Command): String = when (cmd) {
        Command.AnswerCall -> {
            if (CallNotificationListener.ringingCall() == null && !calls.hasAnyCall()) th("ตอนนี้ไม่มีสายเรียกเข้าครับท่าน", "There's no incoming call, sir.")
            else { afterSpeech.add { calls.answer() }; th("รับสายครับ", "Answering, sir.") }
        }
        Command.DeclineCall -> when (calls.decline()) {
            CallController.Result.OK -> th("ปฏิเสธสายแล้วครับ", "Call declined, sir.")
            CallController.Result.NO_CALL -> th("ตอนนี้ไม่มีสายเรียกเข้าครับ", "There's no incoming call, sir.")
            CallController.Result.FAILED -> th("ผมกดปฏิเสธสายไม่ได้ครับ ลองเปิดสิทธิ์การช่วยเหลือพิเศษให้ผมนะครับ", "I couldn't decline it, sir.")
        }
        is Command.EndCall -> if (cmd.delaySeconds > 0) {
            calls.scheduleHangUp(cmd.delaySeconds) { r ->
                if (r == CallController.Result.OK) Log.i(TAG, "scheduled hang-up done")
            }
            th("รับทราบครับ ผมจะวางสายให้ในอีก ${durationTh(cmd.delaySeconds)}", "Understood. I'll end the call in ${durationEn(cmd.delaySeconds)}, sir.")
        } else when (calls.hangUp()) {
            CallController.Result.OK -> th("วางสายแล้วครับท่าน", "Call ended, sir.")
            CallController.Result.NO_CALL -> th("ตอนนี้ไม่มีสายที่คุยอยู่ครับ", "You're not on a call, sir.")
            CallController.Result.FAILED -> th("ผมวางสายไม่ได้ครับ ลองเปิดสิทธิ์การช่วยเหลือพิเศษให้ผมนะครับ", "I couldn't end the call, sir.")
        }
        Command.CancelScheduledEnd -> if (calls.cancelScheduled()) th("ยกเลิกการวางสายอัตโนมัติแล้วครับ", "Scheduled hang-up cancelled, sir.")
        else th("ไม่มีการตั้งเวลาวางสายไว้ครับ", "There was nothing scheduled, sir.")
        is Command.Search -> if (actions.search(cmd.app, cmd.query)) th("กำลังค้นหา ${cmd.query} ใน ${cmd.app.label} ครับ", "Searching ${cmd.app.label} for ${cmd.query}, sir.")
        else th("ไม่พบแอป ${cmd.app.label} ในเครื่องครับ", "${cmd.app.label} isn't installed, sir.")
        is Command.OpenKnownApp -> actions.open(cmd.app)?.let { th("เปิด $it ให้แล้วครับ", "Opening $it, sir.") }
            ?: th("ไม่พบแอป ${cmd.app.label} ในเครื่องครับ", "${cmd.app.label} isn't installed, sir.")
        is Command.OpenAppByName -> actions.openByName(cmd.name)?.let { th("เปิด $it ให้แล้วครับ", "Opening $it, sir.") }
            ?: th("ผมหาแอป ${cmd.name} ในเครื่องไม่เจอครับ", "I can't find an app called ${cmd.name}, sir.")
        is Command.WebSearch -> if (actions.webSearch(cmd.query)) th("กำลังค้นหา ${cmd.query} ครับ", "Searching for ${cmd.query}, sir.")
        else th("เปิดการค้นหาไม่ได้ครับ", "I couldn't open a search, sir.")
        is Command.Flashlight -> if (actions.flashlight(cmd.on)) th(if (cmd.on) "เปิดไฟฉายแล้วครับ" else "ปิดไฟฉายแล้วครับ", if (cmd.on) "Flashlight on, sir." else "Flashlight off, sir.")
        else th("เครื่องนี้ไม่มีไฟฉายครับ", "This phone has no flashlight, sir.")
        is Command.Volume -> { actions.volume(cmd.up); th(if (cmd.up) "เพิ่มเสียงแล้วครับ" else "ลดเสียงแล้วครับ", if (cmd.up) "Volume up, sir." else "Volume down, sir.") }
        Command.TellTime -> {
            val c = Calendar.getInstance()
            th("ตอนนี้เวลา ${c.get(Calendar.HOUR_OF_DAY)} นาฬิกา ${c.get(Calendar.MINUTE)} นาทีครับ",
                "It's ${SimpleDateFormat("h:mm a", Locale.UK).format(c.time)}, sir.")
        }
        Command.TellDate -> th("วันนี้${SimpleDateFormat("EEEEที่ d MMMM yyyy", Locale("th", "TH")).format(Date())}ครับ",
            "Today is ${SimpleDateFormat("EEEE d MMMM yyyy", Locale.UK).format(Date())}, sir.")
        Command.Cancel -> th("ครับท่าน", "Very well, sir.")
        is Command.Chat, Command.WakeOnly -> ""
    }

    private fun durationTh(s: Int) = when {
        s % 3600 == 0 -> "${s / 3600} ชั่วโมงครับ"
        s % 60 == 0 -> "${s / 60} นาทีครับ"
        else -> "$s วินาทีครับ"
    }

    private fun durationEn(s: Int) = when {
        s % 3600 == 0 -> "${s / 3600} hour" + if (s / 3600 > 1) "s" else ""
        s % 60 == 0 -> "${s / 60} minute" + if (s / 60 > 1) "s" else ""
        else -> "$s seconds"
    }

    /** Runs a tool Claude asked for. Main thread. */
    private fun runTool(call: ToolCall): String {
        val i = call.input
        return when (call.name) {
            "open_app" -> {
                val name = i["app_name"]?.toString().orEmpty()
                actions.openByName(name)?.let { "opened $it" } ?: "app '$name' not found on this phone"
            }
            "search_in_app" -> {
                val app = when (i["app"]?.toString()) {
                    "youtube" -> KnownApp.YOUTUBE; "tiktok" -> KnownApp.TIKTOK; "spotify" -> KnownApp.SPOTIFY
                    "maps" -> KnownApp.MAPS; "shopee" -> KnownApp.SHOPEE; "facebook" -> KnownApp.FACEBOOK
                    "instagram" -> KnownApp.INSTAGRAM; else -> KnownApp.GOOGLE
                }
                val q = i["query"]?.toString().orEmpty()
                if (actions.search(app, q)) "searching ${app.label} for '$q'" else "${app.label} is not installed"
            }
            "call_control" -> when (i["action"]?.toString()) {
                "answer" -> if (CallNotificationListener.ringingCall() != null || calls.hasAnyCall()) {
                    afterSpeech.add { calls.answer() }; "the call will be answered after you finish speaking"
                } else "no incoming call"
                "decline" -> calls.decline().name.lowercase()
                "cancel_scheduled_hang_up" -> if (calls.cancelScheduled()) "cancelled" else "nothing was scheduled"
                else -> {
                    val delay = (i["delay_seconds"] as? Number)?.toInt() ?: 0
                    if (delay > 0) { calls.scheduleHangUp(delay) {}; "will hang up in $delay seconds" }
                    else calls.hangUp().name.lowercase()
                }
            }
            "device_control" -> when (i["action"]?.toString()) {
                "flashlight_on" -> if (actions.flashlight(true)) "flashlight on" else "no flashlight"
                "flashlight_off" -> if (actions.flashlight(false)) "flashlight off" else "no flashlight"
                "volume_up" -> { actions.volume(true); "volume raised" }
                else -> { actions.volume(false); "volume lowered" }
            }
            else -> "unknown tool"
        }
    }

    // ---------------------------------------------------------------- calls

    private fun onIncomingCall(info: CallInfo) {
        if (prefs.autoAnswer) {
            main.postDelayed({ calls.answer() }, 1500)
            return
        }
        if (!prefs.announceCalls) return
        if (busy) interrupt() else if (!begin()) return
        JarvisBus.state(JarvisState.SPEAKING)
        val msg = th("ท่านครับ มีสายเรียกเข้าจาก ${info.caller} ทาง ${info.appName} ครับ จะรับสายไหมครับ",
            "Sir, ${info.caller} is calling on ${info.appName}. Shall I answer?")
        JarvisBus.reply(msg)
        val s = session
        voice.speak(msg) { if (s == session) listenForCallDecision() }
    }

    private fun listenForCallDecision() {
        JarvisBus.state(JarvisState.LISTENING)
        detector?.pause()
        kick()
        val s = session
        listener.listen(langTag, onPartial = { if (s == session) JarvisBus.heard(it) }) { text ->
            if (s != session) return@listen
            if (text == null) { finish(); return@listen }
            JarvisBus.heard(text)
            val t = text.lowercase()
            val cmd = CommandRouter.parse(text)
            val no = cmd is Command.DeclineCall || cmd is Command.EndCall ||
                listOf("ไม่", "no", "don't", "ไม่ต้อง", "ไม่รับ").any { t.startsWith(it) || t.contains("ไม่รับ") }
            val yes = !no && (cmd is Command.AnswerCall ||
                listOf("รับ", "ใช่", "เอา", "โอเค", "ok", "yes", "sure", "ได้", "answer").any { t.contains(it) })
            when {
                yes -> { calls.answer(); finish() }
                no -> {
                    calls.decline()
                    respond(th("ปฏิเสธสายให้แล้วครับ", "Declined, sir."))
                }
                else -> handle(text)
            }
        }
    }
}
