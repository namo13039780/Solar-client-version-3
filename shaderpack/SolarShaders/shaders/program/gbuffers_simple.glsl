// Small programs: lines, particles, rain, beacon beam, glowing eyes,
// enchant glint, block breaking overlay, clouds.
#include "/lib/settings.glsl"
#include "/lib/uniforms.glsl"
#include "/lib/common.glsl"
#include "/lib/colors.glsl"

// ============================================================ VERTEX
#ifdef VSH
out vec2 texcoord;
out vec2 lmcoord;
out vec4 glcolor;
flat out vec3 lightCol;
flat out vec3 ambientCol;

void main() {
    texcoord = (gl_TextureMatrix[0] * gl_MultiTexCoord0).xy;
    lmcoord = saturate(((gl_TextureMatrix[1] * gl_MultiTexCoord1).xy - 0.03125) * 1.0666667);
    glcolor = gl_Color;
    gl_Position = gl_ProjectionMatrix * (gl_ModelViewMatrix * gl_Vertex);

    vec3 sunDirW = normalize(mat3(gbufferModelViewInverse) * sunPosition);
    lightCol = getLightColor(sunDirW.y);
    ambientCol = getAmbientColor(sunDirW.y);
}
#endif

// ============================================================ FRAGMENT
#ifdef FSH
uniform sampler2D gtexture;

in vec2 texcoord;
in vec2 lmcoord;
in vec4 glcolor;
flat in vec3 lightCol;
flat in vec3 ambientCol;

#if defined GBUFFERS_TEXTURED
/* RENDERTARGETS: 0,3,4 */
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outData;
layout(location = 2) out vec4 outMat;
#else
/* RENDERTARGETS: 0 */
layout(location = 0) out vec4 outColor;
#endif

vec3 simpleLight() {
    float skyL = lmcoord.y;
    float bl = lmcoord.x;
    vec3 blockLight = blockLightColor * (pow(bl, 3.6) * 1.7 + bl * 0.05) * BLOCKLIGHT_INTENSITY;
    vec3 sun = lightCol * pow(skyL, 6.0) * 0.6;
    vec3 minLight = vec3(0.6, 0.7, 1.0) * (0.0125 * MIN_LIGHT) + vec3(nightVision * 0.35);
    return ambientCol * skyAmbientFactor(skyL) + sun + blockLight + minLight;
}

void main() {
#if defined GBUFFERS_CLOUDS
    discard;
#elif defined GBUFFERS_BASIC
    outColor = vec4(toLinear(glcolor.rgb), glcolor.a);
#else
    vec4 c = texture(gtexture, texcoord) * glcolor;

    #if defined GBUFFERS_TEXTURED
        if (c.a < 0.1) discard;
        outColor = vec4(toLinear(c.rgb) * simpleLight(), c.a);
        float cover = c.a > 0.6 ? 1.0 : 0.0;
        outData = vec4(0.0, 0.0, 0.0, cover);
        outMat = vec4(0.0, 0.0, 0.0, cover);
    #elif defined GBUFFERS_WEATHER
        if (c.a < 0.01) discard;
        outColor = vec4(toLinear(c.rgb) * (simpleLight() * 0.9 + lightCol * 0.15), c.a * 0.55);
    #elif defined GBUFFERS_BEACONBEAM
        outColor = vec4(toLinear(c.rgb) * 2.5, c.a);
    #elif defined GBUFFERS_SPIDEREYES
        outColor = vec4(toLinear(c.rgb) * 2.0, c.a);
    #elif defined GBUFFERS_ARMOR_GLINT
        outColor = vec4(toLinear(c.rgb) * 0.9, c.a);
    #elif defined GBUFFERS_DAMAGEDBLOCK
        outColor = c;
    #else
        outColor = vec4(toLinear(c.rgb), c.a);
    #endif
#endif
}
#endif
