import React, { useEffect, useRef, useState } from 'react';
import { History, Send, Smile } from 'lucide-react';

interface QuickChatBarProps {
  onSendMessage: (text: string) => void;
  onOpenHistory: () => void;
  unreadCount: number;
  disabled?: boolean;
}

const QUICK_INPUT_EMOJIS = [
  '👏',
  '🔥',
  '😂',
  '😱',
  '🐄',
  '🏆',
  '👍',
  '🙌',
  '🎯',
  '😅',
  '🤝',
  '✨',
] as const;

/**
 * Compact inline quick-type message + emoji bar anchored at the bottom edge
 * during Online 2-Player matches so players can send 5-second live popup messages
 * without opening a modal or covering any playable pits.
 */
export const QuickChatBar: React.FC<QuickChatBarProps> = ({
  onSendMessage,
  onOpenHistory,
  unreadCount,
  disabled = false,
}) => {
  const [draft, setDraft] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [pickerOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || disabled) return;
    onSendMessage(trimmed);
    setDraft('');
    setPickerOpen(false);
  };

  const insertEmoji = (emoji: string) => {
    setDraft((prev) => `${prev}${emoji}`.slice(0, 240));
    inputRef.current?.focus();
  };

  return (
    <div ref={containerRef} className="relative flex items-center gap-1.5 w-full sm:w-auto sm:flex-1 sm:max-w-[460px]">
      {/* Upward Inline Emoji Picker Popover */}
      {pickerOpen && (
        <div
          role="dialog"
          aria-label="Insert emoji into message"
          className="absolute bottom-full left-0 mb-2 z-50 p-2 rounded-xl bg-[#25130A]/98 backdrop-blur-md border border-[#D4AF37]/50 shadow-[0_16px_40px_rgba(0,0,0,0.85)] grid grid-cols-6 gap-1"
        >
          {QUICK_INPUT_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => insertEmoji(emoji)}
              className="flex items-center justify-center w-8 h-8 rounded-lg text-base hover:bg-[#3F2314] active:scale-90 transition-all cursor-pointer"
              aria-label={`Insert ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-1 flex-1 min-w-0 px-1.5 py-1 rounded-xl bg-[#22120A]/94 border border-[#7A5134]/60 focus-within:border-[#D4AF37]/80 transition-colors"
      >
        <button
          type="button"
          onClick={() => setPickerOpen((prev) => !prev)}
          disabled={disabled}
          aria-label="Pick emoji for message"
          aria-expanded={pickerOpen}
          title="Add emoji"
          className={`inline-flex items-center justify-center w-8 h-8 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-45 ${
            pickerOpen
              ? 'bg-[#3D2212] text-[#F6D365]'
              : 'text-[#CBB291] hover:bg-[#361D10] hover:text-[#FFF7E6]'
          }`}
        >
          <Smile className="w-4 h-4" />
        </button>

        <input
          ref={inputRef}
          type="text"
          maxLength={240}
          disabled={disabled}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Type a quick message..."
          aria-label="Quick chat message"
          className="flex-1 min-w-0 bg-transparent px-1.5 py-1 text-xs sm:text-sm text-[#FFF7E6] placeholder:text-[#96785A] focus:outline-none disabled:opacity-50"
        />

        <button
          type="submit"
          disabled={disabled || !draft.trim()}
          aria-label="Send message"
          title="Send message (Enter)"
          className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#D4AF37] hover:bg-[#E5C14D] disabled:opacity-40 text-[#1A0D06] transition-colors cursor-pointer shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>

      <button
        type="button"
        onClick={onOpenHistory}
        aria-label="Open chat history"
        title="Chat History"
        className="relative inline-flex items-center justify-center gap-1 h-10 px-2.5 rounded-xl bg-[#22120A]/94 hover:bg-[#331B0F] border border-[#7A5134]/60 text-xs font-medium text-[#E5D3B6] hover:text-[#FFF7E6] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
      >
        <History className="w-3.5 h-3.5 text-[#D4AF37]" />
        <span className="hidden md:inline">History</span>
        {unreadCount > 0 && (
          <span className="inline-flex items-center justify-center min-w-[16px] h-[16px] px-1 rounded-full bg-[#D4AF37] text-[#1A0D06] text-[10px] font-bold font-mono-num leading-none">
            {unreadCount}
          </span>
        )}
      </button>
    </div>
  );
};
