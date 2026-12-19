package com.jarvis.assistant

import android.os.Handler
import android.os.Looper

enum class JarvisState { OFF, STANDBY, ACKNOWLEDGING, LISTENING, THINKING, SPEAKING }

/** Tiny in-process event bus so the UI and the overlay can follow the service. */
object JarvisBus {
    interface Listener {
        fun onState(state: JarvisState) {}
        fun onHeard(text: String) {}
        fun onReply(text: String) {}
        fun onLevel(level: Float) {}
        fun onMeter(text: String) {}
    }

    private val main = Handler(Looper.getMainLooper())
    private val listeners = mutableSetOf<Listener>()

    @Volatile var state: JarvisState = JarvisState.OFF
        private set
    @Volatile var lastHeard: String = ""
        private set
    @Volatile var lastReply: String = ""
        private set

    fun add(l: Listener) = main.post {
        listeners.add(l)
        l.onState(state); if (lastHeard.isNotEmpty()) l.onHeard(lastHeard); if (lastReply.isNotEmpty()) l.onReply(lastReply)
    }

    fun remove(l: Listener) = main.post { listeners.remove(l) }

    fun state(s: JarvisState) { state = s; main.post { listeners.toList().forEach { it.onState(s) } } }
    fun heard(t: String) { lastHeard = t; main.post { listeners.toList().forEach { it.onHeard(t) } } }
    fun reply(t: String) { lastReply = t; main.post { listeners.toList().forEach { it.onReply(t) } } }
    fun level(v: Float) = main.post { listeners.toList().forEach { it.onLevel(v) } }
    /** Live mic / wake word meter for the main screen. */
    fun meter(t: String) = main.post { listeners.toList().forEach { it.onMeter(t) } }
}
