import React, { useState } from 'react';
import {
  ArrowRight,
  Globe,
  LogIn,
  PlusCircle,
  RotateCcw,
  RotateCw,
  User,
  Users,
} from 'lucide-react';
import { normalizeRoomCode } from '../game/engine';

export type LobbyModeTab = 'offline' | 'online';

interface OnlineLobbyProps {
  initialRoomCode?: string;
  initialP1Name?: string;
  initialP2Name?: string;
  isBusy: boolean;
  errorMessage: string | null;
  onClearError?: () => void;
  onStartOffline: (player1Name: string, player2Name: string) => void;
  onCreateRoom: (playerName: string) => void;
  onJoinRoom: (roomCode: string, playerName: string) => void;
}

export const OnlineLobby: React.FC<OnlineLobbyProps> = ({
  initialRoomCode = '',
  initialP1Name = '',
  initialP2Name = '',
  isBusy,
  errorMessage,
  onClearError,
  onStartOffline,
  onCreateRoom,
  onJoinRoom,
}) => {
  // Default to Offline 2-Player (Pass & Play) unless arriving via an ?room=CODE invite link
  const [selectedMode, setSelectedMode] = useState<LobbyModeTab>(
    initialRoomCode ? 'online' : 'offline'
  );

  // Offline 2-Player inputs
  const [offlineP1Name, setOfflineP1Name] = useState(initialP1Name);
  const [offlineP2Name, setOfflineP2Name] = useState(initialP2Name);

  // Online 2-Player inputs
  const [onlineName, setOnlineName] = useState(initialP1Name);
  const [roomCode, setRoomCode] = useState(normalizeRoomCode(initialRoomCode));
  const [onlineAction, setOnlineAction] = useState<'create' | 'join'>(
    initialRoomCode ? 'join' : 'create'
  );

  const handleOfflineSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onStartOffline(
      offlineP1Name.trim() || 'Player 1',
      offlineP2Name.trim() || 'Player 2'
    );
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    onCreateRoom(onlineName.trim() || 'Player 1');
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    onJoinRoom(roomCode, onlineName.trim() || 'Player 2');
  };

  return (
    <div className="w-full max-w-[640px] mx-auto px-2">
      <div className="relative rounded-[24px] rosewood-board p-5 sm:p-7 overflow-hidden">
        {/* Subtle rosewood grain overlay */}
        <img
          src="/src/assets/images/rosewood_grain_texture_1795322264463.jpg"
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-28 mix-blend-overlay"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 rounded-[18px] brass-inlay-frame"
        />

        <div className="relative z-10 space-y-5">
          {/* Header */}
          <div className="text-center space-y-1">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#FFF7E6] [text-wrap:balance]">
              Choose Two-Player Mode
            </h2>
            <p className="text-xs sm:text-sm text-[#D1B797]">
              Play immediately on one screen or connect across devices with a Room Code.
            </p>
          </div>

          {/* Two Big Side-by-Side Mode Cards */}
          <div
            role="tablist"
            aria-label="Game Mode Selection"
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedMode === 'offline'}
              onClick={() => {
                setSelectedMode('offline');
                onClearError?.();
              }}
              className={`group text-left rounded-2xl p-4 border transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6D365] ${
                selectedMode === 'offline'
                  ? 'bg-[#3A2112] border-[#D4AF37] shadow-[0_0_24px_-4px_rgba(212,175,55,0.42)]'
                  : 'bg-[#1D0F08]/90 border-[#6E472D]/55 hover:border-[#B58C45]/75 hover:bg-[#29160C]'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`flex items-center justify-center w-10 h-10 rounded-xl border shrink-0 transition-colors ${
                    selectedMode === 'offline'
                      ? 'bg-[#D4AF37] border-[#FFF0B8] text-[#1A0D06]'
                      : 'bg-[#2A160B] border-[#6E472D]/60 text-[#D4AF37]'
                  }`}
                >
                  <Users className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm sm:text-[15px] font-semibold text-[#FFF7E6] leading-snug">
                    Offline 2-Player
                  </div>
                  <div className="text-xs font-medium text-[#F6D365] mt-0.5">
                    Pass &amp; Play · Same Device
                  </div>
                  <p className="text-[11px] text-[#C5AA88] mt-1.5 leading-snug">
                    Start instantly with zero room code or internet needed.
                  </p>
                </div>
              </div>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={selectedMode === 'online'}
              onClick={() => {
                setSelectedMode('online');
                onClearError?.();
              }}
              className={`group text-left rounded-2xl p-4 border transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6D365] ${
                selectedMode === 'online'
                  ? 'bg-[#3A2112] border-[#D4AF37] shadow-[0_0_24px_-4px_rgba(212,175,55,0.42)]'
                  : 'bg-[#1D0F08]/90 border-[#6E472D]/55 hover:border-[#B58C45]/75 hover:bg-[#29160C]'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`flex items-center justify-center w-10 h-10 rounded-xl border shrink-0 transition-colors ${
                    selectedMode === 'online'
                      ? 'bg-[#D4AF37] border-[#FFF0B8] text-[#1A0D06]'
                      : 'bg-[#2A160B] border-[#6E472D]/60 text-[#D4AF37]'
                  }`}
                >
                  <Globe className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm sm:text-[15px] font-semibold text-[#FFF7E6] leading-snug">
                    Online 2-Player
                  </div>
                  <div className="text-xs font-medium text-[#F6D365] mt-0.5">
                    Room Code · Live Sync
                  </div>
                  <p className="text-[11px] text-[#C5AA88] mt-1.5 leading-snug">
                    Create or join a private room with a shareable code.
                  </p>
                </div>
              </div>
            </button>
          </div>

          {/* Selected Mode Form Panel */}
          {selectedMode === 'offline' ? (
            <form onSubmit={handleOfflineSubmit} className="space-y-4 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="offline-p1-name"
                    className="flex items-center gap-1.5 text-xs font-medium text-[#E5D3B6]"
                  >
                    <RotateCw className="w-3.5 h-3.5 text-[#F6D365] shrink-0" />
                    <span>Player 1 Name (Clockwise)</span>
                  </label>
                  <input
                    id="offline-p1-name"
                    type="text"
                    maxLength={24}
                    value={offlineP1Name}
                    onChange={(e) => setOfflineP1Name(e.target.value)}
                    placeholder="Player 1"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#1C0F08]/95 border border-[#7A5134]/65 text-sm text-[#FFF7E6] placeholder:text-[#8E7054] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/30 transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="offline-p2-name"
                    className="flex items-center gap-1.5 text-xs font-medium text-[#E5D3B6]"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#F6D365] shrink-0" />
                    <span>Player 2 Name (Anti-Clockwise)</span>
                  </label>
                  <input
                    id="offline-p2-name"
                    type="text"
                    maxLength={24}
                    value={offlineP2Name}
                    onChange={(e) => setOfflineP2Name(e.target.value)}
                    placeholder="Player 2"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#1C0F08]/95 border border-[#7A5134]/65 text-sm text-[#FFF7E6] placeholder:text-[#8E7054] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/30 transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C14D] text-[#1A0D06] font-semibold text-sm sm:text-[15px] transition-colors cursor-pointer whitespace-nowrap shadow-lg"
              >
                <span>Start Offline Game</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <div className="space-y-4 pt-1">
              {/* Online Display Name Input */}
              <div className="space-y-1.5">
                <label
                  htmlFor="online-player-name"
                  className="flex items-center justify-between text-xs font-medium text-[#E5D3B6]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Your Online Display Name</span>
                  </span>
                  <span className="text-[#A88C6D]">
                    Defaults to {onlineAction === 'create' ? 'Player 1' : 'Player 2'}
                  </span>
                </label>
                <input
                  id="online-player-name"
                  type="text"
                  maxLength={24}
                  value={onlineName}
                  onChange={(e) => setOnlineName(e.target.value)}
                  placeholder={onlineAction === 'create' ? 'Player 1' : 'Player 2'}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1C0F08]/95 border border-[#7A5134]/65 text-sm text-[#FFF7E6] placeholder:text-[#8E7054] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/30 transition-colors"
                />
              </div>

              {/* Create / Join Sub-Toggle */}
              <div
                role="group"
                aria-label="Online Room Action"
                className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#1A0D07]/90 border border-[#6E472D]/55"
              >
                <button
                  type="button"
                  onClick={() => {
                    setOnlineAction('create');
                    onClearError?.();
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    onlineAction === 'create'
                      ? 'bg-[#4B2B17] text-[#F6D365] border border-[#D4AF37]/50 font-semibold'
                      : 'text-[#CBB393] hover:text-[#FFF7E6]'
                  }`}
                >
                  <PlusCircle className="w-4 h-4 shrink-0" />
                  <span>Create Room</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOnlineAction('join');
                    onClearError?.();
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    onlineAction === 'join'
                      ? 'bg-[#4B2B17] text-[#F6D365] border border-[#D4AF37]/50 font-semibold'
                      : 'text-[#CBB393] hover:text-[#FFF7E6]'
                  }`}
                >
                  <LogIn className="w-4 h-4 shrink-0" />
                  <span>Join Room</span>
                </button>
              </div>

              {onlineAction === 'create' ? (
                <form onSubmit={handleCreateSubmit} className="space-y-3.5">
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-[#201109]/85 border border-[#6E472D]/40 text-xs text-[#D5BC9B]">
                    <div className="flex items-center gap-2">
                      <RotateCw className="w-3.5 h-3.5 text-[#F6D365] shrink-0" />
                      <span>
                        Seat: <strong className="text-[#FFF7E6]">Player 1</strong> (Bottom Row)
                      </span>
                    </div>
                    <span className="text-[#F6D365] font-medium whitespace-nowrap">
                      Clockwise
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={isBusy}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C14D] disabled:opacity-60 text-[#1A0D06] font-semibold text-sm sm:text-[15px] transition-colors cursor-pointer whitespace-nowrap shadow-lg"
                  >
                    <span>{isBusy ? 'Creating Online Room...' : 'Create Online Room'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleJoinSubmit} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="join-room-code"
                      className="block text-xs font-medium text-[#E5D3B6]"
                    >
                      Room Code / Match ID
                    </label>
                    <input
                      id="join-room-code"
                      type="text"
                      maxLength={8}
                      value={roomCode}
                      onChange={(e) => {
                        setRoomCode(normalizeRoomCode(e.target.value));
                        onClearError?.();
                      }}
                      placeholder="Enter 6-character code (e.g. KAV482)"
                      autoComplete="off"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#1C0F08]/95 border border-[#7A5134]/65 text-base font-mono-num tracking-[0.18em] uppercase text-[#FFF7E6] placeholder:tracking-normal placeholder:font-sans placeholder:text-sm placeholder:text-[#8E7054] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/30 transition-colors"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isBusy || roomCode.length < 4}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C14D] disabled:opacity-55 text-[#1A0D06] font-semibold text-sm sm:text-[15px] transition-colors cursor-pointer whitespace-nowrap shadow-lg"
                  >
                    <span>{isBusy ? 'Joining Room...' : 'Join Online Room'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-xl bg-[#3B1712]/90 border border-[#C95B48]/60 text-xs text-[#FFD4CC]"
                >
                  {errorMessage}
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] text-center text-[#A88D6E]">
            Player 1 sows Clockwise · Player 2 sows Anti-clockwise · Pasu at exact 4 shells
          </p>
        </div>
      </div>
    </div>
  );
};
