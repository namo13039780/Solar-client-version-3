// Procedural overworld sky and 2D cloud layer. Needs colors.glsl.

vec3 getSkyColor(vec3 dir, vec3 sunDir, bool withSun, float glowAmount) {
    float sunY = sunDir.y;
    float day = dayFactor(sunY);
    float sunset = sunsetFactor(sunY);

    float up = dir.y;
    float h = 1.0 - saturate(up);
    float horizonMix = h * h * h;

    vec2 dxz = dir.xz + vec2(1e-5);
    vec2 sxz = sunDir.xz + vec2(1e-5);
    float sunFacing = dot(normalize(dxz), normalize(sxz)) * 0.5 + 0.5;

    // Soft, slightly hazy daytime blue instead of a saturated one.
    vec3 zenithDay   = vec3(0.17, 0.31, 0.66);
    vec3 horizonDay  = vec3(0.60, 0.70, 0.88);
    // Golden hour: lavender overhead, peach-gold towards the sun, pink away from it.
    vec3 zenithSet   = vec3(0.26, 0.24, 0.48);
    vec3 horizonSet  = mix(vec3(0.58, 0.44, 0.62), vec3(1.05, 0.58, 0.32), sunFacing * sunFacing);
    vec3 zenithNight = vec3(0.0045, 0.0075, 0.020);
    vec3 horizonNight= vec3(0.012, 0.018, 0.038);

    vec3 zen = mix(zenithNight, mix(zenithDay, zenithSet, sunset), day);
    vec3 hor = mix(horizonNight, mix(horizonDay, horizonSet, sunset), day);
    vec3 sky = mix(zen, hor, horizonMix);

    // Below the horizon fade towards a darker "ground haze".
    sky = mix(sky, hor * 0.42, smoothstep(0.0, 0.35, -up));

    // Sun glow: wide warm haze at golden hour
    float cosS = dot(dir, sunDir);
    float cosSp = saturate(cosS);
    float sunVis = smoothstep(-0.12, 0.04, sunY);
    vec3 glowCol = mix(vec3(1.0, 0.84, 0.66), vec3(1.0, 0.52, 0.2), sunset);
    float glow = pow(cosSp, 6.0) * (0.08 + sunset * 0.3) + pow(cosSp, 48.0) * (0.5 + sunset * 0.45);
    sky += glowCol * glow * sunVis * (1.0 - rainStrength * 0.8) * glowAmount;

    // Moon glow
    float cosM = saturate(-cosS);
    sky += vec3(0.30, 0.40, 0.70) * pow(cosM, 48.0) * 0.08 * (1.0 - day);

    #ifdef ROUND_SUN
    if (withSun) {
        float disc = smoothstep(0.99885, 0.9992, cosS);
        sky += glowCol * disc * 40.0 * smoothstep(-0.03, 0.02, sunY) * (1.0 - rainStrength);
    }
    #endif

    // Rain: heavy grey overcast
    float l = luma(sky);
    sky = mix(sky, vec3(l) * vec3(0.60, 0.64, 0.70) * 0.6, rainStrength * 0.9);
    return sky;
}

vec3 getSkyColor(vec3 dir, vec3 sunDir, bool withSun) {
    return getSkyColor(dir, sunDir, withSun, 1.0);
}

// Procedural round moon with phases and soft craters.
// moonPhase: 0 full, 4 new (Minecraft order).
vec3 getMoon(vec3 dir, vec3 sunDir) {
    vec3 moonDir = -sunDir;
    float cosM = dot(dir, moonDir);
    float size = 0.042 * MOON_SIZE;
    if (cosM < 1.0 - size * size * 2.2) return vec3(0.0);

    vec3 helper = abs(moonDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 right = normalize(cross(helper, moonDir));
    vec3 up = cross(moonDir, right);
    vec3 d = dir / max(cosM, 0.001) - moonDir;
    vec2 p = vec2(dot(d, right), dot(d, up)) / size;
    float r2 = dot(p, p);

    float halo = exp(-max(r2 - 1.0, 0.0) * 1.3) * 0.06;
    if (r2 >= 1.0) return vec3(0.55, 0.65, 0.9) * halo;

    vec3 nrm = vec3(p, sqrt(1.0 - r2));
    float ang = float(moonPhase) * (PI / 4.0);
    vec3 L = vec3(sin(ang), 0.0, cos(ang));
    float lit = smoothstep(-0.04, 0.12, dot(nrm, L));

    float maria = noise2D(p * 2.2 + 3.7) * 0.6 + noise2D(p * 5.0 + 1.3) * 0.4;
    float surface = 0.72 + 0.28 * smoothstep(0.62, 0.38, maria);
    float edge = smoothstep(1.0, 0.9, r2);
    vec3 moonCol = vec3(0.92, 0.95, 1.0) * 2.6 * surface * lit + vec3(0.02, 0.025, 0.04);
    return moonCol * edge * (1.0 - rainStrength * 0.85);
}

float cloudFbm(vec2 p, int octaves) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
        if (i >= octaves) break;
        v += a * noise2D(p);
        p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(17.3, 9.1);
        a *= 0.5;
    }
    return v;
}

// How much cloud there is above a world position (0..1). Shared by every cloud style
// so reflections and the sky agree.
float cloudShape(vec2 worldXZ, int octaves) {
    float t = frameTimeCounter * CLOUD_SPEED;
    vec2 p = worldXZ * 0.0058 + vec2(t * 0.012, t * 0.005);
    float cover = min(CLOUD_COVERAGE + rainStrength * 0.45, 0.95);
    float thr = 0.64 - cover * 0.34;
    // first octave decides whether the rest can still reach the threshold (cheap empty sky)
    float n = 0.5 * noise2D(p);
    if (n + 0.5 < thr) return 0.0;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(17.3, 9.1);
    float a = 0.25;
    for (int i = 1; i < 4; i++) {
        if (i >= octaves) break;
        n += a * noise2D(p);
        p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(17.3, 9.1);
        a *= 0.5;
    }
    return saturate((n - thr) / (1.0 - thr) * 2.8);
}

vec3 cloudLighting(float lightT, float heightFrac, float phase, vec3 lightCol, vec3 ambientCol) {
    vec3 col = ambientCol * (0.85 + 0.9 * heightFrac) + lightCol * lightT * phase * 0.85;
    // a little darker at night so the sky (and aurora) stays the star
    float nightDim = mix(0.7, 1.0, smoothstep(0.05, 0.4, dot(ambientCol, vec3(0.333))));
    return col * (1.0 - rainStrength * 0.55) * nightDim;
}

// Flat layer: cheap, used on weak phones and inside reflections.
vec4 getCloudsFlat(vec3 dir, vec3 sunDir, vec3 lightCol, vec3 ambientCol) {
    float base = CLOUD_HEIGHT + 40.0 - cameraPosition.y;
    if (dir.y < 0.015 || base <= 0.0) return vec4(0.0);
    float t = base / dir.y;
    if (t > 6000.0) return vec4(0.0);
    vec2 wxz = dir.xz * t + cameraPosition.xz;
    float s = cloudShape(wxz, 3);
    if (s <= 0.0) return vec4(0.0);

    vec2 toSun = normalize(sunDir.xz + vec2(1e-5)) * 40.0;
    float sL = cloudShape(wxz + toSun, 2);
    float lightT = exp(-max(sL, s) * 2.2);
    float cosS = saturate(dot(dir, sunDir));
    float phase = 0.75 + pow(cosS, 6.0) * 1.5;
    vec3 col = cloudLighting(lightT, 0.5, phase, lightCol, ambientCol);

    float alpha = smoothstep(0.0, 0.45, s) * 0.95 * (1.0 - smoothstep(3000.0, 6000.0, t));
    return vec4(col * alpha, alpha);
}

// Volumetric layer: a short ray march through a cloud slab with domed tops,
// flat soft bottoms, self shadowing and a bright silver lining towards the sun.
vec4 getCloudsVolumetric(vec3 dir, vec3 sunDir, vec3 lightCol, vec3 ambientCol, float dither) {
    const float thick = 110.0;
    float base = CLOUD_HEIGHT - cameraPosition.y;
    float top = base + thick;
    if (abs(dir.y) < 0.0005) return vec4(0.0);
    float tb = base / dir.y;
    float tt = top / dir.y;
    float t0 = max(min(tb, tt), 0.0);
    float t1 = max(tb, tt);
    if (t1 <= 0.0 || t0 > 6000.0) return vec4(0.0);
    t1 = min(t1, t0 + 600.0);

    // more steps for long, grazing rays near the horizon; gentle jitter keeps the grain low
    int steps = int(float(CLOUD_STEPS) * (1.0 + (1.0 - saturate(abs(dir.y) * 3.0)) * 0.75));
    float stepLen = (t1 - t0) / float(steps);
    float t = t0 + stepLen * (0.5 + (dither - 0.5) * 0.9);
    float cosS = dot(dir, sunDir);
    float phase = 0.7 + 1.5 * pow(saturate(cosS), 6.0) + 0.2 * pow(saturate(-cosS), 2.0);
    vec2 toSun = normalize(sunDir.xz + vec2(1e-5)) * 45.0 * (1.0 - abs(sunDir.y) * 0.7);
    float sunHigh = saturate(sunDir.y);

    float T = 1.0;
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 28; i++) {
        if (i >= steps) break;
        vec3 p = dir * t;
        float hf = (p.y - base) / thick;
        vec2 wxz = p.xz + cameraPosition.xz;
        float s = cloudShape(wxz, 3);
        float dens = 0.0;
        float inside = s * 1.2 - hf;
        if (inside > -0.1) {
            float tt = frameTimeCounter * CLOUD_SPEED * 0.02;
            float detail = noise2D(wxz * 0.032 + vec2(hf * 2.7 + tt, -hf * 1.9)) * 0.65
                         + noise2D(wxz * 0.085 + vec2(-hf * 4.1, hf * 3.3)) * 0.35;
            inside -= detail * (0.22 + 0.45 * hf);
            dens = smoothstep(0.0, 0.3, inside) * smoothstep(0.0, 0.1, hf);
        }
        if (dens > 0.001) {
            float sL = cloudShape(wxz + toSun, 2);
            float occl = max(inside, 0.0) * sunHigh + max(sL * 1.15 - hf, 0.0) * (1.0 - sunHigh * 0.6);
            float lightT = exp(-occl * 3.5) + (1.0 - dens) * pow(saturate(cosS), 4.0) * 0.6;
            vec3 col = cloudLighting(lightT, saturate(hf), phase, lightCol, ambientCol);
            float a = 1.0 - exp(-dens * stepLen * 0.05);
            acc += T * a * col;
            T *= 1.0 - a;
            if (T < 0.03) break;
        }
        t += stepLen;
    }
    float fade = 1.0 - smoothstep(2500.0, 6000.0, t0);
    float alpha = (1.0 - T) * fade;
    return vec4(acc * fade, alpha);
}

// ---------------------------------------------------------------- box clouds
// Soft blocky clouds: a grid of cells walked with a 2D DDA through a thin slab.
const float BOX_CELL = 18.0;
const float BOX_THICK = 9.0;

// Separate little clusters of boxes, like the reference: noise decides the cluster,
// a per-cell hash breaks its outline up.
bool boxFilled(vec2 cell) {
    float n = noise2D(cell * 0.31) * 0.66 + hash12(cell) * 0.34;
    float cover = min(CLOUD_COVERAGE + rainStrength * 0.45, 0.95);
    return n > 0.86 - cover * 0.46;
}

vec4 getCloudsBox(vec3 dir, vec3 sunDir, vec3 lightCol, vec3 ambientCol) {
    float base = CLOUD_HEIGHT - cameraPosition.y;
    float top = base + BOX_THICK;
    if (abs(dir.y) < 0.0005) return vec4(0.0);
    float tb = base / dir.y;
    float tt = top / dir.y;
    float t0 = max(min(tb, tt), 0.0);
    float t1 = max(tb, tt);
    if (t1 <= 0.0 || t0 > 3600.0) return vec4(0.0);

    vec2 origin = cameraPosition.xz + vec2(frameTimeCounter * CLOUD_SPEED * 1.5, frameTimeCounter * CLOUD_SPEED * 0.3);
    vec2 pxz = origin + dir.xz * t0;
    vec2 cell = floor(pxz / BOX_CELL);
    vec2 sgn = vec2(dir.x >= 0.0 ? 1.0 : -1.0, dir.z >= 0.0 ? 1.0 : -1.0);
    vec2 invD = 1.0 / max(abs(dir.xz), vec2(1e-5));
    vec2 nextB = (cell + max(sgn, vec2(0.0))) * BOX_CELL;
    vec2 tMax = t0 + abs(nextB - pxz) * invD;
    vec2 tDelta = BOX_CELL * invD;

    float t = t0;
    int axis = -1;
    bool hit = false;
    for (int i = 0; i < 40; i++) {
        if (boxFilled(cell)) { hit = true; break; }
        if (tMax.x < tMax.y) { t = tMax.x; tMax.x += tDelta.x; cell.x += sgn.x; axis = 0; }
        else                 { t = tMax.y; tMax.y += tDelta.y; cell.y += sgn.y; axis = 1; }
        if (t > t1) break;
    }
    if (!hit) return vec4(0.0);

    vec3 n = axis == 0 ? vec3(-sgn.x, 0.0, 0.0) : axis == 1 ? vec3(0.0, 0.0, -sgn.y)
           : vec3(0.0, dir.y > 0.0 ? -1.0 : 1.0, 0.0);
    vec2 hitXZ = origin + dir.xz * t;
    vec2 local = hitXZ / BOX_CELL - cell;
    float hy = saturate((dir.y * t - base) / BOX_THICK);

    // lighting: sun (or moon) direction
    vec3 L = sunDir.y > -0.05 ? sunDir : -sunDir;
    float NdotL = dot(n, L);
    float cosS = saturate(dot(dir, sunDir));
    float phase = 0.75 + pow(cosS, 5.0) * 1.2;
    vec3 col;
    if (n.y > 0.5)       col = ambientCol * 1.45 + lightCol * (0.5 + 0.5 * saturate(NdotL)) * phase;
    else if (n.y < -0.5) col = ambientCol * 0.78 + lightCol * 0.1 * phase;
    else                 col = ambientCol * (0.8 + 0.45 * hy) + lightCol * (0.12 + 0.7 * saturate(NdotL)) * phase * (0.6 + 0.4 * hy);

    // soft rounded edges where a box meets open sky
    float edge = 1.0;
    if (abs(n.y) > 0.5) {
        float ex = min(boxFilled(cell - vec2(1.0, 0.0)) ? 1.0 : local.x, boxFilled(cell + vec2(1.0, 0.0)) ? 1.0 : 1.0 - local.x);
        float ez = min(boxFilled(cell - vec2(0.0, 1.0)) ? 1.0 : local.y, boxFilled(cell + vec2(0.0, 1.0)) ? 1.0 : 1.0 - local.y);
        edge = min(ex, ez);
    } else {
        edge = min(hy, 1.0 - hy) * BOX_THICK / BOX_CELL;
    }
    float soft = smoothstep(0.0, 0.14, edge);
    col *= mix(1.1, 1.0, soft);
    col *= 1.0 - rainStrength * 0.55;
    float alpha = mix(0.55, 0.94, soft);

    float fade = 1.0 - smoothstep(1400.0, 3600.0, t);
    alpha *= fade;
    return vec4(col * alpha, alpha);
}

// Clouds for reflections and other cheap uses: box style mirrors as boxes, the rest as flat.
vec4 getClouds(vec3 dir, vec3 sunDir, vec3 lightCol, vec3 ambientCol) {
    #if CLOUD_MODE == 2
    return getCloudsBox(dir, sunDir, lightCol, ambientCol);
    #else
    return getCloudsFlat(dir, sunDir, lightCol, ambientCol);
    #endif
}

// Northern lights: layered, slowly drifting curtains, green at the bottom fading to purple.
vec3 getAurora(vec3 dir, float amount, float dither) {
    if (amount < 0.005 || dir.y <= 0.0) return vec3(0.0);
    float t = frameTimeCounter * 0.025;
    vec3 acc = vec3(0.0);
    const int layers = 10;
    for (int i = 0; i < layers; i++) {
        float fi = (float(i) + dither) / float(layers);
        vec2 p = dir.xz / (dir.y + 0.12) * (1.0 + fi * 0.32) * 1.6 + cameraPosition.xz * 0.0004;
        float warp = noise2D(p * 0.22 + vec2(t, -t * 0.6)) * 5.0 + noise2D(p * 0.7 - vec2(t * 1.6)) * 1.4;
        float stripe = abs(sin(p.x * 1.5 + p.y * 0.55 + warp));
        float ribbon = pow(1.0 - stripe, 9.0) * 1.6;
        // vertical rays running along each curtain
        float rays = noise2D(vec2(p.x * 3.5 - p.y * 1.4, t * 3.0)) ;
        float flicker = 0.35 + 0.65 * rays * rays;
        vec3 c = mix(vec3(0.12, 1.0, 0.48), vec3(0.62, 0.28, 1.0), fi * fi);
        acc += c * ribbon * flicker * (1.0 - fi);
    }
    acc /= float(layers);
    float fade = smoothstep(0.0, 0.18, dir.y);
    return acc * fade * amount * 1.6;
}

// Primary rainbow (about 42 degrees around the point opposite the sun) and a faint secondary bow.
vec3 rainbowSpectrum(float x) {
    // x: 0 = violet (inner edge) .. 1 = red (outer edge)
    vec3 c = vec3(
        smoothstep(0.35, 0.8, x) + smoothstep(0.15, 0.0, x) * 0.35,
        smoothstep(0.15, 0.45, x) * (1.0 - smoothstep(0.6, 0.95, x)),
        1.0 - smoothstep(0.15, 0.5, x));
    float envelope = smoothstep(-0.12, 0.08, x) * (1.0 - smoothstep(0.92, 1.12, x));
    return c * envelope;
}

vec3 getRainbow(vec3 dir, vec3 sunDir, float amount) {
    if (amount < 0.005 || dir.y <= 0.0) return vec3(0.0);
    float ang = acos(clamp(dot(dir, -sunDir), -1.0, 1.0)) * (180.0 / PI);
    vec3 bow = rainbowSpectrum((ang - 40.3) / 2.4);
    bow += rainbowSpectrum((53.8 - ang) / 3.2) * 0.3;
    float sunVis = smoothstep(-0.02, 0.08, sunDir.y);
    return bow * amount * sunVis * smoothstep(0.0, 0.06, dir.y) * 0.32;
}
