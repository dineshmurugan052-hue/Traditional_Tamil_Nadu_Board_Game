import React from 'react';
import {
  ArrowLeft,
  CornerDownLeft,
  CornerUpLeft,
  Hand,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import { PitBowl } from './PitBowl';
import { StoreBowl } from './StoreBowl';
import { CowrieShell } from './CowrieShell';
import type {
  ActiveChatPopup,
  FloatingReaction,
  FlyingShellBurst,
  GamePhase,
  PitCallout,
  PitHighlight,
  PlayerIndex,
  RoomPlayerInfo,
} from '../game/types';
import { P1_ROW_INDICES, P2_ROW_VISUAL_INDICES } from '../game/engine';

interface BoardProps {
  pits: number[];
  deadPits: boolean[];
  stores: [number, number];
  roundCaptured: [number, number];
  activePlayer: PlayerIndex;
  isOffline: boolean;
  localSeat: PlayerIndex;
  players: [RoomPlayerInfo, RoomPlayerInfo];
  speaking?: [boolean, boolean];
  floatingReactions?: FloatingReaction[];
  chatPopups?: ActiveChatPopup[];
  phase: GamePhase;
  handCount: number;
  handPitIndex: number | null;
  highlight: PitHighlight | null;
  flyingBursts: FlyingShellBurst[];
  callouts: PitCallout[];
  receivingStore: PlayerIndex | null;
  onPitClick: (pitIndex: number) => void;
}

/**
 * Computes percentage coordinates (x%, y%) inside the 7-column pit grid area
 * for any pit index 0..13 so the floating Hand Counter and callouts align precisely.
 */
function getPitGridCoords(pitIndex: number): { x: number; y: number; row: 'top' | 'bottom' } {
  if (pitIndex >= 7) {
    // Top row: visual columns 0..6 map to indices 13, 12, 11, 10, 9, 8, 7
    const col = 13 - pitIndex;
    return {
      x: ((col + 0.5) / 7) * 100,
      y: 23,
      row: 'top',
    };
  }
  // Bottom row: visual columns 0..6 map to indices 0, 1, 2, 3, 4, 5, 6
  const col = pitIndex;
  return {
    x: ((col + 0.5) / 7) * 100,
    y: 77,
    row: 'bottom',
  };
}

export const Board: React.FC<BoardProps> = ({
  pits,
  deadPits,
  stores,
  roundCaptured,
  activePlayer,
  isOffline,
  localSeat,
  players,
  speaking = [false, false],
  floatingReactions = [],
  chatPopups = [],
  phase,
  handCount,
  handPitIndex,
  highlight,
  flyingBursts,
  callouts,
  receivingStore,
  onPitClick,
}) => {
  const canLocalInteract = isOffline
    ? phase === 'IDLE'
    : phase === 'IDLE' &&
      players[0].joined &&
      players[1].joined &&
      activePlayer === localSeat;

  const isPitPlayable = (pitIndex: number): boolean => {
    if (!canLocalInteract) return false;
    if (deadPits[pitIndex] || pits[pitIndex] <= 0) return false;
    const owner: PlayerIndex = pitIndex < 7 ? 0 : 1;
    return isOffline ? owner === activePlayer : owner === localSeat;
  };

  const p1 = players[0];
  const p2 = players[1];

  const handCoords =
    handPitIndex !== null && handCount > 0 ? getPitGridCoords(handPitIndex) : null;

  return (
    <div className="relative w-full max-w-[1140px] mx-auto select-none">
      {/* Compact Store Row for narrow portrait mobile (< 640px): Player 2 top */}
      <div className="sm:hidden mb-2.5">
        <StoreBowl
          player={1}
          label={p2.name}
          isOffline={isOffline}
          isLocalPlayer={localSeat === 1}
          isJoined={p2.joined}
          isConnected={p2.connected}
          isSpeaking={speaking[1]}
          totalShells={stores[1]}
          roundShells={roundCaptured[1]}
          isActiveTurn={
            activePlayer === 1 &&
            phase !== 'GAME_OVER' &&
            phase !== 'WAITING_FOR_OPPONENT'
          }
          isReceiving={receivingStore === 1}
          layout="compact"
        />
      </div>

      {/* Main Hand-Carved Rosewood Board Frame */}
      <div className="relative rounded-[24px] sm:rounded-[34px] p-3 sm:p-4 md:p-5 lg:p-6 rosewood-board overflow-visible">
        {/* Generated Rosewood Grain Texture Overlay (clipped to board radius without clipping overlays) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[24px] sm:rounded-[34px] overflow-hidden"
        >
          <img
            src="/src/assets/images/rosewood_grain_texture_1795322264463.jpg"
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-32 mix-blend-overlay"
          />
        </div>

        {/* Subtle Carved Brass Inlay Outer Border */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 sm:inset-2.5 rounded-[18px] sm:rounded-[26px] brass-inlay-frame"
        />

        {/* Corner Traditional Brass Studs */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-3.5 left-3.5 w-2 h-2 rounded-full bg-gradient-to-br from-[#F7DC79] to-[#8A6818] shadow-sm opacity-75"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-3.5 right-3.5 w-2 h-2 rounded-full bg-gradient-to-br from-[#F7DC79] to-[#8A6818] shadow-sm opacity-75"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-3.5 left-3.5 w-2 h-2 rounded-full bg-gradient-to-br from-[#F7DC79] to-[#8A6818] shadow-sm opacity-75"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-3.5 right-3.5 w-2 h-2 rounded-full bg-gradient-to-br from-[#F7DC79] to-[#8A6818] shadow-sm opacity-75"
        />

        {/* Inner Board Grid: [Left Store (P2)] — [14 Pits Arena] — [Right Store (P1)] */}
        <div className="relative z-10 flex items-stretch gap-3 md:gap-4 lg:gap-5">
          {/* Left End Carved Store Bowl — Player 2 */}
          <div className="hidden sm:flex">
            <StoreBowl
              player={1}
              label={p2.name}
              isOffline={isOffline}
              isLocalPlayer={localSeat === 1}
              isJoined={p2.joined}
              isConnected={p2.connected}
              isSpeaking={speaking[1]}
              totalShells={stores[1]}
              roundShells={roundCaptured[1]}
              isActiveTurn={
                activePlayer === 1 &&
                phase !== 'GAME_OVER' &&
                phase !== 'WAITING_FOR_OPPONENT'
              }
              isReceiving={receivingStore === 1}
              layout="vertical"
            />
          </div>

          {/* Center 2x7 Pits Section */}
          <div className="relative flex-1 flex flex-col justify-between py-2 sm:py-2.5 px-0.5 sm:px-1">
            {/* Top Row Header Label: Player 2 = Anti-clockwise */}
            <div className="flex items-center justify-between gap-2 px-1 mb-3 sm:mb-3.5 text-[11px] sm:text-xs text-[#D5BC9B]">
              <div
                className={`flex items-center gap-1.5 min-w-0 rounded-md px-1.5 py-0.5 transition-shadow ${
                  !isOffline && speaking[1] ? 'speaking-pulse-ring bg-[#3B2110]/85' : ''
                }`}
              >
                <CornerDownLeft className="w-3.5 h-3.5 text-[#D4AF37]/85 shrink-0" />
                <span className="font-semibold text-[#F5ECD9] truncate">
                  {p2.name}
                  {!isOffline && localSeat === 1 ? ' (You)' : ''}
                </span>
                {!isOffline && speaking[1] && (
                  <span
                    aria-label={`${p2.name} speaking`}
                    className="inline-flex items-end gap-[2px] h-3 ml-0.5 shrink-0"
                  >
                    <span className="w-[2px] h-full bg-[#F6D365] rounded-full animate-speak-bar-1 origin-bottom" />
                    <span className="w-[2px] h-full bg-[#F6D365] rounded-full animate-speak-bar-2 origin-bottom" />
                    <span className="w-[2px] h-full bg-[#F6D365] rounded-full animate-speak-bar-3 origin-bottom" />
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 text-[#CBB08E] whitespace-nowrap shrink-0">
                <ArrowLeft className="w-3.5 h-3.5 text-[#D4AF37]/80" />
                <RotateCcw className="w-3 h-3 text-[#D4AF37]" />
                <span>Anti-clockwise</span>
              </div>
            </div>

            {/* Top Row: Player 2 (indices 13..7 left-to-right) */}
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5 md:gap-3.5">
              {P2_ROW_VISUAL_INDICES.map((pitIndex) => (
                <PitBowl
                  key={pitIndex}
                  pitIndex={pitIndex}
                  count={pits[pitIndex]}
                  isDead={deadPits[pitIndex]}
                  isPlayable={isPitPlayable(pitIndex)}
                  highlight={highlight?.index === pitIndex ? highlight.kind : null}
                  ownerRow="top"
                  onSelect={onPitClick}
                />
              ))}
            </div>

            {/* Carved Center Brass Divider & Traditional Motif */}
            <div className="relative my-3.5 sm:my-4 md:my-5 flex items-center justify-center">
              <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-[#D4AF37]/45 to-[#D4AF37]/20" />
              <div className="mx-3 flex items-center gap-2 text-[10px] sm:text-[11px] text-[#D4AF37]/75 tracking-wider font-display">
                <span aria-hidden="true">❖</span>
                <span>Sadhuram</span>
                <span aria-hidden="true">❖</span>
              </div>
              <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent via-[#D4AF37]/45 to-[#D4AF37]/20" />
            </div>

            {/* Bottom Row: Player 1 (indices 0..6 left-to-right) */}
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5 md:gap-3.5">
              {P1_ROW_INDICES.map((pitIndex) => (
                <PitBowl
                  key={pitIndex}
                  pitIndex={pitIndex}
                  count={pits[pitIndex]}
                  isDead={deadPits[pitIndex]}
                  isPlayable={isPitPlayable(pitIndex)}
                  highlight={highlight?.index === pitIndex ? highlight.kind : null}
                  ownerRow="bottom"
                  onSelect={onPitClick}
                />
              ))}
            </div>

            {/* Bottom Row Footer Label: Player 1 = Clockwise */}
            <div className="flex items-center justify-between gap-2 px-1 mt-3 sm:mt-3.5 text-[11px] sm:text-xs text-[#D5BC9B]">
              <div
                className={`flex items-center gap-1.5 min-w-0 rounded-md px-1.5 py-0.5 transition-shadow ${
                  !isOffline && speaking[0] ? 'speaking-pulse-ring bg-[#3B2110]/85' : ''
                }`}
              >
                <CornerUpLeft className="w-3.5 h-3.5 text-[#D4AF37]/85 shrink-0" />
                <span className="font-semibold text-[#F5ECD9] truncate">
                  {p1.name}
                  {!isOffline && localSeat === 0 ? ' (You)' : ''}
                </span>
                {!isOffline && speaking[0] && (
                  <span
                    aria-label={`${p1.name} speaking`}
                    className="inline-flex items-end gap-[2px] h-3 ml-0.5 shrink-0"
                  >
                    <span className="w-[2px] h-full bg-[#F6D365] rounded-full animate-speak-bar-1 origin-bottom" />
                    <span className="w-[2px] h-full bg-[#F6D365] rounded-full animate-speak-bar-2 origin-bottom" />
                    <span className="w-[2px] h-full bg-[#F6D365] rounded-full animate-speak-bar-3 origin-bottom" />
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 text-[#CBB08E] whitespace-nowrap shrink-0">
                <ArrowLeft className="w-3.5 h-3.5 text-[#D4AF37]/80" />
                <RotateCw className="w-3 h-3 text-[#D4AF37]" />
                <span>Clockwise</span>
              </div>
            </div>

            {/* Floating "Hand" Counter Indicator moving smoothly above active pit */}
            {handCoords && (
              <div
                aria-live="polite"
                className="pointer-events-none absolute z-30 transition-all duration-200 ease-out"
                style={{
                  left: `${handCoords.x}%`,
                  top: handCoords.row === 'top' ? '4%' : '56%',
                  transform: 'translate(-50%, -50%)',
                }}
              >
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gradient-to-b from-[#F9E086] to-[#C89B2B] text-[#1D0F07] shadow-[0_8px_20px_rgba(0,0,0,0.65)] border border-[#FFF5CC]">
                  <Hand className="w-3.5 h-3.5 shrink-0" />
                  <CowrieShell size={11} rotation={12} />
                  <span className="text-xs sm:text-sm font-bold font-mono-num leading-none">
                    {handCount}
                  </span>
                </div>
              </div>
            )}

            {/* Floating Pit Callouts (Pasu! +4, Relay, Thadavuthal / Thudaippu, Captured +X) */}
            {callouts.map((callout) => {
              const pos = getPitGridCoords(callout.pitIndex);
              const toneClass =
                callout.tone === 'gold'
                  ? 'bg-[#D4AF37] text-[#1A0D06] border-[#FFF3BE]'
                  : callout.tone === 'amber'
                    ? 'bg-[#F59E0B] text-[#1A0D06] border-[#FDE68A]'
                    : 'bg-[#2C180F]/95 text-[#EBDCC3] border-[#9E7B56]/70';

              return (
                <div
                  key={callout.id}
                  className="pointer-events-none absolute z-40 animate-callout"
                  style={{
                    left: `${pos.x}%`,
                    top: `${pos.y - 10}%`,
                  }}
                >
                  <div
                    className={`px-2.5 py-1 rounded-md border text-[11px] sm:text-xs font-semibold whitespace-nowrap shadow-xl ${toneClass}`}
                  >
                    {callout.text}
                  </div>
                </div>
              );
            })}

            {/* Floating Emoji Reaction Bubbles rising from reacting player's side */}
            {floatingReactions.map((reaction) => (
              <div
                key={reaction.id}
                className="pointer-events-none absolute z-40 animate-reaction-float"
                style={{
                  left: `${reaction.xOffset}%`,
                  top: reaction.seat === 1 ? '26%' : '76%',
                }}
              >
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#24120A]/94 border border-[#D4AF37]/70 shadow-[0_10px_28px_rgba(0,0,0,0.75)] whitespace-nowrap">
                  <span className="text-xl sm:text-2xl leading-none" aria-hidden="true">
                    {reaction.emoji}
                  </span>
                  <span className="text-[11px] sm:text-xs font-semibold text-[#FFF4D6] max-w-[110px] truncate">
                    {reaction.senderName}
                  </span>
                </div>
              </div>
            ))}

            {/* 7-Second Floating Upward Text Chat Speech Bubbles (non-blocking pointer-events-none) */}
            {!isOffline &&
              chatPopups.map((popup) => (
                <div
                  key={popup.id}
                  role="status"
                  aria-live="polite"
                  className="pointer-events-none absolute z-40 animate-chat-popup w-max max-w-[min(68vw,290px)]"
                  style={{
                    left: `${popup.xOffset}%`,
                    top:
                      popup.seat === 1
                        ? `calc(24% + ${popup.laneIndex * 10}px)`
                        : `calc(76% - ${popup.laneIndex * 10}px)`,
                  }}
                >
                  <div className="flex flex-col items-center">
                    <div className="w-full rounded-2xl bg-[#231209]/95 backdrop-blur-md border border-[#D4AF37]/80 shadow-[0_14px_34px_rgba(0,0,0,0.82)] overflow-hidden">
                      <div className="px-3.5 py-2 flex flex-col gap-0.5">
                        <span className="text-[10px] sm:text-[11px] font-bold tracking-wide text-[#F6D365] leading-none truncate">
                          {popup.senderName}
                        </span>
                        <p className="text-xs sm:text-[13px] font-medium text-[#FFF8EB] leading-snug break-words">
                          {popup.text}
                        </p>
                      </div>
                      <div className="h-[2.5px] w-full bg-[#3A2012]">
                        <div className="h-full w-full bg-gradient-to-r from-[#F6D365] via-[#D4AF37] to-[#B68422] animate-chat-progress" />
                      </div>
                    </div>
                    <div
                      aria-hidden="true"
                      className="-mt-[5px] w-2.5 h-2.5 rotate-45 bg-[#231209] border-r border-b border-[#D4AF37]/75"
                    />
                  </div>
                </div>
              ))}

            {/* Flying Cowrie Shell Bursts to Store Bowls */}
            {flyingBursts.map((burst) => (
              <FlyingBurstOverlay key={burst.id} burst={burst} />
            ))}
          </div>

          {/* Right End Carved Store Bowl — Player 1 */}
          <div className="hidden sm:flex">
            <StoreBowl
              player={0}
              label={p1.name}
              isOffline={isOffline}
              isLocalPlayer={localSeat === 0}
              isJoined={p1.joined}
              isConnected={p1.connected}
              isSpeaking={speaking[0]}
              totalShells={stores[0]}
              roundShells={roundCaptured[0]}
              isActiveTurn={
                activePlayer === 0 &&
                phase !== 'GAME_OVER' &&
                phase !== 'WAITING_FOR_OPPONENT'
              }
              isReceiving={receivingStore === 0}
              layout="vertical"
            />
          </div>
        </div>
      </div>

      {/* Compact Store Row for narrow portrait mobile (< 640px): Player 1 bottom */}
      <div className="sm:hidden mt-2.5">
        <StoreBowl
          player={0}
          label={p1.name}
          isOffline={isOffline}
          isLocalPlayer={localSeat === 0}
          isJoined={p1.joined}
          isConnected={p1.connected}
          isSpeaking={speaking[0]}
          totalShells={stores[0]}
          roundShells={roundCaptured[0]}
          isActiveTurn={
            activePlayer === 0 &&
            phase !== 'GAME_OVER' &&
            phase !== 'WAITING_FOR_OPPONENT'
          }
          isReceiving={receivingStore === 0}
          layout="compact"
        />
      </div>
    </div>
  );
};

/**
 * Animates a burst of cowrie shells flying from the triggering pit
 * smoothly toward either the Left Store (Player 2) or Right Store (Player 1).
 */
const FlyingBurstOverlay: React.FC<{ burst: FlyingShellBurst }> = ({ burst }) => {
  const [launched, setLaunched] = React.useState(false);

  React.useEffect(() => {
    const raf = requestAnimationFrame(() => {
      setLaunched(true);
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  const origin = getPitGridCoords(burst.fromPitIndex);
  const targetX = burst.toPlayer === 0 ? 108 : -8;
  const targetY = 50;
  const visualShells = Math.min(Math.max(burst.count, 1), 6);

  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-visible">
      {Array.from({ length: visualShells }).map((_, idx) => {
        const spreadX = (idx - (visualShells - 1) / 2) * 2.2;
        const spreadY = ((idx % 2) * 2 - 1) * 2.6;

        return (
          <div
            key={idx}
            className="absolute transition-all ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{
              left: `${launched ? targetX : origin.x + spreadX}%`,
              top: `${launched ? targetY + spreadY : origin.y + spreadY}%`,
              opacity: launched ? 0.15 : 1,
              transform: `translate(-50%, -50%) scale(${launched ? 0.72 : 1.15})`,
              transitionDuration: `${burst.durationMs}ms`,
              transitionDelay: `${idx * 35}ms`,
            }}
          >
            <CowrieShell size={16} rotation={idx * 28 - 40} glow />
          </div>
        );
      })}
    </div>
  );
};
