import React, { useEffect } from 'react';
import {
  X,
  RotateCw,
  Sparkles,
  Hand,
  Lock,
  ArrowRight,
  Users,
} from 'lucide-react';

interface RulesDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const RulesDrawer: React.FC<RulesDrawerProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-drawer-title"
    >
      <div
        className="relative w-full max-w-[440px] h-full bg-[#24130B] border-l border-[#D4AF37]/30 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#D4AF37]/20 bg-[#1C0E08]">
          <div>
            <h2
              id="rules-drawer-title"
              className="font-display text-xl font-semibold text-[#FFF7E6]"
            >
              How to Play Pallankuzhi
            </h2>
            <p className="text-xs text-[#C4A886] mt-0.5">
              Offline &amp; Online Two-Player · 14 Pits · 70 Cowrie Shells
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rules"
            className="p-2 rounded-lg text-[#C4A886] hover:text-[#FFF7E6] hover:bg-[#3A2013] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 text-sm text-[#E7D8C0] leading-relaxed">
          <section className="space-y-1.5">
            <div className="flex items-center gap-2 text-[#F6D365] font-semibold">
              <Users className="w-4 h-4 shrink-0" />
              <h3>1. Offline Pass &amp; Play or Online Rooms</h3>
            </div>
            <p className="text-[#D4BE9E]">
              Choose <strong className="text-[#FFF7E6]">Offline 2-Player (Pass &amp; Play)</strong>{' '}
              to enter both custom names and play immediately on one device, or switch to{' '}
              <strong className="text-[#FFF7E6]">Online 2-Player (Room Code)</strong> to
              create a private room and share the 6-character code or invite link with a
              friend across devices.
            </p>
          </section>

          <hr className="border-[#D4AF37]/15" />

          <section className="space-y-1.5">
            <div className="flex items-center gap-2 text-[#F6D365] font-semibold">
              <RotateCw className="w-4 h-4 shrink-0" />
              <h3>2. Player-Specific Movement Directions</h3>
            </div>
            <p className="text-[#D4BE9E]">
              Each player controls 7 pits starting with{' '}
              <strong className="text-[#FFF7E6]">5 shells per pit</strong> (70 total).
              Movement direction belongs to the active player across sowing, relay scooping,
              and capture checks:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-[#D4BE9E]">
              <li>
                <strong className="text-[#FFF7E6]">Player 1 (Bottom Row):</strong> Always
                moves <strong className="text-[#F6D365]">Clockwise</strong> (bottom row
                right-to-left, up the left edge, top row left-to-right).
              </li>
              <li>
                <strong className="text-[#FFF7E6]">Player 2 (Top Row):</strong> Always
                moves <strong className="text-[#F6D365]">Anti-clockwise</strong> (top row
                right-to-left, down the left edge, bottom row left-to-right).
              </li>
            </ul>
          </section>

          <hr className="border-[#D4AF37]/15" />

          <section className="space-y-1.5">
            <div className="flex items-center gap-2 text-[#F6D365] font-semibold">
              <Hand className="w-4 h-4 shrink-0" />
              <h3>3. Relay Sowing</h3>
            </div>
            <p className="text-[#D4BE9E]">
              On your turn, click any non-empty, active pit on your own row to scoop all its
              shells and drop <strong className="text-[#FFF7E6]">1 shell</strong> into each
              consecutive active pit in your direction (skipping Dead Pits).
            </p>
            <p className="text-[#D4BE9E]">
              When your <strong className="text-[#FFF7E6]">last shell</strong> drops into
              active pit <em>L</em>, immediately inspect the{' '}
              <strong className="text-[#FFF7E6]">very next active pit S</strong> in your
              direction: if pit <em>S</em> has shells (&gt; 0), scoop all shells from{' '}
              <em>S</em> and continue sowing from the active pit after <em>S</em>! If pit{' '}
              <em>S</em> is empty (0 shells), relay sowing stops.
            </p>
          </section>

          <hr className="border-[#D4AF37]/15" />

          <section className="space-y-1.5">
            <div className="flex items-center gap-2 text-[#F6D365] font-semibold">
              <Sparkles className="w-4 h-4 shrink-0" />
              <h3>4. Pasu (The Cow Rule — Exact 4 Shells)</h3>
            </div>
            <p className="text-[#D4BE9E]">
              Checked after <strong className="text-[#FFF7E6]">every single shell drop</strong>:
              whenever any active pit reaches an exact count of{' '}
              <strong className="text-[#F6D365]">4 shells</strong>, those 4 shells are
              immediately claimed by the{' '}
              <strong className="text-[#FFF7E6]">owner of that row</strong> and swept into
              their Store, resetting that pit to 0 before sowing continues.
            </p>
          </section>

          <hr className="border-[#D4AF37]/15" />

          <section className="space-y-1.5">
            <div className="flex items-center gap-2 text-[#F6D365] font-semibold">
              <ArrowRight className="w-4 h-4 shrink-0" />
              <h3>5. Capture Check (Thadavuthal / Thudaippu)</h3>
            </div>
            <p className="text-[#D4BE9E]">
              When relay sowing stops at empty pit <em>S</em> (0 shells), inspect the{' '}
              <strong className="text-[#FFF7E6]">very next active pit N</strong> after{' '}
              <em>S</em> in your direction:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-[#D4BE9E]">
              <li>
                <strong className="text-[#FFF7E6]">Has shells (&gt; 0):</strong> Capture all
                shells from pit <em>N</em> into your Store and end your turn.
              </li>
              <li>
                <strong className="text-[#FFF7E6]">Empty (0 shells):</strong> Two
                consecutive empty pits (<em>S</em> and <em>N</em>) triggers{' '}
                <em>Thadavuthal / Thudaippu</em> — capture 0 shells and end your turn
                immediately.
              </li>
            </ul>
          </section>

          <hr className="border-[#D4AF37]/15" />

          <section className="space-y-1.5">
            <div className="flex items-center gap-2 text-[#F6D365] font-semibold">
              <Lock className="w-4 h-4 shrink-0" />
              <h3>6. Round End &amp; Dead Pits (Kattam)</h3>
            </div>
            <p className="text-[#D4BE9E]">
              A round ends when the active player has no playable shells on their row, or
              fewer than 2 shells remain on the board. Remaining shells sweep into each row
              owner&apos;s Store.
            </p>
            <p className="text-[#D4BE9E]">
              For the next round, players refill their pits left-to-right with{' '}
              <strong className="text-[#FFF7E6]">5 shells per pit</strong> from their Store.
              Unfillable pits become locked{' '}
              <strong className="text-[#FFF7E6]">Dead Pits (Kattam)</strong> skipped during
              future sowing and captures. If a player has{' '}
              <strong className="text-[#F6D365]">fewer than 5 shells</strong> at round
              start, the opponent wins the match!
            </p>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#D4AF37]/20 bg-[#1C0E08]">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 px-4 rounded-lg bg-[#D4AF37] hover:bg-[#E5C14D] text-[#1A0D06] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            Back to Board
          </button>
        </div>
      </div>
    </div>
  );
};
