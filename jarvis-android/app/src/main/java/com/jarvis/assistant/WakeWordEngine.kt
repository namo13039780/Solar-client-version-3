package com.jarvis.assistant

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.nio.FloatBuffer

/**
 * Streaming "Hey Jarvis" detector: a Kotlin port of the openWakeWord pipeline
 * (https://github.com/dscripka/openWakeWord).
 *
 *   16 kHz PCM -> melspectrogram.onnx -> embedding_model.onnx (76 mel frames -> 96-d)
 *              -> hey_jarvis model (last 16 embeddings) -> score 0..1
 *
 * Several wake word classifiers (e.g. "hey jarvis" and "jarvis") share the
 * same mel + embedding front end. Feed it 1280-sample (80 ms) chunks with
 * [process]. It has no Android dependencies so it can also be tested on a desktop JVM.
 */
class WakeWordEngine(melModel: ByteArray, embeddingModel: ByteArray, wakeModels: List<ByteArray>) : AutoCloseable {

    companion object {
        const val SAMPLE_RATE = 16000
        const val CHUNK = 1280            // 80 ms
        private const val MEL_CONTEXT = 480 // 3 extra hops of context for the mel model
        private const val MEL_BINS = 32
        private const val EMB_WINDOW = 76
        private const val EMB_DIM = 96
        private const val MAX_FRAMES = 32
        private const val WARMUP_CHUNKS = 5
    }

    private val env = OrtEnvironment.getEnvironment()
    private val opts = OrtSession.SessionOptions().apply { setIntraOpNumThreads(1) }
    private val mel = env.createSession(melModel, opts)
    private val emb = env.createSession(embeddingModel, opts)
    private val wakes = wakeModels.map { env.createSession(it, opts) }
    private val melIn = mel.inputNames.first()
    private val embIn = emb.inputNames.first()
    /** How many embedding frames each classifier looks at (16 = 1.28 s for openWakeWord models). */
    private val wakeFrames = wakes.map { w ->
        val info = w.inputInfo.values.first().info as ai.onnxruntime.TensorInfo
        info.shape[1].toInt().coerceIn(1, MAX_FRAMES)
    }

    private val audio = FloatArray(CHUNK + MEL_CONTEXT)
    private val melFrames = ArrayDeque<FloatArray>()
    private val features = ArrayDeque<FloatArray>()
    private var warmup = WARMUP_CHUNKS

    init { reset() }

    /** Clears the audio history (call after the mic was paused). */
    fun reset() {
        audio.fill(0f)
        melFrames.clear()
        repeat(EMB_WINDOW) { melFrames.addLast(FloatArray(MEL_BINS) { 1f }) }
        val seed = embed()
        features.clear()
        repeat(MAX_FRAMES) { features.addLast(seed.copyOf()) }
        warmup = WARMUP_CHUNKS
    }

    /** Processes exactly [CHUNK] samples and returns one score (0..1) per wake word model. */
    fun process(pcm: ShortArray): FloatArray {
        require(pcm.size == CHUNK) { "need $CHUNK samples" }
        System.arraycopy(audio, CHUNK, audio, 0, MEL_CONTEXT)
        for (i in 0 until CHUNK) audio[MEL_CONTEXT + i] = pcm[i].toFloat()

        // 1) mel spectrogram of the newest 80 ms (+ context) -> ~8 frames x 32 bins
        OnnxTensor.createTensor(env, FloatBuffer.wrap(audio), longArrayOf(1, audio.size.toLong())).use { t ->
            mel.run(mapOf(melIn to t)).use { r ->
                val out = r[0].value as Array<*> // [time=1][1][frames][32]
                @Suppress("UNCHECKED_CAST")
                val frames = ((out[0] as Array<*>)[0]) as Array<FloatArray>
                for (f in frames) {
                    melFrames.addLast(FloatArray(MEL_BINS) { f[it] / 10f + 2f })
                }
            }
        }
        while (melFrames.size > EMB_WINDOW) melFrames.removeFirst()

        // 2) speech embedding of the last 76 mel frames
        features.addLast(embed())
        while (features.size > MAX_FRAMES) features.removeFirst()

        // 3) each wake word classifier over its last N embeddings
        val scores = FloatArray(wakes.size) { i -> classify(wakes[i], wakeFrames[i]) }
        if (warmup > 0) { warmup--; scores.fill(0f) }
        return scores
    }

    private fun classify(session: OrtSession, frames: Int): Float {
        val flat = FloatArray(frames * EMB_DIM)
        val start = features.size - frames
        for (i in 0 until frames) System.arraycopy(features[start + i], 0, flat, i * EMB_DIM, EMB_DIM)
        val name = session.inputNames.first()
        return OnnxTensor.createTensor(env, FloatBuffer.wrap(flat), longArrayOf(1, frames.toLong(), EMB_DIM.toLong())).use { t ->
            session.run(mapOf(name to t)).use { r ->
                @Suppress("UNCHECKED_CAST")
                (r[0].value as Array<FloatArray>)[0][0]
            }
        }
    }

    private fun embed(): FloatArray {
        val flat = FloatArray(EMB_WINDOW * MEL_BINS)
        melFrames.forEachIndexed { i, v -> System.arraycopy(v, 0, flat, i * MEL_BINS, MEL_BINS) }
        return OnnxTensor.createTensor(env, FloatBuffer.wrap(flat), longArrayOf(1, EMB_WINDOW.toLong(), MEL_BINS.toLong(), 1)).use { t ->
            emb.run(mapOf(embIn to t)).use { r ->
                @Suppress("UNCHECKED_CAST")
                val o = r[0].value as Array<Array<Array<FloatArray>>> // [1][1][1][96]
                o[0][0][0].copyOf()
            }
        }
    }

    override fun close() {
        mel.close(); emb.close(); wakes.forEach { it.close() }; opts.close()
    }
}
