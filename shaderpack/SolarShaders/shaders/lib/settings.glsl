/*
    Solar Shaders - settings
    Every option here shows up in the Iris shader settings screen.
*/

// ---------------------------------------------------------------- Visual mode
// 0 = Reimagined: lighter. Still mirror water, soft box clouds.
// 1 = Unbound: full. Waving water, fluffy volumetric clouds.
#define VISUAL_MODE 1 //[0 1]

// ---------------------------------------------------------------- Shadows
const int shadowMapResolution = 2048; //[1024 1536 2048 3072 4096]
const float shadowDistance = 112.0; //[48.0 64.0 80.0 96.0 112.0 128.0 160.0 192.0]
const float shadowDistanceRenderMul = 1.0;
const float sunPathRotation = -25.0; //[-45.0 -40.0 -35.0 -30.0 -25.0 -20.0 -15.0 -10.0 -5.0 0.0 5.0 10.0 15.0 20.0 25.0 30.0 35.0 40.0 45.0]
const bool shadowHardwareFiltering = true;
const float ambientOcclusionLevel = 0.9; //[0.0 0.25 0.5 0.75 0.9 1.0]
const float eyeBrightnessHalflife = 6.0;
const float wetnessHalflife = 300.0;
const float drynessHalflife = 150.0;

#define SHADOW_FILTER 1 //[0 1 2]
#define SHADOW_SOFTNESS 1.0 //[0.5 0.75 1.0 1.5 2.0 3.0]
#define COLORED_SHADOWS
#define SHADOW_STRENGTH 1.0 //[0.5 0.75 1.0 1.25 1.5]

// ---------------------------------------------------------------- Reflections
#define REFLECTIONS
#define FLOOR_REFLECTIONS 3 //[0 1 2 3]
#define REFLECTION_STRENGTH 1.0 //[0.25 0.5 0.75 1.0 1.25 1.5 2.0 3.0]
#define SSR_STEPS 12 //[6 8 12 16 24 32]
#define ROUGH_REFLECTIONS
#define RAIN_PUDDLES
#define REFLECT_CLOUDS

// ---------------------------------------------------------------- Water
#define WATER_WAVES
#define WAVE_STRENGTH 1.0 //[0.25 0.5 0.75 1.0 1.5 2.0 3.0]
#define WATER_SPEED 1.0 //[0.5 0.75 1.0 1.5 2.0]
#define WATER_REFRACTION
#define WATER_CLARITY 1.0 //[0.25 0.5 0.75 1.0 1.5 2.0 3.0]
#define WATER_TEXTURE 0.12 //[0.0 0.06 0.12 0.2 0.3 0.45]
#define WATER_STYLE 0 //[0 1 2]

// ---------------------------------------------------------------- Plants
#define WAVING_PLANTS
#define WAVING_LEAVES
#define WAVING_SPEED 1.0 //[0.5 0.75 1.0 1.5 2.0]

// ---------------------------------------------------------------- Sky
#define CLOUDS
#define CLOUD_STYLE 0 //[0 1 2 3]
#define CLOUD_STEPS 10 //[6 8 10 12 16 20]
#define CLOUD_HEIGHT 192.0 //[128.0 160.0 192.0 224.0 256.0 320.0]
#define CLOUD_COVERAGE 0.5 //[0.2 0.3 0.4 0.5 0.6 0.7 0.8]
#define CLOUD_SPEED 1.0 //[0.0 0.5 1.0 2.0 4.0]
#define ROUND_SUN
#define ROUND_MOON
#define AURORA 1 //[0 1 2]
#define AURORA_STRENGTH 1.0 //[0.5 0.75 1.0 1.5 2.0 3.0]
#define RAINBOW 1 //[0 1 2]
#define RAINBOW_STRENGTH 1.0 //[0.5 0.75 1.0 1.5 2.0]
#define MOON_SIZE 1.0 //[0.6 0.8 1.0 1.25 1.5 2.0]
#define STAR_BRIGHTNESS 1.0 //[0.0 0.5 1.0 2.0 3.0]
#define GODRAYS
#define GODRAYS_STRENGTH 1.0 //[0.25 0.5 0.75 1.0 1.5 2.0 3.0]
#define GODRAYS_SAMPLES 10 //[6 8 10 14 20]
#define FOG_DENSITY 1.0 //[0.0 0.5 1.0 1.5 2.0 3.0]
#define BORDER_FOG

// ---------------------------------------------------------------- Lighting
#define LIGHTING_STYLE 0 //[0 1]
#define SUN_INTENSITY 1.0 //[0.5 0.75 1.0 1.25 1.5 2.0]
#define MOON_INTENSITY 1.0 //[0.5 1.0 1.5 2.0 3.0]
#define AMBIENT_INTENSITY 1.0 //[0.5 0.75 1.0 1.25 1.5 2.0]
#define BLOCKLIGHT_INTENSITY 1.0 //[0.5 0.75 1.0 1.25 1.5 2.0]
#define BLOCKLIGHT_COLOR 0 //[0 1 2]
#define EMISSIVE_STRENGTH 1.0 //[0.0 0.5 1.0 1.5 2.0 3.0]
#define MIN_LIGHT 1.0 //[0.0 0.5 1.0 2.0 4.0]
#define HANDHELD_LIGHT

// ---------------------------------------------------------------- Post
#define EXPOSURE 1.0 //[0.5 0.6 0.7 0.8 0.9 1.0 1.1 1.2 1.35 1.5 1.75 2.0]
#define SATURATION 1.0 //[0.6 0.8 0.9 1.0 1.1 1.2 1.3 1.5]
#define VIBRANCE 1.0 //[0.9 1.0 1.05 1.1 1.15 1.2 1.3 1.4 1.5]
#define CONTRAST 1.05 //[0.8 0.9 1.0 1.05 1.1 1.15 1.2]
#define BLOOM
#define BLOOM_STRENGTH 1.0 //[0.25 0.5 0.75 1.0 1.5 2.0 3.0]
#define VIGNETTE
#define SHARPEN 0.5 //[0.0 0.15 0.25 0.35 0.5 0.75 1.0]

// ---------------------------------------------------------------- Outlines
#define WORLD_OUTLINE 0 //[0 1 2]
#define WORLD_OUTLINE_THICKNESS 1.0 //[1.0 1.5 2.0 3.0]
#define WORLD_OUTLINE_STRENGTH 1.0 //[0.5 0.75 1.0 1.5 2.0]
#define SELECTION_OUTLINE 0 //[0 1 2]
#define SELECTION_OUTLINE_WIDTH 2.5 //[1.5 2.0 2.5 3.0 4.0 5.0]

// ---------------------------------------------------------------- Internal
#define SHADOW_DISTORT 0.85

// Resolved from the visual mode (value macros, so Iris does not list them as options)
#if CLOUD_STYLE == 1
    #define CLOUD_MODE 1
#elif CLOUD_STYLE == 2
    #define CLOUD_MODE 2
#elif CLOUD_STYLE == 3
    #define CLOUD_MODE 3
#elif VISUAL_MODE == 0
    #define CLOUD_MODE 2
#else
    #define CLOUD_MODE 3
#endif

#if defined WATER_WAVES && VISUAL_MODE == 1
    #define WAVY_WATER 1
#else
    #define WAVY_WATER 0
#endif

#define MAT_NONE 0
#define MAT_WATER 1
#define MAT_GLASS 2
#define MAT_METAL 3
#define MAT_GLOSSY 4
#define MAT_FLOOR 5
