import React from 'react';
import { HeadphoneOff, Headphones, Mic, MicOff } from 'lucide-react';
import type { VoiceStateSnapshot } from '../game/voice';

interface VoiceControlBarProps {
  voice: VoiceStateSnapshot;
  onToggleMic: () => void;
  onToggleSpeaker: () => void;
}

export const VoiceControlBar: React.FC<VoiceControlBarProps> = ({
  voice,
  onToggleMic,
  onToggleSpeaker,
}) => {
  const statusText =
    voice.status === 'denied'
      ? 'Mic Blocked'
      : voice.status === 'unsupported'
        ? 'No Mic'
        : voice.micEnabled
          ? 'Mic On'
          : voice.hasMicTrack || voice.status === 'connected'
            ? 'Muted'
            : 'Voice Ready';

  return (
    <div
      className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-full bg-[#24130B]/95 border transition-all duration-150 shrink-0 ${
        voice.localSpeaking
          ? 'border-[#F6D365] speaking-pulse-ring'
          : voice.micEnabled
            ? 'border-[#D4AF37]/70'
            : 'border-[#7A5134]/60'
      }`}
      title={voice.errorMessage ?? `Live Voice Chat · ${statusText}`}
    >
      {/* Mic Mute / Unmute Toggle */}
      <button
        type="button"
        onClick={onToggleMic}
        disabled={voice.status === 'unsupported'}
        aria-label={voice.micEnabled ? 'Mute microphone' : 'Unmute microphone'}
        aria-pressed={voice.micEnabled}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6D365] disabled:opacity-50 ${
          voice.micEnabled
            ? 'bg-[#D4AF37] text-[#1A0D06] font-semibold'
            : 'bg-[#361D11] text-[#E6D4B8] hover:bg-[#492817]'
        }`}
      >
        {voice.micEnabled ? (
          <Mic className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <MicOff className="w-3.5 h-3.5 shrink-0 text-[#C4A582]" />
        )}

        {/* Live speaking waveform indicator */}
        {voice.localSpeaking && (
          <span
            aria-hidden="true"
            className="inline-flex items-end gap-[2px] h-3"
          >
            <span className="w-[2px] h-full bg-[#1A0D06] rounded-full animate-speak-bar-1 origin-bottom" />
            <span className="w-[2px] h-full bg-[#1A0D06] rounded-full animate-speak-bar-2 origin-bottom" />
            <span className="w-[2px] h-full bg-[#1A0D06] rounded-full animate-speak-bar-3 origin-bottom" />
          </span>
        )}

        <span className="hidden md:inline">{statusText}</span>
      </button>

      {/* Opponent Speaker Audio Mute Toggle */}
      <button
        type="button"
        onClick={onToggleSpeaker}
        aria-label={
          voice.speakerMuted ? 'Unmute opponent voice audio' : 'Mute opponent voice audio'
        }
        aria-pressed={voice.speakerMuted}
        title={
          voice.speakerMuted
            ? 'Opponent voice muted — click to unmute'
            : 'Mute opponent voice audio'
        }
        className={`inline-flex items-center justify-center w-7 h-7 rounded-full transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6D365] ${
          voice.speakerMuted
            ? 'bg-[#3D1B14] text-[#F2A699]'
            : voice.remoteSpeaking
              ? 'bg-[#4D2E14] text-[#F6D365]'
              : 'text-[#D5BC9B] hover:bg-[#381E11] hover:text-[#FFF6E5]'
        }`}
      >
        {voice.speakerMuted ? (
          <HeadphoneOff className="w-3.5 h-3.5" />
        ) : (
          <Headphones className="w-3.5 h-3.5" />
        )}
      </button>
    </div>
  );
};
