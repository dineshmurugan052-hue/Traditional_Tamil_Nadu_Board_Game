import React, { useMemo } from 'react';
import { Lock } from 'lucide-react';
import { CowrieShell, getPitShellPlacements } from './CowrieShell';
import { PitHighlightKind } from '../game/types';

interface PitBowlProps {
  pitIndex: number;
  count: number;
  isDead: boolean;
  isPlayable: boolean;
  highlight?: PitHighlightKind | null;
  ownerRow: 'top' | 'bottom';
  onSelect: (pitIndex: number) => void;
}

export const PitBowl: React.FC<PitBowlProps> = ({
  pitIndex,
  count,
  isDead,
  isPlayable,
  highlight = null,
  ownerRow,
  onSelect,
}) => {
  const placements = useMemo(
    () => (isDead ? [] : getPitShellPlacements(pitIndex, count)),
    [pitIndex, count, isDead]
  );

  // Subtle scale-down when many shells cluster inside a single pit
  const shellSize = count > 10 ? 13 : count > 6 ? 15 : 17;

  const stateClass = isDead
    ? 'carved-pit-dead cursor-not-allowed'
    : highlight === 'pasu'
      ? 'carved-pit carved-pit-pasu'
      : highlight === 'capture'
        ? 'carved-pit carved-pit-capture'
        : highlight === 'sow' || highlight === 'scoop' || highlight === 'landing'
          ? 'carved-pit carved-pit-active'
          : highlight === 'thadavuthal'
            ? 'carved-pit ring-2 ring-[#B89B72]/70'
            : isPlayable
              ? 'carved-pit carved-pit-playable cursor-pointer'
              : 'carved-pit cursor-default';

  const badgeTone = isDead
    ? 'bg-[#211109] text-[#8F7258] border-[#523421]/60'
    : highlight === 'pasu'
      ? 'bg-[#D4AF37] text-[#1A0D06] border-[#FFF2B2] font-bold scale-110'
      : highlight === 'capture'
        ? 'bg-[#F59E0B] text-[#1A0D06] border-[#FDE68A] font-bold scale-105'
        : isPlayable
          ? 'bg-[#2D180E]/95 text-[#F6D365] border-[#D4AF37]/65'
          : 'bg-[#1F1009]/92 text-[#E9DAC2] border-[#6E482E]/55';

  const ariaLabel = isDead
    ? `Pit ${pitIndex + 1}, locked dead pit (Kattam)`
    : `Pit ${pitIndex + 1}, ${count} ${count === 1 ? 'shell' : 'shells'}${
        isPlayable ? ', playable' : ''
      }`;

  return (
    <div className="relative flex flex-col items-center justify-center">
      <button
        type="button"
        disabled={!isPlayable || isDead}
        onClick={() => isPlayable && !isDead && onSelect(pitIndex)}
        aria-label={ariaLabel}
        className={`group relative w-full aspect-square min-w-[42px] min-h-[42px] max-w-[106px] rounded-full transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6D365] focus-visible:ring-offset-2 focus-visible:ring-offset-[#3B2013] ${stateClass} ${
          isPlayable ? 'hover:-translate-y-0.5 active:scale-95' : ''
        }`}
      >
        {/* Subtle inner wood rim sheen */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[3px] rounded-full border border-[#D4AF37]/12"
        />

        {/* Dead Pit (Kattam) Crossed-Wood Lock Overlay */}
        {isDead ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center rounded-full">
            <svg
              aria-hidden="true"
              className="absolute inset-0 w-full h-full opacity-55"
              viewBox="0 0 100 100"
            >
              <line
                x1="20"
                y1="20"
                x2="80"
                y2="80"
                stroke="#6A3F25"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <line
                x1="80"
                y1="20"
                x2="20"
                y2="80"
                stroke="#6A3F25"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <line
                x1="20"
                y1="20"
                x2="80"
                y2="80"
                stroke="#2A140A"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <line
                x1="80"
                y1="20"
                x2="20"
                y2="80"
                stroke="#2A140A"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <div className="relative z-10 flex flex-col items-center justify-center rounded-full bg-[#1C0E07]/90 p-1.5 sm:p-2 border border-[#7C5031]/55 shadow-md">
              <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#B78F64]" />
            </div>
          </div>
        ) : (
          /* Natural Cowrie Shell Cluster */
          <div className="absolute inset-[10%] overflow-visible pointer-events-none">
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
                  rotation={shell.rotation}
                  size={shellSize}
                  glow={highlight === 'pasu' || highlight === 'capture'}
                />
              </div>
            ))}
          </div>
        )}

        {/* Numeric Count Badge positioned cleanly on outer edge of each pit */}
        <span
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-20 flex items-center justify-center min-w-[22px] sm:min-w-[26px] h-[20px] sm:h-[22px] px-1.5 rounded-md border text-[11px] sm:text-xs font-mono-num leading-none shadow-md transition-transform duration-150 ${badgeTone} ${
            ownerRow === 'top' ? '-top-2.5 sm:-top-3' : '-bottom-2.5 sm:-bottom-3'
          }`}
        >
          {isDead ? '×' : count}
        </span>
      </button>
    </div>
  );
};
