// Translucent terrain: water, glass, ice, slime, portals.
// Water only leaves a faint tint here; its colour, depth fog, refraction,
// reflection and sun glint are built in composite.
#include "/lib/settings.glsl"
#include "/lib/uniforms.glsl"
#include "/lib/common.glsl"
#include "/lib/colors.glsl"
#include "/lib/shadow_distort.glsl"

#if defined OVERWORLD && !defined GBUFFERS_HAND_WATER
    #define USE_SHADOWS
#endif

// ============================================================ VERTEX
#ifdef VSH
#ifdef GBUFFERS_WATER
in vec4 mc_Entity;
#endif

out vec2 texcoord;
out vec2 lmcoord;
out vec4 glcolor;
out vec3 viewPos;
out vec3 viewNormal;
out vec3 worldPos;
#ifdef USE_SHADOWS
out vec3 shadowPos;
#endif
flat out int matId;
flat out vec3 lightCol;
flat out vec3 ambientCol;

void main() {
    texcoord = (gl_TextureMatrix[0] * gl_MultiTexCoord0).xy;
    lmcoord = saturate(((gl_TextureMatrix[1] * gl_MultiTexCoord1).xy - 0.03125) * 1.0666667);
    glcolor = gl_Color;

    #ifdef GBUFFERS_WATER
    matId = int(mc_Entity.x + 0.5);
    #else
    matId = 0;
    #endif

    vec4 vp = gl_ModelViewMatrix * gl_Vertex;
    vec3 playerPos = mat3(gbufferModelViewInverse) * vp.xyz + gbufferModelViewInverse[3].xyz;
    viewPos = vp.xyz;
    worldPos = playerPos + cameraPosition;
    gl_Position = gl_ProjectionMatrix * vp;

    viewNormal = normalize(gl_NormalMatrix * gl_Normal);

    vec3 sunDirW = normalize(mat3(gbufferModelViewInverse) * sunPosition);
    lightCol = getLightColor(sunDirW.y);
    ambientCol = getAmbientColor(sunDirW.y);

    #ifdef USE_SHADOWS
    vec3 worldNormal = mat3(gbufferModelViewInverse) * viewNormal;
    vec3 sc = (shadowProjection * (shadowModelView * vec4(playerPos, 1.0))).xyz;
    float df = shadowDistortFactor(sc.xy);
    float texelWorld = (2.0 * shadowDistance / float(shadowMapResolution)) * df * df / (1.0 - SHADOW_DISTORT);
    vec3 biased = playerPos + worldNormal * (texelWorld * 1.5 + 0.012);
    shadowPos = (shadowProjection * (shadowModelView * vec4(biased, 1.0))).xyz;
    #endif
}
#endif

// ============================================================ FRAGMENT
#ifdef FSH
#ifdef USE_SHADOWS
#include "/lib/shadow.glsl"
#endif
#include "/lib/water.glsl"

uniform sampler2D gtexture;

in vec2 texcoord;
in vec2 lmcoord;
in vec4 glcolor;
in vec3 viewPos;
in vec3 viewNormal;
in vec3 worldPos;
#ifdef USE_SHADOWS
in vec3 shadowPos;
#endif
flat in int matId;
flat in vec3 lightCol;
flat in vec3 ambientCol;

/* RENDERTARGETS: 0,3,4 */
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outData;
layout(location = 2) out vec4 outMat;

void main() {
    vec4 tex = texture(gtexture, texcoord);
    vec4 albedo = tex * glcolor;

    vec3 n = normalize(viewNormal);
    vec3 worldNormal = mat3(gbufferModelViewInverse) * n;
    float skyL = lmcoord.y;
    float blockL = lmcoord.x;
    float viewDist = length(viewPos);
    vec3 lightDirV = normalize(shadowLightPosition);

    vec3 shadow = vec3(1.0);
    #ifdef USE_SHADOWS
    if (lightCol.r + lightCol.g + lightCol.b > 0.001) shadow = getShadow(shadowPos, viewDist, skyL);
    #else
    shadow = vec3(smoothstep(0.82, 0.97, skyL));
    #endif
    float skyGate = smoothstep(0.04, 0.3, skyL);
    vec3 blockLight = getBlockLight(blockL);
    vec3 ambient = ambientCol * skyAmbientFactor(skyL);

    if (matId == 10) {
        // ------------------------------------------------ water
        #if WAVY_WATER == 1
        if (abs(worldNormal.y) > 0.5) {
            vec3 wn = getWaterNormal(worldPos, viewDist);
            worldNormal = worldNormal.y > 0.0 ? wn : vec3(wn.x, -wn.y, wn.z);
        }
        #endif

        vec3 tint = toLinear(glcolor.rgb);
        float texL = luma(tex.rgb);
        vec3 light = ambient + lightCol * shadow * skyGate * 0.35 + blockLight + vec3(0.01);
        vec3 c = tint * light * (0.5 + texL);

        #if WATER_STYLE == 2
        float alpha = 0.55;
        #elif VISUAL_MODE == 0
        float alpha = WATER_TEXTURE * 0.4;   // calm mirror water: hide the moving vanilla texture
        #else
        float alpha = WATER_TEXTURE;
        #endif

        outColor = vec4(c, alpha);
        outData = vec4(encodeNormal(worldNormal), 1.0, 1.0);
        outMat = vec4(float(MAT_WATER) / 255.0, skyL, packShadowFlag(dot(shadow, vec3(0.333)) * skyGate, false), 1.0);
        return;
    }

    // ---------------------------------------------------- other translucents
    if (albedo.a < 0.004) discard;

    vec3 color = toLinear(albedo.rgb);
    float NdotL = max(dot(n, lightDirV), 0.0);
    vec3 direct = lightCol * NdotL * shadow * skyGate;
    vec3 minLight = vec3(0.6, 0.7, 1.0) * (0.0125 * MIN_LIGHT) + vec3(nightVision * 0.35);
    vec3 lit = color * (direct + ambient * terrainAmbient * faceShading(worldNormal) + blockLight + minLight);

    int mat = MAT_NONE;
    float smoothness = 0.0;
    if (matId == 11) { mat = MAT_GLASS; smoothness = 0.96; }
    else if (matId == 12) { mat = MAT_GLASS; smoothness = 0.9; }
    else if (matId == 43) { lit += color * 2.6 * EMISSIVE_STRENGTH; }

    outColor = vec4(lit, albedo.a);
    outData = vec4(encodeNormal(worldNormal), smoothness, 1.0);
    outMat = vec4(float(mat) / 255.0, skyL, packShadowFlag(dot(shadow, vec3(0.333)) * skyGate, false), 1.0);
}
#endif
