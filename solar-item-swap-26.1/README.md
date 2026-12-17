# Solar Item Swap (Minecraft 26.1, Fabric Loader 0.19.5)

Client-only Fabric mod. Make any item or block **look** like another one - only you see it.
The real item never changes: a leather chestplate that looks like an elytra can be worn but cannot fly,
and other players still see leather.

Includes a DonutSMP auction-house price tag that follows the look: a leather chestplate that looks like
an elytra shows the **elytra** price.

## Install
Minecraft **26.1** + Fabric Loader **0.19.5** (or newer) + Fabric API **0.145.1+26.1** (or newer for 26.1).
Put `solar-item-swap-1.0.0.jar` and Fabric API in `.minecraft/mods`. Needs Java 25 (the 26.1 launcher ships it).

## Use
* **J** opens the editor (change it in Options -> Controls -> Solar Item Swap). There is also an unbound
  "Toggle Item Swap on/off" key.
* **Swaps** page: type the item to change (From) and what it should look like (To), pick from the list, **Add**.
  **Held** = the item in your hand. Every swap has its own on/off switch and an x to delete it.
  "Swap: ON/OFF" turns the whole mod on or off.
* **Settings** page: swap items (inventory/hand/ground), worn armor / elytra wings, name + tooltip,
  placed blocks (only to solid full blocks, so it can never work as x-ray), keep enchant glint,
  others' items too, and the price-tag options.
* DonutSMP price: type `/api` on DonutSMP once - the key is saved automatically (or paste it in the editor).
  Prices come from `api.donutsmp.net` (cheapest listing per item, cached 5 minutes).
  Other tooltip price mods (DonutAuctions, Glaze ...) also see the swapped item.
* Config: `.minecraft/config/solar-item-swap.json`

## Build
JDK 25 + Gradle 9.8+: `gradle build` -> `build/libs/solar-item-swap-1.0.0.jar`.
