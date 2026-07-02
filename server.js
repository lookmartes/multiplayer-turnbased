// server.js
// Simple 2-player card game server. Supports MANY simultaneous rooms/matches
// on a single process/server instance — each room is just an entry in the
// `rooms` object, so "how many servers can run at once" really means
// "how many rooms can this one process hold," which is very high (see README).

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

// ---- Game constants ----
const DECK_SIZE = 20;
const STARTING_HAND = 5;
const STARTING_LIFE = 20;

// ---- In-memory room store ----
// rooms[code] = {
//   players: [socketId, socketId],
//   turn: 0 or 1,
//   state: {
//     life: [20, 20],
//     decks: [[...cards], [...cards]],
//     hands: [[...cards], [...cards]],
//     field: [[...cards], [...cards]],   // cards currently in play
//     graveyard: [[...cards], [...cards]],
//   }
// }
const rooms = {};

function buildDeck() {
  // Each card: { id, power }. Power 1-6, randomly shuffled.
  const deck = [];
  for (let i = 0; i < DECK_SIZE; i++) {
    deck.push({
      id: `c${i}_${Math.random().toString(36).slice(2, 7)}`,
      power: Math.floor(Math.random() * 6) + 1,
    });
  }
  // Shuffle
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function createGameState() {
  const decks = [buildDeck(), buildDeck()];
  const hands = [[], []];
  for (let p = 0; p < 2; p++) {
    for (let i = 0; i < STARTING_HAND; i++) {
      hands[p].push(decks[p].pop());
    }
  }
  return {
    life: [STARTING_LIFE, STARTING_LIFE],
    decks,
    hands,
    field: [[], []],
    graveyard: [[], []],
  };
}

function otherPlayerIndex(i) {
  return i === 0 ? 1 : 0;
}

// Returns a version of state with the OPPONENT's hand/deck contents hidden —
// each player should only see their own hand and both players' fields/graveyards.
function viewFor(state, playerIndex) {
  const opp = otherPlayerIndex(playerIndex);
  return {
    life: state.life,
    myHand: state.hands[playerIndex],
    myDeckCount: state.decks[playerIndex].length,
    oppHandCount: state.hands[opp].length,
    oppDeckCount: state.decks[opp].length,
    field: state.field,
    graveyard: state.graveyard,
  };
}

function broadcastState(roomCode) {
  const room = rooms[roomCode];
  if (!room) return;
  room.players.forEach((socketId, idx) => {
    io.to(socketId).emit('state_update', {
      turn: room.turn,
      you: idx,
      view: viewFor(room.state, idx),
    });
  });
}

io.on('connection', (socket) => {
  console.log(`Connected: ${socket.id}`);

  socket.on('join_room', (roomCode) => {
    if (!roomCode) return;

    if (!rooms[roomCode]) {
      rooms[roomCode] = {
        players: [],
        turn: 0,
        state: createGameState(),
      };
    }

    const room = rooms[roomCode];

    if (room.players.length >= 2) {
      socket.emit('room_full');
      return;
    }

    const playerIndex = room.players.length;
    room.players.push(socket.id);
    socket.join(roomCode);
    socket.data.roomCode = roomCode;
    socket.data.playerIndex = playerIndex;

    socket.emit('joined', { playerIndex, roomCode });
    io.to(roomCode).emit('player_count', room.players.length);

    if (room.players.length === 2) {
      broadcastState(roomCode);
    }
  });

  // Play a card from hand onto the field.
  socket.on('play_card', (cardId) => {
    const roomCode = socket.data.roomCode;
    const playerIndex = socket.data.playerIndex;
    const room = rooms[roomCode];
    if (!room) return;

    if (room.turn !== playerIndex) {
      socket.emit('invalid_action', { reason: 'not_your_turn' });
      return;
    }

    const hand = room.state.hands[playerIndex];
    const cardIdx = hand.findIndex((c) => c.id === cardId);
    if (cardIdx === -1) {
      socket.emit('invalid_action', { reason: 'card_not_in_hand' });
      return;
    }

    const [card] = hand.splice(cardIdx, 1);
    room.state.field[playerIndex].push(card);

    broadcastState(roomCode);
  });

  // Attack: pick one of your field cards to hit the opponent directly
  // (simplified — no blocking, just direct damage equal to card power).
  socket.on('attack', (cardId) => {
    const roomCode = socket.data.roomCode;
    const playerIndex = socket.data.playerIndex;
    const room = rooms[roomCode];
    if (!room) return;

    if (room.turn !== playerIndex) {
      socket.emit('invalid_action', { reason: 'not_your_turn' });
      return;
    }

    const field = room.state.field[playerIndex];
    const card = field.find((c) => c.id === cardId);
    if (!card) {
      socket.emit('invalid_action', { reason: 'card_not_on_field' });
      return;
    }

    const opp = otherPlayerIndex(playerIndex);
    room.state.life[opp] -= card.power;

    broadcastState(roomCode);

    if (room.state.life[opp] <= 0) {
      io.to(roomCode).emit('game_over', { winner: playerIndex });
    }
  });

  // End turn: draw a card for the next player, flip turn.
  socket.on('end_turn', () => {
    const roomCode = socket.data.roomCode;
    const playerIndex = socket.data.playerIndex;
    const room = rooms[roomCode];
    if (!room) return;

    if (room.turn !== playerIndex) {
      socket.emit('invalid_action', { reason: 'not_your_turn' });
      return;
    }

    const nextPlayer = otherPlayerIndex(playerIndex);
    const nextDeck = room.state.decks[nextPlayer];
    if (nextDeck.length > 0) {
      room.state.hands[nextPlayer].push(nextDeck.pop());
    }

    room.turn = nextPlayer;
    broadcastState(roomCode);
  });

  socket.on('disconnect', () => {
    const roomCode = socket.data.roomCode;
    if (roomCode && rooms[roomCode]) {
      rooms[roomCode].players = rooms[roomCode].players.filter((id) => id !== socket.id);
      io.to(roomCode).emit('opponent_left');
      if (rooms[roomCode].players.length === 0) {
        delete rooms[roomCode];
      }
    }
    console.log(`Disconnected: ${socket.id}`);
  });
});

// Simple diagnostic endpoint: shows how many rooms/matches are currently
// live on this single server process. Useful for testing "multiple servers
// at once" — open several browser tabs/rooms, then check this.
app.get('/status', (req, res) => {
  res.json({
    activeRooms: Object.keys(rooms).length,
    rooms: Object.entries(rooms).map(([code, r]) => ({
      code,
      players: r.players.length,
    })),
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
