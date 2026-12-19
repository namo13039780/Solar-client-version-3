package com.jarvis.assistant

import kotlin.math.sqrt

/** Simple energy-based voice activity detection with an adaptive noise floor. */
class Vad {
    @Volatile var floor = 300f
        private set

    fun rms(c: ShortArray, n: Int = c.size): Float {
        var s = 0.0
        for (i in 0 until n) s += c[i] * c[i].toDouble()
        return sqrt(s / n).toFloat()
    }

    fun isSpeech(rms: Float) = rms > maxOf(floor * 3f, 350f)

    /** Call with background audio (not during speech). */
    fun learn(rms: Float) {
        floor = (0.95f * floor + 0.05f * rms.coerceAtMost(floor * 2f + 50f)).coerceIn(20f, 3000f)
    }
}

/**
 * Collects one spoken command: waits for speech to start, then records until
 * the speaker pauses. Used for "Jarvis, open YouTube" said in one breath and for
 * commands during calls.
 */
class CommandRecorder(private val vad: Vad, private val waitMs: Int, private val endSilenceMs: Int = 800, private val maxMs: Int = 8000) {
    private val chunks = ArrayList<ShortArray>()
    private var waited = 0
    private var silence = 0
    private var total = 0
    private var speechMs = 0
    var started = false
        private set

    fun addPreRoll(pcm: ShortArray) { chunks.add(pcm) }

    /** Feeds an 80 ms chunk; returns true when the command is complete (or nobody spoke). */
    fun feed(chunk: ShortArray, n: Int = chunk.size): Boolean {
        val ms = n * 1000 / 16000
        chunks.add(chunk.copyOf(n))
        total += ms
        val speech = vad.isSpeech(vad.rms(chunk, n))
        if (!started) {
            if (speech) { started = true; speechMs += ms } else { waited += ms; if (waited >= waitMs) return true }
        } else {
            if (speech) { silence = 0; speechMs += ms } else silence += ms
            if (silence >= endSilenceMs) return true
        }
        return total >= maxMs
    }

    /** The recorded audio, or null if there was no real command (only silence or a short noise). */
    fun result(minSpeechMs: Int = 300): ShortArray? {
        if (!started || speechMs < minSpeechMs) return null
        val out = ShortArray(chunks.sumOf { it.size })
        var p = 0
        for (c in chunks) { System.arraycopy(c, 0, out, p, c.size); p += c.size }
        return out
    }
}
