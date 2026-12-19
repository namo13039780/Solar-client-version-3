package com.jarvis.assistant

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * After an app update or a phone restart JARVIS's listening service is gone, and
 * Android does not let an app turn the microphone back on from the background.
 * If JARVIS was on, post a notification: one tap opens the app, which turns it back on.
 */
class RestartReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (!Prefs(context).enabled || JarvisService.instance != null) return
        val nm = context.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("jarvis_restart", "JARVIS restart", NotificationManager.IMPORTANCE_DEFAULT))
        val open = PendingIntent.getActivity(context, 3, Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE)
        val n = Notification.Builder(context, "jarvis_restart")
            .setSmallIcon(R.drawable.ic_jarvis)
            .setContentTitle("แตะเพื่อเปิด J.A.R.V.I.S. อีกครั้ง")
            .setContentText(if (intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) "แอปเพิ่งอัปเดต JARVIS จึงหยุดฟังชั่วคราว" else "มือถือเพิ่งเปิดเครื่อง JARVIS ยังไม่ได้เริ่มฟัง")
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        try { nm.notify(8, n) } catch (_: SecurityException) {}
    }
}
