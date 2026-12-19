package com.jarvis.assistant

import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Log
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Speech-to-text for commands. Main thread only. Three ways in:
 *  - [listen]: the recognizer opens the mic itself (normal case, shows live text)
 *  - [transcribe]: turn audio JARVIS already recorded into text
 *    (Android 13+; tries the on-device recognizer, then the normal one)
 *  - [listenRecorded]: record the command ourselves, then [transcribe] it
 *    (during calls, when the recognizer's own mic only gets silence)
 */
class CommandListener(private val context: Context) {
    private val main = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var pipeRead: ParcelFileDescriptor? = null
    private var callback: ((String?) -> Unit)? = null
    private val timeout = Runnable { onAttemptFailed(-1) }
    private var pending: (() -> Unit)? = null
    @Volatile private var generation = 0

    /** Errors of the last attempt(s), for the on-screen diagnostics. */
    var lastErrors = mutableListOf<String>()
        private set

    val available: Boolean get() = SpeechRecognizer.isRecognitionAvailable(context)
    val canTranscribe: Boolean get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU

    private fun baseIntent(languageTag: String) = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE, languageTag)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, languageTag)
        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)
        putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
        putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
    }

    private fun listenerFor(onPartial: (String) -> Unit, onText: (String?) -> Unit) = object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) { JarvisBus.level(((rmsdB + 2f) / 12f).coerceIn(0f, 1f)) }
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onError(error: Int) { Log.i(TAG, "recognizer error $error"); onAttemptFailed(error) }
        override fun onResults(results: Bundle?) {
            onText(results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim()?.takeIf { it.isNotEmpty() })
        }
        override fun onPartialResults(partial: Bundle?) {
            partial?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.takeIf { it.isNotBlank() }?.let(onPartial)
        }
        override fun onEvent(eventType: Int, params: Bundle?) {}
    }

    /** Attempt failed: try the next way if there is one, else report no result. */
    private fun onAttemptFailed(error: Int) {
        main.removeCallbacks(timeout)
        lastErrors.add(errorName(error))
        destroyRecognizer()
        val next = pending
        pending = null
        if (next != null) next() else deliver(null)
    }

    fun listen(languageTag: String, onPartial: (String) -> Unit = {}, onResult: (String?) -> Unit) {
        cancel()
        lastErrors.clear()
        callback = onResult
        val r = SpeechRecognizer.createSpeechRecognizer(context)
        recognizer = r
        r.setRecognitionListener(listenerFor(onPartial) { text -> if (text == null) onAttemptFailed(SpeechRecognizer.ERROR_NO_MATCH) else deliver(text) })
        main.postDelayed(timeout, 15000)
        r.startListening(baseIntent(languageTag))
    }

    /** Converts already recorded 16 kHz mono PCM into text. */
    fun transcribe(pcm: ShortArray, languageTag: String, onResult: (String?) -> Unit) {
        cancel()
        lastErrors.clear()
        callback = onResult
        if (!canTranscribe) { lastErrors.add("android<13"); deliver(null); return }
        val ways = mutableListOf<Boolean>()
        if (SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) ways.add(true)
        if (available) ways.add(false)
        fun attempt() {
            val onDevice = ways.removeFirstOrNull() ?: run { deliver(null); return }
            pending = if (ways.isNotEmpty()) { { attempt() } } else null
            startFed(pcm, languageTag, onDevice)
        }
        attempt()
    }

    private fun startFed(pcm: ShortArray, languageTag: String, onDevice: Boolean) {
        val r = try {
            if (onDevice) SpeechRecognizer.createOnDeviceSpeechRecognizer(context) else SpeechRecognizer.createSpeechRecognizer(context)
        } catch (e: Exception) { onAttemptFailed(-2); return }
        recognizer = r
        val pipe = ParcelFileDescriptor.createPipe()
        pipeRead = pipe[0]
        // Command audio plus a second of silence so the recognizer knows the speaker finished.
        val bytes = ByteBuffer.allocate((pcm.size + 16000) * 2).order(ByteOrder.LITTLE_ENDIAN)
        pcm.forEach { bytes.putShort(it) }
        Thread({
            try {
                ParcelFileDescriptor.AutoCloseOutputStream(pipe[1]).use { it.write(bytes.array()) }
            } catch (_: Exception) {}
        }, "jarvis-feed").start()
        r.setRecognitionListener(listenerFor({}) { text ->
            if (text == null) onAttemptFailed(SpeechRecognizer.ERROR_NO_MATCH) else deliver(text)
        })
        val intent = baseIntent(languageTag).apply {
            putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, pipe[0])
            putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
            putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
            putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, 16000)
        }
        Log.i(TAG, "transcribing ${pcm.size / 16} ms on ${if (onDevice) "on-device" else "default"} recognizer")
        main.postDelayed(timeout, 12000)
        r.startListening(intent)
    }

    /** Records one command with JARVIS's own mic, then transcribes it. */
    fun listenRecorded(languageTag: String, vad: Vad, onResult: (String?) -> Unit) {
        cancel()
        lastErrors.clear()
        val gen = generation
        callback = onResult
        Thread({
            val pcm = SpeechCapture.record(vad, waitMs = 6000) { gen != generation }
            main.post {
                if (gen != generation) return@post
                if (pcm == null) { lastErrors.add("no speech"); deliver(null) } else {
                    val cb = callback ?: return@post
                    callback = null
                    transcribe(pcm, languageTag, cb)
                }
            }
        }, "jarvis-capture").start()
    }

    private fun deliver(text: String?) {
        main.removeCallbacks(timeout)
        pending = null
        val cb = callback ?: return
        callback = null
        destroyRecognizer()
        cb(text)
    }

    fun cancel() {
        generation++
        main.removeCallbacks(timeout)
        callback = null
        pending = null
        destroyRecognizer()
    }

    private fun destroyRecognizer() {
        recognizer?.let { try { it.cancel(); it.destroy() } catch (_: Exception) {} }
        recognizer = null
        try { pipeRead?.close() } catch (_: Exception) {}
        pipeRead = null
    }

    private fun errorName(e: Int) = when (e) {
        -1 -> "timeout"
        -2 -> "no recognizer"
        SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "network timeout"
        SpeechRecognizer.ERROR_NETWORK -> "network"
        SpeechRecognizer.ERROR_AUDIO -> "audio"
        SpeechRecognizer.ERROR_SERVER -> "server"
        SpeechRecognizer.ERROR_CLIENT -> "client"
        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "no speech"
        SpeechRecognizer.ERROR_NO_MATCH -> "no match"
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "busy"
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "permission"
        12 -> "language not supported"
        13 -> "language unavailable"
        else -> "error $e"
    }

    companion object { private const val TAG = "JarvisListen" }
}
