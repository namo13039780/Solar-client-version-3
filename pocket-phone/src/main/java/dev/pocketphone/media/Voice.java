package dev.pocketphone.media;

import dev.pocketphone.PocketPhone;

import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.LinkedBlockingDeque;
import java.util.concurrent.TimeUnit;

/**
 * Real voice for phone calls: microphone -> 16 kHz mono -> ADPCM frames (40 ms) -> network,
 * and network -> jitter buffer -> speakers. Uses Java Sound, which ships with the game's Java.
 */
public final class Voice {
    public static final int RATE = 16000;
    public static final int FRAME = 640;                 // 40 ms at 16 kHz
    private static final int[] RATES = {16000, 48000, 44100, 32000, 22050, 8000};

    public static volatile boolean micOn = true;
    public static volatile float volume = 1f;            // speaker volume (game volume x phone setting)
    public static volatile float micGain = 1f;
    public static volatile float micLevel;               // 0..1 for the UI
    public static volatile float remoteLevel;            // 0..1 for the UI
    public static volatile String micError;
    public static volatile String speakerError;
    public static volatile long lastRemoteAudio;
    public static volatile int framesSent, framesReceived, framesPlayed;
    public static volatile String output = "";

    private static final ConcurrentLinkedQueue<byte[]> OUT = new ConcurrentLinkedQueue<>();
    private static final LinkedBlockingDeque<short[]> IN = new LinkedBlockingDeque<>();
    private static volatile boolean running;
    private static Thread capThread, playThread;
    private static int seq;

    public static synchronized void start() {
        if (running) return;
        running = true;
        OUT.clear();
        IN.clear();
        micError = null;
        speakerError = null;
        framesSent = framesReceived = framesPlayed = 0;
        capThread = new Thread(Voice::captureEntry, "PocketPhone-Mic");
        capThread.setDaemon(true);
        capThread.start();
        playThread = new Thread(Voice::playEntry, "PocketPhone-Speaker");
        playThread.setDaemon(true);
        playThread.start();
    }

    public static synchronized void stop() {
        running = false;
        if (capThread != null) capThread.interrupt();
        if (playThread != null) playThread.interrupt();
        capThread = null;
        playThread = null;
        OUT.clear();
        IN.clear();
        micLevel = 0;
        remoteLevel = 0;
    }

    public static boolean running() { return running; }

    /** Next encoded frame to send (call from the game thread), or null. */
    public static byte[] pollOutgoing() {
        return OUT.poll();
    }

    /** A voice frame arrived from the other phone. */
    public static void receive(byte[] data) {
        if (!running || data.length < 5) return;
        framesReceived++;
        short[] pcm = Adpcm.decode(data, 2);
        IN.addLast(pcm);
        while (IN.size() > 8) IN.pollFirst();      // never let the delay grow
        lastRemoteAudio = System.currentTimeMillis();
    }

    // ------------------------------------------------------------------ microphone



    /** Developer test only (-Dpocketphone.fakemic): a 440 Hz tone instead of a real microphone. */
    private static void fakeMic() {
        short[] frame = new short[FRAME];
        double ph = 0;
        while (running) {
            for (int i = 0; i < FRAME; i++) {
                frame[i] = (short) (Math.sin(ph) * 8000);
                ph += Math.PI * 2 * 440 / RATE;
            }
            micLevel = 0.5f;
            if (micOn) {
                byte[] enc = Adpcm.encode(frame, FRAME);
                byte[] pkt = new byte[enc.length + 2];
                pkt[0] = (byte) seq;
                pkt[1] = (byte) (seq >> 8);
                seq++;
                System.arraycopy(enc, 0, pkt, 2, enc.length);
                OUT.add(pkt);
                framesSent++;
                while (OUT.size() > 12) OUT.poll();
            }
            try {
                Thread.sleep(40);
            } catch (InterruptedException e) {
                return;
            }
        }
    }



    // ------------------------------------------------------------------ speaker





    /** Java Sound (PC). Kept in its own class so Android, where it may not exist, never loads it. */
    static final class JS {
        // fully qualified javax.sound names below on purpose
    private static javax.sound.sampled.TargetDataLine openMic() {
            for (int r : RATES) {
                javax.sound.sampled.AudioFormat f = new javax.sound.sampled.AudioFormat(r, 16, 1, true, false);
                try {
                    javax.sound.sampled.DataLine.Info info = new javax.sound.sampled.DataLine.Info(javax.sound.sampled.TargetDataLine.class, f);
                    if (!javax.sound.sampled.AudioSystem.isLineSupported(info)) continue;
                    javax.sound.sampled.TargetDataLine line = (javax.sound.sampled.TargetDataLine) javax.sound.sampled.AudioSystem.getLine(info);
                    line.open(f, r / 1000 * 2 * 200);
                    return line;
                } catch (Throwable ignored) { }
            }
            return null;
        }

    static void captureLoop() {
            javax.sound.sampled.TargetDataLine line = null;
            try {
                line = openMic();
                if (line == null) {
                    if (!captureLoopAL()) micError = "No microphone found (allow mic permission for your launcher)";
                    return;
                }
                line.start();
                int rate = (int) line.getFormat().getSampleRate();
                Resampler rs = new Resampler(rate, RATE);
                byte[] raw = new byte[rate / 50 * 2];            // 20 ms
                short[] in = new short[raw.length / 2];
                short[] frame = new short[FRAME];
                int fill = 0;
                int hangover = 0;
                while (running) {
                    int n = line.read(raw, 0, raw.length);
                    if (n <= 0) continue;
                    int samples = n / 2;
                    for (int i = 0; i < samples; i++) in[i] = (short) ((raw[i * 2] & 0xFF) | (raw[i * 2 + 1] << 8));
                    short[] out = rs.process(in, samples);
                    for (short s : out) {
                        frame[fill++] = s;
                        if (fill == FRAME) {
                            fill = 0;
                            double sum = 0;
                            float g = micGain;
                            for (int i = 0; i < FRAME; i++) {
                                int v = Math.round(frame[i] * g);
                                v = Math.max(-32768, Math.min(32767, v));
                                frame[i] = (short) v;
                                sum += (double) v * v;
                            }
                            double rms = Math.sqrt(sum / FRAME) / 32768.0;
                            micLevel = (float) Math.min(1.0, rms * 6.0);
                            // simple noise gate: don't send silence (saves bandwidth), keep 0.4 s after speech
                            hangover = 10;   // always send while the mic is on (a gate dropped quiet phone mics)
                            if (micOn && hangover > 0) {
                                hangover--;
                                byte[] enc = Adpcm.encode(agc(frame, rms), FRAME);
                                byte[] pkt = new byte[enc.length + 2];
                                pkt[0] = (byte) seq;
                                pkt[1] = (byte) (seq >> 8);
                                seq++;
                                System.arraycopy(enc, 0, pkt, 2, enc.length);
                                OUT.add(pkt);
                                framesSent++;
                                while (OUT.size() > 12) OUT.poll();
                            }
                            if (!micOn) micLevel = 0;
                        }
                    }
                }
            } catch (Throwable t) {
                micError = "Microphone error";
                PocketPhone.LOGGER.warn("Phone microphone failed", t);
            } finally {
                if (line != null) {
                    try {
                        line.stop();
                        line.close();
                    } catch (Throwable ignored) { }
                }
            }
        }

    private static javax.sound.sampled.SourceDataLine openSpeaker() {
            for (int r : RATES) {
                javax.sound.sampled.AudioFormat f = new javax.sound.sampled.AudioFormat(r, 16, 1, true, false);
                try {
                    javax.sound.sampled.DataLine.Info info = new javax.sound.sampled.DataLine.Info(javax.sound.sampled.SourceDataLine.class, f);
                    if (!javax.sound.sampled.AudioSystem.isLineSupported(info)) continue;
                    javax.sound.sampled.SourceDataLine line = (javax.sound.sampled.SourceDataLine) javax.sound.sampled.AudioSystem.getLine(info);
                    line.open(f, r / 1000 * 2 * 160);
                    return line;
                } catch (Throwable ignored) { }
            }
            return null;
        }

    static void playLoop() {
            javax.sound.sampled.SourceDataLine line = null;
            try {
                line = openSpeaker();
                if (line == null) {
                    if (!playLoopAL()) speakerError = "No speaker found";
                    return;
                }
                line.start();
                int rate = (int) line.getFormat().getSampleRate();
                Resampler rs = new Resampler(RATE, rate);
                while (running) {
                    short[] f = IN.pollFirst(60, TimeUnit.MILLISECONDS);
                    if (f == null) {
                        remoteLevel *= 0.6f;
                        continue;
                    }
                    float vol = volume;
                    double sum = 0;
                    short[] scaled = new short[f.length];
                    for (int i = 0; i < f.length; i++) {
                        int v = Math.round(f[i] * vol);
                        v = Math.max(-32768, Math.min(32767, v));
                        scaled[i] = (short) v;
                        sum += (double) f[i] * f[i];
                    }
                    remoteLevel = (float) Math.min(1.0, Math.sqrt(sum / Math.max(1, f.length)) / 32768.0 * 6.0);
                    short[] out = rs.process(scaled, scaled.length);
                    byte[] bytes = new byte[out.length * 2];
                    for (int i = 0; i < out.length; i++) {
                        bytes[i * 2] = (byte) out[i];
                        bytes[i * 2 + 1] = (byte) (out[i] >> 8);
                    }
                    line.write(bytes, 0, bytes.length);
                    framesPlayed++;
                    output = "java sound";
                }
            } catch (InterruptedException ignored) {
            } catch (Throwable t) {
                speakerError = "Speaker error";
                PocketPhone.LOGGER.warn("Phone speaker failed", t);
            } finally {
                if (line != null) {
                    try {
                        line.stop();
                        line.flush();
                        line.close();
                    } catch (Throwable ignored) { }
                }
            }
        }
    }

    private static float agcGain = 1f;

    /** Automatic gain: quiet microphones (phones) are boosted up to 8x, loud ones are not clipped. */
    static short[] agc(short[] f, double rms) {
        if (rms > 0.002) {
            float target = (float) Math.max(1.0, Math.min(8.0, 0.10 / rms));
            agcGain += (target - agcGain) * (target < agcGain ? 0.5f : 0.08f);
        }
        if (agcGain <= 1.01f) return f;
        short[] out = new short[f.length];
        for (int i = 0; i < f.length; i++) out[i] = (short) Math.max(-32768, Math.min(32767, Math.round(f[i] * agcGain)));
        return out;
    }

    private static void captureEntry() {
        if (System.getProperty("pocketphone.fakemic") != null) {
            fakeMic();
            return;
        }
        if (ANDROID && captureLoopAL()) return;
        try {
            JS.captureLoop();
        } catch (Throwable t) {
            if (!captureLoopAL()) micError = "No microphone (allow mic permission for your launcher)";
        }
    }

    private static void playEntry() {
        if (playLoopAL()) return;
        try {
            JS.playLoop();
        } catch (Throwable t) {
            if (!playLoopAL()) speakerError = "No speaker found";
        }
    }

    // ------------------------------------------------------------------ OpenAL (Android launchers e.g. Zalith, and fallback)

    /** Android Java (Zalith Launcher, Pojav...) has no Java Sound devices: use the game's OpenAL instead. */
    static final boolean ANDROID = new java.io.File("/system/build.prop").exists() || System.getenv("ANDROID_ROOT") != null
            || System.getenv("POJAV_NATIVEDIR") != null;

    /** Microphone through OpenAL capture. Returns false if no capture device could be opened. */
    private static boolean captureLoopAL() {
        long dev;
        try {
            dev = org.lwjgl.openal.ALC11.alcCaptureOpenDevice((java.nio.ByteBuffer) null, RATE, org.lwjgl.openal.AL10.AL_FORMAT_MONO16, RATE);
        } catch (Throwable t) {
            PocketPhone.LOGGER.warn("OpenAL microphone unavailable", t);
            return false;
        }
        if (dev == 0L) return false;
        PocketPhone.LOGGER.info("Phone microphone: OpenAL capture");
        micError = null;
        java.nio.ShortBuffer buf = org.lwjgl.system.MemoryUtil.memAllocShort(FRAME);
        short[] frame = new short[FRAME];
        int hangover = 0;
        try {
            org.lwjgl.openal.ALC11.alcCaptureStart(dev);
            while (running) {
                int avail = org.lwjgl.openal.ALC10.alcGetInteger(dev, org.lwjgl.openal.ALC11.ALC_CAPTURE_SAMPLES);
                if (avail < FRAME) {
                    Thread.sleep(8);
                    continue;
                }
                buf.clear();
                org.lwjgl.openal.ALC11.alcCaptureSamples(dev, buf, FRAME);
                double sum = 0;
                float g = micGain;
                for (int i = 0; i < FRAME; i++) {
                    int v = Math.max(-32768, Math.min(32767, Math.round(buf.get(i) * g)));
                    frame[i] = (short) v;
                    sum += (double) v * v;
                }
                double rms = Math.sqrt(sum / FRAME) / 32768.0;
                micLevel = micOn ? (float) Math.min(1.0, rms * 6.0) : 0;
                hangover = 10;   // always send while the mic is on (a gate dropped quiet phone mics)
                if (micOn && hangover > 0) {
                    hangover--;
                    byte[] enc = Adpcm.encode(agc(frame, rms), FRAME);
                    byte[] pkt = new byte[enc.length + 2];
                    pkt[0] = (byte) seq;
                    pkt[1] = (byte) (seq >> 8);
                    seq++;
                    System.arraycopy(enc, 0, pkt, 2, enc.length);
                    OUT.add(pkt);
                    framesSent++;
                    while (OUT.size() > 12) OUT.poll();
                }
            }
        } catch (InterruptedException ignored) {
        } catch (Throwable t) {
            micError = "Microphone error";
            PocketPhone.LOGGER.warn("OpenAL microphone failed", t);
        } finally {
            try {
                org.lwjgl.openal.ALC11.alcCaptureStop(dev);
                org.lwjgl.openal.ALC11.alcCaptureCloseDevice(dev);
            } catch (Throwable ignored) { }
            org.lwjgl.system.MemoryUtil.memFree(buf);
        }
        return true;
    }

    /** Speaker through the game's own OpenAL device (a streaming sound source). */
    private static boolean playLoopAL() {
        int src;
        int[] bufs = new int[6];
        try {
            if (org.lwjgl.openal.ALC10.alcGetCurrentContext() == 0L) return false;
            src = org.lwjgl.openal.AL10.alGenSources();
            org.lwjgl.openal.AL10.alGenBuffers(bufs);
            org.lwjgl.openal.AL10.alSourcei(src, org.lwjgl.openal.AL10.AL_SOURCE_RELATIVE, org.lwjgl.openal.AL10.AL_TRUE);
            org.lwjgl.openal.AL10.alSource3f(src, org.lwjgl.openal.AL10.AL_POSITION, 0f, 0f, 0f);
        } catch (Throwable t) {
            PocketPhone.LOGGER.warn("OpenAL speaker unavailable", t);
            return false;
        }
        PocketPhone.LOGGER.info("Phone speaker: OpenAL");
        output = "game audio";
        speakerError = null;
        java.util.ArrayDeque<Integer> free = new java.util.ArrayDeque<>();
        for (int b : bufs) free.add(b);
        java.nio.ShortBuffer data = org.lwjgl.system.MemoryUtil.memAllocShort(FRAME * 2);
        try {
            while (running) {
                int done = org.lwjgl.openal.AL10.alGetSourcei(src, org.lwjgl.openal.AL10.AL_BUFFERS_PROCESSED);
                while (done-- > 0) free.add(org.lwjgl.openal.AL10.alSourceUnqueueBuffers(src));
                short[] f = IN.pollFirst(30, TimeUnit.MILLISECONDS);
                if (f == null) {
                    remoteLevel *= 0.6f;
                    continue;
                }
                if (free.isEmpty()) continue;   // too much queued: drop this frame to keep the delay short
                double sum = 0;
                for (short v : f) sum += (double) v * v;
                remoteLevel = (float) Math.min(1.0, Math.sqrt(sum / Math.max(1, f.length)) / 32768.0 * 6.0);
                data.clear();
                data.put(f, 0, Math.min(f.length, data.capacity())).flip();
                int b = free.poll();
                org.lwjgl.openal.AL10.alBufferData(b, org.lwjgl.openal.AL10.AL_FORMAT_MONO16, data, RATE);
                org.lwjgl.openal.AL10.alSourceQueueBuffers(src, b);
                framesPlayed++;
                org.lwjgl.openal.AL10.alSourcef(src, org.lwjgl.openal.AL10.AL_GAIN, Math.max(0f, Math.min(4f, volume)));
                if (org.lwjgl.openal.AL10.alGetSourcei(src, org.lwjgl.openal.AL10.AL_SOURCE_STATE) != org.lwjgl.openal.AL10.AL_PLAYING
                        && org.lwjgl.openal.AL10.alGetSourcei(src, org.lwjgl.openal.AL10.AL_BUFFERS_QUEUED) >= 2) {
                    org.lwjgl.openal.AL10.alSourcePlay(src);
                }
            }
        } catch (InterruptedException ignored) {
        } catch (Throwable t) {
            speakerError = "Speaker error";
            PocketPhone.LOGGER.warn("OpenAL speaker failed", t);
        } finally {
            try {
                org.lwjgl.openal.AL10.alSourceStop(src);
                int q = org.lwjgl.openal.AL10.alGetSourcei(src, org.lwjgl.openal.AL10.AL_BUFFERS_QUEUED);
                while (q-- > 0) org.lwjgl.openal.AL10.alSourceUnqueueBuffers(src);
                org.lwjgl.openal.AL10.alDeleteSources(src);
                org.lwjgl.openal.AL10.alDeleteBuffers(bufs);
            } catch (Throwable ignored) { }
            org.lwjgl.system.MemoryUtil.memFree(data);
        }
        return true;
    }

    /** Linear-interpolation resampler that keeps its position between buffers. */
    static final class Resampler {
        private final double ratio;
        private final boolean same;
        private double t;
        private short prev;

        Resampler(int from, int to) {
            this.ratio = from / (double) to;
            this.same = from == to;
        }

        short[] process(short[] in, int n) {
            if (same) {
                short[] o = new short[n];
                System.arraycopy(in, 0, o, 0, n);
                return o;
            }
            short[] out = new short[(int) (n / ratio) + 4];
            int k = 0;
            while (t < n - 1 && k < out.length) {
                int i = (int) Math.floor(t);
                double f = t - i;
                double a = i < 0 ? prev : in[i];
                double b = in[i + 1];
                out[k++] = (short) Math.round(a + (b - a) * f);
                t += ratio;
            }
            t -= n;
            if (n > 0) prev = in[n - 1];
            short[] o = new short[k];
            System.arraycopy(out, 0, o, 0, k);
            return o;
        }
    }

    private Voice() { }
}
