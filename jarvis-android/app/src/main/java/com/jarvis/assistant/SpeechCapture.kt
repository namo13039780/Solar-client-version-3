package com.jarvis.assistant

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder

object SpeechCapture {
    /** Records one command from a fresh AudioRecord (blocking; call off the main thread). */
    @SuppressLint("MissingPermission")
    fun record(vad: Vad, waitMs: Int, cancelled: () -> Boolean): ShortArray? {
        val minBuf = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val rec = try {
            AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, 16000, AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT, maxOf(minBuf, 6400))
        } catch (_: Exception) { return null }
        if (rec.state != AudioRecord.STATE_INITIALIZED) { rec.release(); return null }
        val recorder = CommandRecorder(vad, waitMs)
        val chunk = ShortArray(1280)
        try {
            rec.startRecording()
            while (!cancelled()) {
                val n = rec.read(chunk, 0, chunk.size)
                if (n < 0) break
                if (n == 0) continue
                if (recorder.feed(chunk, n)) break
            }
        } finally {
            try { rec.stop() } catch (_: Exception) {}
            rec.release()
        }
        return if (cancelled()) null else recorder.result()
    }
}
