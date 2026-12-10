#!/usr/bin/env bash
# Prints the Minecraft 26.1 code N Particle hooks into, so the hooks can be checked against the real game.
# Only used by the GitHub build; it changes nothing.
set +e
cp=$(gradle -q printClasspath --no-daemon 2>/dev/null | sed -n 's/^NPCP=//p')
echo "== RenderTypes public methods"
javap -cp "$cp" net.minecraft.client.renderer.rendertype.RenderTypes | grep 'public static' | grep -iE 'translucent|emissive|eyes|lightning|beacon|glint' 
echo "== handleExplosion"
javap -p -c -cp "$cp" net.minecraft.client.multiplayer.ClientPacketListener | sed -n '/public void handleExplosion(/,/^$/p' | grep -E 'invoke|getfield|return' | head -40
