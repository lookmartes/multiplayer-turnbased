// server.js
// Minimal turn-based multiplayer server using Express + Socket.IO
// Handles: room creation/joining, turn order, broadcasting moves, disconnects.

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

// In-memory room store.
// Each room: { players: [socketId, socketId], turn: 0 or 1, state: {...game state...} }
const rooms = {};

function createEmptyGameState() {
  // Example: tic-tac-toe board. Replace with your game's state shape.
  return { board: Array(9).fill(null) };
}

function otherPlayerIndex(i) {
  return i === 0 ? 1 : 0;
}

io.on('connection', (socket) => {
  console.log(`Connected: ${socket.id}`);

  // Player wants to join a room by code. If it doesn't exist, create it.
  socket.on('join_room', (roomCode) => {
    if (!roomCode) return;

    if (!rooms[roomCode]) {
      rooms[roomCode] = {
        players: [],
        turn: 0,
        state: createEmptyGameState(),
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

    socket.emit('joined', {
      playerIndex,
      roomCode,
      state: room.state,
      turn: room.turn,
    });

    // Let everyone in the room know the current player count / start state.
    io.to(roomCode).emit('player_count', room.players.length);

    if (room.players.length === 2) {
      io.to(roomCode).emit('game_start', { turn: room.turn, state: room.state });
    }
  });

  // Player attempts a move. Server is the source of truth: it validates turn order,
  // applies the move, and broadcasts the result to both players.
  socket.on('make_move', (move) => {
    const roomCode = socket.data.roomCode;
    const playerIndex = socket.data.playerIndex;
    const room = rooms[roomCode];
    if (!room) return;

    // Enforce turn order — reject moves out of turn.
    if (room.turn !== playerIndex) {
      socket.emit('invalid_move', { reason: 'not_your_turn' });
      return;
    }

    // ---- Replace this block with your game's move validation/logic ----
    const { cellIndex } = move;
    if (
      typeof cellIndex !== 'number' ||
      cellIndex < 0 ||
      cellIndex > 8 ||
      room.state.board[cellIndex] !== null
    ) {
      socket.emit('invalid_move', { reason: 'illegal_move' });
      return;
    }
    room.state.board[cellIndex] = playerIndex === 0 ? 'X' : 'O';
    // ---------------------------------------------------------------------

    // Advance turn.
    room.turn = otherPlayerIndex(room.turn);

    io.to(roomCode).emit('move_made', {
      move,
      state: room.state,
      turn: room.turn,
      by: playerIndex,
    });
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

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
