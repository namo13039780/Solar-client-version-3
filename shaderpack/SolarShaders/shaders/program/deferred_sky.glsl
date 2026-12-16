// Second deferred pass: paints the sky, sun, moon, aurora, clouds and rainbow into
// every empty pixel so translucent blocks blend over a real sky. Box and volumetric
// clouds come from the quarter-resolution cloud pass (colortex7) and are upscaled here.
#include "/lib/settings.glsl"
#include "/lib/uniforms.glsl"
#include "/lib/common.glsl"
#include "/lib/colors.glsl"
#include "/lib/sky.glsl"

// ============================================================ VERTEX
#ifdef VSH
out vec2 texcoord;
flat out vec3 sunDirW;
flat out vec3 lightCol;
flat out vec3 ambientCol;

void main() {
    gl_Position = gl_ProjectionMatrix * (gl_ModelViewMatrix * gl_Vertex);
    texcoord = (gl_TextureMatrix[0] * gl_MultiTexCoord0).xy;
    sunDirW = normalize(mat3(gbufferModelViewInverse) * sunPosition);
    lightCol = getLightColor(sunDirW.y);
    ambientCol = getAmbientColor(sunDirW.y);
}
#endif

// ============================================================ FRAGMENT
#ifdef FSH
uniform sampler2D colortex0;
uniform sampler2D colortex7;
uniform sampler2D depthtex0;

in vec2 texcoord;
flat in vec3 sunDirW;
flat in vec3 lightCol;
flat in vec3 ambientCol;

/* RENDERTARGETS: 0 */
layout(location = 0) out vec4 outColor;

// Bilinear upscale of the clouds rendered at one pixel per 2x2 block.
vec4 upsampleClouds(ivec2 px) {
    vec2 b = (vec2(px) - 0.5) * 0.5;
    vec2 i0 = floor(b);
    vec2 f = b - i0;
    ivec2 base = ivec2(i0) * 2;
    ivec2 maxP = (ivec2(int(viewWidth), int(viewHeight)) - 1) / 2 * 2;
    vec4 c00 = texelFetch(colortex7, clamp(base, ivec2(0), maxP), 0);
    vec4 c10 = texelFetch(colortex7, clamp(base + ivec2(2, 0), ivec2(0), maxP), 0);
    vec4 c01 = texelFetch(colortex7, clamp(base + ivec2(0, 2), ivec2(0), maxP), 0);
    vec4 c11 = texelFetch(colortex7, clamp(base + ivec2(2, 2), ivec2(0), maxP), 0);
    return mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
}

void main() {
    vec4 col = texture(colortex0, texcoord);
    float depth = texture(depthtex0, texcoord).r;
    if (depth < 1.0) {
        outColor = col;
        return;
    }

    vec3 viewP = screenToView(texcoord, 1.0);
    vec3 dir = normalize(mat3(gbufferModelViewInverse) * viewP);

#if defined OVERWORLD
    // col holds the stars and the moon drawn by the vanilla sky passes.
    vec3 sky = getSkyColor(dir, sunDirW, true) + col.rgb;
    #ifdef ROUND_MOON
    sky += getMoon(dir, sunDirW);
    #endif
    float dither = ign(gl_FragCoord.xy);
    float night = 1.0 - dayFactor(sunDirW.y);

    #if AURORA > 0
    #if AURORA == 2
    float auroraAmount = night;
    #else
    float auroraAmount = night * solarSnowBiome;
    #endif
    sky += getAurora(dir, auroraAmount * (1.0 - rainStrength) * AURORA_STRENGTH, dither);
    #endif

    float cloudAlpha = 0.0;
    #ifdef CLOUDS
    #if CLOUD_MODE == 1
    vec4 cl = getCloudsFlat(dir, sunDirW, lightCol, ambientCol);
    #else
    vec4 cl = upsampleClouds(ivec2(gl_FragCoord.xy));
    #endif
    sky = sky * (1.0 - cl.a) + cl.rgb;
    cloudAlpha = cl.a;
    #endif

    #if RAINBOW > 0
    #if RAINBOW == 2
    float rainbowAmount = 1.0 - rainStrength;
    #else
    float rainbowAmount = saturate(solarRainMemory * 1.6) * (1.0 - rainStrength);
    #endif
    sky += getRainbow(dir, sunDirW, rainbowAmount * RAINBOW_STRENGTH) * (1.0 - cloudAlpha * 0.5);
    #endif
#elif defined NETHER
    vec3 sky = toLinear(fogColor) * 0.55;
#else
    vec3 sky = col.rgb + vec3(0.012, 0.008, 0.02);
#endif

    outColor = vec4(sky, 1.0);
}
#endif
