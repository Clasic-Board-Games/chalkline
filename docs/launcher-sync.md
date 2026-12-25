# Launcher sync contract

This is what the Game Launcher (https://github.com/Clasic-Board-Games/Game-Launcher) needs to provide for
Chalkline, and what the game sends back. `packages/launcher-mock` implements every endpoint below, so you can
use it as a reference and run the game end to end before the real launcher is ready.

## What we decided

| Question | Decision |
| --- | --- |
| Where player data and ranks live | **The launcher owns everything.** The game stores no player records of its own, only live tables and results that haven't been delivered yet. |
| Who calculates ratings | **The launcher**, from the finishing order the game sends. |
| How results reach the launcher | **The game server sends them, signed.** It retries until the launcher confirms, and a match id stops a result from counting twice. |
| Rating system | **OpenSkill** (Plackett-Luce model), shown as `1200 + 40 × (mu − 3σ)`, so new players start at 1200. |
| How ranks are split | **Per game and ladder.** Chalkline's ladders (official rules only): one ladder, `doubles` (2v2). **Plus one family-wide `overall` rank** across all games. |
| Profile settings | Mic, camera and volume settings are **shared across all games**. Chalkline settings (saved table rules) are saved in the launcher **under the game's id**. The chosen microphone is remembered per device in the browser. |

## 1. Player tokens (launcher → game)

The launcher opens the game with a short-lived signed token:

```
https://play.example.com/#lt=<JWT>
```

The game reads the token from the URL fragment (fragments never reach server logs), keeps it in `sessionStorage`,
and removes it from the address bar.

**JWT claims**

| Claim | Value |
| --- | --- |
| `sub` | Stable player id. Never reused, never changes. This is the only id the game uses. |
| `name` | Display name (the game trims it to 24 characters). |
| `aud` | `chalkline` (set `LAUNCHER_AUDIENCE` on the game server if different) |
| `iss` | Launcher issuer string (optional check via `LAUNCHER_ISSUER`) |
| `exp` | About 1 hour ahead |

**Signing.** Preferred: RS256 or ES256, with public keys published as JWKS (`LAUNCHER_JWKS_URL`). Also supported: HS256 with a shared secret (`LAUNCHER_JWT_SECRET`).

The game server checks the token whenever a player joins the lobby or a table, or asks for a voice token.

**Refresh.** About 5 minutes before `exp`, the game calls:

```
POST {LAUNCHER_API}/v1/games/chalkline/token
Authorization: Bearer <current token>
→ 200 { "token": "<new JWT>" }
```

If that fails, the game asks the player to reopen it from the launcher.

## 2. Profile, settings and stats (game client → launcher)

The game's browser code calls these with `Authorization: Bearer <player token>`. The launcher must allow CORS from the game's origin.

```
GET  /v1/me                                   → { id, displayName }
GET  /v1/me/settings?game=chalkline   → { shared: {...}, game: {...} }
PUT  /v1/me/settings?game=chalkline   body { shared?: {...}, game?: {...} }  (merge, return the result)
GET  /v1/me/stats?game=chalkline      → { ladders: { doubles: {rating, games, wins, losses}, ... },
                                                  overall: {rating, games, wins, losses} | null,
                                                  casual: { wins, losses }, recent: [ ... up to 25 ] }
GET  /v1/leaderboards/chalkline/doubles   → [ { playerId, displayName, rating, games, wins, losses } ]
GET  /v1/leaderboards/all/overall                 → same shape, family-wide
```

**Settings keys the game uses**

* `shared` (every game): `micVolume` 0–100, `speakerVolume` 0–100, `noiseSuppression` boolean.
* `game` (Chalkline only): `savedPresets` (array of `{ name, rules }`).

The launcher should store any unknown keys as they are, so a game can add settings without a launcher change.

## 3. Match results (game server → launcher)

When a match ends, the game server writes the result to its outbox on disk, then sends:

```
POST {LAUNCHER_API}/v1/matches
Content-Type: application/json
Idempotency-Key: <matchId>
X-Game-Id: chalkline
X-Game-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>
```

**Body**

```json
{
  "schema": 1,
  "matchId": "8a6c1d2e-…",
  "game": "chalkline",
  "ranked": true,
  "ladder": "doubles",
  "tableName": "Saturday night",
  "rules": { "order": "alternate", "guide": "long", "firstTo": 1 },
  "startedAt": "2026-12-05T20:01:12.000Z",
  "endedAt": "2026-12-05T20:48:40.000Z",
  "endReason": "Ana won",
  "rounds": 1,
  "seed": 1234567,
  "cupMatch": null,
  "seats": [
    { "seat": 0, "team": 0, "playerId": "p_ana", "displayName": "Ana", "bot": false, "botLevel": null,
      "place": 1, "finalCash": 1, "timedOutTurns": 0, "leftEarly": false,
      "stats": { "finalScore": 1, "won": 1, "...": "game stats, see packages/rules/src/engine.ts seatStats" } },
    { "seat": 1, "team": 1, "playerId": null, "displayName": "Teo", "bot": true, "botLevel": 2,
      "place": 2, "finalCash": 0, "timedOutTurns": 0, "leftEarly": false, "stats": { "...": "same keys" } },
    "… seats 2 and 3"
  ]
}
```

* `place` 1 is the winner. Equal results share a place.
* `team` is 0 (seats 0 and 2) or 1 (seats 1 and 3). Partners always share a place.
* `cupMatch` is the launcher's cup match id when the table was a cup match, otherwise null.
* `finalCash` is the **final score**. It keeps that name because it is the launcher's shared score field.
* `ranked` is true only when the table plays the official rules. `ladder` is `doubles`, or null for casual.
* Bot seats have `playerId: null`. A cup player who never turned up is sent as a bot too.
* `stats` holds extra per-seat numbers. The launcher stores every numeric key and its manifest decides which ones it
  shows, so new stats need no contract change.

**What the launcher should do**

1. Check the signature: same secret as `LAUNCHER_RESULT_SECRET` on the game server, and reject a timestamp more than 5 minutes off. Compare in constant time.
2. If `matchId` is already stored, return the stored reply with `200` (or `409`). The game treats both as delivered.
3. Every human seat gets a win (place 1) or a loss on its record. Ranked matches go on that ladder's record; casual matches go on the casual record.
4. Ratings change only when `ranked` is true **and** people played on both teams. Rate the humans only, as teams, by `place`, on both `"{game}:{ladder}"` and `overall`. Bots never affect ratings.
5. Optionally treat `leftEarly` players as last place.
6. Reply `201` with the rating changes, which the game shows on the end screen:

```json
{ "matchId": "…", "ratings": [ { "playerId": "p_ana", "ladder": "doubles", "before": 1200, "after": 1236, "overallBefore": 1200, "overallAfter": 1231 } ] }
```

**Retries.** On a network error, a `5xx`, or a `408`, `425` or `429`, the game retries with back-off (5 s, 10 s, 20 s … up to 1 hour) for up to 7 days. Results are kept on disk across restarts. Any other `4xx` moves the result to `data/failed/` for a person to look at.

## 4. Cup matches (game server → launcher)

The launcher opens the game with `#lt=…&cup=<match id>` for a cup match. The game keeps one table for each match and
asks the launcher who plays, signed like a result:

```
POST {LAUNCHER_API}/v1/cup-match      body { "matchId": "42" }
→ 200 { "cup": { "id", "name", "status" }, "matchId": "42", "roundName": "Semifinals", "rounds": ["Semifinals", "Final"],
        "matches": [ { "id", "round": 0, "pos": 0, "a": { "name": "Ana & Teo", "players": [ { "id", "name" } ] } | null, "b": …,
                       "winner": "a" | "b" | null, "score": "", "bye"?: true } ] }
→ 404 { "error": "…" }
```

`round` is an index into `rounds`. A side with one player gets a computer partner. After the match the game asks again
to show the new bracket and offer players their next match.

## 5. Reports (game server → launcher)

When a player taps **Report**, the game server stores it in `data/reports.jsonl` and also posts it, signed the same way, to:

```
POST {LAUNCHER_API}/v1/reports
X-Game-Id: chalkline
{ at, room, matchId, from, about, reason, recentChat: [ last 20 lines from that player ] }
```

## Game server settings for the launcher

| Env var | Meaning |
| --- | --- |
| `LAUNCHER_API_URL` | Launcher API base, for example `https://launcher.example.com/api` |
| `LAUNCHER_JWKS_URL` or `LAUNCHER_JWT_SECRET` | How to verify player tokens |
| `LAUNCHER_AUDIENCE`, `LAUNCHER_ISSUER` | Expected `aud` / `iss` |
| `LAUNCHER_RESULT_SECRET` | HMAC secret for results and reports |
| `GAME_ID` | Defaults to `chalkline` |

## Who's at the table (friends' invites and avatars)

`packages/client/src/launcher-bridge.ts` (the same file in every game) talks to the launcher page
this game is framed in, over `postMessage`. The waiting room tells the launcher which table you sit at,
shows every seated player with their launcher avatar, lists friends invited to the table (Invited, On the
way, Can't make it) and has an **Invite friends** button that opens the launcher's Friends drawer. A friend
who accepts opens the game with `#join=<table id>` and lands straight at your table. Protocol: "Who's at
the table" in the launcher's docs/LAUNCHER_SYNC.md. No server changes; outside the launcher nothing changes.
