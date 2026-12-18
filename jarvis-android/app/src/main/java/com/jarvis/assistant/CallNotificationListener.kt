package com.jarvis.assistant

import android.app.Notification
import android.app.PendingIntent
import android.app.Person
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log

/** A call notification from LINE, Messenger, Discord, the phone app, etc. */
data class CallInfo(
    val key: String,
    val pkg: String,
    val appName: String,
    val caller: String,
    val answer: PendingIntent?,
    val decline: PendingIntent?,
    val hangUp: PendingIntent?,
    val content: PendingIntent?,
) {
    val ringing: Boolean get() = answer != null
}

/**
 * Watches notifications for incoming and ongoing calls. Call notifications carry
 * "Answer" / "Decline" / "Hang up" buttons, and pressing those buttons for the user
 * is the most reliable way to control calls in LINE, Messenger and Discord.
 */
class CallNotificationListener : NotificationListenerService() {

    companion object {
        @Volatile var instance: CallNotificationListener? = null
            private set
        private val calls = linkedMapOf<String, CallInfo>()
        private const val TAG = "JarvisCalls"

        /** Callback for a newly ringing call (set by JarvisService). */
        @Volatile var onRinging: ((CallInfo) -> Unit)? = null

        private val VOIP_APPS = mapOf(
            "jp.naver.line.android" to "LINE",
            "com.facebook.orca" to "Messenger",
            "com.facebook.mlite" to "Messenger Lite",
            "com.discord" to "Discord",
            "com.whatsapp" to "WhatsApp",
            "org.telegram.messenger" to "Telegram",
            "com.skype.raider" to "Skype",
            "us.zoom.videomeetings" to "Zoom",
            "com.google.android.apps.tachyon" to "Google Meet",
        )

        private val DECLINE_WORDS = listOf("decline", "reject", "dismiss", "ignore", "ปฏิเสธ", "ไม่รับ")
        private val HANGUP_WORDS = listOf("hang up", "hangup", "end call", "end", "leave", "disconnect", "วางสาย", "จบ", "ออก", "ตัดการเชื่อมต่อ", "ยกเลิกการเชื่อมต่อ")
        private val ANSWER_WORDS = listOf("answer", "accept", "join", "pick up", "รับสาย", "รับ", "ตอบรับ", "เข้าร่วม")

        fun ringingCall(): CallInfo? = synchronized(calls) { calls.values.lastOrNull { it.ringing } }
        fun ongoingCall(): CallInfo? = synchronized(calls) { calls.values.lastOrNull { !it.ringing && it.hangUp != null } }
        fun anyCall(): CallInfo? = synchronized(calls) { calls.values.lastOrNull() }
    }

    override fun onListenerConnected() {
        instance = this
        try { activeNotifications?.forEach { handle(it, announce = false) } } catch (_: Exception) {}
    }

    override fun onListenerDisconnected() { instance = null }

    override fun onNotificationPosted(sbn: StatusBarNotification) { handle(sbn, announce = true) }

    override fun onNotificationRemoved(sbn: StatusBarNotification) {
        synchronized(calls) { calls.remove(sbn.key) }
    }

    private fun handle(sbn: StatusBarNotification, announce: Boolean) {
        val n = sbn.notification ?: return
        val pkg = sbn.packageName
        val isCallCategory = n.category == Notification.CATEGORY_CALL
        val isVoip = pkg in VOIP_APPS
        if (!isCallCategory && !isVoip) return

        var answer: PendingIntent? = null
        var decline: PendingIntent? = null
        var hangUp: PendingIntent? = null
        for (a in n.actions ?: emptyArray()) {
            val title = a.title?.toString()?.lowercase()?.trim() ?: continue
            when {
                DECLINE_WORDS.any { title.contains(it) } -> decline = a.actionIntent
                HANGUP_WORDS.any { title == it || title.startsWith(it) || (it.length > 3 && title.contains(it)) } -> hangUp = a.actionIntent
                ANSWER_WORDS.any { title == it || title.startsWith(it) || (it.length > 3 && title.contains(it)) } -> answer = a.actionIntent
            }
        }
        // VoIP apps also post chat messages: only treat it as a call if it looks like one.
        if (!isCallCategory && answer == null && hangUp == null) return
        if (answer == null && decline != null && hangUp == null && isCallCategory && (n.flags and Notification.FLAG_ONGOING_EVENT) != 0) {
            // An ongoing call whose only button is "decline"-like ("ปิด"/"dismiss") is really "hang up".
            hangUp = decline; decline = null
        }

        val caller = callerName(n)
        val appName = VOIP_APPS[pkg] ?: try {
            packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
        } catch (_: Exception) { "โทรศัพท์" }

        val info = CallInfo(sbn.key, pkg, appName, caller, answer, decline, hangUp, n.contentIntent)
        val isNewRinging = synchronized(calls) {
            val old = calls[sbn.key]
            calls[sbn.key] = info
            info.ringing && (old == null || !old.ringing)
        }
        Log.i(TAG, "call notif pkg=$pkg caller=$caller ringing=${info.ringing} hangUp=${hangUp != null}")
        if (announce && isNewRinging) onRinging?.invoke(info)
    }

    private fun callerName(n: Notification): String {
        val e = n.extras
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            @Suppress("DEPRECATION")
            val person = e.getParcelable<Person>(Notification.EXTRA_CALL_PERSON)
            person?.name?.toString()?.takeIf { it.isNotBlank() }?.let { return it }
        }
        return (e.getCharSequence(Notification.EXTRA_TITLE) ?: e.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE))
            ?.toString()?.takeIf { it.isNotBlank() } ?: "ไม่ทราบชื่อ"
    }
}
