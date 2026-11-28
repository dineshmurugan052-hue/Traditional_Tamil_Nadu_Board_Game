import type {
  MatchStats,
  MovementDirection,
  PlayerIndex,
  RoundRefillPreview,
  RoundSummaryData,
} from './types.ts';

export const TOTAL_PITS = 14;
export const PITS_PER_PLAYER = 7;
export const SHELLS_PER_PIT = 5;
export const TOTAL_SHELLS = TOTAL_PITS * SHELLS_PER_PIT; // 70

// Bottom row (Player 1): visual left-to-right is [0, 1, 2, 3, 4, 5, 6]
export const P1_ROW_INDICES = [0, 1, 2, 3, 4, 5, 6] as const;

// Top row (Player 2): visual left-to-right is [13, 12, 11, 10, 9, 8, 7]
export const P2_ROW_VISUAL_INDICES = [13, 12, 11, 10, 9, 8, 7] as const;

export function createInitialStats(): MatchStats {
  return {
    roundsCompleted: 0,
    pasuCount: [0, 0],
    captureCount: [0, 0],
    shellsCapturedViaPasu: [0, 0],
    shellsCapturedViaThadavuthal: [0, 0],
    turnsPlayed: [0, 0],
  };
}

export function getRowOwner(pitIndex: number): PlayerIndex {
  return pitIndex < PITS_PER_PLAYER ? 0 : 1;
}

/**
 * Player 1 (index 0) moves Clockwise (step -1 around [0..13]: bottom right->left, top left->right).
 * Player 2 (index 1) moves Anti-clockwise (step +1 around [0..13]: top right->left, bottom left->right).
 */
export function getPlayerDirection(player: PlayerIndex): MovementDirection {
  return player === 0 ? 'clockwise' : 'anticlockwise';
}

export function getDirectionLabel(player: PlayerIndex): string {
  return player === 0 ? 'Clockwise' : 'Anti-clockwise';
}

export function getPlayerPitIndices(player: PlayerIndex): number[] {
  return player === 0 ? [...P1_ROW_INDICES] : [7, 8, 9, 10, 11, 12, 13];
}

export function getVisualLeftToRightIndices(player: PlayerIndex): number[] {
  return player === 0 ? [...P1_ROW_INDICES] : [...P2_ROW_VISUAL_INDICES];
}

export function createInitialPits(): number[] {
  return Array.from({ length: TOTAL_PITS }, () => SHELLS_PER_PIT);
}

export function createInitialDeadPits(): boolean[] {
  return Array.from({ length: TOTAL_PITS }, () => false);
}

/**
 * Returns the next active (non-dead) pit following the active player's direction:
 * - Player 1 (0): Clockwise -> (index - 1 + 14) % 14
 * - Player 2 (1): Anti-clockwise -> (index + 1) % 14
 */
export function nextActivePit(
  currentIndex: number,
  deadPits: boolean[],
  player: PlayerIndex
): number {
  const step = player === 0 ? -1 : 1;
  let next = (currentIndex + step + TOTAL_PITS) % TOTAL_PITS;
  let steps = 0;
  while (deadPits[next] && steps < TOTAL_PITS) {
    next = (next + step + TOTAL_PITS) % TOTAL_PITS;
    steps++;
  }
  return next;
}

export function getPlayablePits(
  pits: number[],
  deadPits: boolean[],
  player: PlayerIndex
): number[] {
  const indices = getPlayerPitIndices(player);
  return indices.filter((idx) => !deadPits[idx] && pits[idx] > 0);
}

export function getTotalBoardShells(pits: number[]): number {
  let sum = 0;
  for (let i = 0; i < TOTAL_PITS; i++) {
    sum += pits[i];
  }
  return sum;
}

export function getPlayerRowShells(pits: number[], player: PlayerIndex): number {
  const start = player === 0 ? 0 : PITS_PER_PLAYER;
  let sum = 0;
  for (let i = start; i < start + PITS_PER_PLAYER; i++) {
    sum += pits[i];
  }
  return sum;
}

/**
 * A round ends when the player whose turn it is has 0 shells across all active pits,
 * OR when total shells left on the board is < 2.
 */
export function isRoundOver(
  pits: number[],
  deadPits: boolean[],
  nextPlayer: PlayerIndex
): boolean {
  if (getTotalBoardShells(pits) < 2) {
    return true;
  }
  const playable = getPlayablePits(pits, deadPits, nextPlayer);
  return playable.length === 0;
}

export interface MoveResolutionResult {
  pits: number[];
  stores: [number, number];
  roundCaptured: [number, number];
  stats: MatchStats;
  nextPlayer: PlayerIndex;
  roundEnded: boolean;
  roundSummary: RoundSummaryData | null;
}

/**
 * Authoritative pure turn resolver executed by the multiplayer server (and local sync fallback).
 * Implements:
 * - Player 1 = Clockwise, Player 2 = Anti-clockwise across sowing, relay scoop, and capture check
 * - Pasu (exact 4 shells) instant claim to row owner after EVERY single shell drop
 * - Next-pit Relay Sowing: after dropping last shell in L, inspect S = nextActivePit(L)
 * - Capture / Thadavuthal / Thudaippu: if S === 0, inspect N = nextActivePit(S)
 * - Round End board sweep and Dead Pit (Kattam) refill preview
 */
export function resolveTurnAuthoritative(params: {
  pits: number[];
  deadPits: boolean[];
  stores: [number, number];
  roundCaptured: [number, number];
  stats: MatchStats;
  roundNumber: number;
  activePlayer: PlayerIndex;
  startIndex: number;
}): MoveResolutionResult {
  const pits = [...params.pits];
  const stores: [number, number] = [...params.stores];
  const roundCaptured: [number, number] = [...params.roundCaptured];
  const stats: MatchStats = {
    roundsCompleted: params.stats.roundsCompleted,
    pasuCount: [...params.stats.pasuCount] as [number, number],
    captureCount: [...params.stats.captureCount] as [number, number],
    shellsCapturedViaPasu: [...params.stats.shellsCapturedViaPasu] as [number, number],
    shellsCapturedViaThadavuthal: [
      ...params.stats.shellsCapturedViaThadavuthal,
    ] as [number, number],
    turnsPlayed: [...params.stats.turnsPlayed] as [number, number],
  };

  const { deadPits, activePlayer, startIndex, roundNumber } = params;
  stats.turnsPlayed[activePlayer] += 1;

  let hand = pits[startIndex];
  pits[startIndex] = 0;
  let currentIndex = startIndex;

  let safetyCounter = 0;
  const MAX_STEPS = 800;

  while (hand > 0 && safetyCounter < MAX_STEPS) {
    safetyCounter++;
    currentIndex = nextActivePit(currentIndex, deadPits, activePlayer);
    pits[currentIndex] += 1;
    hand -= 1;

    // Pasu (Cow) Rule: check after EVERY single shell drop
    if (pits[currentIndex] === 4) {
      const rowOwner = getRowOwner(currentIndex);
      pits[currentIndex] = 0;
      stores[rowOwner] += 4;
      roundCaptured[rowOwner] += 4;
      stats.pasuCount[rowOwner] += 1;
      stats.shellsCapturedViaPasu[rowOwner] += 4;
    }

    // Last shell in hand dropped into active pit L (currentIndex)
    if (hand === 0) {
      const nextPitS = nextActivePit(currentIndex, deadPits, activePlayer);

      if (pits[nextPitS] > 0) {
        // Relay continuation: scoop all shells from pit S and resume from nextActivePit(S)
        hand = pits[nextPitS];
        pits[nextPitS] = 0;
        currentIndex = nextPitS;
      } else {
        // Pit S is empty (0 shells) -> check capture pit N = nextActivePit(S)
        const capturePitN = nextActivePit(nextPitS, deadPits, activePlayer);
        if (pits[capturePitN] > 0) {
          const captured = pits[capturePitN];
          pits[capturePitN] = 0;
          stores[activePlayer] += captured;
          roundCaptured[activePlayer] += captured;
          stats.captureCount[activePlayer] += 1;
          stats.shellsCapturedViaThadavuthal[activePlayer] += captured;
        }
        // Whether captured or Thadavuthal/Thudaippu (0), active player's turn ends
        break;
      }
    }
  }

  const nextPlayer: PlayerIndex = activePlayer === 0 ? 1 : 0;
  const roundEnded = isRoundOver(pits, deadPits, nextPlayer);
  let roundSummary: RoundSummaryData | null = null;

  if (roundEnded) {
    const p1Sweep = getPlayerRowShells(pits, 0);
    const p2Sweep = getPlayerRowShells(pits, 1);

    for (let i = 0; i < TOTAL_PITS; i++) {
      pits[i] = 0;
    }

    stores[0] += p1Sweep;
    stores[1] += p2Sweep;
    roundCaptured[0] += p1Sweep;
    roundCaptured[1] += p2Sweep;
    stats.roundsCompleted += 1;

    const preview = computeRefillPreview(stores);
    roundSummary = {
      roundNumber,
      sweptFromBoard: [p1Sweep, p2Sweep],
      roundGained: [...roundCaptured] as [number, number],
      storesAfterSweep: [...stores] as [number, number],
      refillPreview: preview,
    };
  }

  return {
    pits,
    stores,
    roundCaptured,
    stats,
    nextPlayer,
    roundEnded,
    roundSummary,
  };
}

/**
 * Computes refill preview for the upcoming round based on each player's store count.
 * A player with < 5 shells cannot fill even 1 pit -> Opponent is Grand Winner.
 */
export function computeRefillPreview(stores: [number, number]): RoundRefillPreview {
  const fillable0 = Math.min(PITS_PER_PLAYER, Math.floor(stores[0] / SHELLS_PER_PIT));
  const fillable1 = Math.min(PITS_PER_PLAYER, Math.floor(stores[1] / SHELLS_PER_PIT));

  const dead0 = PITS_PER_PLAYER - fillable0;
  const dead1 = PITS_PER_PLAYER - fillable1;

  const leftover0 = stores[0] - fillable0 * SHELLS_PER_PIT;
  const leftover1 = stores[1] - fillable1 * SHELLS_PER_PIT;

  if (stores[0] < SHELLS_PER_PIT || stores[1] < SHELLS_PER_PIT) {
    let winner: PlayerIndex | null = null;
    if (stores[0] < SHELLS_PER_PIT && stores[1] >= SHELLS_PER_PIT) {
      winner = 1;
    } else if (stores[1] < SHELLS_PER_PIT && stores[0] >= SHELLS_PER_PIT) {
      winner = 0;
    } else {
      winner = stores[0] >= stores[1] ? 0 : 1;
    }
    return {
      fillablePits: [fillable0, fillable1],
      deadPitsCount: [dead0, dead1],
      leftoverStore: [leftover0, leftover1],
      canContinue: false,
      winner,
    };
  }

  return {
    fillablePits: [fillable0, fillable1],
    deadPitsCount: [dead0, dead1],
    leftoverStore: [leftover0, leftover1],
    canContinue: true,
    winner: null,
  };
}

/**
 * Refills pits left-to-right (visual order) with 5 shells per pit from each player's store.
 * Unfilled pits become Dead Pits (Kattam); leftover shells remain in each player's store.
 */
export function buildNextRoundBoard(stores: [number, number]): {
  pits: number[];
  deadPits: boolean[];
  stores: [number, number];
} {
  const preview = computeRefillPreview(stores);
  const pits = Array.from({ length: TOTAL_PITS }, () => 0);
  const deadPits = Array.from({ length: TOTAL_PITS }, () => false);

  const p1Order = getVisualLeftToRightIndices(0);
  p1Order.forEach((pitIndex, slot) => {
    if (slot < preview.fillablePits[0]) {
      pits[pitIndex] = SHELLS_PER_PIT;
      deadPits[pitIndex] = false;
    } else {
      pits[pitIndex] = 0;
      deadPits[pitIndex] = true;
    }
  });

  const p2Order = getVisualLeftToRightIndices(1);
  p2Order.forEach((pitIndex, slot) => {
    if (slot < preview.fillablePits[1]) {
      pits[pitIndex] = SHELLS_PER_PIT;
      deadPits[pitIndex] = false;
    } else {
      pits[pitIndex] = 0;
      deadPits[pitIndex] = true;
    }
  });

  return {
    pits,
    deadPits,
    stores: [...preview.leftoverStore] as [number, number],
  };
}

/**
 * Sanitizes a user-provided display name to safe printable text (max 24 chars).
 */
export function sanitizePlayerName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Normalizes a user-provided room code to uppercase alphanumeric (max 8 chars).
 */
export function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}
