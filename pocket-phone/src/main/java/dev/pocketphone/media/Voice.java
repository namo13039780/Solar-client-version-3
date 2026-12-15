package dev.pocketphone.media;

import dev.pocketphone.PocketPhone;

import javax.sound.sampled.AudioFormat;
import javax.sound.sampled.AudioSystem;
import javax.sound.sampled.DataLine;
import javax.sound.sampled.SourceDataLine;
import javax.sound.sampled.TargetDataLine;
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
    public static volatile int framesSent, framesReceived;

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
        capThread = new Thread(Voice::captureLoop, "PocketPhone-Mic");
        capThread.setDaemon(true);
        capThread.start();
        playThread = new Thread(Voice::playLoop, "PocketPhone-Speaker");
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

    private static TargetDataLine openMic() {
        for (int r : RATES) {
            AudioFormat f = new AudioFormat(r, 16, 1, true, false);
            try {
                DataLine.Info info = new DataLine.Info(TargetDataLine.class, f);
                if (!AudioSystem.isLineSupported(info)) continue;
                TargetDataLine line = (TargetDataLine) AudioSystem.getLine(info);
                line.open(f, r / 1000 * 2 * 200);
                return line;
            } catch (Throwable ignored) { }
        }
        return null;
    }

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

    private static void captureLoop() {
        if (System.getProperty("pocketphone.fakemic") != null) {
            fakeMic();
            return;
        }
        TargetDataLine line = null;
        try {
            line = openMic();
            if (line == null) {
                micError = "No microphone found";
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
                        if (rms > 0.006) hangover = 10;
                        if (micOn && hangover > 0) {
                            hangover--;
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

    // ------------------------------------------------------------------ speaker

    private static SourceDataLine openSpeaker() {
        for (int r : RATES) {
            AudioFormat f = new AudioFormat(r, 16, 1, true, false);
            try {
                DataLine.Info info = new DataLine.Info(SourceDataLine.class, f);
                if (!AudioSystem.isLineSupported(info)) continue;
                SourceDataLine line = (SourceDataLine) AudioSystem.getLine(info);
                line.open(f, r / 1000 * 2 * 160);
                return line;
            } catch (Throwable ignored) { }
        }
        return null;
    }

    private static void playLoop() {
        SourceDataLine line = null;
        try {
            line = openSpeaker();
            if (line == null) {
                speakerError = "No speaker found";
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
