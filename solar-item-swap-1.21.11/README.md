# Solar Item Swap (Minecraft 1.21.11, Fabric)

Client-only Fabric mod. Make any item or block **look** like another one - only you see it.
The real item never changes: a leather chestplate that looks like an elytra can be worn but cannot fly,
and other players still see leather.

Includes a DonutSMP auction-house price tag that follows the look: a leather chestplate that looks like
an elytra shows the **elytra** price.

## Install
Minecraft **1.21.11** + Fabric Loader **0.18.4** (or newer) + Fabric API **0.141.1+1.21.11** (or newer for 1.21.11).
Put `solar-item-swap-<version>.jar` (only ONE version in the mods folder - delete the old jar) and Fabric API in `.minecraft/mods`. Needs Java 21. Works with Sodium. Do not also use the Item Swap module of Solar Client at the same time.

## Use
* **J** opens the editor (change it in Options -> Controls -> Solar Item Swap). There is also an unbound
  "Toggle Item Swap on/off" key.
* **Swaps** page: type the item to change (From) and what it should look like (To), pick from the list, **Add**.
  **Held** = the item in your hand. Every swap has its own on/off switch and an x to delete it.
  "Swap: ON/OFF" turns the whole mod on or off.
* **Settings** page: swap items (inventory/hand/ground), worn armor / elytra wings, name + tooltip,
  placed blocks (only to solid full blocks, so it can never work as x-ray), keep enchant glint,
  other players' items (armor stands and mobs always swap), and the price-tag options.
* DonutSMP price line (`~$ 79.8`): the mod learns the price of every real item you hover on DonutSMP.
  A swapped item shows the same line with the price of the item it looks like (K / M / B, e.g. `~$ 1.2M`).
  Not learned yet? Hover a real one once (e.g. in /ah or a shop) or type the price of ONE item in the
  `$` box when you add the swap (e.g. `1.2M`). `$?` in the list = price unknown.
* Optional: auction-house price tag from the DonutSMP API (needs an API key; off by default).
  Other tooltip price mods (DonutAuctions, Glaze ...) also see the swapped item.
* Config: `.minecraft/config/solar-item-swap.json`

## Build
JDK 21 + Gradle 9.2+: `gradle build` -> `build/libs/solar-item-swap-<version>.jar`.
