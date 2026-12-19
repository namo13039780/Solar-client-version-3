package com.jarvis.assistant

import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Log

/** One-shot speech-to-text for the command that follows "Hey Jarvis". Main thread only. */
class CommandListener(private val context: Context) {
    private val main = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var callback: ((String?) -> Unit)? = null
    private val timeout = Runnable { deliver(null) }

    val available: Boolean get() = SpeechRecognizer.isRecognitionAvailable(context)

    private val feeder = AudioFeeder()

    /**
     * @param ownAudio record the mic ourselves and feed it to the recognizer
     *   (Android 13+). Needed during calls, when the recognizer's own mic is silenced.
     */
    fun listen(languageTag: String, ownAudio: Boolean = false, onPartial: (String) -> Unit = {}, onResult: (String?) -> Unit) {
        cancel()
        callback = onResult
        val r = SpeechRecognizer.createSpeechRecognizer(context)
        recognizer = r
        r.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) { JarvisBus.level(((rmsdB + 2f) / 12f).coerceIn(0f, 1f)) }
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onError(error: Int) {
                Log.i("JarvisListen", "recognizer error $error")
                deliver(null)
            }
            override fun onResults(results: Bundle?) {
                val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                deliver(text)
            }
            override fun onPartialResults(partial: Bundle?) {
                partial?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                    ?.takeIf { it.isNotBlank() }?.let(onPartial)
            }
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, languageTag)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, languageTag)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
            if (ownAudio && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                feeder.start()?.let { source ->
                    putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, source)
                    putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
                    putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
                    putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, AudioFeeder.SAMPLE_RATE)
                }
            }
        }
        main.postDelayed(timeout, 15000)
        r.startListening(intent)
    }

    private fun deliver(text: String?) {
        main.removeCallbacks(timeout)
        val cb = callback ?: return
        callback = null
        destroyRecognizer()
        cb(text?.trim()?.takeIf { it.isNotEmpty() })
    }

    fun cancel() {
        main.removeCallbacks(timeout)
        callback = null
        destroyRecognizer()
    }

    private fun destroyRecognizer() {
        feeder.stop()
        recognizer?.let { try { it.cancel(); it.destroy() } catch (_: Exception) {} }
        recognizer = null
    }
}
