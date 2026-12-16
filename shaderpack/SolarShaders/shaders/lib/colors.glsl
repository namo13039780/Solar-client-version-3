// Time-of-day light colours. sunY is the world-space height of the sun direction (-1..1).

float dayFactor(float sunY) {
    return smoothstep(-0.12, 0.22, sunY);
}

float sunsetFactor(float sunY) {
    float x = saturate(1.0 - abs(sunY - 0.04) * 3.4);
    return x * x * (3.0 - 2.0 * x);
}

vec3 getLightColor(float sunY) {
#if defined OVERWORLD
    float ss = sunsetFactor(sunY);
    #if LIGHTING_STYLE == 1
    vec3 sunC = mix(vec3(1.0, 0.87, 0.70), vec3(1.0, 0.58, 0.30), ss) * (3.0 * SUN_INTENSITY);
    #else
    vec3 sunC = mix(vec3(1.0, 0.89, 0.74), vec3(1.0, 0.60, 0.32), ss) * (2.8 * SUN_INTENSITY);
    #endif
    vec3 moonC = vec3(0.40, 0.58, 1.0) * (0.13 * MOON_INTENSITY);
    float sunVis = smoothstep(0.0, 0.12, sunY);
    float moonVis = smoothstep(0.0, 0.12, -sunY);
    return (sunC * sunVis + moonC * moonVis) * (1.0 - rainStrength * 0.78);
#else
    return vec3(0.0);
#endif
}

vec3 getAmbientColor(float sunY) {
#if defined OVERWORLD
    float d = dayFactor(sunY);
    float ss = sunsetFactor(sunY);
    vec3 dayA = vec3(0.40, 0.56, 1.0) * 0.62;
    vec3 setA = vec3(0.62, 0.48, 0.62) * 0.42;
    vec3 nightA = vec3(0.26, 0.38, 0.90) * 0.05;
    vec3 a = mix(nightA, mix(dayA, setA, ss), d);
    a = mix(a, vec3(dot(a, vec3(0.333))) * 0.65, rainStrength * 0.75);
    return a * AMBIENT_INTENSITY;
#elif defined NETHER
    return (toLinear(fogColor) * 0.45 + vec3(0.075, 0.045, 0.035)) * AMBIENT_INTENSITY;
#else
    return vec3(0.17, 0.14, 0.24) * AMBIENT_INTENSITY;
#endif
}

// How much of the sky ambient reaches block faces, and vanilla-like face shading.
// "Contrast" style keeps more of the light coming from the sun, so shadows get deeper.
#if LIGHTING_STYLE == 1
const float terrainAmbient = 0.6 * max(1.7 - 1.0 * SHADOW_STRENGTH, 0.25);
#else
const float terrainAmbient = 1.0 * max(1.7 - 1.0 * SHADOW_STRENGTH, 0.25);
#endif

float faceShading(vec3 worldNormal) {
#if LIGHTING_STYLE == 1
    // top 1.0, north/south 0.7, east/west 0.6, bottom 0.4 (like vanilla)
    return 0.70 + 0.30 * worldNormal.y - 0.10 * abs(worldNormal.x);
#else
    return 0.62 + 0.38 * (worldNormal.y * 0.5 + 0.5);
#endif
}

#if BLOCKLIGHT_COLOR == 0
const vec3 blockLightColor = vec3(1.0, 0.52, 0.20);
#elif BLOCKLIGHT_COLOR == 1
const vec3 blockLightColor = vec3(1.0, 0.76, 0.52);
#else
const vec3 blockLightColor = vec3(0.80, 0.86, 1.0);
#endif

#if WATER_STYLE == 1
const vec3 waterDeepColor = vec3(0.02, 0.16, 0.17);
const vec3 waterAbsorb = vec3(0.30, 0.055, 0.06);
#else
const vec3 waterDeepColor = vec3(0.012, 0.075, 0.13);
const vec3 waterAbsorb = vec3(0.32, 0.085, 0.05);
#endif

// Torch / lantern light from the vanilla block-light level (0..1).
// Bright near the source, with a long warm tail so lit areas really glow at night.
vec3 getBlockLight(float bl) {
    float near = pow(bl, 2.8) * 1.85;
    float tail = bl * bl * 0.16;
    return blockLightColor * (near + tail) * BLOCKLIGHT_INTENSITY;
}

// Brightness of the sky-light curve: no sky light in Nether/End.
float skyAmbientFactor(float skyL) {
#if defined OVERWORLD
    return skyL * skyL;
#else
    return 1.0;
#endif
}
