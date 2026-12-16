// Bloom, exposure, tone mapping, colour grading, sharpening, vignette.
#include "/lib/settings.glsl"
#include "/lib/uniforms.glsl"
#include "/lib/common.glsl"
#include "/lib/colors.glsl"

// ============================================================ VERTEX
#ifdef VSH
out vec2 texcoord;
flat out float exposure;
flat out float nightDesat;

void main() {
    gl_Position = gl_ProjectionMatrix * (gl_ModelViewMatrix * gl_Vertex);
    texcoord = (gl_TextureMatrix[0] * gl_MultiTexCoord0).xy;

    float eyeSky = float(eyeBrightnessSmooth.y) / 240.0;
#if defined OVERWORLD
    vec3 sunDirW = normalize(mat3(gbufferModelViewInverse) * sunPosition);
    float day = dayFactor(sunDirW.y);
    // keep daytime exposure through golden hour so sunsets stay rich instead of washed out
    float dusk = smoothstep(-0.16, 0.04, sunDirW.y);
    float outdoor = mix(2.1, 0.88, dusk) * (1.0 + rainStrength * 0.25);
    exposure = mix(2.4, outdoor, eyeSky);
    nightDesat = (1.0 - day) * eyeSky * 0.5;
#elif defined NETHER
    exposure = 1.7;
    nightDesat = 0.0;
#else
    exposure = 1.9;
    nightDesat = 0.0;
#endif
    exposure *= EXPOSURE;
}
#endif

// ============================================================ FRAGMENT
#ifdef FSH
#ifdef BLOOM
const bool colortex0MipmapEnabled = true;
#endif

uniform sampler2D colortex0;

in vec2 texcoord;
flat in float exposure;
flat in float nightDesat;

layout(location = 0) out vec4 fragColor;

vec3 tonemapLottes(vec3 x) {
    const float a = 1.6;
    const float d = 0.977;
    const float hdrMax = 10.0;
    const float midIn = 0.18;
    const float midOut = 0.24;
    float ha = pow(hdrMax, a);
    float had = pow(hdrMax, a * d);
    float ma = pow(midIn, a);
    float mad = pow(midIn, a * d);
    float b = (-ma + ha * midOut) / ((had - mad) * midOut);
    float c = (had * ma - ha * mad * midOut) / ((had - mad) * midOut);
    vec3 xa = pow(x, vec3(a));
    return xa / (pow(x, vec3(a * d)) * b + c);
}

void main() {
    vec2 uv = texcoord;
    vec2 px = 1.0 / vec2(viewWidth, viewHeight);
    vec3 color = textureLod(colortex0, uv, 0.0).rgb;

    if (SHARPEN > 0.0) {
        vec3 nb = textureLod(colortex0, uv + vec2(px.x, 0.0), 0.0).rgb
                + textureLod(colortex0, uv - vec2(px.x, 0.0), 0.0).rgb
                + textureLod(colortex0, uv + vec2(0.0, px.y), 0.0).rgb
                + textureLod(colortex0, uv - vec2(0.0, px.y), 0.0).rgb;
        nb *= 0.25;
        color = max(color + (color - nb) * SHARPEN, color * 0.5);
    }

    #ifdef BLOOM
    vec3 bloom = vec3(0.0);
    float wsum = 0.0;
    for (int i = 0; i < 5; i++) {
        float lod = 2.0 + float(i);
        vec2 o = px * exp2(lod) * 0.75;
        vec3 s = textureLod(colortex0, uv + vec2( o.x,  o.y), lod).rgb
               + textureLod(colortex0, uv + vec2(-o.x,  o.y), lod).rgb
               + textureLod(colortex0, uv + vec2( o.x, -o.y), lod).rgb
               + textureLod(colortex0, uv + vec2(-o.x, -o.y), lod).rgb;
        float w = 1.0 / (1.0 + float(i) * 0.6);
        bloom += s * 0.25 * w;
        wsum += w;
    }
    bloom /= wsum;
    // only let bright light spill: keeps the image crisp instead of hazy
    vec3 glow = max(bloom - vec3(0.6), vec3(0.0));
    color = mix(color, bloom, 0.035 * BLOOM_STRENGTH) + glow * 0.12 * BLOOM_STRENGTH;
    #endif

    // moonlit scenes lose colour like real night vision
    // moonlit areas turn a cool blue, torch-lit areas keep their warm colour
    float nightAmount = nightDesat * (1.0 - smoothstep(0.006, 0.06, luma(color)));
    color = mix(color, vec3(luma(color)) * vec3(0.48, 0.72, 1.65), nightAmount);

    color *= exposure;
    color = tonemapLottes(color);

    // colour grading (display space, still roughly linear)
    float l = luma(color);
    float sat = maxOf(color) - min(color.r, min(color.g, color.b));
    color = mix(vec3(l), color, SATURATION * (1.0 + (VIBRANCE - 1.0) * (1.0 - sat)));
    color = toGamma(saturate(color));
    color = saturate((color - 0.5) * CONTRAST + 0.5);

    #ifdef VIGNETTE
    vec2 vc = uv - 0.5;
    color *= 1.0 - dot(vc, vc) * 0.45;
    #endif

    color += (ign(gl_FragCoord.xy) - 0.5) / 255.0;
    fragColor = vec4(color, 1.0);
}
#endif
