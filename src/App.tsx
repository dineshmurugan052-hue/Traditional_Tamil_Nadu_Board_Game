/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Gauge,
  Home,
  Link2,
  MessageSquare,
  Pencil,
  RotateCcw,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { Board } from './components/Board';
import { ChatDrawer } from './components/ChatDrawer';
import { OnlineLobby } from './components/OnlineLobby';
import { QuickChatBar } from './components/QuickChatBar';
import { QuickEmojiBar } from './components/QuickEmojiBar';
import { RulesDrawer } from './components/RulesDrawer';
import { RoundModal } from './components/RoundModal';
import { VoiceControlBar } from './components/VoiceControlBar';
import type {
  ActiveChatPopup,
  BannerStatus,
  ChatMessage,
  ConnectionState,
  ConnectionTransport,
  FloatingReaction,
  FlyingShellBurst,
  GamePhase,
  GameSpeed,
  MatchStats,
  MoveBroadcastPayload,
  PitCallout,
  PitHighlight,
  PlayerIndex,
  ReactionEmoji,
  ReactionEventPayload,
  RoomPlayerInfo,
  RoomStateSnapshot,
  RoundSummaryData,
} from './game/types';
import {
  buildNextRoundBoard,
  createInitialDeadPits,
  createInitialPits,
  createInitialStats,
  getDirectionLabel,
  getRowOwner,
  getTotalBoardShells,
  nextActivePit,
  normalizeRoomCode,
  PITS_PER_PLAYER,
  resolveTurnAuthoritative,
  sanitizePlayerName,
} from './game/engine';
import { PallankuzhiMultiplayerClient } from './game/multiplayer';
import { soundEngine } from './game/sound';
import { VoiceChatController, type VoiceStateSnapshot } from './game/voice';

type ActiveMatchMode = 'home' | 'offline' | 'online';

const INITIAL_VOICE_STATE: VoiceStateSnapshot = {
  status: 'idle',
  micEnabled: false,
  hasMicTrack: false,
  speakerMuted: false,
  localSpeaking: false,
  remoteSpeaking: false,
  errorMessage: null,
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readRoomFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    return normalizeRoomCode(params.get('room') ?? '');
  } catch {
    return '';
  }
}

function syncRoomCodeInUrl(code: string | null) {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('room', code);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore restricted iframe history API errors gracefully
  }
}

export default function App() {
  const [initialUrlCode, setInitialUrlCode] = useState<string>(() => readRoomFromUrl());
  const [speed, setSpeed] = useState<GameSpeed>(1);
  const [muted, setMuted] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  // Active Screen / Mode ('home' | 'offline' | 'online')
  const [activeMode, setActiveMode] = useState<ActiveMatchMode>('home');
  const [roomCode, setRoomCode] = useState<string>('');
  const [localSeat, setLocalSeat] = useState<PlayerIndex>(0);
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [transport, setTransport] = useState<ConnectionTransport>('websocket');
  const [lobbyBusy, setLobbyBusy] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [copiedKind, setCopiedKind] = useState<'code' | 'link' | null>(null);

  // Inline Display Name Editor in Workspace Bar
  const [editingHeaderName, setEditingHeaderName] = useState(false);
  const [headerP1Draft, setHeaderP1Draft] = useState('');
  const [headerP2Draft, setHeaderP2Draft] = useState('');

  // Synchronized Game State
  const [roundNumber, setRoundNumber] = useState(1);
  const [pits, setPits] = useState<number[]>(() => createInitialPits());
  const [deadPits, setDeadPits] = useState<boolean[]>(() => createInitialDeadPits());
  const [stores, setStores] = useState<[number, number]>([0, 0]);
  const [roundCaptured, setRoundCaptured] = useState<[number, number]>([0, 0]);
  const [activePlayer, setActivePlayer] = useState<PlayerIndex>(0);
  const [phase, setPhase] = useState<GamePhase>('IDLE');
  const [players, setPlayers] = useState<[RoomPlayerInfo, RoomPlayerInfo]>([
    { name: 'Player 1', joined: true, connected: true },
    { name: 'Player 2', joined: true, connected: true },
  ]);
  const [stats, setStats] = useState<MatchStats>(() => createInitialStats());
  const [roundSummary, setRoundSummary] = useState<RoundSummaryData | null>(null);

  // Social Features State (Online Voice, Live Chat Drawer, 7s Floating Popups, Floating Emoji Reactions)
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatPopups, setChatPopups] = useState<ActiveChatPopup[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [voiceState, setVoiceState] = useState<VoiceStateSnapshot>(INITIAL_VOICE_STATE);
  const [voiceNoticeDismissed, setVoiceNoticeDismissed] = useState(false);

  // Real-time Animation Overlays
  const [handCount, setHandCount] = useState(0);
  const [handPitIndex, setHandPitIndex] = useState<number | null>(null);
  const [highlight, setHighlight] = useState<PitHighlight | null>(null);
  const [flyingBursts, setFlyingBursts] = useState<FlyingShellBurst[]>([]);
  const [callouts, setCallouts] = useState<PitCallout[]>([]);
  const [receivingStore, setReceivingStore] = useState<PlayerIndex | null>(null);
  const [banner, setBanner] = useState<BannerStatus>({
    text: 'Select Offline Pass & Play or Online Room Code to begin.',
    tone: 'default',
  });

  // Refs for cancellation-safe animation loop, transport, and WebRTC voice
  const clientRef = useRef<PallankuzhiMultiplayerClient | null>(null);
  const voiceRef = useRef<VoiceChatController | null>(null);
  const animTokenRef = useRef(0);
  const lastMoveSeqRef = useRef(-1);
  const isAnimatingRef = useRef(false);
  const speedRef = useRef<GameSpeed>(speed);
  const eventCounterRef = useRef(0);
  const localSeatRef = useRef<PlayerIndex>(localSeat);
  const activeModeRef = useRef<ActiveMatchMode>(activeMode);
  const chatOpenRef = useRef(chatOpen);
  const pendingMoveSubmittedRef = useRef(false);
  const lastReactionAtRef = useRef(0);
  const chatPopupTimersRef = useRef<Map<string, number>>(new Map());
  const chatLaneRef = useRef<[number, number]>([0, 0]);

  // Latest state refs for offline move resolution
  const pitsRef = useRef(pits);
  const deadPitsRef = useRef(deadPits);
  const storesRef = useRef(stores);
  const roundCapturedRef = useRef(roundCaptured);
  const statsRef = useRef(stats);
  const roundNumberRef = useRef(roundNumber);
  const playersRef = useRef(players);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    localSeatRef.current = localSeat;
  }, [localSeat]);

  useEffect(() => {
    activeModeRef.current = activeMode;
  }, [activeMode]);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) {
      setUnreadCount(0);
    }
  }, [chatOpen]);

  useEffect(() => {
    pitsRef.current = pits;
  }, [pits]);

  useEffect(() => {
    deadPitsRef.current = deadPits;
  }, [deadPits]);

  useEffect(() => {
    storesRef.current = stores;
  }, [stores]);

  useEffect(() => {
    roundCapturedRef.current = roundCaptured;
  }, [roundCaptured]);

  useEffect(() => {
    statsRef.current = stats;
  }, [stats]);

  useEffect(() => {
    roundNumberRef.current = roundNumber;
  }, [roundNumber]);

  useEffect(() => {
    playersRef.current = players;
  }, [players]);

  const stepMs = useCallback((base1xMs: number) => {
    return speedRef.current === 2 ? Math.round(base1xMs * 0.5) : base1xMs;
  }, []);

  const appendSystemChatCallout = useCallback((text: string) => {
    if (activeModeRef.current !== 'online') return;
    const id = `sys-${Date.now()}-${++eventCounterRef.current}`;
    const entry: ChatMessage = {
      id,
      kind: 'system',
      senderName: 'Match',
      text,
      timestamp: Date.now(),
    };
    setChatMessages((prev) => [...prev, entry].slice(-80));
  }, []);

  const clearAllChatPopups = useCallback(() => {
    chatPopupTimersRef.current.forEach((timerId) => {
      window.clearTimeout(timerId);
    });
    chatPopupTimersRef.current.clear();
    chatLaneRef.current = [0, 0];
    setChatPopups([]);
  }, []);

  const triggerChatPopup = useCallback((message: ChatMessage) => {
    if (message.kind !== 'player' || message.seat === undefined) return;
    const seat = message.seat;

    // Stagger consecutive messages cleanly across 3 viewport-safe horizontal lanes
    const STAGGER_X_LANES = [35, 65, 50] as const;
    const laneIndex = chatLaneRef.current[seat] % STAGGER_X_LANES.length;
    chatLaneRef.current[seat] += 1;
    const xOffset = STAGGER_X_LANES[laneIndex];

    const popup: ActiveChatPopup = {
      id: message.id,
      seat,
      senderName: message.senderName,
      text: message.text,
      timestamp: message.timestamp,
      xOffset,
      laneIndex,
    };

    soundEngine.playReactionPop();
    setChatPopups((prev) => {
      if (prev.some((p) => p.id === popup.id)) return prev;
      return [...prev, popup].slice(-8);
    });

    const timerId = window.setTimeout(() => {
      chatPopupTimersRef.current.delete(popup.id);
      setChatPopups((prev) => prev.filter((p) => p.id !== popup.id));
    }, 7000);
    chatPopupTimersRef.current.set(popup.id, timerId);
  }, []);

  const triggerFloatingReaction = useCallback((payload: ReactionEventPayload) => {
    const xOffset = 22 + ((++eventCounterRef.current * 19) % 56);
    const bubble: FloatingReaction = { ...payload, xOffset };
    soundEngine.playReactionPop();
    setFloatingReactions((prev) => [...prev, bubble]);
    window.setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== payload.id));
    }, 2150);
  }, []);

  const spawnCallout = useCallback(
    (pitIndex: number, text: string, tone: PitCallout['tone']) => {
      const id = ++eventCounterRef.current;
      setCallouts((prev) => [...prev, { id, pitIndex, text, tone }]);
      window.setTimeout(() => {
        setCallouts((prev) => prev.filter((c) => c.id !== id));
      }, 1100);
    },
    []
  );

  const spawnFlyingBurst = useCallback(
    (
      fromPitIndex: number,
      toPlayer: PlayerIndex,
      count: number,
      kind: 'pasu' | 'capture'
    ) => {
      const id = ++eventCounterRef.current;
      const durationMs = speedRef.current === 2 ? 320 : 540;
      setFlyingBursts((prev) => [
        ...prev,
        { id, fromPitIndex, toPlayer, count, kind, durationMs },
      ]);
      window.setTimeout(() => {
        setReceivingStore(toPlayer);
        window.setTimeout(() => {
          setReceivingStore((curr) => (curr === toPlayer ? null : curr));
        }, 380);
      }, Math.max(120, durationMs - 120));

      window.setTimeout(() => {
        setFlyingBursts((prev) => prev.filter((b) => b.id !== id));
      }, durationMs + 320);
    },
    []
  );

  const buildIdleBanner = useCallback(
    (snap: RoomStateSnapshot, seat: PlayerIndex, modeKind: ActiveMatchMode): BannerStatus => {
      if (snap.phase === 'WAITING_FOR_OPPONENT') {
        return {
          text: `Waiting for Player 2 to join Room ${snap.roomCode}. Share the code or invite link above.`,
          tone: 'default',
        };
      }
      if (snap.phase === 'GAME_OVER' && snap.roundSummary) {
        const winnerIdx = snap.roundSummary.refillPreview.winner ?? 0;
        return {
          text: `${snap.players[winnerIdx].name} wins the match!`,
          tone: 'gold',
        };
      }
      if (snap.phase === 'ROUND_SUMMARY') {
        return {
          text: `Round ${snap.roundNumber} complete! Review the refill summary to begin Round ${
            snap.roundNumber + 1
          }.`,
          tone: 'gold',
        };
      }

      const turnPlayer = snap.players[snap.activePlayer];
      const dir = getDirectionLabel(snap.activePlayer);

      if (modeKind === 'offline') {
        return {
          text: `${turnPlayer.name}'s turn — pick any glowing pit on ${
            snap.activePlayer === 0 ? 'the bottom' : 'the top'
          } row to sow ${dir}.`,
          tone: 'default',
        };
      }

      if (snap.activePlayer === seat) {
        return {
          text: `Your turn (${turnPlayer.name}) — pick any glowing pit to sow ${dir}.`,
          tone: 'default',
        };
      }
      return {
        text: `Waiting for ${turnPlayer.name}'s move (${dir})...`,
        tone: 'muted',
      };
    },
    []
  );

  const applyAuthoritativeSnapshot = useCallback(
    (
      snap: RoomStateSnapshot,
      seatOverride?: PlayerIndex,
      notice?: string,
      modeOverride?: ActiveMatchMode
    ) => {
      const seat = seatOverride ?? localSeatRef.current;
      const modeKind = modeOverride ?? activeModeRef.current;
      animTokenRef.current += 1;
      isAnimatingRef.current = false;
      pendingMoveSubmittedRef.current = false;
      lastMoveSeqRef.current = Math.max(lastMoveSeqRef.current, snap.moveSeq);

      setRoomCode(snap.roomCode);
      setRoundNumber(snap.roundNumber);
      setPits([...snap.pits]);
      setDeadPits([...snap.deadPits]);
      setStores([...snap.stores]);
      setRoundCaptured([...snap.roundCaptured]);
      setActivePlayer(snap.activePlayer);
      setPhase(snap.phase);
      setPlayers([{ ...snap.players[0] }, { ...snap.players[1] }]);
      setStats(snap.stats);
      setRoundSummary(snap.roundSummary);
      setHandCount(0);
      setHandPitIndex(null);
      setHighlight(null);

      if (modeKind === 'online' && Array.isArray(snap.chatHistory)) {
        setChatMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const merged = [...prev];
          for (const item of snap.chatHistory) {
            if (!seen.has(item.id)) {
              merged.push(item);
              seen.add(item.id);
            }
          }
          merged.sort((a, b) => a.timestamp - b.timestamp);
          return merged.slice(-80);
        });
      }

      if (notice) {
        setBanner({ text: notice, tone: 'default' });
      } else {
        setBanner(buildIdleBanner(snap, seat, modeKind));
      }
    },
    [buildIdleBanner]
  );

  /**
   * Plays back a move step-by-step (identical for Offline Pass & Play and Online Multiplayer)
   * with Player 1 = Clockwise / Player 2 = Anti-clockwise, Pasu at 4, Next-Pit Relay Sowing (S),
   * and Capture / Thadavuthal / Thudaippu at pit (N).
   */
  const animateMoveBroadcast = useCallback(
    async (payload: MoveBroadcastPayload) => {
      if (payload.moveSeq <= lastMoveSeqRef.current) {
        return;
      }
      lastMoveSeqRef.current = payload.moveSeq;
      pendingMoveSubmittedRef.current = false;

      const myToken = ++animTokenRef.current;
      isAnimatingRef.current = true;

      const {
        actor,
        startIndex,
        beforePits,
        beforeDeadPits,
        beforeStores,
        beforeRoundCaptured,
        snapshot,
      } = payload;

      const playerNames: [string, string] = [
        snapshot.players[0].name,
        snapshot.players[1].name,
      ];
      const actorName = playerNames[actor];
      const dirLabel = getDirectionLabel(actor);

      const localPits = [...beforePits];
      const localStores: [number, number] = [...beforeStores];
      const localRoundCap: [number, number] = [...beforeRoundCaptured];

      setPlayers([{ ...snapshot.players[0] }, { ...snapshot.players[1] }]);
      setPhase('SOWING');
      setRoundSummary(null);

      // 1. Pick up all shells from chosen pit into floating Hand
      let hand = localPits[startIndex];
      localPits[startIndex] = 0;
      let currentIndex = startIndex;

      setPits([...localPits]);
      setStores([...localStores]);
      setRoundCaptured([...localRoundCap]);
      setHandCount(hand);
      setHandPitIndex(currentIndex);
      setHighlight({ index: currentIndex, kind: 'scoop' });
      setBanner({
        text: `${actorName} scoops ${hand} ${
          hand === 1 ? 'shell' : 'shells'
        } (${dirLabel}).`,
        tone: 'default',
      });
      soundEngine.playScoop();

      await sleep(stepMs(380));
      if (animTokenRef.current !== myToken) return;

      let stepCounter = 0;
      const MAX_ANIM_STEPS = 800;

      // 2. Step-by-step Relay Sowing Loop in actor's direction
      while (hand > 0 && stepCounter < MAX_ANIM_STEPS) {
        stepCounter++;
        currentIndex = nextActivePit(currentIndex, beforeDeadPits, actor);
        localPits[currentIndex] += 1;
        hand -= 1;

        setPits([...localPits]);
        setHandCount(hand);
        setHandPitIndex(currentIndex);
        setHighlight({ index: currentIndex, kind: 'sow' });
        soundEngine.playShellDrop(stepCounter);

        await sleep(stepMs(350));
        if (animTokenRef.current !== myToken) return;

        // 3. Pasu (Cow) Rule: check after EVERY single shell drop
        if (localPits[currentIndex] === 4) {
          const rowOwner = getRowOwner(currentIndex);
          const ownerName = playerNames[rowOwner];

          setHighlight({ index: currentIndex, kind: 'pasu' });
          spawnCallout(currentIndex, 'Pasu! +4', 'gold');
          setBanner({
            text: `Pasu! +4 shells immediately awarded to ${ownerName}.`,
            tone: 'gold',
          });
          appendSystemChatCallout(`${ownerName} triggered Pasu! +4`);
          soundEngine.playPasu();

          await sleep(stepMs(420));
          if (animTokenRef.current !== myToken) return;

          localPits[currentIndex] = 0;
          localStores[rowOwner] += 4;
          localRoundCap[rowOwner] += 4;

          spawnFlyingBurst(currentIndex, rowOwner, 4, 'pasu');
          setPits([...localPits]);
          setStores([...localStores]);
          setRoundCaptured([...localRoundCap]);

          await sleep(stepMs(460));
          if (animTokenRef.current !== myToken) return;
        }

        // 4. Last shell in hand dropped into active pit L (currentIndex)
        if (hand === 0) {
          const nextPitS = nextActivePit(currentIndex, beforeDeadPits, actor);

          if (localPits[nextPitS] > 0) {
            hand = localPits[nextPitS];
            localPits[nextPitS] = 0;
            currentIndex = nextPitS;

            setPits([...localPits]);
            setHandCount(hand);
            setHandPitIndex(nextPitS);
            setHighlight({ index: nextPitS, kind: 'scoop' });
            spawnCallout(nextPitS, `Relay · ${hand}`, 'amber');
            setBanner({
              text: `${actorName} scoops ${hand} ${
                hand === 1 ? 'shell' : 'shells'
              } from the next pit to continue sowing (${dirLabel}).`,
              tone: 'default',
            });
            soundEngine.playScoop();

            await sleep(stepMs(400));
            if (animTokenRef.current !== myToken) return;
          } else {
            // Pit S is empty -> stop relay sowing and inspect capture pit N = nextActivePit(S)
            setHighlight({ index: nextPitS, kind: 'landing' });
            setHandPitIndex(null);
            await sleep(stepMs(280));
            if (animTokenRef.current !== myToken) return;

            const capturePitN = nextActivePit(nextPitS, beforeDeadPits, actor);
            if (localPits[capturePitN] > 0) {
              const capturedAmount = localPits[capturePitN];
              setHighlight({ index: capturePitN, kind: 'capture' });
              spawnCallout(capturePitN, `Captured +${capturedAmount}`, 'gold');
              setBanner({
                text: `Captured +${capturedAmount} · ${actorName} sweeps ${capturedAmount} ${
                  capturedAmount === 1 ? 'shell' : 'shells'
                } into Store!`,
                tone: 'capture',
              });
              appendSystemChatCallout(`${actorName} captured +${capturedAmount}`);
              soundEngine.playCapture();

              await sleep(stepMs(360));
              if (animTokenRef.current !== myToken) return;

              localPits[capturePitN] = 0;
              localStores[actor] += capturedAmount;
              localRoundCap[actor] += capturedAmount;

              spawnFlyingBurst(capturePitN, actor, capturedAmount, 'capture');
              setPits([...localPits]);
              setStores([...localStores]);
              setRoundCaptured([...localRoundCap]);

              await sleep(stepMs(480));
              if (animTokenRef.current !== myToken) return;
            } else {
              // Two consecutive empty pits S and N -> Thadavuthal / Thudaippu (No Capture)
              setHighlight({ index: capturePitN, kind: 'thadavuthal' });
              spawnCallout(capturePitN, 'Thadavuthal / Thudaippu', 'neutral');
              setBanner({
                text: `Thadavuthal / Thudaippu (No Capture) · ${actorName}'s turn ends.`,
                tone: 'muted',
              });
              appendSystemChatCallout(
                `${actorName}: Thadavuthal / Thudaippu (No Capture)`
              );
              soundEngine.playThadavuthal();

              await sleep(stepMs(720));
              if (animTokenRef.current !== myToken) return;
            }
            break;
          }
        }
      }

      if (animTokenRef.current !== myToken) return;

      // 5. Reconcile strictly onto post-move authoritative snapshot
      isAnimatingRef.current = false;
      setHandCount(0);
      setHandPitIndex(null);
      setHighlight(null);

      setPits([...snapshot.pits]);
      setDeadPits([...snapshot.deadPits]);
      setStores([...snapshot.stores]);
      setRoundCaptured([...snapshot.roundCaptured]);
      setActivePlayer(snapshot.activePlayer);
      setPhase(snapshot.phase);
      setStats(snapshot.stats);
      setRoundSummary(snapshot.roundSummary);

      if (snapshot.phase === 'ROUND_SUMMARY' || snapshot.phase === 'GAME_OVER') {
        soundEngine.playRoundEnd(snapshot.phase === 'GAME_OVER');
      }

      const latestSnapForBanner: RoomStateSnapshot = {
        ...snapshot,
        players: [
          { ...playersRef.current[0] },
          { ...playersRef.current[1] },
        ],
      };
      setBanner(
        buildIdleBanner(latestSnapForBanner, localSeatRef.current, activeModeRef.current)
      );
    },
    [
      appendSystemChatCallout,
      buildIdleBanner,
      spawnCallout,
      spawnFlyingBurst,
      stepMs,
    ]
  );

  // Initialize WebRTC voice controller & online multiplayer client once
  useEffect(() => {
    const voice = new VoiceChatController({
      onSendSignal: (payload) => {
        clientRef.current?.sendVoiceSignal(payload);
      },
      onStateChange: (nextVoice) => {
        setVoiceState(nextVoice);
        if (nextVoice.errorMessage) {
          setVoiceNoticeDismissed(false);
        }
      },
    });
    voiceRef.current = voice;

    const client = new PallankuzhiMultiplayerClient({
      onConnectionChange: (state, activeTransport) => {
        setConnectionState(state);
        setTransport(activeTransport);
      },
      onJoined: (seat, snapshot) => {
        setLobbyBusy(false);
        setLobbyError(null);
        setLocalSeat(seat);
        localSeatRef.current = seat;
        setActiveMode('online');
        activeModeRef.current = 'online';
        lastMoveSeqRef.current = snapshot.moveSeq;
        setChatMessages(snapshot.chatHistory ?? []);
        setUnreadCount(0);
        setVoiceNoticeDismissed(false);
        syncRoomCodeInUrl(snapshot.roomCode);
        applyAuthoritativeSnapshot(snapshot, seat, undefined, 'online');
        voice.initSession(seat);
      },
      onState: (snapshot, notice) => {
        if (activeModeRef.current !== 'online') return;
        if (isAnimatingRef.current && snapshot.moveSeq === lastMoveSeqRef.current) {
          setPlayers([{ ...snapshot.players[0] }, { ...snapshot.players[1] }]);
          if (notice) {
            setBanner({ text: notice, tone: 'default' });
          }
          return;
        }
        applyAuthoritativeSnapshot(snapshot, undefined, notice, 'online');
      },
      onMove: (payload) => {
        if (activeModeRef.current !== 'online') return;
        animateMoveBroadcast(payload);
      },
      onChatMessage: (message) => {
        if (activeModeRef.current !== 'online') return;
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === message.id)) return prev;
          return [...prev, message].slice(-80);
        });
        if (message.kind === 'player' && message.seat !== undefined) {
          triggerChatPopup(message);
        }
        if (
          !chatOpenRef.current &&
          message.kind === 'player' &&
          message.seat !== localSeatRef.current
        ) {
          setUnreadCount((c) => Math.min(c + 1, 99));
        }
      },
      onReaction: (payload) => {
        if (activeModeRef.current !== 'online') return;
        triggerFloatingReaction(payload);
      },
      onVoiceSignal: (fromSeat, payload) => {
        if (activeModeRef.current !== 'online') return;
        voice.handleSignal(fromSeat, payload);
      },
      onError: (message) => {
        setLobbyBusy(false);
        pendingMoveSubmittedRef.current = false;
        setLobbyError(message);
        setBanner({ text: message, tone: 'muted' });
      },
    });

    clientRef.current = client;
    return () => {
      clearAllChatPopups();
      voice.close();
      voiceRef.current = null;
      client.destroy();
      clientRef.current = null;
    };
  }, [
    animateMoveBroadcast,
    applyAuthoritativeSnapshot,
    clearAllChatPopups,
    triggerChatPopup,
    triggerFloatingReaction,
  ]);

  // --- Mode Starters & Home Navigation ---

  const handleStartOffline = useCallback(
    (p1Raw: string, p2Raw: string) => {
      voiceRef.current?.close();
      clientRef.current?.leaveRoom();
      syncRoomCodeInUrl(null);
      setInitialUrlCode('');
      setLobbyBusy(false);
      setLobbyError(null);
      setEditingHeaderName(false);
      setChatOpen(false);
      setChatMessages([]);
      clearAllChatPopups();
      setUnreadCount(0);
      setFloatingReactions([]);

      const p1Name = sanitizePlayerName(p1Raw, 'Player 1');
      const p2Name = sanitizePlayerName(p2Raw, 'Player 2');

      const freshSnap: RoomStateSnapshot = {
        roomCode: '',
        moveSeq: 0,
        roundNumber: 1,
        pits: createInitialPits(),
        deadPits: createInitialDeadPits(),
        stores: [0, 0],
        roundCaptured: [0, 0],
        activePlayer: 0,
        phase: 'IDLE',
        players: [
          { name: p1Name, joined: true, connected: true },
          { name: p2Name, joined: true, connected: true },
        ],
        stats: createInitialStats(),
        roundSummary: null,
        chatHistory: [],
      };

      lastMoveSeqRef.current = 0;
      setActiveMode('offline');
      activeModeRef.current = 'offline';
      setLocalSeat(0);
      localSeatRef.current = 0;
      applyAuthoritativeSnapshot(freshSnap, 0, undefined, 'offline');
      soundEngine.playScoop();
    },
    [applyAuthoritativeSnapshot, clearAllChatPopups]
  );

  const handleCreateRoom = useCallback((name: string) => {
    setLobbyBusy(true);
    setLobbyError(null);
    lastMoveSeqRef.current = -1;
    clientRef.current?.createRoom(name);
  }, []);

  const handleJoinRoom = useCallback((code: string, name: string) => {
    setLobbyBusy(true);
    setLobbyError(null);
    lastMoveSeqRef.current = -1;
    clientRef.current?.joinRoom(code, name);
  }, []);

  const handleReturnHome = useCallback(() => {
    animTokenRef.current += 1;
    isAnimatingRef.current = false;
    pendingMoveSubmittedRef.current = false;
    lastMoveSeqRef.current = -1;
    voiceRef.current?.close();
    if (activeModeRef.current === 'online') {
      clientRef.current?.leaveRoom();
    }
    syncRoomCodeInUrl(null);
    setInitialUrlCode('');
    setActiveMode('home');
    activeModeRef.current = 'home';
    setRoomCode('');
    setLobbyBusy(false);
    setLobbyError(null);
    setEditingHeaderName(false);
    setChatOpen(false);
    setChatMessages([]);
    clearAllChatPopups();
    setUnreadCount(0);
    setFloatingReactions([]);
    setRoundSummary(null);
    setHandCount(0);
    setHandPitIndex(null);
    setHighlight(null);
    setFlyingBursts([]);
    setCallouts([]);
  }, [clearAllChatPopups]);

  // --- Gameplay Actions (Both Offline & Online) ---

  const handlePitClick = useCallback(
    (pitIndex: number) => {
      if (phase !== 'IDLE') return;
      if (pendingMoveSubmittedRef.current || isAnimatingRef.current) return;

      if (activeModeRef.current === 'offline') {
        if (getRowOwner(pitIndex) !== activePlayer) return;
        if (deadPitsRef.current[pitIndex] || pitsRef.current[pitIndex] <= 0) return;

        const beforePits = [...pitsRef.current];
        const beforeDeadPits = [...deadPitsRef.current];
        const beforeStores: [number, number] = [...storesRef.current];
        const beforeRoundCaptured: [number, number] = [...roundCapturedRef.current];

        const resolution = resolveTurnAuthoritative({
          pits: beforePits,
          deadPits: beforeDeadPits,
          stores: beforeStores,
          roundCaptured: beforeRoundCaptured,
          stats: statsRef.current,
          roundNumber: roundNumberRef.current,
          activePlayer,
          startIndex: pitIndex,
        });

        const nextSeq = lastMoveSeqRef.current + 1;
        const postSnapshot: RoomStateSnapshot = {
          roomCode: '',
          moveSeq: nextSeq,
          roundNumber: roundNumberRef.current,
          pits: resolution.pits,
          deadPits: beforeDeadPits,
          stores: resolution.stores,
          roundCaptured: resolution.roundCaptured,
          activePlayer: resolution.roundEnded ? activePlayer : resolution.nextPlayer,
          phase:
            resolution.roundEnded && resolution.roundSummary
              ? resolution.roundSummary.refillPreview.canContinue
                ? 'ROUND_SUMMARY'
                : 'GAME_OVER'
              : 'IDLE',
          players: [
            { ...playersRef.current[0] },
            { ...playersRef.current[1] },
          ],
          stats: resolution.stats,
          roundSummary: resolution.roundSummary,
          chatHistory: [],
        };

        animateMoveBroadcast({
          moveSeq: nextSeq,
          actor: activePlayer,
          startIndex: pitIndex,
          beforePits,
          beforeDeadPits,
          beforeStores,
          beforeRoundCaptured,
          snapshot: postSnapshot,
        });
        return;
      }

      if (activePlayer !== localSeat) return;
      pendingMoveSubmittedRef.current = true;
      clientRef.current?.submitMove(pitIndex);
    },
    [activePlayer, animateMoveBroadcast, localSeat, phase]
  );

  const handleRenamePlayer = useCallback(
    (seat: PlayerIndex, nextName: string) => {
      const cleaned = sanitizePlayerName(nextName, seat === 0 ? 'Player 1' : 'Player 2');
      if (activeModeRef.current === 'offline') {
        const updated: [RoomPlayerInfo, RoomPlayerInfo] = [
          { ...playersRef.current[0] },
          { ...playersRef.current[1] },
        ];
        updated[seat].name = cleaned;
        playersRef.current = updated;
        setPlayers(updated);

        if (phase === 'IDLE' && !isAnimatingRef.current) {
          const turnPlayer = updated[activePlayer];
          setBanner({
            text: `${turnPlayer.name}'s turn — pick any glowing pit on ${
              activePlayer === 0 ? 'the bottom' : 'the top'
            } row to sow ${getDirectionLabel(activePlayer)}.`,
            tone: 'default',
          });
        }
        return;
      }
      clientRef.current?.renamePlayer(cleaned);
    },
    [activePlayer, phase]
  );

  const handleStartNextRound = useCallback(() => {
    soundEngine.playScoop();
    if (activeModeRef.current === 'offline') {
      if (!roundSummary || !roundSummary.refillPreview.canContinue) return;
      const nextBoard = buildNextRoundBoard(roundSummary.storesAfterSweep);
      const nextRound = roundSummary.roundNumber + 1;
      const nextStarter: PlayerIndex = nextRound % 2 === 1 ? 0 : 1;
      const nextSeq = lastMoveSeqRef.current + 1;

      const snap: RoomStateSnapshot = {
        roomCode: '',
        moveSeq: nextSeq,
        roundNumber: nextRound,
        pits: nextBoard.pits,
        deadPits: nextBoard.deadPits,
        stores: nextBoard.stores,
        roundCaptured: [0, 0],
        activePlayer: nextStarter,
        phase: 'IDLE',
        players: [{ ...playersRef.current[0] }, { ...playersRef.current[1] }],
        stats: statsRef.current,
        roundSummary: null,
        chatHistory: [],
      };
      applyAuthoritativeSnapshot(
        snap,
        0,
        `Round ${nextRound} begins · ${playersRef.current[nextStarter].name} moves first (${getDirectionLabel(
          nextStarter
        )}).`,
        'offline'
      );
      return;
    }
    clientRef.current?.requestNextRound();
  }, [applyAuthoritativeSnapshot, roundSummary]);

  const handleResetMatch = useCallback(() => {
    if (activeModeRef.current === 'offline') {
      const nextSeq = lastMoveSeqRef.current + 1;
      const snap: RoomStateSnapshot = {
        roomCode: '',
        moveSeq: nextSeq,
        roundNumber: 1,
        pits: createInitialPits(),
        deadPits: createInitialDeadPits(),
        stores: [0, 0],
        roundCaptured: [0, 0],
        activePlayer: 0,
        phase: 'IDLE',
        players: [{ ...playersRef.current[0] }, { ...playersRef.current[1] }],
        stats: createInitialStats(),
        roundSummary: null,
        chatHistory: [],
      };
      applyAuthoritativeSnapshot(
        snap,
        0,
        `Fresh match started · ${playersRef.current[0].name} moves first (Clockwise).`,
        'offline'
      );
      return;
    }
    clientRef.current?.requestResetMatch();
  }, [applyAuthoritativeSnapshot]);

  // --- Social Actions ---

  const handleSendChat = useCallback((text: string) => {
    if (activeModeRef.current !== 'online') return;
    clientRef.current?.sendChat(text);
  }, []);

  const handleSendReaction = useCallback(
    (emoji: ReactionEmoji) => {
      const now = Date.now();
      if (now - lastReactionAtRef.current < 320) return;
      lastReactionAtRef.current = now;

      if (activeModeRef.current === 'online') {
        clientRef.current?.sendReaction(emoji);
        return;
      }

      // Fun local emoji reaction in Offline Pass & Play mode
      if (activeModeRef.current === 'offline') {
        const seat = activePlayer;
        triggerFloatingReaction({
          id: `local-rx-${now}-${++eventCounterRef.current}`,
          seat,
          senderName: playersRef.current[seat].name,
          emoji,
        });
      }
    },
    [activePlayer, triggerFloatingReaction]
  );

  const handleToggleMic = useCallback(() => {
    voiceRef.current?.toggleMic();
  }, []);

  const handleToggleSpeaker = useCallback(() => {
    voiceRef.current?.toggleSpeakerMuted();
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleCopy = async (kind: 'code' | 'link') => {
    if (!roomCode) return;
    const text =
      kind === 'code'
        ? roomCode
        : `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKind(kind);
      window.setTimeout(() => {
        setCopiedKind((curr) => (curr === kind ? null : curr));
      }, 1800);
    } catch {
      setBanner({
        text: `Share Room Code: ${roomCode}`,
        tone: 'default',
      });
    }
  };

  const openHeaderRename = () => {
    setHeaderP1Draft(players[0].name);
    setHeaderP2Draft(players[1].name);
    setEditingHeaderName(true);
  };

  const submitHeaderRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeMode === 'offline') {
      handleRenamePlayer(0, headerP1Draft);
      handleRenamePlayer(1, headerP2Draft);
    } else {
      handleRenamePlayer(localSeat, localSeat === 0 ? headerP1Draft : headerP2Draft);
    }
    setEditingHeaderName(false);
  };

  const isOffline = activeMode === 'offline';
  const isOnline = activeMode === 'online';
  const isPlaying = activeMode !== 'home';
  const totalBoardShells = getTotalBoardShells(pits);
  const p1DeadCount = deadPits.slice(0, PITS_PER_PLAYER).filter(Boolean).length;
  const p2DeadCount = deadPits.slice(PITS_PER_PLAYER).filter(Boolean).length;
  const activeTurnName = players[activePlayer].name;
  const activeTurnDir = getDirectionLabel(activePlayer);

  // Map local/remote speaking flags onto Seat 0 (Player 1) and Seat 1 (Player 2)
  const speakingSeats: [boolean, boolean] = isOnline
    ? localSeat === 0
      ? [voiceState.localSpeaking, voiceState.remoteSpeaking]
      : [voiceState.remoteSpeaking, voiceState.localSpeaking]
    : [false, false];

  const connectionLabel =
    connectionState === 'connected'
      ? 'Online'
      : connectionState === 'reconnecting'
        ? 'Reconnecting...'
        : connectionState === 'fallback_local'
          ? '2-Tab Local Sync'
          : connectionState === 'connecting'
            ? 'Connecting...'
            : 'Offline';

  const bannerToneClass =
    banner.tone === 'gold'
      ? 'text-[#F6D365]'
      : banner.tone === 'capture'
        ? 'text-[#FBBF24]'
        : banner.tone === 'muted'
          ? 'text-[#B99E7E]'
          : 'text-[#E7D7BE]';

  return (
    <div className="relative h-dvh w-full overflow-hidden flex flex-col bg-[#160D08] text-[#F5ECD9]">
      {/* Subtle Heritage Veranda Woven Tabletop Backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <img
          src="/src/assets/images/veranda_table_surface_1795322264506.jpg"
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-35"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(45,23,12,0.52)_0%,rgba(19,10,6,0.88)_68%,rgba(12,6,3,0.96)_100%)]"
        />
      </div>

      {/* Compact Single-Row Top Bar */}
      <header className="relative z-20 shrink-0 w-full border-b border-[#D4AF37]/18 bg-[#180E09]/84 backdrop-blur-sm">
        <div className="max-w-[1200px] mx-auto px-2.5 sm:px-6 h-14 flex items-center justify-between gap-1.5 sm:gap-4">
          {/* Brand Wordmark */}
          <h1 className="font-display text-base sm:text-xl font-semibold tracking-tight text-[#FFF6E5] whitespace-nowrap shrink-0">
            Pallankuzhi
          </h1>

          {/* Single-Line Utility & Online Social Controls */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Online-Only: Live Voice Chat Control Pill & Chat Drawer Toggle */}
            {isOnline && (
              <>
                <VoiceControlBar
                  voice={voiceState}
                  onToggleMic={handleToggleMic}
                  onToggleSpeaker={handleToggleSpeaker}
                />

                <button
                  type="button"
                  onClick={() => setChatOpen((prev) => !prev)}
                  aria-label={chatOpen ? 'Close match chat' : 'Open match chat'}
                  aria-expanded={chatOpen}
                  className={`relative inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] ${
                    chatOpen
                      ? 'bg-[#3D2212] border-[#D4AF37]/75 text-[#F6D365]'
                      : 'bg-[#24130B]/90 border-[#7A5134]/60 text-[#E5D3B6] hover:bg-[#331B0F] hover:text-[#FFF8E8]'
                  }`}
                >
                  <MessageSquare className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span className="hidden sm:inline">Chat</span>
                  {unreadCount > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#D4AF37] text-[#1A0D06] text-[10px] font-bold font-mono-num leading-none">
                      {unreadCount}
                    </span>
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              aria-label="How to Play"
              title="How to Play"
              className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium text-[#E5D3B6] hover:text-[#FFF8E8] hover:bg-[#311B10] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
            >
              <BookOpen className="w-4 h-4 text-[#D4AF37]" />
              <span className="hidden lg:inline">How to Play</span>
            </button>

            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
              title={muted ? 'Unmute game sound effects' : 'Mute game sound effects'}
              className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-lg text-[#E5D3B6] hover:text-[#FFF8E8] hover:bg-[#311B10] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
            >
              {muted ? (
                <VolumeX className="w-4 h-4 text-[#A98B6B]" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#D4AF37]" />
              )}
            </button>

            {isPlaying && (
              <>
                <button
                  type="button"
                  onClick={handleResetMatch}
                  aria-label="Restart Match"
                  title="Restart Match"
                  className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border border-[#7A5134]/60 text-[#E5D3B6] hover:bg-[#311B10] text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span className="hidden xl:inline">New Match</span>
                </button>
                <button
                  type="button"
                  onClick={handleReturnHome}
                  aria-label="Change Mode / Home"
                  title="Change Mode / Home"
                  className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C14D] text-[#1A0D06] text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFF0B8]"
                >
                  <Home className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Change Mode / Home</span>
                  <span className="hidden sm:inline md:hidden">Home</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Centered Arena: Start Screen or Active Board (scroll-safe on compact/mobile screens) */}
      <main className="relative z-10 flex-1 flex flex-col items-center px-3 sm:px-6 py-2 sm:py-3 overflow-y-auto overflow-x-hidden">
        {!isPlaying ? (
          <div className="w-full my-auto py-2">
            <OnlineLobby
              initialRoomCode={initialUrlCode}
              initialP1Name={players[0].name === 'Player 1' ? '' : players[0].name}
              initialP2Name={players[1].name === 'Player 2' ? '' : players[1].name}
              isBusy={lobbyBusy}
              errorMessage={lobbyError}
              onClearError={() => setLobbyError(null)}
              onStartOffline={handleStartOffline}
              onCreateRoom={handleCreateRoom}
              onJoinRoom={handleJoinRoom}
            />
          </div>
        ) : (
          <div className="w-full max-w-[1140px] my-auto flex flex-col gap-2 sm:gap-3">
            {/* Workspace Control Strip (Offline Info or Online Room Code + Name Edit + Speed) */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                {isOffline ? (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#24130B]/92 border border-[#7A5134]/55 text-xs text-[#E8D7BC]">
                    <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span className="font-medium text-[#F6D365] whitespace-nowrap">
                      Offline Pass &amp; Play
                    </span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#24130B]/92 border border-[#7A5134]/55 text-xs">
                    <span className="text-[#BCA181]">Room</span>
                    <span className="font-mono-num font-bold tracking-wider text-[#F6D365]">
                      {roomCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('code')}
                      className="inline-flex items-center gap-1 ml-1 px-1.5 py-0.5 rounded bg-[#361E11] hover:bg-[#492817] text-[#E8D7BC] transition-colors cursor-pointer whitespace-nowrap"
                      title="Copy Room Code"
                    >
                      {copiedKind === 'code' ? (
                        <Check className="w-3 h-3 text-[#F6D365]" />
                      ) : (
                        <Copy className="w-3 h-3 text-[#D4AF37]" />
                      )}
                      <span>{copiedKind === 'code' ? 'Copied' : 'Code'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy('link')}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#361E11] hover:bg-[#492817] text-[#E8D7BC] transition-colors cursor-pointer whitespace-nowrap"
                      title="Copy Invite Link"
                    >
                      {copiedKind === 'link' ? (
                        <Check className="w-3 h-3 text-[#F6D365]" />
                      ) : (
                        <Link2 className="w-3 h-3 text-[#D4AF37]" />
                      )}
                      <span>{copiedKind === 'link' ? 'Copied' : 'Link'}</span>
                    </button>
                  </div>
                )}

                {/* Inline Display Name(s) Editor */}
                {editingHeaderName ? (
                  <form
                    onSubmit={submitHeaderRename}
                    className="inline-flex items-center gap-1.5 flex-wrap"
                  >
                    {isOffline ? (
                      <>
                        <input
                          type="text"
                          maxLength={24}
                          value={headerP1Draft}
                          onChange={(e) => setHeaderP1Draft(e.target.value)}
                          placeholder="Player 1"
                          aria-label="Edit Player 1 name"
                          className="w-28 sm:w-32 px-2 py-1 rounded-lg bg-[#1C0E08] border border-[#D4AF37]/70 text-xs text-[#FFF7E6] focus:outline-none"
                          autoFocus
                        />
                        <input
                          type="text"
                          maxLength={24}
                          value={headerP2Draft}
                          onChange={(e) => setHeaderP2Draft(e.target.value)}
                          placeholder="Player 2"
                          aria-label="Edit Player 2 name"
                          className="w-28 sm:w-32 px-2 py-1 rounded-lg bg-[#1C0E08] border border-[#D4AF37]/70 text-xs text-[#FFF7E6] focus:outline-none"
                        />
                      </>
                    ) : (
                      <input
                        type="text"
                        maxLength={24}
                        value={localSeat === 0 ? headerP1Draft : headerP2Draft}
                        onChange={(e) =>
                          localSeat === 0
                            ? setHeaderP1Draft(e.target.value)
                            : setHeaderP2Draft(e.target.value)
                        }
                        aria-label="Update your online display name"
                        className="w-32 sm:w-40 px-2.5 py-1 rounded-lg bg-[#1C0E08] border border-[#D4AF37]/70 text-xs text-[#FFF7E6] focus:outline-none"
                        autoFocus
                      />
                    )}
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#D4AF37] text-[#1A0D06] text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Check className="w-3 h-3" />
                      <span>Save</span>
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={openHeaderRename}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#24130B]/85 hover:bg-[#351D10] border border-[#6E472D]/50 text-xs text-[#E5D3B6] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Pencil className="w-3 h-3 text-[#D4AF37]" />
                    <span className="max-w-[140px] truncate">
                      {isOffline ? 'Edit Names' : players[localSeat].name}
                    </span>
                  </button>
                )}

                {/* Animation Speed Toggle */}
                <div
                  role="group"
                  aria-label="Animation Speed"
                  className="inline-flex items-center p-0.5 rounded-lg bg-[#24130B]/90 border border-[#6E472D]/50"
                >
                  <button
                    type="button"
                    onClick={() => setSpeed(1)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      speed === 1
                        ? 'bg-[#462616] text-[#F6D365] border border-[#D4AF37]/40'
                        : 'text-[#B89D7D] hover:text-[#FFF7E6]'
                    }`}
                  >
                    <Gauge className="w-3 h-3" />
                    <span>1x</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpeed(2)}
                    className={`inline-flex items-center px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      speed === 2
                        ? 'bg-[#462616] text-[#F6D365] border border-[#D4AF37]/40'
                        : 'text-[#B89D7D] hover:text-[#FFF7E6]'
                    }`}
                  >
                    <span>2x</span>
                  </button>
                </div>
              </div>

              {/* Clean Unboxed Metadata: Round, Board Shells, Online Connection State */}
              <div className="flex items-center gap-2 text-xs sm:text-sm text-[#CBB393] font-mono-num">
                <span className="text-[#FFF6E5] font-semibold">Round {roundNumber}</span>
                <span aria-hidden="true" className="text-[#7D5B3E]">
                  ·
                </span>
                <span>{totalBoardShells} on board</span>
                {(p1DeadCount > 0 || p2DeadCount > 0) && (
                  <>
                    <span aria-hidden="true" className="text-[#7D5B3E]">
                      ·
                    </span>
                    <span className="text-[#D4AF37]">
                      {p1DeadCount + p2DeadCount} Kattam
                    </span>
                  </>
                )}
                {isOnline && (
                  <>
                    <span aria-hidden="true" className="text-[#7D5B3E]">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1 font-sans text-xs text-[#D5BC9B] whitespace-nowrap">
                      {connectionState === 'connected' ||
                      connectionState === 'fallback_local' ? (
                        <Wifi className="w-3.5 h-3.5 text-[#D4AF37]" />
                      ) : (
                        <WifiOff className="w-3.5 h-3.5 text-[#C95B48]" />
                      )}
                      <span>{connectionLabel}</span>
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Graceful Voice Permission / Device Feedback Banner (Online Mode Only) */}
            {isOnline && voiceState.errorMessage && !voiceNoticeDismissed && (
              <div
                role="status"
                className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#341812]/92 border border-[#C95B48]/55 text-xs text-[#FFD8CE]"
              >
                <span>{voiceState.errorMessage}</span>
                <button
                  type="button"
                  onClick={() => setVoiceNoticeDismissed(true)}
                  aria-label="Dismiss voice notice"
                  className="p-1 rounded hover:bg-[#4B231A] text-[#FFD8CE] cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Online Waiting for Player 2 Invite Banner */}
            {isOnline && phase === 'WAITING_FOR_OPPONENT' && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 rounded-xl bg-[#29160C]/95 border border-[#D4AF37]/45 text-xs sm:text-sm">
                <div className="text-[#F5ECD9]">
                  Waiting for <strong className="text-[#F6D365]">Player 2</strong> to join
                  Room <span className="font-mono-num font-bold">{roomCode}</span>
                  {transport === 'broadcast'
                    ? ' (open the invite link in a second browser tab)'
                    : ' — share the invite link or room code.'}
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('link')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C14D] text-[#1A0D06] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedKind === 'link' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Invite Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Copy Invite Link</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Carved Rosewood Pallankuzhi Board (Focal Anchor) */}
            <Board
              pits={pits}
              deadPits={deadPits}
              stores={stores}
              roundCaptured={roundCaptured}
              activePlayer={activePlayer}
              isOffline={isOffline}
              localSeat={localSeat}
              players={players}
              speaking={speakingSeats}
              floatingReactions={floatingReactions}
              chatPopups={chatPopups}
              phase={phase}
              handCount={handCount}
              handPitIndex={handPitIndex}
              highlight={highlight}
              flyingBursts={flyingBursts}
              callouts={callouts}
              receivingStore={receivingStore}
              onPitClick={handlePitClick}
            />

            {/* Bottom Action Readout, Online Quick-Chat Bar & Quick Emoji Reactions Strip */}
            <div className="flex flex-col gap-2 px-1 pt-0.5">
              <div
                aria-live="polite"
                className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5 min-w-0">
                  <p className={`font-medium transition-colors ${bannerToneClass} truncate`}>
                    {banner.text}
                  </p>
                  <span className="hidden md:inline text-[#6E4F35]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-xs text-[#A98E70] whitespace-nowrap shrink-0">
                    Turn:{' '}
                    <strong className="text-[#F6D365] font-semibold">
                      {activeTurnName}
                    </strong>{' '}
                    ({activeTurnDir})
                  </span>
                </div>

                {!isOnline && <QuickEmojiBar onSendReaction={handleSendReaction} />}
              </div>

              {/* Online-Only Bottom Edge Quick-Type Input Bar + Quick Emoji Reactions */}
              {isOnline && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                  <QuickChatBar
                    onSendMessage={handleSendChat}
                    onOpenHistory={() => setChatOpen((prev) => !prev)}
                    unreadCount={unreadCount}
                  />
                  <div className="flex justify-end">
                    <QuickEmojiBar onSendReaction={handleSendReaction} />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Non-Intrusive Online Live Text Chat Drawer (Online Mode Only) */}
      {isOnline && (
        <ChatDrawer
          open={chatOpen}
          messages={chatMessages}
          localSeat={localSeat}
          onClose={() => setChatOpen(false)}
          onSendMessage={handleSendChat}
        />
      )}

      {/* Collapsible How-to-Play Rules Drawer */}
      <RulesDrawer open={rulesOpen} onClose={() => setRulesOpen(false)} />

      {/* Synchronized Round Summary & Match Winner Modal */}
      {isPlaying && roundSummary && (phase === 'ROUND_SUMMARY' || phase === 'GAME_OVER') && (
        <RoundModal
          summary={roundSummary}
          playerNames={[players[0].name, players[1].name]}
          isOffline={isOffline}
          localSeat={localSeat}
          stats={stats}
          onRenamePlayer={handleRenamePlayer}
          onNextRound={handleStartNextRound}
          onNewGame={handleResetMatch}
        />
      )}
    </div>
  );
}
