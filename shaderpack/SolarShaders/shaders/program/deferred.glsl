// Runs after opaque geometry, before water/glass: paints the sky, sun and
// clouds into every empty pixel so translucent blocks blend over a real sky.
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
uniform sampler2D depthtex0;

in vec2 texcoord;
flat in vec3 sunDirW;
flat in vec3 lightCol;
flat in vec3 ambientCol;

/* RENDERTARGETS: 0 */
layout(location = 0) out vec4 outColor;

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
    #if CLOUD_STYLE == 1
    vec4 cl = getCloudsVolumetric(dir, sunDirW, lightCol, ambientCol, dither);
    #else
    vec4 cl = getCloudsFlat(dir, sunDirW, lightCol, ambientCol);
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
