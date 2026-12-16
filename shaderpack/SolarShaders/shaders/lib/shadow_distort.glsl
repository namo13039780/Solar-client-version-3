// Shadow map distortion: more resolution near the player, less far away.

float shadowDistortFactor(vec2 p) {
    return length(p) * SHADOW_DISTORT + (1.0 - SHADOW_DISTORT);
}

vec3 distortShadow(vec3 p) {
    return vec3(p.xy / shadowDistortFactor(p.xy), p.z * 0.2);
}
