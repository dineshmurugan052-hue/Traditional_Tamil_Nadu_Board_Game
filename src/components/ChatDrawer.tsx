import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, Smile, X } from 'lucide-react';
import type { ChatMessage, PlayerIndex } from '../game/types';

interface ChatDrawerProps {
  open: boolean;
  messages: ChatMessage[];
  localSeat: PlayerIndex;
  onClose: () => void;
  onSendMessage: (text: string) => void;
}

const PRESET_PHRASES = ['Nice move!', 'Pasu! 🐄', 'Good game!', 'Your turn'] as const;

const INLINE_EMOJIS = [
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

function formatClock(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const ChatDrawer: React.FC<ChatDrawerProps> = ({
  open,
  messages,
  localSeat,
  onClose,
  onSendMessage,
}) => {
  const [draft, setDraft] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pickerOpen) {
          setPickerOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, pickerOpen, onClose]);

  if (!open) return null;

  const submitDraft = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setDraft('');
    setPickerOpen(false);
  };

  const insertEmoji = (emoji: string) => {
    setDraft((prev) => `${prev}${emoji}`.slice(0, 240));
    inputRef.current?.focus();
  };

  return (
    /* Non-intrusive wrapper: pointer-events-none outside panel so the Pallankuzhi board stays playable! */
    <aside
      aria-label="Live Match Chat"
      className="pointer-events-none fixed inset-x-0 bottom-0 sm:inset-y-14 sm:left-auto sm:right-0 z-40 flex justify-end items-end p-2 sm:p-3"
    >
      <div className="pointer-events-auto w-full sm:w-[350px] h-[54dvh] sm:h-full max-h-[620px] rounded-2xl bg-[#22120A]/96 backdrop-blur-md border border-[#D4AF37]/35 shadow-[0_24px_60px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden">
        {/* Drawer Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#D4AF37]/20 bg-[#1B0E08]">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <h2 className="font-display text-base font-semibold text-[#FFF7E6] truncate">
              Match Chat
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat"
            className="p-1.5 rounded-lg text-[#C4A886] hover:text-[#FFF7E6] hover:bg-[#361D10] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Message Feed */}
        <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5">
          {messages.length === 0 ? (
            <div className="h-full flex items-center justify-center text-center px-4 text-xs text-[#9E8264]">
              Send a message or tap a quick phrase below while playing.
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.kind === 'system') {
                return (
                  <div
                    key={msg.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#2D180E]/85 border border-[#D4AF37]/18 text-[11px] text-[#E6CFA8]"
                  >
                    <span className="leading-snug">{msg.text}</span>
                    <span className="font-mono-num text-[10px] text-[#9E8264] shrink-0">
                      {formatClock(msg.timestamp)}
                    </span>
                  </div>
                );
              }

              const isMine = msg.seat === localSeat;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-1.5 px-1 mb-0.5 text-[10px] text-[#B89D7D]">
                    <span className="font-semibold text-[#E5D3B6]">
                      {msg.senderName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">{formatClock(msg.timestamp)}</span>
                  </div>
                  <div
                    className={`max-w-[85%] px-3 py-2 rounded-xl text-xs sm:text-[13px] leading-snug break-words ${
                      isMine
                        ? 'bg-[#D4AF37] text-[#1A0D06] font-medium rounded-br-sm'
                        : 'bg-[#331B0F] text-[#F5ECD9] border border-[#6E472D]/50 rounded-bl-sm'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Quick One-Tap Preset Phrases */}
        <div className="px-3 py-2 border-t border-[#D4AF37]/14 bg-[#1C0F08]/90 flex items-center gap-1.5 overflow-x-auto">
          {PRESET_PHRASES.map((phrase) => (
            <button
              key={phrase}
              type="button"
              onClick={() => onSendMessage(phrase)}
              className="px-2.5 py-1 rounded-lg bg-[#2E180D] hover:bg-[#412313] border border-[#7A5134]/50 text-[11px] font-medium text-[#E8D6B9] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {phrase}
            </button>
          ))}
        </div>

        {/* Inline Emoji Picker Popover */}
        {pickerOpen && (
          <div className="px-3 py-2 border-t border-[#D4AF37]/18 bg-[#28150C] grid grid-cols-6 gap-1">
            {INLINE_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => insertEmoji(emoji)}
                className="flex items-center justify-center h-8 rounded-lg text-base hover:bg-[#3F2314] transition-colors cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        {/* Composer Input */}
        <form
          onSubmit={submitDraft}
          className="px-3 py-2.5 border-t border-[#D4AF37]/20 bg-[#1B0E08] flex items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => setPickerOpen((prev) => !prev)}
            aria-label="Insert emoji"
            aria-expanded={pickerOpen}
            className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors cursor-pointer shrink-0 ${
              pickerOpen
                ? 'bg-[#3D2212] border-[#D4AF37]/70 text-[#F6D365]'
                : 'bg-[#26140B] border-[#6E472D]/55 text-[#CBB291] hover:text-[#FFF7E6]'
            }`}
          >
            <Smile className="w-4 h-4" />
          </button>

          <input
            ref={inputRef}
            type="text"
            maxLength={240}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Write a message..."
            aria-label="Chat message"
            className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#26140B] border border-[#6E472D]/55 text-xs sm:text-sm text-[#FFF7E6] placeholder:text-[#8E7054] focus:outline-none focus:border-[#D4AF37]"
          />

          <button
            type="submit"
            disabled={!draft.trim()}
            aria-label="Send message"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#D4AF37] hover:bg-[#E5C14D] disabled:opacity-45 text-[#1A0D06] transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </aside>
  );
};
