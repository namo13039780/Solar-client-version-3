# GlassCraft — source prototype

Client-side Fabric mod prototype for a Liquid Glass-inspired Minecraft UI.

## Target
- Minecraft: 26.1 (works on 26.1, 26.1.1, 26.1.2)
- Fabric Loader: 0.19.5
- Fabric API: not required (compiled against 0.145.1+26.1 only for the dev client)
- Java: 25
- Fabric Loom: 1.18.2 (needs Gradle 9.7+, included via the wrapper)

## Build
Install JDK 25, then run the included Gradle wrapper (it downloads Gradle 9.7.0):

```sh
./gradlew build        # Windows: gradlew.bat build
```

The mod JAR is `build/libs/glasscraft-0.1.1.jar`. To test in a dev client: `./gradlew runClient`.

## Install
1. Install Fabric Loader 0.19.5 for Minecraft 26.1.x.
2. Put `glasscraft-0.1.1.jar` in `.minecraft/mods`.
3. Launch with Java 25.

## 26.1 API notes
Minecraft 26.1 ships unobfuscated and renamed the GUI rendering API:
`GuiGraphics` is now `GuiGraphicsExtractor`, and `Screen#renderBackground` is now
`Screen#extractBackground`. The screen mixin targets the new names.

## Current milestone
This is a source scaffold and rendering-hook prototype. It adds a subtle translucent tint to screen backgrounds. It does **not** yet replace every inventory/menu/widget, implement glass blur, or provide polished press/hover animations. Those require additional screen/widget-specific rendering and runtime testing against the exact Minecraft 26.1.2 client.

## Compatibility note
Built against Minecraft 26.1 and declared for `~26.1` (26.1 up to, not including, 26.2).
Verified to launch on 26.1 and 26.1.2 dev clients.
