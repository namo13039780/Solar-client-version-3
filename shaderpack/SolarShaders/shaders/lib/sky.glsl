// Procedural overworld sky and 2D cloud layer. Needs colors.glsl.

vec3 getSkyColor(vec3 dir, vec3 sunDir, bool withSun) {
    float sunY = sunDir.y;
    float day = dayFactor(sunY);
    float sunset = sunsetFactor(sunY);

    float up = dir.y;
    float h = 1.0 - saturate(up);
    float horizonMix = h * h * h;

    vec2 dxz = dir.xz + vec2(1e-5);
    vec2 sxz = sunDir.xz + vec2(1e-5);
    float sunFacing = dot(normalize(dxz), normalize(sxz)) * 0.5 + 0.5;

    vec3 zenithDay   = vec3(0.07, 0.20, 0.72);
    vec3 horizonDay  = vec3(0.45, 0.64, 0.98);
    vec3 zenithSet   = vec3(0.12, 0.16, 0.40);
    vec3 horizonSet  = mix(vec3(0.50, 0.38, 0.52), vec3(1.15, 0.50, 0.17), sunFacing * sunFacing);
    vec3 zenithNight = vec3(0.0045, 0.0075, 0.020);
    vec3 horizonNight= vec3(0.012, 0.018, 0.038);

    vec3 zen = mix(zenithNight, mix(zenithDay, zenithSet, sunset), day);
    vec3 hor = mix(horizonNight, mix(horizonDay, horizonSet, sunset), day);
    vec3 sky = mix(zen, hor, horizonMix);

    // Below the horizon fade towards a darker "ground haze".
    sky = mix(sky, hor * 0.42, smoothstep(0.0, 0.35, -up));

    // Sun glow
    float cosS = dot(dir, sunDir);
    float cosSp = saturate(cosS);
    float sunVis = smoothstep(-0.12, 0.04, sunY);
    vec3 glowCol = mix(vec3(1.0, 0.82, 0.62), vec3(1.0, 0.42, 0.12), sunset);
    float glow = pow(cosSp, 6.0) * (0.22 + sunset * 0.75) + pow(cosSp, 64.0) * 0.9;
    sky += glowCol * glow * sunVis;

    // Moon glow
    float cosM = saturate(-cosS);
    sky += vec3(0.30, 0.40, 0.70) * pow(cosM, 48.0) * 0.08 * (1.0 - day);

    #ifdef ROUND_SUN
    if (withSun) {
        float disc = smoothstep(0.99905, 0.99935, cosS);
        sky += glowCol * disc * 40.0 * smoothstep(-0.03, 0.02, sunY) * (1.0 - rainStrength);
    }
    #endif

    float l = luma(sky);
    sky = mix(sky, vec3(l) * 0.72, rainStrength * 0.72);
    return sky;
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
        p = p * 2.07 + vec2(17.3, 9.1);
        a *= 0.5;
    }
    return v;
}

// Returns premultiplied cloud colour in rgb and coverage in a.
vec4 getClouds(vec3 dir, vec3 sunDir, vec3 lightCol, vec3 ambientCol) {
    if (dir.y < 0.02) return vec4(0.0);

    vec2 plane = dir.xz / (dir.y + 0.12);
    float t = frameTimeCounter * CLOUD_SPEED;
    vec2 p = plane * 1.6 + cameraPosition.xz * 0.0015 + vec2(t * 0.006, t * 0.0024);

    float n = cloudFbm(p, 4);
    float cover = CLOUD_COVERAGE + rainStrength * 0.35;
    float threshold = 0.64 - cover * 0.34;
    float density = smoothstep(threshold, threshold + 0.20, n);
    if (density <= 0.0) return vec4(0.0);

    // Cheap self shadowing: sample towards the sun.
    vec2 toSun = normalize(sunDir.xz + vec2(1e-5)) * 0.10;
    float n2 = cloudFbm(p + toSun, 3);
    float shade = exp(-max(n2 - threshold, 0.0) * 7.0);

    float cosS = saturate(dot(dir, sunDir));
    float phase = 0.7 + pow(cosS, 6.0) * 1.6;
    vec3 col = ambientCol * 1.35 + lightCol * (0.18 + 0.55 * shade) * phase;
    col = mix(col, vec3(luma(col)) * 0.7, rainStrength * 0.6);

    float fade = smoothstep(0.02, 0.22, dir.y);
    float alpha = density * fade * 0.92;
    return vec4(col * alpha, alpha);
}
