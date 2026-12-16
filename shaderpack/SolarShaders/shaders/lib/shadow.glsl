// Soft shadow lookup with optional coloured (stained glass) shadows.
// Needs shadow_distort.glsl and the samplers below.

uniform sampler2DShadow shadowtex0;
#ifdef COLORED_SHADOWS
uniform sampler2DShadow shadowtex1;
uniform sampler2D shadowcolor0;
#endif

#if SHADOW_FILTER == 1
const int SHADOW_TAPS = 6;
const vec2 shadowOffsets[6] = vec2[6](
    vec2( 0.000,  0.000), vec2( 0.866,  0.500), vec2(-0.866,  0.500),
    vec2( 0.000, -1.000), vec2( 0.433, -0.250), vec2(-0.433, -0.250)
);
#elif SHADOW_FILTER == 2
const int SHADOW_TAPS = 12;
const vec2 shadowOffsets[12] = vec2[12](
    vec2( 0.204,  0.000), vec2(-0.259,  0.237), vec2( 0.039, -0.452),
    vec2( 0.331,  0.414), vec2(-0.596, -0.136), vec2( 0.588, -0.330),
    vec2(-0.213,  0.722), vec2(-0.408, -0.651), vec2( 0.826,  0.233),
    vec2(-0.866,  0.330), vec2( 0.253, -0.900), vec2( 0.453,  0.871)
);
#endif

// shadowClip: undistorted shadow clip-space position (already normal-offset).
// Returns the light that reaches the point (white = fully lit).
vec3 getShadow(vec3 shadowClip, float viewDist, float skyL) {
    float fallback = smoothstep(0.82, 0.97, skyL);
    float fade = smoothstep(shadowDistance * 0.78, shadowDistance * 0.95, viewDist);
    if (fade >= 1.0) return vec3(fallback);

    vec3 p = distortShadow(shadowClip) * 0.5 + 0.5;
    if (p.x <= 0.0 || p.y <= 0.0 || p.x >= 1.0 || p.y >= 1.0 || p.z >= 1.0) return vec3(fallback);
    p.z -= 0.00004;

    #if SHADOW_FILTER == 0
    float s = texture(shadowtex0, p);
    #else
    float radius = SHADOW_SOFTNESS * 1.6 / float(shadowMapResolution);
    float s = 0.0;
    for (int i = 0; i < SHADOW_TAPS; i++) {
        s += texture(shadowtex0, vec3(p.xy + shadowOffsets[i] * radius, p.z));
    }
    s /= float(SHADOW_TAPS);
    #endif

    vec3 result = vec3(s);
    #ifdef COLORED_SHADOWS
    float sOpaque = texture(shadowtex1, p);
    if (sOpaque > s + 0.01) {
        vec4 glass = texture(shadowcolor0, p.xy);
        vec3 tint = toLinear(glass.rgb) * (1.0 - glass.a * 0.35);
        result = vec3(s) + tint * (sOpaque - s);
    }
    #endif

    return mix(result, vec3(fallback), fade);
}
