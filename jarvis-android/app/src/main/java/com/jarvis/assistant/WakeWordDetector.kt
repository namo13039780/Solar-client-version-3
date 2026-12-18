package com.jarvis.assistant

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Process
import android.util.Log
import kotlin.math.sqrt

/**
 * Listens to the microphone on a background thread and calls [onWake] when
 * "Hey Jarvis" is heard. [pause] releases the microphone so the speech
 * recognizer can use it; [resume] takes it back.
 */
class WakeWordDetector(
    context: Context,
    private val threshold: () -> Float,
    private val onWake: (score: Float) -> Unit,
) {
    private val engine: WakeWordEngine
    @Volatile private var running = false
    @Volatile private var paused = true
    private var thread: Thread? = null
    private val lock = Object()

    init {
        val a = context.assets
        fun read(name: String) = a.open("oww/$name").use { it.readBytes() }
        engine = WakeWordEngine(read("melspectrogram.onnx"), read("embedding_model.onnx"), read("hey_jarvis_v0.1.onnx"))
    }

    fun start() {
        if (running) return
        running = true
        paused = false
        thread = Thread({ loop() }, "jarvis-wakeword").also { it.start() }
    }

    fun pause() { paused = true }

    fun resume() {
        synchronized(lock) { paused = false; lock.notifyAll() }
    }

    fun stop() {
        running = false
        resume()
        thread?.join(1500)
        thread = null
        engine.close()
    }

    @SuppressLint("MissingPermission")
    private fun loop() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
        val minBuf = AudioRecord.getMinBufferSize(WakeWordEngine.SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val chunk = ShortArray(WakeWordEngine.CHUNK)
        var lastWake = 0L

        while (running) {
            // Wait while paused (mic is free for the speech recognizer).
            synchronized(lock) { while (running && paused) lock.wait(500) }
            if (!running) break

            val rec = try {
                AudioRecord(
                    MediaRecorder.AudioSource.VOICE_RECOGNITION, WakeWordEngine.SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT,
                    maxOf(minBuf, WakeWordEngine.CHUNK * 4),
                )
            } catch (e: Exception) {
                Log.e(TAG, "AudioRecord failed", e); Thread.sleep(2000); continue
            }
            if (rec.state != AudioRecord.STATE_INITIALIZED) {
                rec.release(); Thread.sleep(2000); continue
            }
            engine.reset()
            rec.startRecording()
            try {
                while (running && !paused) {
                    var read = 0
                    while (read < chunk.size && running && !paused) {
                        val n = rec.read(chunk, read, chunk.size - read)
                        if (n <= 0) { Thread.sleep(20); break }
                        read += n
                    }
                    if (read < chunk.size) continue
                    var sum = 0.0
                    for (s in chunk) sum += s * s.toDouble()
                    JarvisBus.level((sqrt(sum / chunk.size) / 6000.0).toFloat().coerceIn(0f, 1f))

                    val score = engine.process(chunk)
                    val now = System.currentTimeMillis()
                    if (score >= threshold() && now - lastWake > 2000) {
                        lastWake = now
                        Log.i(TAG, "wake word score=$score")
                        paused = true
                        onWake(score)
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "wake loop error", e)
            } finally {
                try { rec.stop() } catch (_: Exception) {}
                rec.release()
            }
        }
    }

    companion object { private const val TAG = "JarvisWake" }
}
