// Shadow map pass (overworld only).
#include "/lib/settings.glsl"
#include "/lib/uniforms.glsl"
#include "/lib/common.glsl"
#include "/lib/shadow_distort.glsl"

#ifdef VSH
#include "/lib/waving.glsl"

in vec4 mc_Entity;
in vec2 mc_midTexCoord;

out vec2 texcoord;
out vec4 glcolor;
flat out int isWater;

void main() {
    texcoord = (gl_TextureMatrix[0] * gl_MultiTexCoord0).xy;
    glcolor = gl_Color;

    int id = int(mc_Entity.x + 0.5);
    isWater = id == 10 ? 1 : 0;

    vec4 shadowView = gl_ModelViewMatrix * gl_Vertex;
    vec3 playerPos = (shadowModelViewInverse * shadowView).xyz;
    playerPos += getWaving(playerPos + cameraPosition, id, texcoord.y < mc_midTexCoord.y);

    gl_Position = shadowProjection * (shadowModelView * vec4(playerPos, 1.0));
    gl_Position.xyz = distortShadow(gl_Position.xyz);
}
#endif

#ifdef FSH
uniform sampler2D gtexture;

in vec2 texcoord;
in vec4 glcolor;
flat in int isWater;

/* RENDERTARGETS: 0 */
layout(location = 0) out vec4 shadowColorOut;

void main() {
    if (isWater == 1) discard;
    vec4 c = texture(gtexture, texcoord) * glcolor;
    if (c.a < 0.1) discard;
    shadowColorOut = c;
}
#endif
