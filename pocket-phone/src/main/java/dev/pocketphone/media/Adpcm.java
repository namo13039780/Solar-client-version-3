package dev.pocketphone.media;

/** IMA ADPCM: 16-bit audio -> 4 bits per sample. Every frame is self-contained (own header). */
public final class Adpcm {
    private static final int[] INDEX = {-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8};
    private static final int[] STEP = {
            7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97,
            107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796,
            876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428,
            4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350,
            22385, 24623, 27086, 29794, 32767};

    /** Output: [predictor lo, predictor hi, index, packed nibbles...]. n must be even. */
    public static byte[] encode(short[] pcm, int n) {
        byte[] out = new byte[3 + n / 2];
        int pred = pcm[0];
        int index = 0;
        // pick a start index close to the signal so the first samples are not smeared
        int d0 = n > 1 ? Math.abs(pcm[1] - pcm[0]) : 0;
        while (index < 88 && STEP[index] < d0) index++;
        out[0] = (byte) pred;
        out[1] = (byte) (pred >> 8);
        out[2] = (byte) index;
        for (int i = 0; i < n; i++) {
            int step = STEP[index];
            int diff = pcm[i] - pred;
            int code = 0;
            if (diff < 0) {
                code = 8;
                diff = -diff;
            }
            int delta = step >> 3;
            if (diff >= step) { code |= 4; diff -= step; delta += step; }
            step >>= 1;
            if (diff >= step) { code |= 2; diff -= step; delta += step; }
            step >>= 1;
            if (diff >= step) { code |= 1; delta += step; }
            pred += (code & 8) != 0 ? -delta : delta;
            if (pred > 32767) pred = 32767;
            else if (pred < -32768) pred = -32768;
            index += INDEX[code];
            if (index < 0) index = 0;
            else if (index > 88) index = 88;
            int o = 3 + (i >> 1);
            if ((i & 1) == 0) out[o] = (byte) code;
            else out[o] |= (byte) (code << 4);
        }
        return out;
    }

    public static short[] decode(byte[] in, int off) {
        int len = in.length - off;
        if (len < 3) return new short[0];
        int pred = (short) ((in[off] & 0xFF) | (in[off + 1] << 8));
        int index = Math.max(0, Math.min(88, in[off + 2]));
        int n = (len - 3) * 2;
        short[] out = new short[n];
        for (int i = 0; i < n; i++) {
            int b = in[off + 3 + (i >> 1)] & 0xFF;
            int code = (i & 1) == 0 ? b & 0x0F : b >> 4;
            int step = STEP[index];
            int delta = step >> 3;
            if ((code & 4) != 0) delta += step;
            if ((code & 2) != 0) delta += step >> 1;
            if ((code & 1) != 0) delta += step >> 2;
            pred += (code & 8) != 0 ? -delta : delta;
            if (pred > 32767) pred = 32767;
            else if (pred < -32768) pred = -32768;
            index += INDEX[code];
            if (index < 0) index = 0;
            else if (index > 88) index = 88;
            out[i] = (short) pred;
        }
        return out;
    }

    private Adpcm() { }
}
