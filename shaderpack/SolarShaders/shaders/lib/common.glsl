// Small math helpers used everywhere.
const float PI = 3.14159265;

float saturate(float x) { return clamp(x, 0.0, 1.0); }
vec2 saturate(vec2 x) { return clamp(x, 0.0, 1.0); }
vec3 saturate(vec3 x) { return clamp(x, 0.0, 1.0); }

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float maxOf(vec3 c) { return max(c.r, max(c.g, c.b)); }

vec3 toLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
vec3 toGamma(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }

// Hash without sine: stable on mobile GPUs.
float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Value noise with analytic derivatives: returns (value, d/dx, d/dy).
vec3 noised(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    vec2 du = 6.0 * f * (1.0 - f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    float k1 = b - a;
    float k2 = c - a;
    float k3 = a - b - c + d;
    return vec3(a + k1 * u.x + k2 * u.y + k3 * u.x * u.y,
                du * (vec2(k1, k2) + k3 * u.yx));
}

// Interleaved gradient noise, used to dither ray steps.
float ign(vec2 fragCoord) {
    return fract(52.9829189 * fract(dot(fragCoord, vec2(0.06711056, 0.00583715))));
}

// Octahedral normal encoding around +Y. Axis-aligned normals survive 8-bit storage exactly.
vec2 encodeNormal(vec3 n) {
    n /= abs(n.x) + abs(n.y) + abs(n.z);
    vec2 e = n.xz;
    if (n.y < 0.0) {
        e = (1.0 - abs(n.zx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.z >= 0.0 ? 1.0 : -1.0);
    }
    return (e * 127.0 + 127.0) / 255.0;
}

vec3 decodeNormal(vec2 enc) {
    vec2 e = (enc * 255.0 - 127.0) / 127.0;
    vec3 n = vec3(e.x, 1.0 - abs(e.x) - abs(e.y), e.y);
    float t = max(-n.y, 0.0);
    n.x += n.x >= 0.0 ? -t : t;
    n.z += n.z >= 0.0 ? -t : t;
    return normalize(n);
}

// colortex4.b holds the sun shadow (7 bits) and a foliage flag (top bit).
float packShadowFlag(float shadow, bool flag) {
    return (floor(saturate(shadow) * 127.0 + 0.5) + (flag ? 128.0 : 0.0)) / 255.0;
}
void unpackShadowFlag(float v, out float shadow, out bool flag) {
    float x = floor(v * 255.0 + 0.5);
    flag = x >= 128.0;
    shadow = (x - (flag ? 128.0 : 0.0)) / 127.0;
}

vec3 projectAndDivide(mat4 m, vec3 p) {
    vec4 h = m * vec4(p, 1.0);
    return h.xyz / h.w;
}

vec3 screenToView(vec2 uv, float depth) {
    return projectAndDivide(gbufferProjectionInverse, vec3(uv, depth) * 2.0 - 1.0);
}

vec3 viewToScreen(vec3 viewPos) {
    return projectAndDivide(gbufferProjection, viewPos) * 0.5 + 0.5;
}

// Positive distance along the view axis for a depth-buffer value.
float linearizeDepth(float depth) {
    float ndc = depth * 2.0 - 1.0;
    return -gbufferProjectionInverse[3][2] / (ndc * gbufferProjectionInverse[2][3] + gbufferProjectionInverse[3][3]);
}
