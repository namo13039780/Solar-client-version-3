package com.jarvis.assistant

import android.content.Context
import android.media.AudioAttributes
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/**
 * JARVIS's voice: Android text-to-speech with its own pitch, speed and a chosen
 * voice per language. Thai text is spoken with a Thai voice, everything else
 * with a British English voice.
 */
class JarvisVoice(context: Context, private val prefs: Prefs, onReady: () -> Unit = {}) {
    private val main = Handler(Looper.getMainLooper())
    private val callbacks = ConcurrentHashMap<String, () -> Unit>()
    private val ids = AtomicInteger()
    @Volatile var ready = false
        private set
    private lateinit var tts: TextToSpeech

    init {
        tts = TextToSpeech(context.applicationContext) { status ->
            ready = status == TextToSpeech.SUCCESS
            if (ready) {
                tts.setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ASSISTANT)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(id: String) {}
                    override fun onDone(id: String) = finish(id)
                    @Deprecated("Deprecated in Java")
                    override fun onError(id: String) = finish(id)
                    override fun onError(id: String, errorCode: Int) = finish(id)
                    override fun onStop(id: String, interrupted: Boolean) = finish(id)
                })
            }
            main.post(onReady)
        }
    }

    private fun finish(id: String) {
        callbacks.remove(id)?.let { main.post(it) }
    }

    fun voices(thai: Boolean): List<Voice> {
        if (!ready) return emptyList()
        val lang = if (thai) "th" else "en"
        return (tts.voices ?: emptySet())
            .filter { it.locale.language == lang && !it.features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) }
            .sortedWith(compareBy({ it.isNetworkConnectionRequired }, { it.name }))
    }

    /** Speaks [text]; [then] runs on the main thread when speaking ends. */
    fun speak(text: String, then: () -> Unit = {}) {
        if (!ready || text.isBlank()) { main.post(then); return }
        val thai = text.any { it in '\u0E00'..'\u0E7F' }
        applyVoice(thai)
        val id = "j${ids.incrementAndGet()}"
        callbacks[id] = then
        // Some TTS engines occasionally never report the end of an utterance;
        // never let that leave JARVIS waiting forever.
        main.postDelayed({ finish(id) }, (4000L + text.length * 180L).coerceAtMost(60_000L))
        val params = Bundle().apply { putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1f) }
        val r = tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, id)
        if (r != TextToSpeech.SUCCESS) finish(id)
    }

    fun stop() {
        if (ready) tts.stop()
        val pending = callbacks.keys.toList()
        pending.forEach { finish(it) }
    }

    private fun applyVoice(thai: Boolean) {
        val wanted = if (thai) prefs.voiceTh else prefs.voiceEn
        val voice = (tts.voices ?: emptySet()).firstOrNull { it.name == wanted }
        if (voice != null) {
            tts.voice = voice
        } else {
            tts.language = if (thai) Locale("th", "TH") else Locale.UK
        }
        tts.setPitch(prefs.pitch / 100f)
        tts.setSpeechRate(prefs.rate / 100f)
    }

    fun shutdown() {
        stop()
        tts.shutdown()
    }
}
