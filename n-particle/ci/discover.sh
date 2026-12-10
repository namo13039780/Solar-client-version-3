#!/usr/bin/env bash
# Prints the Minecraft 26.1 code N Particle hooks into, so the hooks can be checked against the real game.
# Only used by the GitHub build; it changes nothing.
set +e
cp=$(gradle -q printClasspath --no-daemon 2>/dev/null | sed -n 's/^NPCP=//p')
echo "== where LevelRenderer calls renderBlockOutline"
javap -p -c -cp "$cp" net.minecraft.client.renderer.LevelRenderer | grep -v 'lambda' | grep -B40 'Method renderBlockOutline' | head -120
echo "== Shapes.create / box"
javap -cp "$cp" net.minecraft.world.phys.shapes.Shapes | grep -E 'create|box'
echo "== ShapeRenderer"
javap -cp "$cp" net.minecraft.client.renderer.ShapeRenderer
