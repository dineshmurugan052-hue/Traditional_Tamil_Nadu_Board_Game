import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  buildNextRoundBoard,
  createInitialDeadPits,
  createInitialPits,
  createInitialStats,
  getRowOwner,
  normalizeRoomCode,
  resolveTurnAuthoritative,
  sanitizePlayerName,
  TOTAL_PITS,
} from './src/game/engine.ts';
import type {
  ChatMessage,
  ClientMessage,
  MatchStats,
  MoveBroadcastPayload,
  PlayerIndex,
  ReactionEventPayload,
  RoomStateSnapshot,
  RoundSummaryData,
  ServerMessage,
  VoiceSignalPayload,
} from './src/game/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_ROOMS = 500;
const MAX_CHAT_HISTORY = 60;
const MAX_CHAT_LENGTH = 240;
const ROOM_IDLE_TTL_MS = 30 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SEAT_TAKEOVER_GRACE_MS = 15_000;
const ALLOWED_EMOJIS = new Set(['👏', '🔥', '😂', '😱', '🐄', '🏆']);

interface SeatSlot {
  name: string;
  token: string | null;
  joined: boolean;
  socket: WebSocket | null;
  disconnectedAt: number | null;
}

interface GameRoom {
  roomCode: string;
  moveSeq: number;
  roundNumber: number;
  pits: number[];
  deadPits: boolean[];
  stores: [number, number];
  roundCaptured: [number, number];
  activePlayer: PlayerIndex;
  phase: Exclude<RoomStateSnapshot['phase'], never>;
  seats: [SeatSlot, SeatSlot];
  stats: MatchStats;
  roundSummary: RoundSummaryData | null;
  chatHistory: ChatMessage[];
  lastActivityAt: number;
}

interface SocketBinding {
  roomCode: string;
  seat: PlayerIndex;
}

const rooms = new Map<string, GameRoom>();
const socketBindings = new Map<WebSocket, SocketBinding>();
const socialRateBuckets = new Map<WebSocket, number[]>();

function isRateLimited(ws: WebSocket, maxEvents = 22, windowMs = 10_000): boolean {
  const now = Date.now();
  const prev = socialRateBuckets.get(ws) ?? [];
  const recent = prev.filter((t) => now - t < windowMs);
  if (recent.length >= maxEvents) {
    socialRateBuckets.set(ws, recent);
    return true;
  }
  recent.push(now);
  socialRateBuckets.set(ws, recent);
  return false;
}

function sanitizeChatText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CHAT_LENGTH);
}

function isValidVoiceSignal(payload: unknown): payload is VoiceSignalPayload {
  if (!payload || typeof payload !== 'object') return false;
  const p = payload as Record<string, unknown>;
  switch (p.signalType) {
    case 'ready':
      return true;
    case 'offer':
    case 'answer':
      return typeof p.sdp === 'string' && p.sdp.length > 0 && p.sdp.length <= 20_000;
    case 'ice': {
      if (!p.candidate || typeof p.candidate !== 'object') return false;
      const c = p.candidate as Record<string, unknown>;
      if (c.candidate !== undefined && (typeof c.candidate !== 'string' || c.candidate.length > 2048)) {
        return false;
      }
      if (c.sdpMid !== undefined && c.sdpMid !== null && typeof c.sdpMid !== 'string') {
        return false;
      }
      if (
        c.sdpMLineIndex !== undefined &&
        c.sdpMLineIndex !== null &&
        typeof c.sdpMLineIndex !== 'number'
      ) {
        return false;
      }
      return true;
    }
    case 'mic_state':
      return typeof p.muted === 'boolean' && typeof p.speaking === 'boolean';
    default:
      return false;
  }
}

function pushChatHistory(room: GameRoom, message: ChatMessage) {
  room.chatHistory.push(message);
  if (room.chatHistory.length > MAX_CHAT_HISTORY) {
    room.chatHistory.splice(0, room.chatHistory.length - MAX_CHAT_HISTORY);
  }
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 24; attempt++) {
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) {
      return code;
    }
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 8);
}

function generateSeatToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

function generateEventId(): string {
  return crypto.randomBytes(8).toString('hex');
}

function createRoom(hostName: string): GameRoom {
  const roomCode = generateRoomCode();
  const safeHost = sanitizePlayerName(hostName, 'Player 1');
  const room: GameRoom = {
    roomCode,
    moveSeq: 0,
    roundNumber: 1,
    pits: createInitialPits(),
    deadPits: createInitialDeadPits(),
    stores: [0, 0],
    roundCaptured: [0, 0],
    activePlayer: 0,
    phase: 'WAITING_FOR_OPPONENT',
    seats: [
      {
        name: safeHost,
        token: generateSeatToken(),
        joined: true,
        socket: null,
        disconnectedAt: null,
      },
      {
        name: 'Player 2',
        token: null,
        joined: false,
        socket: null,
        disconnectedAt: null,
      },
    ],
    stats: createInitialStats(),
    roundSummary: null,
    chatHistory: [
      {
        id: generateEventId(),
        kind: 'system',
        senderName: 'Match',
        text: `${safeHost} created Room ${roomCode}.`,
        timestamp: Date.now(),
      },
    ],
    lastActivityAt: Date.now(),
  };
  rooms.set(roomCode, room);
  return room;
}

function toSnapshot(room: GameRoom): RoomStateSnapshot {
  return {
    roomCode: room.roomCode,
    moveSeq: room.moveSeq,
    roundNumber: room.roundNumber,
    pits: [...room.pits],
    deadPits: [...room.deadPits],
    stores: [...room.stores] as [number, number],
    roundCaptured: [...room.roundCaptured] as [number, number],
    activePlayer: room.activePlayer,
    phase: room.phase,
    players: [
      {
        name: room.seats[0].name,
        joined: room.seats[0].joined,
        connected:
          room.seats[0].socket !== null &&
          room.seats[0].socket.readyState === WebSocket.OPEN,
      },
      {
        name: room.seats[1].name,
        joined: room.seats[1].joined,
        connected:
          room.seats[1].socket !== null &&
          room.seats[1].socket.readyState === WebSocket.OPEN,
      },
    ],
    stats: {
      roundsCompleted: room.stats.roundsCompleted,
      pasuCount: [...room.stats.pasuCount] as [number, number],
      captureCount: [...room.stats.captureCount] as [number, number],
      shellsCapturedViaPasu: [...room.stats.shellsCapturedViaPasu] as [number, number],
      shellsCapturedViaThadavuthal: [
        ...room.stats.shellsCapturedViaThadavuthal,
      ] as [number, number],
      turnsPlayed: [...room.stats.turnsPlayed] as [number, number],
    },
    roundSummary: room.roundSummary,
    chatHistory: [...room.chatHistory],
  };
}

function sendJson(ws: WebSocket | null, message: ServerMessage) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(message));
  } catch {
    detachSocket(ws, true);
  }
}

function broadcastRoom(room: GameRoom, message: ServerMessage) {
  sendJson(room.seats[0].socket, message);
  sendJson(room.seats[1].socket, message);
}

function appendAndBroadcastSystemChat(room: GameRoom, text: string) {
  const message: ChatMessage = {
    id: generateEventId(),
    kind: 'system',
    senderName: 'Match',
    text,
    timestamp: Date.now(),
  };
  pushChatHistory(room, message);
  broadcastRoom(room, { type: 'chat:message', message });
}

function detachSocket(ws: WebSocket, notifyRoom = true, explicitLeave = false) {
  socialRateBuckets.delete(ws);
  const binding = socketBindings.get(ws);
  if (!binding) return;
  socketBindings.delete(ws);

  const room = rooms.get(binding.roomCode);
  if (!room) return;

  const slot = room.seats[binding.seat];
  if (slot.socket === ws) {
    slot.socket = null;
    slot.disconnectedAt = explicitLeave ? 0 : Date.now();
    room.lastActivityAt = Date.now();
    if (notifyRoom) {
      const opponentSeat: PlayerIndex = binding.seat === 0 ? 1 : 0;
      sendJson(room.seats[opponentSeat].socket, {
        type: 'rtc:signal',
        fromSeat: binding.seat,
        payload: { signalType: 'mic_state', muted: true, speaking: false },
      });
      broadcastRoom(room, {
        type: 'room:state',
        snapshot: toSnapshot(room),
        notice: explicitLeave
          ? `${slot.name} left the room.`
          : `${slot.name} disconnected. Waiting for reconnection...`,
      });
    }
  }
}

function pruneStaleRooms() {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const anyConnected =
      (room.seats[0].socket && room.seats[0].socket.readyState === WebSocket.OPEN) ||
      (room.seats[1].socket && room.seats[1].socket.readyState === WebSocket.OPEN);
    if (!anyConnected && now - room.lastActivityAt > ROOM_IDLE_TTL_MS) {
      rooms.delete(code);
    }
  }
}

setInterval(pruneStaleRooms, 5 * 60 * 1000).unref();

function handleClientMessage(ws: WebSocket, msg: ClientMessage) {
  if (msg.type === 'room:create') {
    pruneStaleRooms();
    if (rooms.size >= MAX_ROOMS) {
      sendJson(ws, {
        type: 'room:error',
        code: 'SERVER_BUSY',
        message: 'Active room limit reached. Please try again shortly.',
      });
      return;
    }

    detachSocket(ws, true, true);
    const room = createRoom(msg.playerName ?? 'Player 1');
    room.seats[0].socket = ws;
    room.seats[0].disconnectedAt = null;
    socketBindings.set(ws, { roomCode: room.roomCode, seat: 0 });

    sendJson(ws, {
      type: 'room:joined',
      seat: 0,
      seatToken: room.seats[0].token!,
      snapshot: toSnapshot(room),
    });
    return;
  }

  if (msg.type === 'room:join') {
    const code = normalizeRoomCode(msg.roomCode);
    if (code.length < 4) {
      sendJson(ws, {
        type: 'room:error',
        code: 'INVALID_CODE',
        message: 'Enter a valid 6-character room code.',
      });
      return;
    }

    const room = rooms.get(code);
    if (!room) {
      sendJson(ws, {
        type: 'room:error',
        code: 'ROOM_NOT_FOUND',
        message: `Room "${code}" was not found. Double-check the code or create a new room.`,
      });
      return;
    }

    room.lastActivityAt = Date.now();
    const providedToken = typeof msg.seatToken === 'string' ? msg.seatToken : '';

    // 1. Reconnect an existing seat via matching seatToken
    if (providedToken) {
      for (const seat of [0, 1] as const) {
        if (room.seats[seat].token && room.seats[seat].token === providedToken) {
          detachSocket(ws, false);
          if (room.seats[seat].socket && room.seats[seat].socket !== ws) {
            socketBindings.delete(room.seats[seat].socket);
            try {
              room.seats[seat].socket.close(4000, 'Reconnected from another socket');
            } catch {
              // ignore close errors
            }
          }
          room.seats[seat].socket = ws;
          room.seats[seat].disconnectedAt = null;
          if (typeof msg.playerName === 'string' && msg.playerName.trim().length > 0) {
            room.seats[seat].name = sanitizePlayerName(
              msg.playerName,
              seat === 0 ? 'Player 1' : 'Player 2'
            );
          }
          socketBindings.set(ws, { roomCode: room.roomCode, seat });
          sendJson(ws, {
            type: 'room:joined',
            seat,
            seatToken: providedToken,
            snapshot: toSnapshot(room),
          });
          broadcastRoom(room, {
            type: 'room:state',
            snapshot: toSnapshot(room),
            notice: `${room.seats[seat].name} reconnected.`,
          });
          return;
        }
      }
    }

    // 2. Claim open Seat 2 (Player 2)
    if (!room.seats[1].joined) {
      detachSocket(ws, true, true);
      room.seats[1].name = sanitizePlayerName(msg.playerName, 'Player 2');
      room.seats[1].token = generateSeatToken();
      room.seats[1].joined = true;
      room.seats[1].socket = ws;
      room.seats[1].disconnectedAt = null;

      if (room.phase === 'WAITING_FOR_OPPONENT') {
        room.phase = 'IDLE';
      }

      socketBindings.set(ws, { roomCode: room.roomCode, seat: 1 });
      const joinMsg: ChatMessage = {
        id: generateEventId(),
        kind: 'system',
        senderName: 'Match',
        text: `${room.seats[1].name} joined the match!`,
        timestamp: Date.now(),
      };
      pushChatHistory(room, joinMsg);

      sendJson(ws, {
        type: 'room:joined',
        seat: 1,
        seatToken: room.seats[1].token,
        snapshot: toSnapshot(room),
      });
      broadcastRoom(room, {
        type: 'room:state',
        snapshot: toSnapshot(room),
        notice: `${room.seats[1].name} joined the match! ${room.seats[0].name} moves first (Clockwise).`,
      });
      return;
    }

    // 3. Allow taking over an explicitly left or abandoned (>15s disconnected) seat
    const now = Date.now();
    for (const seat of [1, 0] as const) {
      const slot = room.seats[seat];
      const isClosed = !slot.socket || slot.socket.readyState !== WebSocket.OPEN;
      const graceElapsed =
        slot.disconnectedAt !== null && now - slot.disconnectedAt >= SEAT_TAKEOVER_GRACE_MS;
      if (isClosed && graceElapsed) {
        detachSocket(ws, true, true);
        slot.name = sanitizePlayerName(
          msg.playerName,
          slot.name || (seat === 0 ? 'Player 1' : 'Player 2')
        );
        slot.token = generateSeatToken();
        slot.joined = true;
        slot.socket = ws;
        slot.disconnectedAt = null;
        if (room.phase === 'WAITING_FOR_OPPONENT' && room.seats[0].joined && room.seats[1].joined) {
          room.phase = 'IDLE';
        }
        socketBindings.set(ws, { roomCode: room.roomCode, seat });
        sendJson(ws, {
          type: 'room:joined',
          seat,
          seatToken: slot.token,
          snapshot: toSnapshot(room),
        });
        broadcastRoom(room, {
          type: 'room:state',
          snapshot: toSnapshot(room),
          notice: `${slot.name} took seat as ${seat === 0 ? 'Player 1' : 'Player 2'}.`,
        });
        return;
      }
    }

    sendJson(ws, {
      type: 'room:error',
      code: 'ROOM_FULL',
      message: `Room "${code}" already has two active players.`,
    });
    return;
  }

  // All remaining events require an active room binding
  const binding = socketBindings.get(ws);
  if (!binding) {
    sendJson(ws, {
      type: 'room:error',
      code: 'NOT_IN_ROOM',
      message: 'Join or create a room first.',
    });
    return;
  }

  const room = rooms.get(binding.roomCode);
  if (!room) {
    socketBindings.delete(ws);
    sendJson(ws, {
      type: 'room:error',
      code: 'ROOM_EXPIRED',
      message: 'This room is no longer active.',
    });
    return;
  }

  room.lastActivityAt = Date.now();

  if (msg.type === 'room:leave') {
    detachSocket(ws, true, true);
    return;
  }

  if (msg.type === 'player:rename') {
    const fallback = binding.seat === 0 ? 'Player 1' : 'Player 2';
    const nextName = sanitizePlayerName(msg.name, fallback);
    room.seats[binding.seat].name = nextName;
    broadcastRoom(room, {
      type: 'room:state',
      snapshot: toSnapshot(room),
      notice: `${fallback} updated their display name to "${nextName}".`,
    });
    return;
  }

  // --- Live Text Chat ---
  if (msg.type === 'chat:send') {
    if (isRateLimited(ws, 20, 10_000)) {
      sendJson(ws, {
        type: 'room:error',
        code: 'RATE_LIMITED',
        message: 'Slow down a moment before sending more messages.',
      });
      return;
    }

    const cleanText = sanitizeChatText(msg.text);
    if (!cleanText) return;

    const chatMsg: ChatMessage = {
      id: generateEventId(),
      kind: 'player',
      seat: binding.seat,
      senderName: room.seats[binding.seat].name,
      text: cleanText,
      timestamp: Date.now(),
    };
    pushChatHistory(room, chatMsg);
    broadcastRoom(room, { type: 'chat:message', message: chatMsg });
    return;
  }

  // --- Quick Floating Emoji Reactions ---
  if (msg.type === 'reaction:send') {
    if (isRateLimited(ws, 20, 10_000)) return;
    if (typeof msg.emoji !== 'string' || !ALLOWED_EMOJIS.has(msg.emoji)) {
      return;
    }

    const payload: ReactionEventPayload = {
      id: generateEventId(),
      seat: binding.seat,
      senderName: room.seats[binding.seat].name,
      emoji: msg.emoji,
    };
    broadcastRoom(room, { type: 'reaction:event', payload });
    return;
  }

  // --- Peer-to-Peer WebRTC Voice Signaling Relay (strictly room-isolated to opponent seat) ---
  if (msg.type === 'rtc:signal') {
    if (!isValidVoiceSignal(msg.payload)) return;
    const opponentSeat: PlayerIndex = binding.seat === 0 ? 1 : 0;
    const opponentSocket = room.seats[opponentSeat].socket;
    sendJson(opponentSocket, {
      type: 'rtc:signal',
      fromSeat: binding.seat,
      payload: msg.payload,
    });
    return;
  }

  if (msg.type === 'game:move') {
    if (!room.seats[0].joined || !room.seats[1].joined) {
      sendJson(ws, {
        type: 'room:error',
        code: 'WAITING_FOR_PLAYER',
        message: 'Waiting for Player 2 to join before making a move.',
      });
      return;
    }

    if (room.phase !== 'IDLE') {
      sendJson(ws, {
        type: 'room:error',
        code: 'INVALID_PHASE',
        message: 'A move cannot be made right now.',
      });
      return;
    }

    if (room.activePlayer !== binding.seat) {
      sendJson(ws, {
        type: 'room:error',
        code: 'NOT_YOUR_TURN',
        message: `It is ${room.seats[room.activePlayer].name}'s turn.`,
      });
      return;
    }

    const pitIndex = msg.pitIndex;
    if (
      typeof pitIndex !== 'number' ||
      !Number.isInteger(pitIndex) ||
      pitIndex < 0 ||
      pitIndex >= TOTAL_PITS
    ) {
      sendJson(ws, {
        type: 'room:error',
        code: 'INVALID_PIT',
        message: 'Invalid pit index.',
      });
      return;
    }

    if (getRowOwner(pitIndex) !== binding.seat) {
      sendJson(ws, {
        type: 'room:error',
        code: 'WRONG_ROW',
        message: 'You can only sow from pits on your own row.',
      });
      return;
    }

    if (room.deadPits[pitIndex] || room.pits[pitIndex] <= 0) {
      sendJson(ws, {
        type: 'room:error',
        code: 'UNPLAYABLE_PIT',
        message: 'Selected pit is empty or locked (Kattam).',
      });
      return;
    }

    const beforePits = [...room.pits];
    const beforeDeadPits = [...room.deadPits];
    const beforeStores: [number, number] = [...room.stores];
    const beforeRoundCaptured: [number, number] = [...room.roundCaptured];

    const resolution = resolveTurnAuthoritative({
      pits: room.pits,
      deadPits: room.deadPits,
      stores: room.stores,
      roundCaptured: room.roundCaptured,
      stats: room.stats,
      roundNumber: room.roundNumber,
      activePlayer: binding.seat,
      startIndex: pitIndex,
    });

    room.moveSeq += 1;
    room.pits = resolution.pits;
    room.stores = resolution.stores;
    room.roundCaptured = resolution.roundCaptured;
    room.stats = resolution.stats;
    room.roundSummary = resolution.roundSummary;

    if (resolution.roundEnded && resolution.roundSummary) {
      room.phase = resolution.roundSummary.refillPreview.canContinue
        ? 'ROUND_SUMMARY'
        : 'GAME_OVER';
    } else {
      room.activePlayer = resolution.nextPlayer;
      room.phase = 'IDLE';
    }

    const payload: MoveBroadcastPayload = {
      moveSeq: room.moveSeq,
      actor: binding.seat,
      startIndex: pitIndex,
      beforePits,
      beforeDeadPits,
      beforeStores,
      beforeRoundCaptured,
      snapshot: toSnapshot(room),
    };

    broadcastRoom(room, { type: 'room:move', payload });
    return;
  }

  if (msg.type === 'game:next_round') {
    if (
      room.phase !== 'ROUND_SUMMARY' ||
      !room.roundSummary ||
      !room.roundSummary.refillPreview.canContinue
    ) {
      return;
    }

    const nextBoard = buildNextRoundBoard(room.roundSummary.storesAfterSweep);
    room.roundNumber += 1;
    room.moveSeq += 1;
    room.pits = nextBoard.pits;
    room.deadPits = nextBoard.deadPits;
    room.stores = nextBoard.stores;
    room.roundCaptured = [0, 0];
    room.roundSummary = null;
    room.activePlayer = room.roundNumber % 2 === 1 ? 0 : 1;
    room.phase = 'IDLE';

    const starterName = room.seats[room.activePlayer].name;
    const dirLabel = room.activePlayer === 0 ? 'Clockwise' : 'Anti-clockwise';
    appendAndBroadcastSystemChat(room, `Round ${room.roundNumber} started — ${starterName} moves first.`);
    broadcastRoom(room, {
      type: 'room:state',
      snapshot: toSnapshot(room),
      notice: `Round ${room.roundNumber} begins · ${starterName} moves first (${dirLabel}).`,
    });
    return;
  }

  if (msg.type === 'game:reset') {
    room.moveSeq += 1;
    room.roundNumber = 1;
    room.pits = createInitialPits();
    room.deadPits = createInitialDeadPits();
    room.stores = [0, 0];
    room.roundCaptured = [0, 0];
    room.activePlayer = 0;
    room.stats = createInitialStats();
    room.roundSummary = null;
    room.phase =
      room.seats[0].joined && room.seats[1].joined
        ? 'IDLE'
        : 'WAITING_FOR_OPPONENT';

    appendAndBroadcastSystemChat(room, `${room.seats[binding.seat].name} started a new match.`);
    broadcastRoom(room, {
      type: 'room:state',
      snapshot: toSnapshot(room),
      notice: `${room.seats[binding.seat].name} started a fresh match · ${room.seats[0].name} moves first (Clockwise).`,
    });
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = normalizeRoomCode(req.params.code);
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ exists: false });
      return;
    }
    const snap = toSnapshot(room);
    res.json({
      exists: true,
      roomCode: snap.roomCode,
      player1Name: snap.players[0].name,
      player2Name: snap.players[1].name,
      hasOpenSeat:
        !snap.players[1].joined ||
        !snap.players[1].connected ||
        !snap.players[0].connected,
      phase: snap.phase,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 32_768,
  });

  const aliveSockets = new WeakSet<WebSocket>();

  wss.on('connection', (ws) => {
    aliveSockets.add(ws);

    ws.on('pong', () => {
      aliveSockets.add(ws);
    });

    ws.on('message', (raw) => {
      aliveSockets.add(ws);
      try {
        const parsed = JSON.parse(raw.toString('utf8')) as ClientMessage;
        if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
          return;
        }
        handleClientMessage(ws, parsed);
      } catch {
        sendJson(ws, {
          type: 'room:error',
          code: 'BAD_MESSAGE',
          message: 'Malformed message received.',
        });
      }
    });

    ws.on('close', () => {
      detachSocket(ws, true);
    });

    ws.on('error', () => {
      detachSocket(ws, true);
    });
  });

  // Periodic keepalive ping prevents Cloud Run / reverse-proxy idle WebSocket drops
  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((client) => {
      if (client.readyState !== WebSocket.OPEN) return;
      if (!aliveSockets.has(client)) {
        try {
          client.terminate();
        } catch {
          // ignore
        }
        return;
      }
      aliveSockets.delete(client);
      try {
        client.ping();
      } catch {
        // ignore
      }
    });
  }, 25_000);
  heartbeatInterval.unref();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Pallankuzhi multiplayer server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Pallankuzhi server:', err);
  process.exit(1);
});
