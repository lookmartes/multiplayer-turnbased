# Turn-Based Multiplayer Demo

A minimal working example of turn-based multiplayer using Node.js + Socket.IO,
with an HTML5 client. Comes pre-wired with tic-tac-toe as a placeholder game —
swap out the move validation logic in `server.js` for your own game (chess, cards, etc).

## How it works

- The **server is the source of truth**. It tracks room state, whose turn it is,
  and validates every move before broadcasting it. Clients never trust each other directly.
- Rooms are just a string code. Two players who enter the same code are matched together.
- Communication is via WebSockets (Socket.IO), so moves sync instantly without polling.

## Running it

```bash
npm install
node server.js
```

Then open http://localhost:3000 in two separate browser tabs (or two devices on
the same network using your machine's local IP). Enter the same room code in both
to get matched together.

## Adapting this to your own game

1. **Game state shape** — edit `createEmptyGameState()` in `server.js`.
   For chess this might be a FEN string or 8x8 array; for cards, hands + a deck array.
2. **Move validation** — edit the block in the `make_move` handler. This is where
   you check "is this move legal given the current state and whose turn it is."
3. **Client rendering** — edit `renderBoard()` and the click handler in `index.html`
   to match your game's UI (a chessboard, a hand of cards, etc).
4. **Turn order** — already handled generically via `room.turn` (0 or 1). For games
   with more than 2 players, generalize this to `room.turn = (room.turn + 1) % room.players.length`.

## Deploying so others can play (not just localhost)

You'll need to host `server.js` somewhere reachable — e.g. Render, Railway, Fly.io,
or a small VPS. Static hosts (like GitHub Pages) won't work alone since this needs
a persistent Node process for WebSockets. Once deployed, players just visit the
public URL instead of localhost.

## Notes on scaling / production concerns (not needed for prototyping)

- Rooms are stored in memory — restarting the server wipes active games. For
  persistence, swap the `rooms` object for Redis or a database.
- No reconnection logic — if a player refreshes, they lose their spot. Can be
  added by mapping a persistent player ID (not just socket.id) to their room slot.
- No authentication — anyone with the room code can join. Fine for casual play
  with friends; add auth if you need more control.
