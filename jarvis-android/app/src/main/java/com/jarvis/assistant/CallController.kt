package com.jarvis.assistant

import android.Manifest
import android.annotation.SuppressLint
import android.app.ActivityOptions
import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.telecom.TelecomManager
import android.util.Log

/**
 * Answers, declines and hangs up calls. Tries, in order:
 *  1. the call notification's own buttons (LINE / Messenger / Discord / phone)
 *  2. Android's TelecomManager (normal phone calls)
 *  3. pressing the on-screen button with the accessibility service
 */
class CallController(private val context: Context) {

    private val main = Handler(Looper.getMainLooper())
    private val telecom = context.getSystemService(TelecomManager::class.java)
    private var scheduledEnd: Runnable? = null
    var scheduledEndAt: Long = 0L
        private set

    enum class Result { OK, NO_CALL, FAILED }

    private fun fire(pi: PendingIntent): Boolean = try {
        if (Build.VERSION.SDK_INT >= 34) {
            val opts = ActivityOptions.makeBasic()
                .setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED)
            pi.send(context, 0, null, null, null, null, opts.toBundle())
        } else {
            pi.send()
        }
        true
    } catch (e: Exception) {
        Log.w(TAG, "PendingIntent failed", e); false
    }

    private fun hasPerm(p: String) = context.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED

    @SuppressLint("MissingPermission")
    private fun phoneRinging(): Boolean = hasPerm(Manifest.permission.READ_PHONE_STATE) && try {
        telecom.isInCall && CallNotificationListener.ongoingCall() == null
    } catch (_: Exception) { false }

    @SuppressLint("MissingPermission")
    fun answer(): Result {
        CallNotificationListener.ringingCall()?.let { call ->
            if (call.answer != null && fire(call.answer)) return Result.OK
        }
        if (hasPerm(Manifest.permission.ANSWER_PHONE_CALLS) && phoneRinging()) {
            try { telecom.acceptRingingCall(); return Result.OK } catch (e: Exception) { Log.w(TAG, "acceptRingingCall", e) }
        }
        if (JarvisAccessibilityService.instance?.clickAnswer() == true) return Result.OK
        return if (CallNotificationListener.ringingCall() == null) Result.NO_CALL else Result.FAILED
    }

    @SuppressLint("MissingPermission")
    fun decline(): Result {
        val call = CallNotificationListener.ringingCall()
        if (call?.decline != null && fire(call.decline)) return Result.OK
        if (call?.hangUp != null && fire(call.hangUp)) return Result.OK
        if (Build.VERSION.SDK_INT >= 28 && hasPerm(Manifest.permission.ANSWER_PHONE_CALLS)) {
            try { if (telecom.endCall()) return Result.OK } catch (e: Exception) { Log.w(TAG, "endCall", e) }
        }
        if (JarvisAccessibilityService.instance?.clickDecline() == true) return Result.OK
        return if (call == null) Result.NO_CALL else Result.FAILED
    }

    @SuppressLint("MissingPermission")
    fun hangUp(): Result {
        val ongoing = CallNotificationListener.ongoingCall()
        if (ongoing?.hangUp != null && fire(ongoing.hangUp)) return Result.OK
        if (CallNotificationListener.ringingCall() != null) return decline()
        if (Build.VERSION.SDK_INT >= 28 && hasPerm(Manifest.permission.ANSWER_PHONE_CALLS)) {
            try { if (telecom.endCall()) return Result.OK } catch (e: Exception) { Log.w(TAG, "endCall", e) }
        }
        // Bring the call screen to the front, then press its hang-up button.
        val a11y = JarvisAccessibilityService.instance
        val any = CallNotificationListener.anyCall()
        if (a11y != null) {
            if (a11y.clickHangUp()) return Result.OK
            if (any?.content != null && fire(any.content)) {
                main.postDelayed({ a11y.clickHangUp() }, 1200)
                return Result.OK
            }
        }
        return if (any == null) Result.NO_CALL else Result.FAILED
    }

    /** Hangs up after [seconds]. */
    fun scheduleHangUp(seconds: Int, onDone: (Result) -> Unit) {
        cancelScheduled()
        val r = Runnable { scheduledEnd = null; scheduledEndAt = 0; onDone(hangUp()) }
        scheduledEnd = r
        scheduledEndAt = System.currentTimeMillis() + seconds * 1000L
        main.postDelayed(r, seconds * 1000L)
    }

    fun cancelScheduled(): Boolean {
        val r = scheduledEnd ?: return false
        main.removeCallbacks(r)
        scheduledEnd = null
        scheduledEndAt = 0
        return true
    }

    fun hasAnyCall(): Boolean = CallNotificationListener.anyCall() != null || phoneRinging()

    /** True while a phone or VoIP call (Discord, LINE, Messenger...) is using the audio system. */
    fun inCallNow(): Boolean {
        val mode = context.getSystemService(android.media.AudioManager::class.java).mode
        return mode == android.media.AudioManager.MODE_IN_COMMUNICATION || mode == android.media.AudioManager.MODE_IN_CALL ||
            CallNotificationListener.ongoingCall() != null
    }

    companion object { private const val TAG = "JarvisCallCtl" }
}
