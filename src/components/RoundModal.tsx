import React, { useEffect, useState } from 'react';
import { Trophy, ArrowRight, RotateCcw, Lock, Check, Pencil } from 'lucide-react';
import type { MatchStats, PlayerIndex, RoundSummaryData } from '../game/types';
import { CowrieShell } from './CowrieShell';

interface RoundModalProps {
  summary: RoundSummaryData;
  playerNames: [string, string];
  isOffline: boolean;
  localSeat: PlayerIndex;
  stats: MatchStats;
  onRenamePlayer: (seat: PlayerIndex, nextName: string) => void;
  onNextRound: () => void;
  onNewGame: () => void;
}

export const RoundModal: React.FC<RoundModalProps> = ({
  summary,
  playerNames,
  isOffline,
  localSeat,
  stats,
  onRenamePlayer,
  onNextRound,
  onNewGame,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [draftP1, setDraftP1] = useState(playerNames[0]);
  const [draftP2, setDraftP2] = useState(playerNames[1]);

  useEffect(() => {
    setDraftP1(playerNames[0]);
    setDraftP2(playerNames[1]);
  }, [playerNames]);

  const p1Name = playerNames[0];
  const p2Name = playerNames[1];
  const { refillPreview, storesAfterSweep, sweptFromBoard, roundNumber } = summary;
  const isGameOver = !refillPreview.canContinue;
  const winnerName =
    refillPreview.winner === 0 ? p1Name : refillPreview.winner === 1 ? p2Name : null;

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    if (isOffline) {
      onRenamePlayer(0, draftP1.trim() || 'Player 1');
      onRenamePlayer(1, draftP2.trim() || 'Player 2');
    } else {
      const targetDraft = localSeat === 0 ? draftP1 : draftP2;
      onRenamePlayer(
        localSeat,
        targetDraft.trim() || (localSeat === 0 ? 'Player 1' : 'Player 2')
      );
    }
    setEditingName(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/72 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="round-modal-title"
    >
      <div className="w-full max-w-[520px] rounded-2xl bg-[#27150C] border border-[#D4AF37]/40 shadow-[0_30px_70px_rgba(0,0,0,0.85)] overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-[#D4AF37]/20 bg-gradient-to-b from-[#341C10] to-[#27150C] text-center">
          {isGameOver ? (
            <>
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/60 text-[#F6D365] mb-3">
                <Trophy className="w-6 h-6" />
              </div>
              <p className="text-xs font-medium text-[#D4AF37] tracking-wide">
                Match Complete · After Round {roundNumber}
              </p>
              <h2
                id="round-modal-title"
                className="font-display text-2xl sm:text-3xl font-semibold text-[#FFF7E6] mt-1"
              >
                {winnerName} Wins!
              </h2>
              <p className="text-xs sm:text-sm text-[#CBB291] mt-1.5">
                {refillPreview.winner === 0 ? p2Name : p1Name} has fewer than 5 shells to
                fill a pit for the next round.
              </p>
            </>
          ) : (
            <>
              <p className="text-xs font-medium text-[#D4AF37] tracking-wide">
                Round {roundNumber} Complete
              </p>
              <h2
                id="round-modal-title"
                className="font-display text-2xl font-semibold text-[#FFF7E6] mt-1"
              >
                Round Summary &amp; Pit Refill
              </h2>
              <p className="text-xs text-[#CBB291] mt-1">
                Remaining board shells swept to row owners · 5 shells per active pit
              </p>
            </>
          )}
        </div>

        {/* Player Comparison Table */}
        <div className="px-6 py-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {([0, 1] as const).map((p) => {
              const name = p === 0 ? p1Name : p2Name;
              const isWinner = isGameOver && refillPreview.winner === p;
              const total = storesAfterSweep[p];
              const swept = sweptFromBoard[p];
              const fillable = refillPreview.fillablePits[p];
              const dead = refillPreview.deadPitsCount[p];
              const leftover = refillPreview.leftoverStore[p];

              return (
                <div
                  key={p}
                  className={`rounded-xl p-4 border ${
                    isWinner
                      ? 'bg-[#3A2212] border-[#D4AF37]/75'
                      : 'bg-[#1E1009] border-[#6E472D]/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#FFF7E6] truncate">
                      {name}
                      {!isOffline && p === localSeat ? ' (You)' : ''}
                    </span>
                    {isWinner && (
                      <span className="text-[11px] font-semibold text-[#F6D365] whitespace-nowrap">
                        Winner
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-[#AE9272] mt-0.5">
                    {p === 0 ? 'Clockwise' : 'Anti-clockwise'}
                  </p>

                  <div className="mt-2.5 flex items-baseline gap-2">
                    <CowrieShell size={15} rotation={-12} glow={isWinner} />
                    <span className="text-3xl font-bold font-mono-num text-[#FFF8E8]">
                      {total}
                    </span>
                    <span className="text-xs text-[#BDA282]">shells</span>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-[#D4AF37]/15 space-y-1 text-xs text-[#C9AE8B] font-mono-num">
                    <div className="flex justify-between">
                      <span>Board sweep</span>
                      <span className="text-[#F5ECD9]">+{swept}</span>
                    </div>
                    {!isGameOver ? (
                      <>
                        <div className="flex justify-between">
                          <span>Active pits</span>
                          <span className="text-[#F5ECD9]">{fillable} / 7</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="inline-flex items-center gap-1">
                            <Lock className="w-3 h-3 text-[#B68B61]" />
                            Kattam
                          </span>
                          <span className={dead > 0 ? 'text-[#F59E0B]' : 'text-[#9E8264]'}>
                            {dead}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Store reserve</span>
                          <span className="text-[#F5ECD9]">{leftover}</span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex justify-between">
                          <span>Pasu (+4)</span>
                          <span className="text-[#F6D365]">{stats.pasuCount[p]}×</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Captures</span>
                          <span className="text-[#F5ECD9]">{stats.captureCount[p]}×</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Update Display Name(s) Between Rounds/Matches */}
          <div className="rounded-xl bg-[#1C0E08] border border-[#6E472D]/40 px-3.5 py-2.5">
            {editingName ? (
              <form onSubmit={handleSaveName} className="flex flex-wrap items-center gap-2">
                {isOffline ? (
                  <>
                    <input
                      type="text"
                      maxLength={24}
                      value={draftP1}
                      onChange={(e) => setDraftP1(e.target.value)}
                      placeholder="Player 1"
                      aria-label="Edit Player 1 name"
                      className="flex-1 min-w-[110px] px-2.5 py-1.5 rounded-lg bg-[#28150C] border border-[#D4AF37]/60 text-xs text-[#FFF7E6] focus:outline-none"
                      autoFocus
                    />
                    <input
                      type="text"
                      maxLength={24}
                      value={draftP2}
                      onChange={(e) => setDraftP2(e.target.value)}
                      placeholder="Player 2"
                      aria-label="Edit Player 2 name"
                      className="flex-1 min-w-[110px] px-2.5 py-1.5 rounded-lg bg-[#28150C] border border-[#D4AF37]/60 text-xs text-[#FFF7E6] focus:outline-none"
                    />
                  </>
                ) : (
                  <input
                    type="text"
                    maxLength={24}
                    value={localSeat === 0 ? draftP1 : draftP2}
                    onChange={(e) =>
                      localSeat === 0
                        ? setDraftP1(e.target.value)
                        : setDraftP2(e.target.value)
                    }
                    aria-label="Edit your display name"
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#28150C] border border-[#D4AF37]/60 text-xs text-[#FFF7E6] focus:outline-none"
                    autoFocus
                  />
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#1A0D06] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Save</span>
                </button>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-2 text-xs text-[#C6AB89]">
                <span className="truncate">
                  {isOffline ? (
                    <>
                      Players: <strong className="text-[#FFF7E6]">{p1Name}</strong> vs{' '}
                      <strong className="text-[#FFF7E6]">{p2Name}</strong>
                    </>
                  ) : (
                    <>
                      Playing as{' '}
                      <strong className="text-[#FFF7E6]">{playerNames[localSeat]}</strong>
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setEditingName(true)}
                  className="inline-flex items-center gap-1 text-[#F6D365] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Pencil className="w-3 h-3" />
                  <span>{isOffline ? 'Edit Names' : 'Edit Name'}</span>
                </button>
              </div>
            )}
          </div>

          {!isGameOver && (
            <div className="text-xs text-[#C6AB89] text-center">
              Pits refill left-to-right with 5 shells each. Unfillable pits become locked{' '}
              <span className="text-[#F5ECD9] font-medium">Dead Pits (Kattam)</span>.
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="px-6 py-4 border-t border-[#D4AF37]/20 bg-[#1C0E08] flex items-center justify-end gap-3">
          {isGameOver ? (
            <button
              type="button"
              onClick={onNewGame}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C14D] text-[#1A0D06] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Play Again</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onNewGame}
                className="py-2.5 px-4 rounded-lg border border-[#7A5134]/60 text-[#E2CEB0] hover:bg-[#331B0F] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                Reset Match
              </button>
              <button
                type="button"
                onClick={onNextRound}
                className="inline-flex items-center gap-2 py-2.5 px-5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C14D] text-[#1A0D06] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Start Round {roundNumber + 1}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
