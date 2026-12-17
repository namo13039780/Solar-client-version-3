# Visual Base for Minecraft 1.21.11 (Fabric)

The same mod as [`../visual-base`](../visual-base/README.md) (made for 26.1), built for **Minecraft 1.21.11**.
All features and controls are the same: see that README (Thai and English).

## Install
- Fabric Loader **0.18.4 or newer** (0.19.x works too) for Minecraft 1.21.11
- **Fabric API** for 1.21.11
- Put `visual-base-1.3.0+1.21.11.jar` in `.minecraft/mods`

## Build
JDK 21 or newer:
```
./gradlew build
```
The jar is in `build/libs/`.

## Differences from the 26.1 source
The code is the 26.1 code with the 1.21.11 names (Mojang mappings):
`GuiGraphics` instead of `GuiGraphicsExtractor` (`render`/`drawString`), Fabric `WorldRenderEvents`,
`KeyBindingHelper`, `ClientCommandManager`, `Screens.getButtons`, `GuiRenderState.submitGuiElement`,
block models from `BlockModelShaper`, and the crosshair hook on `GameRenderer.pick`.
