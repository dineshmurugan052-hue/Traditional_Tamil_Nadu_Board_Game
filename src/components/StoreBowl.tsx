import React, { useMemo } from 'react';
import { RotateCcw, RotateCw, User, Wifi, WifiOff } from 'lucide-react';
import { CowrieShell, getStoreShellPlacements } from './CowrieShell';
import type { PlayerIndex } from '../game/types';

interface StoreBowlProps {
  player: PlayerIndex;
  label: string;
  isOffline: boolean;
  isLocalPlayer: boolean;
  isJoined: boolean;
  isConnected: boolean;
  isSpeaking?: boolean;
  totalShells: number;
  roundShells: number;
  isActiveTurn: boolean;
  isReceiving: boolean;
  layout?: 'vertical' | 'compact';
}

export const StoreBowl: React.FC<StoreBowlProps> = ({
  player,
  label,
  isOffline,
  isLocalPlayer,
  isJoined,
  isConnected,
  isSpeaking = false,
  totalShells,
  roundShells,
  isActiveTurn,
  isReceiving,
  layout = 'vertical',
}) => {
  const placements = useMemo(
    () => getStoreShellPlacements(player, totalShells),
    [player, totalShells]
  );

  const directionText = player === 0 ? 'Clockwise' : 'Anti-clockwise';
  const DirectionIcon = player === 0 ? RotateCw : RotateCcw;
  const presenceLabel = isOffline
    ? isActiveTurn
      ? 'Active Turn'
      : 'Waiting'
    : !isJoined
      ? 'Waiting...'
      : isConnected
        ? isActiveTurn
          ? 'Active Turn'
          : 'Online'
        : 'Offline';

  const speakingWaveform = !isOffline && isSpeaking && (
    <span
      aria-label="Speaking"
      className="inline-flex items-end gap-[2px] h-3 px-1 shrink-0"
    >
      <span className="w-[2px] h-full bg-[#F6D365] rounded-full animate-speak-bar-1 origin-bottom" />
      <span className="w-[2px] h-full bg-[#F6D365] rounded-full animate-speak-bar-2 origin-bottom" />
      <span className="w-[2px] h-full bg-[#F6D365] rounded-full animate-speak-bar-3 origin-bottom" />
    </span>
  );

  if (layout === 'compact') {
    return (
      <div
        className={`flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl carved-store transition-all duration-200 ${
          isActiveTurn ? 'carved-store-active' : 'border border-[#7A4E2F]/30'
        } ${isReceiving ? 'animate-store-receive' : ''}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`flex items-center justify-center w-7 h-7 rounded-lg border shrink-0 transition-shadow ${
              !isOffline && isSpeaking
                ? 'bg-[#D4AF37]/30 border-[#F6D365] text-[#FFF3C4] speaking-pulse-ring'
                : isActiveTurn
                  ? 'bg-[#D4AF37]/20 border-[#D4AF37]/70 text-[#F6D365]'
                  : 'bg-[#2A150B] border-[#6A4329]/50 text-[#C4A886]'
            }`}
          >
            <User className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-[#F5ECD9] truncate">
                {label}
                {!isOffline && isLocalPlayer ? ' (You)' : ''}
              </span>
              {speakingWaveform}
              {!isOffline && (
                <span className="inline-flex items-center gap-0.5 text-[10px] text-[#C8AE8C] whitespace-nowrap">
                  {isConnected ? (
                    <Wifi className="w-3 h-3 text-[#D4AF37]" />
                  ) : (
                    <WifiOff className="w-3 h-3 text-[#9E8264]" />
                  )}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-[#BCA181] font-mono-num">
              <span>{directionText}</span>
              <span aria-hidden="true">·</span>
              <span>+{roundShells}</span>
              {isActiveTurn && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#F6D365] font-sans font-medium">Turn</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <CowrieShell size={13} rotation={-18} glow={isReceiving} />
          <span className="text-xl font-bold font-mono-num text-[#FFF7E6] leading-none">
            {totalShells}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col items-center justify-between w-[104px] md:w-[124px] lg:w-[136px] self-stretch rounded-[26px] p-2.5 md:p-3 carved-store transition-all duration-200 ${
        isActiveTurn ? 'carved-store-active' : 'border border-[#7A4E2F]/35'
      } ${isReceiving ? 'animate-store-receive' : ''}`}
    >
      {/* Top Player Identity, Presence & Direction */}
      <div className="flex flex-col items-center text-center gap-0.5 z-10 w-full">
        <div
          className={`flex items-center justify-center w-7 h-7 rounded-full border mb-0.5 transition-all ${
            !isOffline && isSpeaking
              ? 'bg-[#D4AF37]/30 border-[#F6D365] text-[#FFF3C4] speaking-pulse-ring'
              : isActiveTurn
                ? 'bg-[#D4AF37]/20 border-[#D4AF37]/80 text-[#F6D365]'
                : 'bg-[#24120A] border-[#6A4329]/45 text-[#B59876]'
          }`}
        >
          <User className="w-3.5 h-3.5" />
        </div>
        <div className="flex items-center justify-center gap-0.5 max-w-full">
          <span
            title={label}
            className="text-xs font-semibold tracking-tight text-[#F5ECD9] leading-tight truncate max-w-full"
          >
            {label}
          </span>
          {speakingWaveform}
        </div>
        <span className="text-[10px] text-[#C6AB89] leading-tight whitespace-nowrap">
          {!isOffline && isLocalPlayer ? 'You · ' : ''}
          <span className={isActiveTurn ? 'text-[#F6D365] font-semibold' : ''}>
            {presenceLabel}
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-[10px] text-[#B89C7A] leading-tight mt-0.5 whitespace-nowrap">
          <DirectionIcon className="w-2.5 h-2.5 text-[#D4AF37]" />
          <span>{directionText}</span>
        </span>
      </div>

      {/* Carved Recessed Cowrie Collection Area */}
      <div className="relative flex-1 w-full my-2 min-h-[72px] md:min-h-[92px] overflow-hidden rounded-2xl">
        {placements.map((shell, idx) => (
          <div
            key={idx}
            className="absolute animate-shell-pop"
            style={{
              left: `${shell.x}%`,
              top: `${shell.y}%`,
              zIndex: shell.zIndex,
              transform: 'translate(-50%, -50%)',
            }}
          >
            <CowrieShell
              size={13}
              rotation={shell.rotation}
              glow={isReceiving && idx >= placements.length - 4}
            />
          </div>
        ))}
        {totalShells === 0 && (
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-[11px] text-[#7D5D42] italic">Empty</span>
          </div>
        )}
      </div>

      {/* Store Total & Round Score */}
      <div className="flex flex-col items-center z-10 w-full pt-1.5 border-t border-[#D4AF37]/18">
        <span className="text-2xl md:text-[28px] font-bold font-mono-num text-[#FFF8E8] leading-none">
          {totalShells}
        </span>
        <span className="mt-1 text-[10px] md:text-[11px] text-[#C9AE8A] font-mono-num whitespace-nowrap">
          Round +{roundShells}
        </span>
      </div>
    </div>
  );
};
