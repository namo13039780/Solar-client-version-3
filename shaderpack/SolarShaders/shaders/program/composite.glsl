// Water body (depth colour + refraction), screen-space reflections for water,
// glass, metal and floors, sun glint, fog, underwater fog and god rays.
#include "/lib/settings.glsl"
#include "/lib/uniforms.glsl"
#include "/lib/common.glsl"
#include "/lib/colors.glsl"
#include "/lib/sky.glsl"

// ============================================================ VERTEX
#ifdef VSH
out vec2 texcoord;
flat out vec3 sunDirW;
flat out vec3 lightDirV;
flat out vec3 lightCol;
flat out vec3 ambientCol;

void main() {
    gl_Position = gl_ProjectionMatrix * (gl_ModelViewMatrix * gl_Vertex);
    texcoord = (gl_TextureMatrix[0] * gl_MultiTexCoord0).xy;
    sunDirW = normalize(mat3(gbufferModelViewInverse) * sunPosition);
    lightDirV = normalize(shadowLightPosition);
    lightCol = getLightColor(sunDirW.y);
    ambientCol = getAmbientColor(sunDirW.y);
}
#endif

// ============================================================ FRAGMENT
#ifdef FSH
/*
const int colortex0Format = RGBA16F;
const int colortex3Format = RGBA8;
const int colortex4Format = RGBA8;
const vec4 colortex0ClearColor = vec4(0.0, 0.0, 0.0, 1.0);
const vec4 colortex3ClearColor = vec4(0.0, 0.0, 0.0, 0.0);
const vec4 colortex4ClearColor = vec4(0.0, 0.0, 0.0, 0.0);
const int colortex5Format = RGBA8;
const vec4 colortex5ClearColor = vec4(0.0, 0.0, 0.0, 0.0);
*/
#if defined REFLECTIONS && defined ROUGH_REFLECTIONS
const bool colortex0MipmapEnabled = true;
#endif

uniform sampler2D colortex0;
uniform sampler2D colortex3;
uniform sampler2D colortex4;
uniform sampler2D colortex5;
uniform sampler2D depthtex0;
uniform sampler2D depthtex1;

in vec2 texcoord;
flat in vec3 sunDirW;
flat in vec3 lightDirV;
flat in vec3 lightCol;
flat in vec3 ambientCol;

/* RENDERTARGETS: 0 */
layout(location = 0) out vec4 outColor;

int readMaterial(vec2 uv) {
    return int(texture(colortex4, uv).r * 255.0 + 0.5);
}

// True when a pixel touches the first-person hand. Effects drawn around held items
// (enchant outlines from mods, glints) have no depth of their own, so they sit on
// top of the wall behind the hand and must not show up in reflections.
bool nearHand(vec2 uv) {
    vec2 r = max(4.0, 8.0 * viewHeight / 1080.0) / vec2(viewWidth, viewHeight);
    if (texture(depthtex0, uv).r < 0.56) return true;
    if (texture(depthtex0, uv + vec2(r.x, 0.0)).r < 0.56) return true;
    if (texture(depthtex0, uv - vec2(r.x, 0.0)).r < 0.56) return true;
    if (texture(depthtex0, uv + vec2(0.0, r.y)).r < 0.56) return true;
    if (texture(depthtex0, uv - vec2(0.0, r.y)).r < 0.56) return true;
    if (texture(depthtex0, uv + r * 0.7).r < 0.56) return true;
    if (texture(depthtex0, uv - r * 0.7).r < 0.56) return true;
    if (texture(depthtex0, uv + vec2(r.x, -r.y) * 0.7).r < 0.56) return true;
    if (texture(depthtex0, uv + vec2(-r.x, r.y) * 0.7).r < 0.56) return true;
    return false;
}

// Screen-space ray march. Returns (uv, 1) on hit, z = 0 on miss.
vec3 traceReflection(vec3 viewPos, vec3 dir, float dither, int steps, int refineSteps) {
    float rayLen = 600.0;
    if (dir.z > 0.0) rayLen = min(rayLen, (-0.1 - viewPos.z) / dir.z);
    if (rayLen <= 0.0) return vec3(0.0);

    vec3 start = viewToScreen(viewPos);
    vec3 end = viewToScreen(viewPos + dir * rayLen);
    vec3 delta = end - start;

    // Clip the ray to the screen rectangle.
    float t = 1.0;
    if (delta.x > 0.0) t = min(t, (1.0 - start.x) / delta.x);
    else if (delta.x < 0.0) t = min(t, -start.x / delta.x);
    if (delta.y > 0.0) t = min(t, (1.0 - start.y) / delta.y);
    else if (delta.y < 0.0) t = min(t, -start.y / delta.y);
    delta *= t;

    vec3 stepV = delta / float(steps);
    vec3 p = start + stepV * (0.35 + dither * 0.65);

    for (int i = 0; i < SSR_STEPS; i++) {
        if (i >= steps) break;
        float sceneDepth = textureLod(depthtex0, p.xy, 0.0).r;
        if (sceneDepth < p.z && sceneDepth > 0.56) {
            float rayLin = linearizeDepth(p.z);
            float sceneLin = linearizeDepth(sceneDepth);
            float stepLin = abs(rayLin - linearizeDepth(p.z - stepV.z));
            if (rayLin - sceneLin < stepLin * 2.0 + 0.4 + rayLin * 0.02) {
                vec3 a = p - stepV;
                vec3 b = p;
                for (int j = 0; j < 4; j++) {
                    if (j >= refineSteps) break;
                    vec3 m = (a + b) * 0.5;
                    if (textureLod(depthtex0, m.xy, 0.0).r < m.z) b = m; else a = m;
                }
                if (nearHand(b.xy)) return vec3(0.0);
                return vec3(b.xy, 1.0);
            }
        }
        p += stepV;
    }
    return vec3(0.0);
}

vec3 reflectionFallback(vec3 dirW, float skyL, bool withClouds, float glowAmount) {
#if defined OVERWORLD
    vec3 sky = getSkyColor(dirW, sunDirW, false, glowAmount);
    #if defined CLOUDS && defined REFLECT_CLOUDS
    if (withClouds) {
        vec4 cl = getClouds(dirW, sunDirW, lightCol, ambientCol);
        sky = sky * (1.0 - cl.a) + cl.rgb;
    }
    #endif
    #ifdef ROUND_MOON
    if (withClouds) sky += getMoon(dirW, sunDirW);
    #endif
    float indoor = skyL * skyL * skyL;
    return mix(ambientCol * 0.08, sky, indoor);
#elif defined NETHER
    return toLinear(fogColor) * 0.35;
#else
    return vec3(0.015, 0.012, 0.025);
#endif
}

void main() {
    vec2 uv = texcoord;
    vec3 color = textureLod(colortex0, uv, 0.0).rgb;
    float depth0 = texture(depthtex0, uv).r;
    float dither = ign(gl_FragCoord.xy);

    vec3 viewPos = screenToView(uv, depth0);
    float dist = length(viewPos);
    vec3 viewDir = viewPos / dist;
    vec3 playerDir = mat3(gbufferModelViewInverse) * viewDir;

    bool isSky = depth0 >= 1.0;
    bool isHand = depth0 < 0.56;
    float eyeSky = float(eyeBrightnessSmooth.y) / 240.0;

    if (!isSky && !isHand) {
        vec4 data = texture(colortex3, uv);
        vec4 matData = texture(colortex4, uv);
        int mat = int(matData.r * 255.0 + 0.5);
        float skyL = matData.g;
        float smoothness = data.b;
        float surfShadow;
        bool isFoliage;
        unpackShadowFlag(matData.b, surfShadow, isFoliage);
        vec3 normalW = decodeNormal(data.rg);
        vec3 normalV = mat3(gbufferModelView) * normalW;
        vec3 v = -viewDir;

        // ------------------------------------------------ water body
        if (mat == MAT_WATER && isEyeInWater == 0) {
            vec2 refrUV = uv;
            #ifdef WATER_REFRACTION
            float d1c = texture(depthtex1, uv).r;
            float wdc = d1c >= 1.0 ? 16.0 : distance(screenToView(uv, d1c), viewPos);
            vec2 bend = (mat3(gbufferModelView) * vec3(normalW.x, 0.0, normalW.z)).xy;
            vec2 cand = uv + bend * (0.6 * min(wdc, 4.0) / max(dist, 2.0));
            if (cand.x > 0.0 && cand.y > 0.0 && cand.x < 1.0 && cand.y < 1.0 &&
                readMaterial(cand) == MAT_WATER && texture(depthtex1, cand).r > depth0) {
                refrUV = cand;
            }
            #endif
            vec3 under = textureLod(colortex0, refrUV, 0.0).rgb;
            float d1 = texture(depthtex1, refrUV).r;
            float wdist = d1 >= 1.0 ? 96.0 : distance(screenToView(refrUV, d1), viewPos);

            vec3 trans = exp(-waterAbsorb * wdist / WATER_CLARITY);
            float scatter = 1.0 - exp(-wdist * 0.16 / WATER_CLARITY);
            vec3 waterLight = ambientCol * skyAmbientFactor(skyL) * 1.6 + lightCol * 0.18 * surfShadow + vec3(0.004);
            vec3 deep = waterDeepColor * waterLight * 2.2;
            #if WATER_STYLE == 2
            color = mix(under * trans, color, 0.5);
            #else
            color = mix(under * trans, deep, scatter);
            #endif
        }

        // ------------------------------------------------ reflections
        #ifdef REFLECTIONS
        if (mat != MAT_NONE) {
            float NdotV = saturate(dot(normalV, v));
            float f0 = 0.04;
            float strength = REFLECTION_STRENGTH;
            if (mat == MAT_WATER) { f0 = 0.025; }
            else if (mat == MAT_GLASS) { f0 = 0.05; }
            else if (mat == MAT_METAL) { f0 = 0.55; }
            else if (mat == MAT_GLOSSY) { f0 = 0.10; }
            else { f0 = 0.065; }

            float fresnel = f0 + (1.0 - f0) * pow(1.0 - NdotV, 5.0);
            if (mat != MAT_WATER) {
                fresnel *= mix(0.35, 1.0, smoothness * smoothness);
                // rough ground gets a sheen, never a mirror (otherwise grass looks flooded)
                fresnel = min(fresnel, 0.1 + 0.9 * smoothstep(0.45, 0.92, smoothness));
            }
            if (isEyeInWater == 1 && mat == MAT_WATER) fresnel = 0.0;
            fresnel = saturate(fresnel * strength);

            // rough surfaces only show a blurred sheen: skip tiny ones and trace them cheaper
            bool roughSurface = mat != MAT_WATER && smoothness < 0.65;
            // ...and fade it out with distance so far terrain stays crisp (and cheap)
            bool softFloor = mat == MAT_FLOOR && smoothness < 0.8;
            if (softFloor) {
                // natural ground fades out early, built floors a bit later
                float fadeStart = smoothness < 0.66 ? 8.0 : 18.0;
                fresnel *= 1.0 - smoothstep(fadeStart, fadeStart * 3.5, dist);
            }
            // head-on rough surfaces barely show a reflection: skip the ray march there
            if (fresnel > (roughSurface ? 0.045 : 0.01)) {
                vec3 rV = reflect(viewDir, normalV);
                vec3 rW = mat3(gbufferModelViewInverse) * rV;
                vec3 refl = reflectionFallback(rW, skyL, mat == MAT_WATER || mat == MAT_GLASS, roughSurface ? 0.0 : 1.0);
                // the sky seen in a rough surface that sits in shadow should not light the shadow back up
                if (roughSurface) refl *= mix(0.35, 1.0, surfShadow);

                int steps = roughSurface ? max(SSR_STEPS / 2, 4) : SSR_STEPS;
                vec3 hit = smoothness < 0.5 ? vec3(0.0)
                         : traceReflection(viewPos + normalV * (0.01 + dist * 0.002), rV, dither, steps, roughSurface ? 2 : 4);
                if (hit.z > 0.5) {
                    float lod = 0.0;
                    #ifdef ROUGH_REFLECTIONS
                    lod = (1.0 - smoothness) * 7.0;
                    #endif
                    vec3 hitColor = textureLod(colortex0, hit.xy, lod).rgb;
                    vec2 edge = min(hit.xy, 1.0 - hit.xy);
                    float edgeFade = saturate(min(edge.x, edge.y) * 10.0);
                    refl = mix(refl, hitColor, edgeFade);
                }

                if (mat == MAT_METAL) {
                    vec3 tint = color / max(maxOf(color), 0.001);
                    refl *= mix(vec3(1.0), tint, 0.85);
                }
                color = mix(color, refl, fresnel);
            }

            // Sun glint on water
            if (mat == MAT_WATER && isEyeInWater == 0) {
                vec3 h = normalize(lightDirV + v);
                float NdotH = saturate(dot(normalV, h));
                float a = 0.018;
                float a2 = a * a;
                float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
                float D = a2 / (PI * d * d);
                float F = 0.02 + 0.98 * pow(1.0 - saturate(dot(h, v)), 5.0);
                float NdotL = saturate(dot(normalV, lightDirV));
                color += lightCol * surfShadow * min(D * F * NdotL * 0.25, 40.0);
            }
        }
        #endif

        // ------------------------------------------------ world outline
        #if WORLD_OUTLINE > 0
        {
            vec2 px = WORLD_OUTLINE_THICKNESS / vec2(viewWidth, viewHeight);
            float c = 1.0 / linearizeDepth(depth0);
            float l = 1.0 / linearizeDepth(max(texture(depthtex0, uv - vec2(px.x, 0.0)).r, 0.56));
            float r = 1.0 / linearizeDepth(max(texture(depthtex0, uv + vec2(px.x, 0.0)).r, 0.56));
            float d = 1.0 / linearizeDepth(max(texture(depthtex0, uv - vec2(0.0, px.y)).r, 0.56));
            float u = 1.0 / linearizeDepth(max(texture(depthtex0, uv + vec2(0.0, px.y)).r, 0.56));
            // second difference of 1/depth is zero on any flat face, so only real edges light up
            float lap = (abs(l + r - 2.0 * c) + abs(u + d - 2.0 * c)) / c;
            float edge = smoothstep(0.04, 0.12, lap) * (1.0 - smoothstep(far * 0.35, far * 0.75, dist));
            float foliageMask = isFoliage ? 1.0 : 0.0;
            edge *= 1.0 - foliageMask * 0.7;
            #if WORLD_OUTLINE == 1
            color *= 1.0 - edge * 0.72 * min(WORLD_OUTLINE_STRENGTH, 1.35);
            #else
            color += (color * 1.4 + vec3(0.025)) * edge * 0.55 * WORLD_OUTLINE_STRENGTH;
            #endif
        }
        #endif

        // ------------------------------------------------ fog
        #if defined OVERWORLD
        float density = 0.0005 * FOG_DENSITY * (1.0 + rainStrength * 6.0 + sunsetFactor(sunDirW.y) * 0.5);
        float fogF = (1.0 - exp(-dist * density)) * (0.4 + 0.6 * eyeSky);
        #ifdef BORDER_FOG
        fogF = max(fogF, smoothstep(far * 0.8, far * 0.99, dist));
        #endif
        if (isEyeInWater == 0 && fogF > 0.001) {
            vec3 fogCol = getSkyColor(playerDir, sunDirW, false);
            color = mix(color, fogCol, fogF);
        }
        #elif defined NETHER
        float fogF = 1.0 - exp(-dist * 0.016 * FOG_DENSITY);
        #ifdef BORDER_FOG
        fogF = max(fogF, smoothstep(far * 0.5, far * 0.95, dist));
        #endif
        color = mix(color, toLinear(fogColor) * 0.55, fogF);
        #else
        float fogF = 0.0;
        #ifdef BORDER_FOG
        fogF = smoothstep(far * 0.6, far * 0.98, dist);
        #endif
        color = mix(color, vec3(0.012, 0.008, 0.02), fogF);
        #endif
    }

    // ---------------------------------------------------- inside water / lava / snow
    if (isEyeInWater == 1) {
        float d = isHand ? 0.0 : dist;
        vec3 uwCol = waterDeepColor * (ambientCol * 1.6 + lightCol * 0.12) * (0.25 + 0.75 * eyeSky) * 2.2 + vec3(0.002, 0.004, 0.006);
        color *= exp(-waterAbsorb * d * 0.5 / WATER_CLARITY);
        color = mix(color, uwCol, 1.0 - exp(-d * 0.12 / WATER_CLARITY));
    } else if (isEyeInWater == 2) {
        color = mix(color, vec3(1.6, 0.35, 0.04), 1.0 - exp(-dist * 0.9));
    } else if (isEyeInWater == 3) {
        color = mix(color, vec3(0.55, 0.65, 0.8), 1.0 - exp(-dist * 0.6));
    }

    float darkFog = max(blindness, darknessFactor);
    if (darkFog > 0.0 && !isHand) color *= mix(1.0, exp(-dist * 0.35), darkFog);

    // ---------------------------------------------------- god rays
    #if defined GODRAYS && defined OVERWORLD
    if (isEyeInWater == 0) {
        float VdotL = dot(viewDir, lightDirV);
        if (VdotL > 0.0) {
            vec4 sunClip = gbufferProjection * vec4(lightDirV * 100.0, 1.0);
            vec2 sunUV = sunClip.xy / sunClip.w * 0.5 + 0.5;
            vec2 stepUV = (sunUV - uv) / float(GODRAYS_SAMPLES) * 0.9;
            vec2 p = uv + stepUV * dither;
            float acc = 0.0;
            float w = 1.0;
            float wsum = 0.0;
            for (int i = 0; i < GODRAYS_SAMPLES; i++) {
                vec2 q = saturate(p);
                acc += (textureLod(depthtex0, q, 0.0).r >= 1.0 ? 1.0 : 0.0) * w;
                wsum += w;
                w *= 0.9;
                p += stepUV;
            }
            acc /= wsum;
            float sunset = sunsetFactor(sunDirW.y);
            float shape = pow(VdotL, 10.0) * 0.6 + pow(VdotL, 3.0) * 0.08;
            float rayStrength = shape * (0.25 + sunset * 0.4) * GODRAYS_STRENGTH * (0.3 + 0.7 * eyeSky);
            color += lightCol * acc * rayStrength;
        }
    }
    #endif

    // block selection box / hitboxes, drawn on top after reflections
    vec4 lines = texture(colortex5, uv);
    if (lines.a > 0.0) color = mix(color, toLinear(lines.rgb) * 1.2, saturate(lines.a));

    if (any(isnan(color))) color = vec3(0.0);
    outColor = vec4(max(color, vec3(0.0)), 1.0);
}
#endif
