import React from 'react';

interface CowrieShellProps {
  className?: string;
  rotation?: number;
  size?: number;
  glow?: boolean;
}

/**
 * Glossy off-white South Indian cowrie shell (sozhi) rendered as an authentic SVG
 * with subtle pearl highlight and characteristic toothed central slit.
 */
export const CowrieShell: React.FC<CowrieShellProps> = ({
  className = '',
  rotation = 0,
  size = 18,
  glow = false,
}) => {
  const gradId = React.useId();
  const width = size;
  const height = Math.round(size * 1.38);

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 26 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`select-none pointer-events-none ${className}`}
      style={{
        transform: `rotate(${rotation}deg)`,
        filter: glow
          ? 'drop-shadow(0 0 5px rgba(246, 211, 101, 0.85)) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.6))'
          : 'drop-shadow(0 2px 2.5px rgba(10, 4, 1, 0.72))',
      }}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={gradId} cx="36%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#FFFDF8" />
          <stop offset="48%" stopColor="#F4E9D5" />
          <stop offset="85%" stopColor="#DECBB0" />
          <stop offset="100%" stopColor="#B89F7D" />
        </radialGradient>
      </defs>
      {/* Outer sculpted cowrie body */}
      <path
        d="M13 1.5C19.6 1.5 24 8.6 24 18C24 27.4 19.6 34.5 13 34.5C6.4 34.5 2 27.4 2 18C2 8.6 6.4 1.5 13 1.5Z"
        fill={`url(#${gradId})`}
        stroke="#9A8060"
        strokeWidth="0.9"
      />
      {/* Warm ivory specular sheen */}
      <ellipse
        cx="8.8"
        cy="12.2"
        rx="2.6"
        ry="6.4"
        transform="rotate(-11 8.8 12.2)"
        fill="#FFFFFF"
        fillOpacity="0.62"
      />
      {/* Central natural aperture slit */}
      <path
        d="M13 6.2C14.1 10.5 14.1 25.5 13 29.8C11.9 25.5 11.9 10.5 13 6.2Z"
        fill="#4A2D1A"
      />
      {/* Delicate cowrie teeth ridges flanking the slit */}
      <path
        d="M9.6 11.2H11.5M9.2 14.8H11.4M9.1 18.2H11.4M9.3 21.6H11.4M9.8 25H11.5M14.5 11.2H16.4M14.6 14.8H16.8M14.6 18.2H16.9M14.6 21.6H16.7M14.5 25H16.2"
        stroke="#8C6E4E"
        strokeWidth="0.85"
        strokeLinecap="round"
        strokeOpacity="0.72"
      />
    </svg>
  );
};

export interface ShellPlacement {
  x: number; // percentage 0..100
  y: number; // percentage 0..100
  rotation: number;
  zIndex: number;
}

/**
 * Deterministic organic cluster placement inside a pit so shells rest naturally
 * without chaotic jumping when individual shells are added or removed.
 */
export function getPitShellPlacements(pitIndex: number, count: number): ShellPlacement[] {
  const visibleCount = Math.min(count, 16);
  const placements: ShellPlacement[] = [];

  // Hand-tuned natural coordinates for 1..5 shells (most common counts)
  const presets: Record<number, Array<[number, number]>> = {
    1: [[50, 50]],
    2: [
      [38, 48],
      [62, 53],
    ],
    3: [
      [50, 35],
      [36, 60],
      [64, 59],
    ],
    4: [
      [38, 38],
      [62, 39],
      [39, 62],
      [62, 62],
    ],
    5: [
      [50, 50],
      [34, 38],
      [66, 38],
      [35, 64],
      [65, 63],
    ],
  };

  for (let i = 0; i < visibleCount; i++) {
    const seed = (pitIndex + 1) * 31 + (i + 1) * 17;
    const rot = ((seed * 47) % 150) - 75;

    if (visibleCount <= 5 && presets[visibleCount]) {
      const [bx, by] = presets[visibleCount][i];
      const jx = (((seed * 13) % 7) - 3) * 0.8;
      const jy = (((seed * 19) % 7) - 3) * 0.8;
      placements.push({
        x: bx + jx,
        y: by + jy,
        rotation: rot,
        zIndex: i + 1,
      });
    } else {
      // Golden-angle spiral cluster inside recessed circular bowl
      const goldenAngle = 2.39996323;
      const angle = i * goldenAngle + pitIndex * 0.9;
      const maxRadius = 26;
      const radius = Math.sqrt((i + 0.4) / visibleCount) * maxRadius;
      const x = 50 + Math.cos(angle) * radius;
      const y = 50 + Math.sin(angle) * radius;
      placements.push({
        x,
        y,
        rotation: rot,
        zIndex: i + 1,
      });
    }
  }

  return placements;
}

/**
 * Deterministic pile placement inside a player's vertical/compact Store bowl.
 */
export function getStoreShellPlacements(player: 0 | 1, count: number): ShellPlacement[] {
  const visibleCount = Math.min(count, 26);
  const placements: ShellPlacement[] = [];

  for (let i = 0; i < visibleCount; i++) {
    const seed = (player + 3) * 53 + (i + 1) * 29;
    const goldenAngle = 2.39996323;
    const angle = i * goldenAngle + player * 1.4;
    const radiusNorm = Math.sqrt((i + 0.35) / Math.max(visibleCount, 1));
    const x = 50 + Math.cos(angle) * (radiusNorm * 28);
    const y = 50 + Math.sin(angle) * (radiusNorm * 34);
    const rotation = ((seed * 61) % 160) - 80;
    placements.push({
      x,
      y,
      rotation,
      zIndex: i + 1,
    });
  }

  return placements;
}
