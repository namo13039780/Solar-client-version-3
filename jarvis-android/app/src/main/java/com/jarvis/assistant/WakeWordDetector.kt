package com.jarvis.assistant

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Process
import android.util.Log

/** A wake phrase and its model file in assets/oww. */
enum class WakeWord(val file: String) {
    HEY_JARVIS("hey_jarvis_v0.1.onnx"),
    JARVIS("jarvis_v1.onnx"),
}

/**
 * Listens to the microphone on a background thread and calls [onWake] when a
 * wake word is heard. [pause] releases the microphone so the speech recognizer
 * can use it; [resume] takes it back.
 *
 * The loop rebuilds its AudioRecord when the recording dies (another app took the
 * mic, audio server restarted) or stays completely silent, so wake words keep
 * working after many conversations.
 */
class WakeWordDetector(
    context: Context,
    private val threshold: (WakeWord) -> Float,
    /** How many 80 ms chunks in a row must pass the threshold (filters short sound-alikes). */
    private val patience: (WakeWord) -> Int = { 1 },
    private val onWake: (word: WakeWord, score: Float) -> Unit,
    /**
     * Called after [onWake] with what the user said straight after the wake word
     * ("Jarvis, open YouTube" in one breath), or null if they paused.
     */
    private val onCommandAudio: (ShortArray?) -> Unit = {},
) {
    val vad = Vad()
    private val engine: WakeWordEngine
    /** The wake words that have a model in assets, in the engine's score order. */
    val words: List<WakeWord>
    @Volatile private var running = false
    @Volatile private var paused = true
    @Volatile var recording = false
        private set
    /** True while Android hands us only silence (another app, e.g. a call, holds the mic). */
    @Volatile var silenced = false
        private set
    private var thread: Thread? = null
    private val lock = Object()

    init {
        val a = context.assets
        fun read(name: String) = a.open("oww/$name").use { it.readBytes() }
        val available = a.list("oww")?.toSet() ?: emptySet()
        words = WakeWord.entries.filter { it.file in available }
        engine = WakeWordEngine(read("melspectrogram.onnx"), read("embedding_model.onnx"), words.map { read(it.file) })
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
    private fun open(minBuf: Int): AudioRecord? = try {
        val rec = AudioRecord(
            MediaRecorder.AudioSource.VOICE_RECOGNITION, WakeWordEngine.SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT,
            maxOf(minBuf, WakeWordEngine.CHUNK * 4),
        )
        if (rec.state == AudioRecord.STATE_INITIALIZED) rec else { rec.release(); null }
    } catch (e: Exception) {
        Log.e(TAG, "AudioRecord failed", e); null
    }

    private fun loop() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
        val minBuf = AudioRecord.getMinBufferSize(WakeWordEngine.SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val chunk = ShortArray(WakeWordEngine.CHUNK)
        var lastWake = 0L

        while (running) {
            // Wait while paused (mic is free for the speech recognizer).
            synchronized(lock) { while (running && paused) lock.wait(500) }
            if (!running) break

            val rec = open(minBuf)
            if (rec == null) { Thread.sleep(1000); continue }
            engine.reset()
            try {
                rec.startRecording()
                if (rec.recordingState != AudioRecord.RECORDSTATE_RECORDING) { Thread.sleep(500); continue }
                recording = true
                var silentChunks = 0
                val streak = IntArray(words.size)
                val recent = ArrayDeque<ShortArray>()
                var meterTick = 0
                val meterMax = FloatArray(words.size)
                read@ while (running && !paused) {
                    var read = 0
                    while (read < chunk.size) {
                        val n = rec.read(chunk, read, chunk.size - read)
                        if (n < 0) { Log.w(TAG, "read error $n, reopening mic"); break@read }
                        if (n == 0) { Thread.sleep(10); if (!running || paused) break@read; continue }
                        read += n
                    }
                    // All-zero audio for ~4 s means another app is holding the mic and we are
                    // silenced: reopen so we get the mic back once it is free.
                    if (chunk.all { it.toInt() == 0 }) {
                        if (++silentChunks > 50) {
                            silenced = true
                            JarvisBus.meter("ไมค์ถูกแอปอื่นใช้อยู่ (JARVIS ได้ยินแต่ความเงียบ)")
                            Log.w(TAG, "silenced, reopening mic"); break@read
                        }
                    } else { silentChunks = 0; silenced = false }

                    val rms = vad.rms(chunk)
                    if (!vad.isSpeech(rms)) vad.learn(rms)
                    JarvisBus.level((rms / 6000f).coerceIn(0f, 1f))
                    recent.addLast(chunk.copyOf()); while (recent.size > 2) recent.removeFirst()

                    val scores = engine.process(chunk)
                    meterTick++
                    for (k in scores.indices) meterMax[k] = maxOf(meterMax[k], scores[k])
                    if (meterTick % 4 == 0) { // ~3 times a second
                        val bars = ((rms / 3000f) * 8).toInt().coerceIn(0, 8)
                        JarvisBus.meter("ไมค์ " + "▮".repeat(bars) + "▯".repeat(8 - bars) + "   " +
                            words.indices.joinToString("   ") { k -> "${if (words[k] == WakeWord.JARVIS) "Jarvis" else "Hey Jarvis"} %.2f".format(meterMax[k]) })
                        meterMax.fill(0f)
                    }
                    val now = System.currentTimeMillis()
                    if (now - lastWake < 1500) { streak.fill(0); continue }
                    for (i in words.indices) {
                        val w = words[i]
                        streak[i] = if (scores[i] >= threshold(w)) streak[i] + 1 else 0
                        if (streak[i] >= patience(w)) {
                            lastWake = now
                            Log.i(TAG, "wake ${w.name} score=${scores[i]}")
                            onWake(w, scores[i])
                            // Keep recording: did the user go straight on with the command?
                            val cmd = CommandRecorder(vad, waitMs = 700)
                            recent.forEach { cmd.addPreRoll(it) }
                            while (running) {
                                var got = 0
                                while (got < chunk.size) {
                                    val n = rec.read(chunk, got, chunk.size - got)
                                    if (n <= 0) break
                                    got += n
                                }
                                if (got <= 0 || cmd.feed(chunk, got)) break
                            }
                            paused = true
                            onCommandAudio(cmd.result(minSpeechMs = 400))
                            break@read
                        }
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "wake loop error", e)
                Thread.sleep(300)
            } finally {
                recording = false
                try { rec.stop() } catch (_: Exception) {}
                rec.release()
            }
        }
    }

    companion object { private const val TAG = "JarvisWake" }
}
