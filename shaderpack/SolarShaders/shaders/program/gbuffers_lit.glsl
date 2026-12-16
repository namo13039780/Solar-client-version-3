// Opaque geometry: terrain, block entities, entities and the hand.
// Lighting is done here (forward); reflections are added later in composite.
#include "/lib/settings.glsl"
#include "/lib/uniforms.glsl"
#include "/lib/common.glsl"
#include "/lib/colors.glsl"
#include "/lib/shadow_distort.glsl"

#if defined OVERWORLD && !defined GBUFFERS_HAND
    #define USE_SHADOWS
#endif

// ============================================================ VERTEX
#ifdef VSH
#ifdef GBUFFERS_TERRAIN
#include "/lib/waving.glsl"
in vec4 mc_Entity;
in vec2 mc_midTexCoord;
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

    #ifdef GBUFFERS_TERRAIN
    matId = int(mc_Entity.x + 0.5);
    #else
    matId = 0;
    #endif

    vec4 vp = gl_ModelViewMatrix * gl_Vertex;
    vec3 playerPos = mat3(gbufferModelViewInverse) * vp.xyz + gbufferModelViewInverse[3].xyz;

    #ifdef GBUFFERS_TERRAIN
    vec3 wave = getWaving(playerPos + cameraPosition, matId, texcoord.y < mc_midTexCoord.y);
    playerPos += wave;
    vp.xyz += mat3(gbufferModelView) * wave;
    #endif

    viewPos = vp.xyz;
    worldPos = playerPos + cameraPosition;
    gl_Position = gl_ProjectionMatrix * vp;

    viewNormal = normalize(gl_NormalMatrix * gl_Normal);

    vec3 sunDirW = normalize(mat3(gbufferModelViewInverse) * sunPosition);
    lightCol = getLightColor(sunDirW.y);
    ambientCol = getAmbientColor(sunDirW.y);

    #ifdef USE_SHADOWS
    vec3 worldNormal = mat3(gbufferModelViewInverse) * viewNormal;
    vec3 lightDirW = normalize(mat3(gbufferModelViewInverse) * shadowLightPosition);
    vec3 sc = (shadowProjection * (shadowModelView * vec4(playerPos, 1.0))).xyz;
    float df = shadowDistortFactor(sc.xy);
    float texelWorld = (2.0 * shadowDistance / float(shadowMapResolution)) * df * df / (1.0 - SHADOW_DISTORT);
    bool foliage = matId >= 20 && matId <= 23;
    vec3 offsetDir = foliage ? lightDirW : worldNormal;
    vec3 biased = playerPos + offsetDir * (texelWorld * 1.5 + 0.012);
    shadowPos = (shadowProjection * (shadowModelView * vec4(biased, 1.0))).xyz;
    #endif
}
#endif

// ============================================================ FRAGMENT
#ifdef FSH
#ifdef USE_SHADOWS
#include "/lib/shadow.glsl"
#endif

uniform sampler2D gtexture;
#ifdef GBUFFERS_ENTITIES
uniform vec4 entityColor;
uniform int entityId;
#endif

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
    vec4 albedo = texture(gtexture, texcoord) * glcolor;
    #ifdef GBUFFERS_ENTITIES
    if (entityId == 100) albedo = glcolor; // lightning bolt has no texture
    #endif
    if (albedo.a < 0.1) discard;

    vec3 n = normalize(viewNormal);
    vec3 worldNormal = mat3(gbufferModelViewInverse) * n;
    float skyL = lmcoord.y;
    float blockL = lmcoord.x;
    float viewDist = length(viewPos);

    // ---------------------------------------------------- material
    float smoothness = 0.0;
    float f0 = 0.04;
    float emissive = 0.0;
    int mat = MAT_NONE;
    bool foliage = false;
    bool puddle = false;
    float lum = luma(albedo.rgb);

    #ifdef GBUFFERS_TERRAIN
    if (matId >= 20 && matId <= 23) {
        foliage = true;
    } else if (matId == 30) {
        smoothness = 0.84 + 0.12 * lum;
        f0 = 0.06;
        mat = MAT_GLOSSY;
    } else if (matId == 11) {
        smoothness = 0.96;
        f0 = 0.05;
        mat = MAT_GLASS;
    } else if (matId == 12) {
        smoothness = 0.9;
        f0 = 0.05;
        mat = MAT_GLOSSY;
    } else if (matId == 32) {
        smoothness = 0.70 + 0.22 * lum;
        f0 = 0.5;
        mat = MAT_METAL;
    } else if (matId == 40) {
        emissive = 1.0;
    } else if (matId == 41) {
        emissive = smoothstep(0.55, 0.85, maxOf(albedo.rgb));
    } else if (matId == 42) {
        emissive = 1.2;
    } else if (matId == 50 || matId == 51) {
        // natural blocks (grass, dirt, sand, stone...): reflect like wood in "all blocks" mode
        #if FLOOR_REFLECTIONS == 3
        smoothness = (matId == 51 ? 0.55 : 0.50) + 0.16 * lum;
        f0 = 0.05;
        mat = MAT_FLOOR;
        #endif
    } else {
        // building blocks: floors in mode 2, every face (walls too) in mode 3
        #if FLOOR_REFLECTIONS == 3
        smoothness = 0.58 + 0.2 * lum;
        f0 = 0.05;
        mat = MAT_FLOOR;
        #elif FLOOR_REFLECTIONS == 2
        if (worldNormal.y > 0.5) {
            smoothness = 0.58 + 0.2 * lum;
            f0 = 0.05;
            mat = MAT_FLOOR;
        }
        #endif
    }

    #if FLOOR_REFLECTIONS >= 2
    if (emissive > 0.5 || matId == 41) { smoothness = 0.0; mat = MAT_NONE; }
    #endif

    #if defined RAIN_PUDDLES && defined OVERWORLD
    if (wetness > 0.001 && !foliage && worldNormal.y > 0.9 && emissive < 0.5) {
        float wet = wetness * smoothstep(0.86, 0.97, skyL);
        float pn = noise2D(worldPos.xz * 0.11) * 0.65 + noise2D(worldPos.xz * 0.47) * 0.35;
        bool natural = matId == 50 || matId == 51;
        // natural ground only gets scattered puddles, built floors get wet all over
        float pool = natural ? smoothstep(0.58, 0.70, pn) : smoothstep(0.40, 0.60, pn);
        albedo.rgb *= 1.0 - wet * (0.28 - pool * 0.1);
        float wetSmooth = wet * (natural ? pool * 0.95 : mix(0.62, 0.97, pool));
        if (wetSmooth > smoothness) {
            smoothness = wetSmooth;
            f0 = max(f0, 0.05);
            if (mat == MAT_NONE) mat = MAT_FLOOR;
            puddle = true;
        }
    }
    #endif
    #endif

    #if defined GBUFFERS_BLOCK && FLOOR_REFLECTIONS >= 2
    // block entities: chests, signs, beds, banners, shulker boxes...
    smoothness = 0.6 + 0.2 * lum;
    f0 = 0.05;
    mat = MAT_FLOOR;
    #endif

    // ---------------------------------------------------- lighting
    vec3 color = toLinear(albedo.rgb);
    #ifdef GBUFFERS_ENTITIES
    color = mix(color, entityColor.rgb, entityColor.a);
    #endif

    vec3 lightDirV = normalize(shadowLightPosition);
    float NdotL = dot(n, lightDirV);
    float diff = foliage ? 0.55 + 0.45 * abs(NdotL) : max(NdotL, 0.0);

    vec3 shadow = vec3(1.0);
    #ifdef USE_SHADOWS
    if (diff > 0.0 && lightCol.r + lightCol.g + lightCol.b > 0.001) {
        shadow = getShadow(shadowPos, viewDist, skyL);
    }
    #else
    shadow = vec3(smoothstep(0.82, 0.97, skyL));
    #endif

    float skyGate = smoothstep(0.04, 0.3, skyL);
    vec3 direct = lightCol * diff * shadow * skyGate;
    if (foliage) {
        float VdotL = saturate(dot(normalize(viewPos), lightDirV));
        direct += lightCol * shadow * skyGate * pow(VdotL, 5.0) * 0.9;
    }

    float shade = faceShading(worldNormal);
    vec3 ambient = ambientCol * terrainAmbient * skyAmbientFactor(skyL) * shade;

    float bl = blockL;
    #ifdef HANDHELD_LIGHT
    float held = float(max(heldBlockLightValue, heldBlockLightValue2));
    bl = max(bl, saturate((held - viewDist) / 15.0));
    #endif
    vec3 blockLight = getBlockLight(bl);
    blockLight *= 0.55 + 0.45 * shade;

    vec3 minLight = vec3(0.6, 0.7, 1.0) * (0.0125 * MIN_LIGHT) + vec3(nightVision * 0.35);

    vec3 diffuseColor = mat == MAT_METAL ? color * 0.5 : color;
    vec3 lit = diffuseColor * (direct + ambient + blockLight + minLight);
    lit += color * emissive * (3.4 * EMISSIVE_STRENGTH);

    // Sun highlight on smooth surfaces
    if (smoothness > 0.1 && diff > 0.0) {
        vec3 v = -normalize(viewPos);
        vec3 h = normalize(lightDirV + v);
        float NdotH = saturate(dot(n, h));
        float rough = 1.0 - smoothness;
        float a = max(rough * rough, 0.004);
        float a2 = a * a;
        float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
        float D = a2 / (PI * d * d);
        float F = f0 + (1.0 - f0) * pow(1.0 - saturate(dot(h, v)), 5.0);
        // only polished / metal / wet surfaces get a sun hotspot (no glare blobs on grass)
        float specMask = mat == MAT_METAL ? 1.0 : smoothstep(0.66, 0.9, smoothness);
        float spec = min(D * F * saturate(NdotL) * 0.25, 24.0) * specMask;
        vec3 tint = mat == MAT_METAL ? color : vec3(1.0);
        lit += lightCol * shadow * skyGate * spec * tint * (1.0 - rainStrength * 0.9);
    }

    #if FLOOR_REFLECTIONS == 0
    if (!puddle) mat = MAT_NONE;
    #endif

    outColor = vec4(lit, albedo.a);
    outData = vec4(encodeNormal(worldNormal), smoothness, 1.0);
    outMat = vec4(float(mat) / 255.0, skyL, packShadowFlag(dot(shadow, vec3(0.333)) * skyGate, foliage), 1.0);
}
#endif
