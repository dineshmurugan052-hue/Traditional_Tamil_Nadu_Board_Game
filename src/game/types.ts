export type PlayerIndex = 0 | 1; // 0 = Player 1 (Bottom row 0..6, Clockwise), 1 = Player 2 (Top row 7..13, Anti-clockwise)

export type MovementDirection = 'clockwise' | 'anticlockwise';

export type GameSpeed = 1 | 2;

export type GamePhase =
  | 'WAITING_FOR_OPPONENT'
  | 'IDLE'
  | 'SOWING'
  | 'ROUND_SUMMARY'
  | 'GAME_OVER';

export type PitHighlightKind =
  | 'sow'
  | 'scoop'
  | 'pasu'
  | 'capture'
  | 'thadavuthal'
  | 'landing';

export interface PitHighlight {
  index: number;
  kind: PitHighlightKind;
  label?: string;
}

export interface FlyingShellBurst {
  id: number;
  fromPitIndex: number;
  toPlayer: PlayerIndex;
  count: number;
  kind: 'pasu' | 'capture';
  durationMs: number;
}

export interface PitCallout {
  id: number;
  pitIndex: number;
  text: string;
  tone: 'gold' | 'amber' | 'neutral';
}

export interface MatchStats {
  roundsCompleted: number;
  pasuCount: [number, number];
  captureCount: [number, number];
  shellsCapturedViaPasu: [number, number];
  shellsCapturedViaThadavuthal: [number, number];
  turnsPlayed: [number, number];
}

export interface RoundRefillPreview {
  fillablePits: [number, number];
  deadPitsCount: [number, number];
  leftoverStore: [number, number];
  canContinue: boolean;
  winner: PlayerIndex | null;
}

export interface RoundSummaryData {
  roundNumber: number;
  sweptFromBoard: [number, number];
  roundGained: [number, number];
  storesAfterSweep: [number, number];
  refillPreview: RoundRefillPreview;
}

export interface BannerStatus {
  text: string;
  tone: 'default' | 'gold' | 'muted' | 'capture';
}

export type ConnectionTransport = 'websocket' | 'broadcast';

export type ConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'fallback_local';

export interface RoomPlayerInfo {
  name: string;
  connected: boolean;
  joined: boolean;
}

// --- Social Features: Chat, Quick Emoji Reactions, and Live WebRTC Voice ---

export const ALLOWED_REACTION_EMOJIS = ['👏', '🔥', '😂', '😱', '🐄', '🏆'] as const;
export type ReactionEmoji = (typeof ALLOWED_REACTION_EMOJIS)[number];

export interface ChatMessage {
  id: string;
  kind: 'player' | 'system';
  seat?: PlayerIndex;
  senderName: string;
  text: string;
  timestamp: number;
}

export interface ReactionEventPayload {
  id: string;
  seat: PlayerIndex;
  senderName: string;
  emoji: string;
}

export interface FloatingReaction extends ReactionEventPayload {
  xOffset: number; // percentage 22..78 along the player's side of the board
}

export interface ActiveChatPopup {
  id: string;
  seat: PlayerIndex;
  senderName: string;
  text: string;
  timestamp: number;
  xOffset: number; // horizontal percentage 22..78 along the board
  laneIndex: number; // 0..2 vertical/horizontal stagger lane
}

export type VoicePeerStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'denied'
  | 'unsupported';

export interface IceCandidatePayload {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export type VoiceSignalPayload =
  | { signalType: 'offer'; sdp: string }
  | { signalType: 'answer'; sdp: string }
  | { signalType: 'ice'; candidate: IceCandidatePayload }
  | { signalType: 'ready' }
  | { signalType: 'mic_state'; muted: boolean; speaking: boolean };

export interface RoomStateSnapshot {
  roomCode: string;
  moveSeq: number;
  roundNumber: number;
  pits: number[];
  deadPits: boolean[];
  stores: [number, number];
  roundCaptured: [number, number];
  activePlayer: PlayerIndex;
  phase: Exclude<GamePhase, 'SOWING'>;
  players: [RoomPlayerInfo, RoomPlayerInfo];
  stats: MatchStats;
  roundSummary: RoundSummaryData | null;
  chatHistory: ChatMessage[];
}

export interface MoveBroadcastPayload {
  moveSeq: number;
  actor: PlayerIndex;
  startIndex: number;
  beforePits: number[];
  beforeDeadPits: boolean[];
  beforeStores: [number, number];
  beforeRoundCaptured: [number, number];
  snapshot: RoomStateSnapshot;
}

// Client -> Server WebSocket protocol
export type ClientMessage =
  | { type: 'room:create'; playerName?: string }
  | { type: 'room:join'; roomCode: string; playerName?: string; seatToken?: string }
  | { type: 'player:rename'; name: string }
  | { type: 'game:move'; pitIndex: number }
  | { type: 'game:next_round' }
  | { type: 'game:reset' }
  | { type: 'chat:send'; text: string }
  | { type: 'reaction:send'; emoji: string }
  | { type: 'rtc:signal'; payload: VoiceSignalPayload }
  | { type: 'room:leave' };

// Server -> Client WebSocket protocol
export type ServerMessage =
  | {
      type: 'room:joined';
      seat: PlayerIndex;
      seatToken: string;
      snapshot: RoomStateSnapshot;
    }
  | {
      type: 'room:state';
      snapshot: RoomStateSnapshot;
      notice?: string;
    }
  | {
      type: 'room:move';
      payload: MoveBroadcastPayload;
    }
  | {
      type: 'chat:message';
      message: ChatMessage;
    }
  | {
      type: 'reaction:event';
      payload: ReactionEventPayload;
    }
  | {
      type: 'rtc:signal';
      fromSeat: PlayerIndex;
      payload: VoiceSignalPayload;
    }
  | {
      type: 'room:error';
      code: string;
      message: string;
    };
