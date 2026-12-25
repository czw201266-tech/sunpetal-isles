# Sunpetal Isles

[![make.fun bounty](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/czw201266-tech/sunpetal-isles/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/czw201266-tech/sunpetal-isles/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)

An open-world adventure built for the
[make.fun "Make the best open world game" bounty](https://make.fun/bounty/best-open-world-game-20261224-0000).

The Dawn Beacon has gone dark. You are Wren, the travelling lamplighter.
Cross the meadows and pinewood of Sunpetal Isles, gather glowing sunpetals,
light the three wayward braziers, sail to Lighthouse Isle, and carry the
Dawn Crystal home to the Shrine of First Light.

## Play

Serve the `game/` folder with any static HTTP server and open it in a
desktop browser — no build step, no network requests, everything is
generated in code (terrain, villages, music and sound included).

- **WASD / arrows** — walk, swim and sail
- **Shift** — run · **Space** — jump · **E** — interact
- **Mouse drag / wheel** — orbit and zoom the camera
- **M** — island map · **H** — help · **P** — photo mode · **N** — mute

## Why it plays well

- One island, one journey: every landmark you can see (windmill, shrine
  gate, snow peak, lighthouse) is a place you can walk or sail to, and the
  parchment map, minimap route and golden beacon always agree.
- The five-stage quest pulls you across the whole map on foot and by boat,
  while 24 star shards, villagers and weather reward wandering off-route.
- Zero dependencies and zero network requests: the world, music and sound
  are all generated in code, so it runs anywhere a static page opens.

## What's in the world

- A hand-shaped island with six regions: Brindle Village, Sunpetal Meadow,
  Pinewood, Ember Grove, Palepeak and Lighthouse Isle, joined by roads,
  signposts and a harbour with a working sailboat.
- A five-stage main quest with a golden objective beacon, a route line on
  the minimap, and a parchment map that matches the terrain.
- Day/night cycle with dawn and dusk, passing rain, fireflies, a rotating
  lighthouse beam and windows that glow after dark.
- 24 hidden star shards, wandering villagers, and a fully synthesised
  WebAudio soundscape.

## Layout

- `game/` — the static game (`index.html` plus `src/` modules split by job:
  world data, world building, actors, player, quests, camera, input, sky,
  audio, HUD and the WebGL engine)
- `main.ts` — copies `game/` and `screenshots/` to the output directory and
  writes `dossier.json` with `vendor/makefun-game.ts`
- `screenshots/` — real renders of the game

MIT licensed; see `LICENSE`.
