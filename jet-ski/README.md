# Wake Runner

An endless 3D jet ski runner through a busy coastal waterway, built with Three.js (loaded from jsDelivr) and no other assets: every model, texture and sound is generated in code.

## Run it

ES modules need a web server (opening `index.html` from disk won't work):

```sh
cd jet-ski
python3 -m http.server 8000
# open http://localhost:8000
```

## Controls

| Key | Action |
| --- | --- |
| A / D or ← / → | Steer |
| W / S | Throttle / brake (in the air: nose down / up) |
| Shift | Boost |
| P | Pause |
| R or Enter | Restart instantly |
| M | Mute |

On touch screens, hold the left or right side to steer; two fingers boost.

## Code map

- `js/main.js` – boot, game states, scoring, HUD, frame loop, adaptive quality
- `js/water.js` – sea shader: Gerstner swell, wake displacement, planar reflections, depth tint, foam, glitter
- `js/wakes.js` – boat wake trails rendered into a float texture, plus the CPU twin used for jump physics
- `js/world.js` – streamed coastline chunks: city, marinas, port, beaches, cliffs, villas, open sea, bridges
- `js/hazards.js` – traffic AI and spawn director, buoys/rocks/debris, tokens, boost rings, gates, collisions
- `js/player.js` – jet ski handling, buoyancy, jumps, landings, spray, crash
- `js/models.js` – lofted hulls, jet ski, IK rider, boats and props
- `js/sky.js`, `js/camera.js`, `js/particles.js`, `js/audio.js`, `js/textures.js`, `js/util.js`
- `dev/models.html` – a model viewer used while building the models
