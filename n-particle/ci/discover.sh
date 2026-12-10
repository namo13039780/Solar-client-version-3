#!/usr/bin/env bash
# Prints the Minecraft 26.1 and Fabric API classes N Particle hooks into, so the hooks can be written
# against the real names. Only used by the GitHub build; it changes nothing.
set +e
cp=$(gradle -q printClasspath --no-daemon 2>/dev/null | sed -n 's/^NPCP=//p')
echo "$cp" | tr ':' '\n' | grep -iE 'minecraft|rendering' | head
show() { echo "== javap $*"; javap -cp "$cp" "$@" 2>&1 | grep -v 'lambda\$' | head -150; }
show -p -c net.minecraft.client.renderer.LevelRenderer | sed -n '/renderBlockOutline(/,/^$/p' | head -120
javap -p -c -cp "$cp" net.minecraft.client.renderer.LevelRenderer | sed -n '/void renderBlockOutline(/,/^$/p' | head -120
show -p net.minecraft.client.Camera
show -p net.minecraft.client.renderer.state.level.BlockOutlineRenderState
show -p net.minecraft.client.renderer.state.level.LevelRenderState
show -p net.minecraft.client.renderer.state.level.CameraRenderState
for c in WorldRenderEvents WorldRenderContext WorldTerrainRenderContext AbstractWorldRenderContext; do
  show net.fabricmc.fabric.api.client.rendering.v1.world.$c
done
echo "== mixin compatibility levels used by Fabric API for 26.1"
for j in $(echo "$cp" | tr ':' '\n' | grep -E 'fabric-(rendering|events-interaction|lifecycle)' ); do
  unzip -p "$j" '*.mixins.json' 2>/dev/null | grep -i compatibilityLevel | head -2
done
echo "== sponge mixin version"; echo "$cp" | tr ':' '\n' | grep -i mixin
for j in $(echo "$cp" | tr ':' '\n' | grep -i 'sponge-mixin'); do unzip -Z1 "$j" | grep -i 'MixinEnvironment\$CompatibilityLevel'; javap -cp "$j" 'org.spongepowered.asm.mixin.MixinEnvironment$CompatibilityLevel' | grep JAVA_; done
