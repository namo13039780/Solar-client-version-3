// Vanilla sky geometry. In the overworld the sky gradient, sun disc and clouds
// are drawn in the deferred pass, so here only stars and the moon are kept.
#include "/lib/settings.glsl"
#include "/lib/uniforms.glsl"
#include "/lib/common.glsl"

uniform int renderStage;

// ============================================================ VERTEX
#ifdef VSH
out vec2 texcoord;
out vec4 glcolor;

void main() {
    texcoord = (gl_TextureMatrix[0] * gl_MultiTexCoord0).xy;
    glcolor = gl_Color;
    gl_Position = gl_ProjectionMatrix * (gl_ModelViewMatrix * gl_Vertex);
}
#endif

// ============================================================ FRAGMENT
#ifdef FSH
uniform sampler2D gtexture;

in vec2 texcoord;
in vec4 glcolor;

/* RENDERTARGETS: 0 */
layout(location = 0) out vec4 outColor;

void main() {
#if defined GBUFFERS_SKYBASIC
    #if defined OVERWORLD
        #ifdef MC_RENDER_STAGE_STARS
        if (renderStage == MC_RENDER_STAGE_STARS) {
            outColor = vec4(glcolor.rgb * (1.4 * STAR_BRIGHTNESS), glcolor.a);
            return;
        }
        #endif
        #ifdef MC_RENDER_STAGE_SUNSET
        if (renderStage == MC_RENDER_STAGE_SUNSET) discard;
        #endif
        outColor = vec4(0.0, 0.0, 0.0, 1.0);
    #else
        outColor = vec4(toLinear(glcolor.rgb), glcolor.a);
    #endif
#else
    vec4 c = texture(gtexture, texcoord) * glcolor;
    #if defined OVERWORLD
        #if defined ROUND_SUN && defined MC_RENDER_STAGE_SUN
        if (renderStage == MC_RENDER_STAGE_SUN) discard;
        #endif
        #if defined ROUND_MOON && defined MC_RENDER_STAGE_MOON
        if (renderStage == MC_RENDER_STAGE_MOON) discard;
        #endif
        outColor = vec4(toLinear(c.rgb) * 2.2, c.a);
    #else
        outColor = vec4(toLinear(c.rgb), c.a);
    #endif
#endif
}
#endif
