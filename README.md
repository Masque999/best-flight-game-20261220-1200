[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/Masque999/best-flight-game-20261220-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/Masque999/best-flight-game-20261220-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

# Sky Courier — Ring Run over Gullhaven


An original browser flight game. You are the Gullhaven mail courier:
take off northbound from runway 36, thread eight glowing rings over the
river bend, windmill hill, the eastern ridge and the lighthouse, mind
your fuel, stall speed and hull, then bring her home and flare onto
the runway for the delivery bonus.

## How to play

- **W / S** or **↑ / ↓** — pitch
- **A / D** or **← / →** — bank to turn
- **Shift / Ctrl** — throttle up / down (**Space** for full throttle)
- **Mouse** — gentle steering away from screen centre
- **G** — landing gear, **F** — flaps, **C** — chase / cockpit camera
- **P** — pause, **R** — restart, **M** — sound on/off

The HUD shows airspeed in knots, altitude in feet, a compass tape with
heading, vertical speed, an artificial horizon, throttle / fuel / hull
bars, gear and flap lamps, wind, and a Gullhaven minimap with the ring
course. Fly too slow with the nose up and she stalls; land hard, gear
up, or clip a tower and the sortie ends.

## Run it

Static files, no build step and no network: serve `game/` with any
static HTTP server and open `game/index.html` in desktop Chrome, or run
the bundled server:

```
node serve.ts        # then open http://localhost:8080
```

`main.ts` is the make.fun entry point: it copies `game/` and
`screenshots/` to `MAKEFUN_OUTPUT_DIR` (or `/output`) and writes
`dossier.json` with the vendored `vendor/makefun-game.ts`.

## Layout

- `game/index.html` — page shell
- `game/src/world.js` — Gullhaven geography, ring course, landmarks
- `game/src/flight.js` — flight model, stall, fuel, landing rules
- `game/src/render.js` — chase/cockpit rendering and instrument HUD
- `game/src/main.js` — input, game loop, generated engine sound
- `screenshots/` — renders of the game itself
