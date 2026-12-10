#!/usr/bin/env bash
# Prints the Minecraft 26.1 and Fabric API classes N Particle hooks into, so the hooks can be written
# against the real names. Only used by the GitHub build; it changes nothing.
set +e
jars=$(find "$HOME/.gradle" "$PWD/.gradle" "$PWD/build" -name '*.jar' 2>/dev/null | grep -iE 'minecraft' | grep -v sources | sort -u)
echo "== Minecraft jars"; echo "$jars"
mc=$(echo "$jars" | grep -iE 'merged|client' | head -1)
[ -z "$mc" ] && mc=$(echo "$jars" | head -1)
echo "== using $mc"
cp=$(echo "$jars" | tr '\n' ':')
echo "== classes with Outline / Highlight / BlockPlace in the name"
unzip -Z1 "$mc" | grep -iE 'outline|highlight' | grep -v '\$' | head -40
show() { echo "== javap $1 ${2:+(grep $2)}"; javap -p -cp "$cp" "$1" 2>&1 | { if [ -n "$2" ]; then grep -iE "$2"; else cat; fi; } | head -${3:-80}; }
show net.minecraft.client.renderer.LevelRenderer 'outline|hit|block|extract|submit|render\(' 120
show net.minecraft.client.renderer.ShapeRenderer
show net.minecraft.client.renderer.state.BlockOutlineRenderState
show net.minecraft.client.renderer.state.LevelRenderState
show net.minecraft.client.renderer.block.BlockRenderDispatcher
show net.minecraft.client.multiplayer.ClientLevel 'block|set'
show net.minecraft.client.multiplayer.ClientPacketListener 'explo|block'
show net.minecraft.network.protocol.game.ClientboundExplodePacket
show net.minecraft.client.renderer.rendertype.RenderTypes 'lines|solid|cutout|translucent|block' 30
show net.minecraft.client.renderer.RenderType 'lines|solid|translucent|static' 30
show net.minecraft.client.renderer.SubmitNodeCollector
show com.mojang.blaze3d.vertex.VertexConsumer 'addVertex|setColor|setNormal|setLineWidth'
echo "== Fabric API rendering events"
for j in $(find "$HOME/.gradle" -name 'fabric-rendering-v1*.jar' -o -name 'fabric-renderer-api*.jar' 2>/dev/null | grep -v sources | sort -u); do
  echo "-- $j"; cp="$cp:$j"
  for c in $(unzip -Z1 "$j" | grep -E '^net/fabricmc/fabric/api/client/rendering/.*\.class$' | grep -iE 'world|level|render(context|events)|outline|block' | sed 's/\.class$//; s#/#.#g'); do
    echo "---- $c"; javap -cp "$cp" "$c" 2>&1 | head -40
  done
done
