// Wind animation for leaves and plants. Used by terrain and shadow passes
// with identical input so shadows follow the moving geometry.
//
// Block ids (block.properties):
//   20 leaves, 21 small plants (top vertices move), 22 upper half of tall plants,
//   23 vines / hanging plants

vec3 windWave(vec3 wp) {
    float t = frameTimeCounter * WAVING_SPEED;
    float gust = 0.65 + 0.35 * sin(t * 0.37 + wp.x * 0.045 + wp.z * 0.03) + rainStrength * 0.7;
    float wx = sin(t * 1.7 + wp.x * 0.70 + wp.z * 0.45) * 0.6 + sin(t * 2.6 + wp.x * 1.30 - wp.z * 0.90) * 0.4;
    float wz = sin(t * 1.9 + wp.z * 0.80 - wp.x * 0.35) * 0.6 + sin(t * 2.9 - wp.z * 1.40 + wp.y * 0.70) * 0.4;
    return vec3(wx, (wx + wz) * 0.12, wz) * gust;
}

vec3 getWaving(vec3 worldPos, int id, bool topVertex) {
    #ifdef WAVING_LEAVES
    if (id == 20) return windWave(worldPos) * 0.035;
    if (id == 23) return windWave(worldPos) * 0.03;
    #endif
    #ifdef WAVING_PLANTS
    if (id == 21 && topVertex) return windWave(worldPos) * 0.085;
    if (id == 22) return windWave(worldPos) * (topVertex ? 0.15 : 0.085);
    #endif
    return vec3(0.0);
}
