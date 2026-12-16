// Procedural water normal (world space) from three octaves of value noise
// with analytic derivatives: no finite differences, so it is cheap.

vec3 getWaterNormal(vec3 worldPos, float viewDist) {
    float t = frameTimeCounter * WATER_SPEED;
    vec2 p = worldPos.xz;
    // rotated copy so the octaves do not line up on the block grid
    vec2 q = mat2(0.8, -0.6, 0.6, 0.8) * p;

    vec2 grad = vec2(0.0);
    vec3 n1 = noised(p * vec2(0.55, 0.85) + vec2(t * 0.45, t * 0.30));
    grad += n1.yz * vec2(0.55, 0.85) * 0.34;
    vec3 n2 = noised(q * 1.45 + vec2(-t * 0.65, t * 0.52));
    grad += (mat2(0.8, 0.6, -0.6, 0.8) * n2.yz) * 1.45 * 0.15;
    vec3 n3 = noised(p * 3.3 + vec2(t * 1.05, -t * 0.85));
    grad += n3.yz * 3.3 * 0.045;

    float strength = WAVE_STRENGTH * 0.42 / (1.0 + viewDist * 0.015);
    grad *= strength;
    return normalize(vec3(-grad.x, 1.0, -grad.y));
}
