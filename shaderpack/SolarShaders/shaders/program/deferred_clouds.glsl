// First deferred pass: renders box or volumetric clouds once per 2x2 pixel block
// (a quarter of the pixels) into colortex7. deferred_sky upscales them smoothly.
#include "/lib/settings.glsl"
#include "/lib/uniforms.glsl"
#include "/lib/common.glsl"
#include "/lib/colors.glsl"
#include "/lib/sky.glsl"

// ============================================================ VERTEX
#ifdef VSH
flat out vec3 sunDirW;
flat out vec3 lightCol;
flat out vec3 ambientCol;

void main() {
    gl_Position = gl_ProjectionMatrix * (gl_ModelViewMatrix * gl_Vertex);
    sunDirW = normalize(mat3(gbufferModelViewInverse) * sunPosition);
    lightCol = getLightColor(sunDirW.y);
    ambientCol = getAmbientColor(sunDirW.y);
}
#endif

// ============================================================ FRAGMENT
#ifdef FSH
/*
const int colortex7Format = RGBA16F;
const bool colortex7Clear = false;
*/
uniform sampler2D depthtex0;

flat in vec3 sunDirW;
flat in vec3 lightCol;
flat in vec3 ambientCol;

/* RENDERTARGETS: 7 */
layout(location = 0) out vec4 outClouds;

void main() {
    outClouds = vec4(0.0);
#if defined OVERWORLD && defined CLOUDS && CLOUD_MODE != 1
    ivec2 px = ivec2(gl_FragCoord.xy);
    if (px.x % 2 != 0 || px.y % 2 != 0) return;

    // skip blocks without any sky
    ivec2 maxP = ivec2(int(viewWidth), int(viewHeight)) - 1;
    float d = max(max(texelFetch(depthtex0, px, 0).r, texelFetch(depthtex0, min(px + ivec2(1, 0), maxP), 0).r),
                  max(texelFetch(depthtex0, min(px + ivec2(0, 1), maxP), 0).r, texelFetch(depthtex0, min(px + ivec2(1, 1), maxP), 0).r));
    if (d < 1.0) return;

    // ray through the centre of the 2x2 block
    vec2 uv = (vec2(px) + 1.0) / vec2(viewWidth, viewHeight);
    vec3 dir = normalize(mat3(gbufferModelViewInverse) * screenToView(uv, 1.0));

    #if CLOUD_MODE == 2
    outClouds = getCloudsBox(dir, sunDirW, lightCol, ambientCol);
    #else
    float dither = ign(vec2(px / 2));
    outClouds = getCloudsVolumetric(dir, sunDirW, lightCol, ambientCol, dither);
    #endif
#endif
}
#endif
