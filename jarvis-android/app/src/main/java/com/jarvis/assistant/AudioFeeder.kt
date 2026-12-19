package com.jarvis.assistant

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.ParcelFileDescriptor
import android.util.Log
import java.io.IOException

/**
 * Records the microphone in JARVIS's own process and streams the raw PCM into a
 * pipe that the speech recognizer reads (RecognizerIntent.EXTRA_AUDIO_SOURCE).
 *
 * Used during Discord / LINE / Messenger calls: Android silences other apps'
 * microphones while a call app is capturing, except accessibility services.
 * JARVIS has one, so it can still hear you and hand the audio to the recognizer,
 * which on its own would only get silence.
 */
class AudioFeeder {
    companion object {
        const val SAMPLE_RATE = 16000
        private const val TAG = "JarvisFeeder"
    }

    private var thread: Thread? = null
    @Volatile private var running = false
    private var readSide: ParcelFileDescriptor? = null
    private var writeSide: ParcelFileDescriptor? = null

    /** Starts recording; returns the read end of the pipe for the recognizer. */
    @SuppressLint("MissingPermission")
    fun start(): ParcelFileDescriptor? {
        stop()
        val minBuf = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val rec = try {
            AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT, maxOf(minBuf, 6400))
        } catch (e: Exception) { Log.e(TAG, "AudioRecord", e); return null }
        if (rec.state != AudioRecord.STATE_INITIALIZED) { rec.release(); return null }
        val pipe = ParcelFileDescriptor.createPipe()
        readSide = pipe[0]; writeSide = pipe[1]
        running = true
        rec.startRecording()
        val out = ParcelFileDescriptor.AutoCloseOutputStream(pipe[1])
        thread = Thread({
            val buf = ByteArray(3200) // 100 ms
            try {
                while (running) {
                    val n = rec.read(buf, 0, buf.size)
                    if (n < 0) break
                    if (n > 0) out.write(buf, 0, n)
                }
            } catch (_: IOException) {
                // recognizer closed its end: normal at the end of recognition
            } finally {
                try { rec.stop() } catch (_: Exception) {}
                rec.release()
                try { out.close() } catch (_: Exception) {}
            }
        }, "jarvis-feeder").also { it.start() }
        return pipe[0]
    }

    fun stop() {
        running = false
        try { writeSide?.close() } catch (_: Exception) {}
        try { readSide?.close() } catch (_: Exception) {}
        thread?.join(500)
        thread = null; readSide = null; writeSide = null
    }
}
