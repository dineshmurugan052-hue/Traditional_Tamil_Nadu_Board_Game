import React from 'react';
import { ALLOWED_REACTION_EMOJIS, type ReactionEmoji } from '../game/types';

interface QuickEmojiBarProps {
  onSendReaction: (emoji: ReactionEmoji) => void;
  disabled?: boolean;
}

const EMOJI_LABELS: Record<ReactionEmoji, string> = {
  '👏': 'Applause',
  '🔥': 'Fire move',
  '😂': 'Laugh',
  '😱': 'Surprised',
  '🐄': 'Pasu!',
  '🏆': 'Champion',
};

export const QuickEmojiBar: React.FC<QuickEmojiBarProps> = ({
  onSendReaction,
  disabled = false,
}) => {
  return (
    <div
      role="group"
      aria-label="Quick Emoji Reactions"
      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-xl bg-[#22120A]/92 border border-[#7A5134]/50 shrink-0"
    >
      {ALLOWED_REACTION_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          disabled={disabled}
          onClick={() => onSendReaction(emoji)}
          aria-label={`React with ${EMOJI_LABELS[emoji]}`}
          title={EMOJI_LABELS[emoji]}
          className="flex items-center justify-center w-8 h-8 rounded-lg text-base leading-none hover:bg-[#3A2012] active:scale-90 transition-transform duration-150 cursor-pointer disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
        >
          <span aria-hidden="true">{emoji}</span>
        </button>
      ))}
    </div>
  );
};
