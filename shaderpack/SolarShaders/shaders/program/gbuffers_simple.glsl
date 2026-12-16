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
    #ifdef GBUFFERS_LINE
    // Minecraft draws lines as thin quads: two vertices per line end that the
    // vertex shader has to push apart on screen (Iris leaves this to the pack).
    const float shrink = 1.0 - 1.0 / 256.0;
    vec4 viewStart = gl_ModelViewMatrix * gl_Vertex;
    vec4 viewEnd = gl_ModelViewMatrix * vec4(gl_Vertex.xyz + gl_Normal, 1.0);
    viewStart.xyz *= shrink;
    viewEnd.xyz *= shrink;
    vec4 clipStart = gl_ProjectionMatrix * viewStart;
    vec4 clipEnd = gl_ProjectionMatrix * viewEnd;
    vec2 screen = vec2(viewWidth, viewHeight);
    vec3 ndcStart = clipStart.xyz / clipStart.w;
    vec3 ndcEnd = clipEnd.xyz / clipEnd.w;
    vec2 lineDir = normalize((ndcEnd.xy - ndcStart.xy) * screen);
    float widthPx = SELECTION_OUTLINE_WIDTH * max(1.0, viewHeight / 1080.0);
    vec2 offset = vec2(-lineDir.y, lineDir.x) * widthPx / screen;
    if (offset.x < 0.0) offset = -offset;
    float side = (gl_VertexID % 2 == 0) ? 1.0 : -1.0;
    gl_Position = vec4((ndcStart + vec3(offset * side, 0.0)) * clipStart.w, clipStart.w);
    #else
    gl_Position = gl_ProjectionMatrix * (gl_ModelViewMatrix * gl_Vertex);
    #endif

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

#if defined GBUFFERS_LINE
// Lines (block selection box, hitboxes) get their own buffer and are laid over
// the image after reflections, so floors never mirror the outline.
/* RENDERTARGETS: 5 */
layout(location = 0) out vec4 outColor;
#elif defined GBUFFERS_TEXTURED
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
    vec3 blockLight = getBlockLight(bl);
    vec3 sun = lightCol * pow(skyL, 6.0) * 0.6;
    vec3 minLight = vec3(0.6, 0.7, 1.0) * (0.0125 * MIN_LIGHT) + vec3(nightVision * 0.35);
    return ambientCol * terrainAmbient * skyAmbientFactor(skyL) + sun + blockLight + minLight;
}

void main() {
#if defined GBUFFERS_CLOUDS
    discard;
#elif defined GBUFFERS_BASIC
    vec4 lc = glcolor;
    #if defined GBUFFERS_LINE && SELECTION_OUTLINE > 0
    // only recolour the black block-selection box, keep coloured debug lines
    if (maxOf(lc.rgb) < 0.05) {
        #if SELECTION_OUTLINE == 1
        lc = vec4(1.0, 1.0, 1.0, 0.65);
        #else
        lc = vec4(1.0, 0.62, 0.18, 0.8);
        #endif
    }
    #endif
    #ifdef GBUFFERS_LINE
    outColor = vec4(saturate(lc.rgb), lc.a);
    #else
    outColor = vec4(toLinear(lc.rgb) * 1.2, lc.a);
    #endif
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
        // The crack texture is mostly near-transparent white; vanilla throws
        // those pixels away. Keeping them doubled the block brightness.
        if (c.a < 0.1) discard;
        outColor = c;
    #else
        outColor = vec4(toLinear(c.rgb), c.a);
    #endif
#endif
}
#endif
