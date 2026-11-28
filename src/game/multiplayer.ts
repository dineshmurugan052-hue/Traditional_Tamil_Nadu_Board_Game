import {
  buildNextRoundBoard,
  createInitialDeadPits,
  createInitialPits,
  createInitialStats,
  getRowOwner,
  normalizeRoomCode,
  resolveTurnAuthoritative,
  sanitizePlayerName,
} from './engine';
import {
  ALLOWED_REACTION_EMOJIS,
  type ChatMessage,
  type ClientMessage,
  type ConnectionState,
  type ConnectionTransport,
  type MoveBroadcastPayload,
  type PlayerIndex,
  type ReactionEventPayload,
  type RoomStateSnapshot,
  type ServerMessage,
  type VoiceSignalPayload,
} from './types';

export interface MultiplayerCallbacks {
  onConnectionChange: (state: ConnectionState, transport: ConnectionTransport) => void;
  onJoined: (seat: PlayerIndex, snapshot: RoomStateSnapshot) => void;
  onState: (snapshot: RoomStateSnapshot, notice?: string) => void;
  onMove: (payload: MoveBroadcastPayload) => void;
  onChatMessage: (message: ChatMessage) => void;
  onReaction: (payload: ReactionEventPayload) => void;
  onVoiceSignal: (fromSeat: PlayerIndex, payload: VoiceSignalPayload) => void;
  onError: (message: string) => void;
}

type LocalChannelPacket =
  | { kind: 'host_sync'; snapshot: RoomStateSnapshot; notice?: string }
  | { kind: 'host_move'; payload: MoveBroadcastPayload }
  | { kind: 'chat_broadcast'; message: ChatMessage }
  | { kind: 'reaction_broadcast'; payload: ReactionEventPayload }
  | { kind: 'rtc_relay'; fromSeat: PlayerIndex; payload: VoiceSignalPayload }
  | { kind: 'guest_join'; playerName: string }
  | { kind: 'guest_rename'; name: string }
  | { kind: 'guest_move'; pitIndex: number }
  | { kind: 'guest_chat'; text: string }
  | { kind: 'guest_reaction'; emoji: string }
  | { kind: 'guest_next_round' }
  | { kind: 'guest_reset' }
  | { kind: 'peer_leave'; seat: PlayerIndex };

const FALLBACK_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALLOWED_EMOJI_SET = new Set<string>(ALLOWED_REACTION_EMOJIS);

function createLocalRoomCode(): string {
  const arr = new Uint8Array(6);
  crypto.getRandomValues(arr);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += FALLBACK_ALPHABET[arr[i] % FALLBACK_ALPHABET.length];
  }
  return code;
}

function createLocalEventId(): string {
  const arr = new Uint8Array(6);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function cleanChat(text: string): string {
  return text
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

/**
 * Dual-layer online multiplayer sync client:
 * 1. Primary: Real WebSocket connection to /ws on our Express server with auto-reconnect,
 *    in-memory seatToken re-authentication, live chat, emoji reactions, and WebRTC signaling.
 * 2. Graceful Fallback: If WebSocket is unreachable, synchronizes two browser tabs
 *    via BroadcastChannel including moves, chat, reactions, and WebRTC signaling.
 */
export class PallankuzhiMultiplayerClient {
  private callbacks: MultiplayerCallbacks;
  private ws: WebSocket | null = null;
  private transport: ConnectionTransport = 'websocket';
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private manualDisconnect = false;

  // Session state kept strictly in JS memory (never written to localStorage)
  private roomCode: string | null = null;
  private seat: PlayerIndex | null = null;
  private seatToken: string | null = null;
  private playerName = 'Player 1';

  // BroadcastChannel fallback state (only used when WebSocket server is unavailable)
  private bc: BroadcastChannel | null = null;
  private localHostState: RoomStateSnapshot | null = null;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  public getTransport(): ConnectionTransport {
    return this.transport;
  }

  public createRoom(playerName: string) {
    this.cleanupLocalFallback();
    this.manualDisconnect = false;
    this.roomCode = null;
    this.seat = null;
    this.seatToken = null;
    this.playerName = sanitizePlayerName(playerName, 'Player 1');

    this.connectWebSocket({ type: 'room:create', playerName: this.playerName }, () => {
      this.startLocalFallbackHost(this.playerName);
    });
  }

  public joinRoom(roomCode: string, playerName: string) {
    const normalized = normalizeRoomCode(roomCode);
    if (normalized.length < 4) {
      this.callbacks.onError('Enter a valid room code (at least 4 characters).');
      return;
    }

    this.cleanupLocalFallback();
    this.manualDisconnect = false;
    this.roomCode = normalized;
    this.seat = null;
    this.seatToken = null;
    this.playerName = sanitizePlayerName(playerName, 'Player 2');

    this.connectWebSocket(
      { type: 'room:join', roomCode: normalized, playerName: this.playerName },
      () => {
        this.startLocalFallbackGuest(normalized, this.playerName);
      }
    );
  }

  public renamePlayer(name: string) {
    const seatFallback = this.seat === 1 ? 'Player 2' : 'Player 1';
    const cleaned = sanitizePlayerName(name, seatFallback);
    this.playerName = cleaned;

    if (this.transport === 'broadcast') {
      if (this.seat === 0 && this.localHostState) {
        this.localHostState = {
          ...this.localHostState,
          players: [
            { ...this.localHostState.players[0], name: cleaned },
            this.localHostState.players[1],
          ],
        };
        this.emitLocalSync(`${seatFallback} updated their name to "${cleaned}".`);
      } else if (this.seat === 1 && this.bc) {
        this.bc.postMessage({ kind: 'guest_rename', name: cleaned } satisfies LocalChannelPacket);
      }
      return;
    }

    this.sendWs({ type: 'player:rename', name: cleaned });
  }

  public submitMove(pitIndex: number) {
    if (this.transport === 'broadcast') {
      if (this.seat === 0) {
        this.processLocalHostMove(0, pitIndex);
      } else if (this.seat === 1 && this.bc) {
        this.bc.postMessage({ kind: 'guest_move', pitIndex } satisfies LocalChannelPacket);
      }
      return;
    }

    this.sendWs({ type: 'game:move', pitIndex });
  }

  public sendChat(text: string) {
    const cleaned = cleanChat(text);
    if (!cleaned) return;

    if (this.transport === 'broadcast') {
      if (this.seat === 0) {
        this.processLocalChat(0, cleaned);
      } else if (this.seat === 1 && this.bc) {
        this.bc.postMessage({ kind: 'guest_chat', text: cleaned } satisfies LocalChannelPacket);
      }
      return;
    }

    this.sendWs({ type: 'chat:send', text: cleaned });
  }

  public sendReaction(emoji: string) {
    if (!ALLOWED_EMOJI_SET.has(emoji)) return;

    if (this.transport === 'broadcast') {
      if (this.seat === 0) {
        this.processLocalReaction(0, emoji);
      } else if (this.seat === 1 && this.bc) {
        this.bc.postMessage({ kind: 'guest_reaction', emoji } satisfies LocalChannelPacket);
      }
      return;
    }

    this.sendWs({ type: 'reaction:send', emoji });
  }

  public sendVoiceSignal(payload: VoiceSignalPayload) {
    if (this.transport === 'broadcast') {
      if (this.bc && this.seat !== null) {
        this.bc.postMessage({
          kind: 'rtc_relay',
          fromSeat: this.seat,
          payload,
        } satisfies LocalChannelPacket);
      }
      return;
    }

    this.sendWs({ type: 'rtc:signal', payload });
  }

  public requestNextRound() {
    if (this.transport === 'broadcast') {
      if (this.seat === 0) {
        this.processLocalNextRound();
      } else if (this.bc) {
        this.bc.postMessage({ kind: 'guest_next_round' } satisfies LocalChannelPacket);
      }
      return;
    }

    this.sendWs({ type: 'game:next_round' });
  }

  public requestResetMatch() {
    if (this.transport === 'broadcast') {
      if (this.seat === 0) {
        this.processLocalReset(0);
      } else if (this.bc) {
        this.bc.postMessage({ kind: 'guest_reset' } satisfies LocalChannelPacket);
      }
      return;
    }

    this.sendWs({ type: 'game:reset' });
  }

  public leaveRoom() {
    this.manualDisconnect = true;
    this.clearReconnectTimer();

    if (this.transport === 'broadcast') {
      if (this.bc && this.seat !== null) {
        this.bc.postMessage({ kind: 'peer_leave', seat: this.seat } satisfies LocalChannelPacket);
      }
      this.cleanupLocalFallback();
    } else if (this.ws) {
      this.sendWs({ type: 'room:leave' });
      try {
        this.ws.close(1000, 'Left room');
      } catch {
        // ignore
      }
      this.ws = null;
    }

    this.roomCode = null;
    this.seat = null;
    this.seatToken = null;
    this.callbacks.onConnectionChange('disconnected', 'websocket');
  }

  public destroy() {
    this.leaveRoom();
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private sendWs(msg: ClientMessage) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private connectWebSocket(initialMessage: ClientMessage, onUnavailable: () => void) {
    this.clearReconnectTimer();
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    this.transport = 'websocket';
    this.callbacks.onConnectionChange(
      this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting',
      'websocket'
    );

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    let opened = false;
    let settledFailure = false;
    let receivedInitialResponse = false;

    let socket: WebSocket;
    try {
      socket = new WebSocket(wsUrl);
    } catch {
      onUnavailable();
      return;
    }
    this.ws = socket;

    const fallbackTimeout = window.setTimeout(() => {
      if (!opened && !settledFailure) {
        settledFailure = true;
        try {
          socket.onclose = null;
          socket.onerror = null;
          socket.close();
        } catch {
          // ignore
        }
        onUnavailable();
      }
    }, 3600);

    socket.onopen = () => {
      opened = true;
      window.clearTimeout(fallbackTimeout);
      this.reconnectAttempts = 0;
      this.callbacks.onConnectionChange('connected', 'websocket');
      this.sendWs(initialMessage);
    };

    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as ServerMessage;
        if (msg.type === 'room:joined' || msg.type === 'room:error') {
          receivedInitialResponse = true;
        }
        this.handleServerMessage(msg);
      } catch {
        // ignore malformed packets
      }
    };

    socket.onerror = () => {
      if (!opened && !settledFailure) {
        settledFailure = true;
        window.clearTimeout(fallbackTimeout);
        onUnavailable();
      }
    };

    socket.onclose = () => {
      window.clearTimeout(fallbackTimeout);
      if (this.manualDisconnect || settledFailure || this.transport !== 'websocket') {
        return;
      }

      if (!opened) {
        settledFailure = true;
        onUnavailable();
        return;
      }

      if (this.roomCode && this.seatToken) {
        this.scheduleReconnect();
      } else {
        this.callbacks.onConnectionChange('disconnected', 'websocket');
        if (!receivedInitialResponse) {
          this.callbacks.onError('Connection closed before joining the room. Please try again.');
        }
      }
    };
  }

  private scheduleReconnect() {
    this.clearReconnectTimer();
    this.reconnectAttempts += 1;
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts - 1), 6000);
    this.callbacks.onConnectionChange('reconnecting', 'websocket');

    this.reconnectTimer = window.setTimeout(() => {
      if (this.manualDisconnect || !this.roomCode || !this.seatToken) return;
      this.connectWebSocket(
        {
          type: 'room:join',
          roomCode: this.roomCode,
          playerName: this.playerName,
          seatToken: this.seatToken,
        },
        () => {
          this.scheduleReconnect();
        }
      );
    }, delay);
  }

  private handleServerMessage(msg: ServerMessage) {
    if (msg.type === 'room:joined') {
      this.seat = msg.seat;
      this.seatToken = msg.seatToken;
      this.roomCode = msg.snapshot.roomCode;
      this.callbacks.onJoined(msg.seat, msg.snapshot);
      return;
    }

    if (msg.type === 'room:state') {
      this.callbacks.onState(msg.snapshot, msg.notice);
      return;
    }

    if (msg.type === 'room:move') {
      this.callbacks.onMove(msg.payload);
      return;
    }

    if (msg.type === 'chat:message') {
      this.callbacks.onChatMessage(msg.message);
      return;
    }

    if (msg.type === 'reaction:event') {
      this.callbacks.onReaction(msg.payload);
      return;
    }

    if (msg.type === 'rtc:signal') {
      this.callbacks.onVoiceSignal(msg.fromSeat, msg.payload);
      return;
    }

    if (msg.type === 'room:error') {
      this.callbacks.onError(msg.message);
    }
  }

  // --- Graceful 2-Tab BroadcastChannel Fallback ---

  private cleanupLocalFallback() {
    if (this.bc) {
      this.bc.close();
      this.bc = null;
    }
    this.localHostState = null;
  }

  private startLocalFallbackHost(hostName: string) {
    if (typeof BroadcastChannel === 'undefined') {
      this.callbacks.onConnectionChange('disconnected', 'websocket');
      this.callbacks.onError('Could not connect to the multiplayer server.');
      return;
    }

    const code = createLocalRoomCode();
    this.transport = 'broadcast';
    this.roomCode = code;
    this.seat = 0;

    this.localHostState = {
      roomCode: code,
      moveSeq: 0,
      roundNumber: 1,
      pits: createInitialPits(),
      deadPits: createInitialDeadPits(),
      stores: [0, 0],
      roundCaptured: [0, 0],
      activePlayer: 0,
      phase: 'WAITING_FOR_OPPONENT',
      players: [
        { name: hostName, joined: true, connected: true },
        { name: 'Player 2', joined: false, connected: false },
      ],
      stats: createInitialStats(),
      roundSummary: null,
      chatHistory: [
        {
          id: createLocalEventId(),
          kind: 'system',
          senderName: 'Match',
          text: `${hostName} created Room ${code} (2-Tab Sync).`,
          timestamp: Date.now(),
        },
      ],
    };

    let bc: BroadcastChannel;
    try {
      bc = new BroadcastChannel(`pallankuzhi-room-${code}`);
    } catch {
      this.callbacks.onConnectionChange('disconnected', 'websocket');
      this.callbacks.onError('Could not connect to the multiplayer server.');
      return;
    }
    this.bc = bc;
    bc.onmessage = (ev) => {
      const pkt = ev.data as LocalChannelPacket;
      if (!pkt || !this.localHostState) return;

      if (pkt.kind === 'guest_join') {
        const guestName = sanitizePlayerName(pkt.playerName, 'Player 2');
        this.localHostState = {
          ...this.localHostState,
          phase:
            this.localHostState.phase === 'WAITING_FOR_OPPONENT'
              ? 'IDLE'
              : this.localHostState.phase,
          players: [
            this.localHostState.players[0],
            { name: guestName, joined: true, connected: true },
          ],
          chatHistory: [
            ...this.localHostState.chatHistory,
            {
              id: createLocalEventId(),
              kind: 'system' as const,
              senderName: 'Match',
              text: `${guestName} joined via 2-Tab Sync!`,
              timestamp: Date.now(),
            },
          ].slice(-60),
        };
        this.emitLocalSync(`${guestName} joined via 2-Tab Local Sync!`);
      } else if (pkt.kind === 'guest_rename') {
        const guestName = sanitizePlayerName(pkt.name, 'Player 2');
        this.localHostState = {
          ...this.localHostState,
          players: [
            this.localHostState.players[0],
            { ...this.localHostState.players[1], name: guestName },
          ],
        };
        this.emitLocalSync(`Player 2 updated their name to "${guestName}".`);
      } else if (pkt.kind === 'guest_move') {
        this.processLocalHostMove(1, pkt.pitIndex);
      } else if (pkt.kind === 'guest_chat') {
        this.processLocalChat(1, pkt.text);
      } else if (pkt.kind === 'guest_reaction') {
        this.processLocalReaction(1, pkt.emoji);
      } else if (pkt.kind === 'rtc_relay' && pkt.fromSeat !== 0) {
        this.callbacks.onVoiceSignal(pkt.fromSeat, pkt.payload);
      } else if (pkt.kind === 'guest_next_round') {
        this.processLocalNextRound();
      } else if (pkt.kind === 'guest_reset') {
        this.processLocalReset(1);
      } else if (pkt.kind === 'peer_leave' && pkt.seat === 1) {
        this.localHostState = {
          ...this.localHostState,
          players: [
            this.localHostState.players[0],
            { ...this.localHostState.players[1], connected: false },
          ],
        };
        this.callbacks.onVoiceSignal(1, {
          signalType: 'mic_state',
          muted: true,
          speaking: false,
        });
        this.emitLocalSync(`${this.localHostState.players[1].name} left the room.`);
      }
    };

    this.callbacks.onConnectionChange('fallback_local', 'broadcast');
    this.callbacks.onJoined(0, this.localHostState);
  }

  private startLocalFallbackGuest(code: string, guestName: string) {
    if (typeof BroadcastChannel === 'undefined') {
      this.callbacks.onConnectionChange('disconnected', 'websocket');
      this.callbacks.onError('Could not connect to the multiplayer server.');
      return;
    }

    this.transport = 'broadcast';
    this.roomCode = code;
    this.seat = 1;

    let bc: BroadcastChannel;
    try {
      bc = new BroadcastChannel(`pallankuzhi-room-${code}`);
    } catch {
      this.callbacks.onConnectionChange('disconnected', 'websocket');
      this.callbacks.onError('Could not connect to the multiplayer server.');
      return;
    }
    this.bc = bc;
    let joined = false;

    bc.onmessage = (ev) => {
      const pkt = ev.data as LocalChannelPacket;
      if (!pkt) return;
      if (pkt.kind === 'host_sync') {
        if (!joined) {
          joined = true;
          this.callbacks.onJoined(1, pkt.snapshot);
        } else {
          this.callbacks.onState(pkt.snapshot, pkt.notice);
        }
      } else if (pkt.kind === 'host_move') {
        this.callbacks.onMove(pkt.payload);
      } else if (pkt.kind === 'chat_broadcast') {
        this.callbacks.onChatMessage(pkt.message);
      } else if (pkt.kind === 'reaction_broadcast') {
        this.callbacks.onReaction(pkt.payload);
      } else if (pkt.kind === 'rtc_relay' && pkt.fromSeat !== 1) {
        this.callbacks.onVoiceSignal(pkt.fromSeat, pkt.payload);
      } else if (pkt.kind === 'peer_leave' && pkt.seat === 0) {
        this.callbacks.onError('Host tab left the room.');
      }
    };

    this.callbacks.onConnectionChange('fallback_local', 'broadcast');
    bc.postMessage({ kind: 'guest_join', playerName: guestName } satisfies LocalChannelPacket);

    window.setTimeout(() => {
      if (!joined && this.transport === 'broadcast' && this.roomCode === code) {
        this.callbacks.onError(
          `No host tab found for room "${code}". Create a room in another tab first.`
        );
      }
    }, 1800);
  }

  private emitLocalSync(notice?: string) {
    if (!this.localHostState) return;
    this.bc?.postMessage({
      kind: 'host_sync',
      snapshot: this.localHostState,
      notice,
    } satisfies LocalChannelPacket);
    this.callbacks.onState(this.localHostState, notice);
  }

  private processLocalChat(seat: PlayerIndex, text: string) {
    const state = this.localHostState;
    if (!state) return;
    const cleaned = cleanChat(text);
    if (!cleaned) return;
    const message: ChatMessage = {
      id: createLocalEventId(),
      kind: 'player',
      seat,
      senderName: state.players[seat].name,
      text: cleaned,
      timestamp: Date.now(),
    };
    this.localHostState = {
      ...state,
      chatHistory: [...state.chatHistory, message].slice(-60),
    };
    this.bc?.postMessage({ kind: 'chat_broadcast', message } satisfies LocalChannelPacket);
    this.callbacks.onChatMessage(message);
  }

  private processLocalReaction(seat: PlayerIndex, emoji: string) {
    const state = this.localHostState;
    if (!state || !ALLOWED_EMOJI_SET.has(emoji)) return;
    const payload: ReactionEventPayload = {
      id: createLocalEventId(),
      seat,
      senderName: state.players[seat].name,
      emoji,
    };
    this.bc?.postMessage({ kind: 'reaction_broadcast', payload } satisfies LocalChannelPacket);
    this.callbacks.onReaction(payload);
  }

  private processLocalHostMove(actor: PlayerIndex, pitIndex: number) {
    const state = this.localHostState;
    if (!state || state.phase !== 'IDLE' || state.activePlayer !== actor) return;
    if (getRowOwner(pitIndex) !== actor) return;
    if (state.deadPits[pitIndex] || state.pits[pitIndex] <= 0) return;

    const beforePits = [...state.pits];
    const beforeDeadPits = [...state.deadPits];
    const beforeStores: [number, number] = [...state.stores];
    const beforeRoundCaptured: [number, number] = [...state.roundCaptured];

    const res = resolveTurnAuthoritative({
      pits: state.pits,
      deadPits: state.deadPits,
      stores: state.stores,
      roundCaptured: state.roundCaptured,
      stats: state.stats,
      roundNumber: state.roundNumber,
      activePlayer: actor,
      startIndex: pitIndex,
    });

    const nextSnapshot: RoomStateSnapshot = {
      ...state,
      moveSeq: state.moveSeq + 1,
      pits: res.pits,
      stores: res.stores,
      roundCaptured: res.roundCaptured,
      stats: res.stats,
      roundSummary: res.roundSummary,
      activePlayer: res.roundEnded ? state.activePlayer : res.nextPlayer,
      phase:
        res.roundEnded && res.roundSummary
          ? res.roundSummary.refillPreview.canContinue
            ? 'ROUND_SUMMARY'
            : 'GAME_OVER'
          : 'IDLE',
    };

    this.localHostState = nextSnapshot;
    const payload: MoveBroadcastPayload = {
      moveSeq: nextSnapshot.moveSeq,
      actor,
      startIndex: pitIndex,
      beforePits,
      beforeDeadPits,
      beforeStores,
      beforeRoundCaptured,
      snapshot: nextSnapshot,
    };

    this.bc?.postMessage({ kind: 'host_move', payload } satisfies LocalChannelPacket);
    this.callbacks.onMove(payload);
  }

  private processLocalNextRound() {
    const state = this.localHostState;
    if (
      !state ||
      state.phase !== 'ROUND_SUMMARY' ||
      !state.roundSummary ||
      !state.roundSummary.refillPreview.canContinue
    ) {
      return;
    }

    const nextBoard = buildNextRoundBoard(state.roundSummary.storesAfterSweep);
    const nextRound = state.roundNumber + 1;
    const nextStarter: PlayerIndex = nextRound % 2 === 1 ? 0 : 1;

    this.localHostState = {
      ...state,
      moveSeq: state.moveSeq + 1,
      roundNumber: nextRound,
      pits: nextBoard.pits,
      deadPits: nextBoard.deadPits,
      stores: nextBoard.stores,
      roundCaptured: [0, 0],
      roundSummary: null,
      activePlayer: nextStarter,
      phase: 'IDLE',
    };

    this.emitLocalSync(
      `Round ${nextRound} begins · ${this.localHostState.players[nextStarter].name} moves first.`
    );
  }

  private processLocalReset(requestedBy: PlayerIndex) {
    const state = this.localHostState;
    if (!state) return;

    this.localHostState = {
      ...state,
      moveSeq: state.moveSeq + 1,
      roundNumber: 1,
      pits: createInitialPits(),
      deadPits: createInitialDeadPits(),
      stores: [0, 0],
      roundCaptured: [0, 0],
      activePlayer: 0,
      stats: createInitialStats(),
      roundSummary: null,
      phase: state.players[1].joined ? 'IDLE' : 'WAITING_FOR_OPPONENT',
    };

    this.emitLocalSync(`${state.players[requestedBy].name} started a fresh match.`);
  }
}
