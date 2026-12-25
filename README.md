# Chalkline

Two against two eight-ball. The 3D table goes on the TV (or your own computer screen) and every player's phone is
their cue: turn the dial to aim, set the spin, pull back and let go.

* **Ranked**: official rules (one rack, partners alternate every shot, any foul gives ball in hand anywhere, only the 8
  is called). One ladder: 2v2. Both partners' ranks move together.
* **Casual**: best of 3 or 5, shoot until you miss, a shorter aim line or none.
* **Cups**: the launcher draws even teams by rank and runs the bracket. A cup match opens at its own table, players go
  straight to their seat, and a computer covers for anyone who isn't there.
* Computers at four levels fill empty seats. Lobby, quick match, spectators, chat and LiveKit voice. Works with the
  launcher's couch mode: a paired TV watches from a spectator seat (`#tv=1`), friends can watch (`#watch=`), and a
  dropped player's seat is saved for 5 minutes before a computer covers it.

## Layout

| Package | What |
| --- | --- |
| `packages/rules` | Pure TypeScript: the ball physics, the rules, the computer players and per-seat views (tests in `test/`). |
| `packages/server` | Colyseus server: lobby, tables, cup tables, signed results to the launcher, voice tokens. Also serves the built client. |
| `packages/client` | Vite + plain TypeScript client. `scene/` is the 3D room and table (three.js), `pad.ts` the phone cue. Phones never load the 3D. |
| `packages/launcher-mock` | A small dev launcher (sign-in, settings, ratings) for local play. |

The physics only uses `+ - * /` and `sqrt` while balls move, so every computer works out exactly the same shot. The
server decides the shot and sends its start; each screen plays it back from there.

The launcher contract is in [`docs/launcher-sync.md`](docs/launcher-sync.md). In production the game runs as its own
container behind the launcher at `/play/chalkline/` (see the launcher repo's `games/chalkline/`).

## Develop

```bash
npm install
npm run dev      # dev launcher :4000, game server :2567, client :5173 (dev name sign-in)
npm test         # rules + server tests
npm run build
```

Docker: `docker build -f deploy/Dockerfile --build-arg VITE_BASE=/play/chalkline/ .`
