# Card Game Demo (Multi-Room Test)

A simple 2-player card game to test running **many simultaneous matches** on
one server. Each player has a 20-card deck (random power 1-6), draws a hand,
plays cards to their field, and attacks the opponent's life total directly.
First to 0 life loses. It's intentionally simple — the point is to prove out
the multi-room architecture, which you can then extend toward a Yu-Gi-Oh-style
game (decks, zones, effects, etc).

## Running it

```bash
npm install
node server.js
```

Open http://localhost:3000 in two tabs, join the same room code in both, and play.

**To test multiple simultaneous games**: open more tabs, use different room
codes (e.g. `table1`, `table2`, `table3`...). Each pair of tabs using the same
code plays an independent match. Check `http://localhost:3000/status` in your
browser at any time to see all currently active rooms/matches on the server.

## How "how many servers can run at once" actually works

You don't need multiple servers — **one server process holds all the rooms**.
A "room" (a match between 2 people) is just a small JavaScript object sitting
in memory: whose turn it is, both players' hands/decks/fields, and life totals.

Measured in this project: **~1 KB of memory per active match**. That means:

| Concurrent matches | Approx. memory used |
|---|---|
| 10 | ~10 KB |
| 1,000 | ~1 MB |
| 100,000 | ~100 MB |

Render's free tier gives you 512 MB of RAM. Even leaving generous headroom for
Node.js itself and Socket.IO's connection overhead (a few KB per connected
socket, not per room), you could comfortably run **thousands of simultaneous
2-player matches** on the free tier before RAM becomes a concern.

**The real-world limit you'd hit first isn't memory — it's the free tier's**
**750 monthly instance-hours and 0.1 CPU**, meaning:
- 750 hours = about 31 days of always-on time. If your server never sleeps, one
  month uses up the whole allowance (this resets monthly, so it's fine for a
  server that's on most of the time serving occasional games).
- 0.1 CPU is a fraction of one core. For turn-based games (no fast physics or
  constant computation), this is plenty — CPU is only briefly used per move,
  not continuously.

**When you'd actually need to scale beyond one server:**
- Thousands of *concurrent* players hitting the CPU limit at the same time
- Wanting zero downtime / redundancy (if the one server restarts, active games
  are lost since state is in-memory)
- At that point, the fix isn't "more servers running the same code" so much as
  moving room state into a shared store (Redis) so multiple server instances
  can serve the same set of games — but that's a scaling problem you're very
  unlikely to hit with friends playing casually.

## Extending toward a Yu-Gi-Oh-style game

This demo deliberately keeps rules simple (play a card, attack for its power).
To grow it:

1. **Card data** — replace the random `power` field with real card definitions
   (name, attack, defense, type, effect text) — likely a JSON file loaded at
   server start rather than randomly generated.
2. **Zones** — you already have hand/field/graveyard per player; add a "banished"
   zone and a "field spell" zone as needed.
3. **Combat** — replace direct-attack-only with attacker vs. blocker resolution,
   comparing attack/defense values.
4. **Effects** — this is the hard part. Card effects (draw a card, destroy a
   card, negate a summon) need a small effect-resolution system. Start with a
   few effect "types" (e.g. `draw`, `destroy`, `buff`) handled as cases in the
   server, rather than building a generic scripting engine right away.
5. **Turn phases** — Yu-Gi-Oh has draw/main/battle/end phases. You can add a
   `phase` field to room state and gate which actions (`play_card`, `attack`,
   `end_turn`) are valid in which phase.

Build this incrementally — get one full extra mechanic working end-to-end
(e.g. blocking) before adding the next, rather than designing the whole rules
engine up front.
