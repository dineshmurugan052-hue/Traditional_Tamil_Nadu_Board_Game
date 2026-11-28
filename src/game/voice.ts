import type { PlayerIndex, VoicePeerStatus, VoiceSignalPayload } from './types';

export interface VoiceStateSnapshot {
  status: VoicePeerStatus;
  micEnabled: boolean;
  hasMicTrack: boolean;
  speakerMuted: boolean;
  localSpeaking: boolean;
  remoteSpeaking: boolean;
  errorMessage: string | null;
}

export interface VoiceControllerCallbacks {
  onSendSignal: (payload: VoiceSignalPayload) => void;
  onStateChange: (state: VoiceStateSnapshot) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

/**
 * Peer-to-peer WebRTC voice audio controller with Perfect Negotiation glare handling,
 * real-time speaking volume detection, DOM-attached remote audio playback,
 * speaker mute toggle, and graceful permission / reconnect recovery.
 */
export class VoiceChatController {
  private callbacks: VoiceControllerCallbacks;
  private localSeat: PlayerIndex = 0;
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private remoteAudioEl: HTMLAudioElement | null = null;

  private audioCtx: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private remoteAnalyser: AnalyserNode | null = null;
  private meterInterval: number | null = null;
  private pendingIceCandidates: RTCIceCandidateInit[] = [];
  private disposed = false;

  // Perfect Negotiation flags
  private makingOffer = false;
  private remoteSignalSpeaking = false;

  private state: VoiceStateSnapshot = {
    status: 'idle',
    micEnabled: false,
    hasMicTrack: false,
    speakerMuted: false,
    localSpeaking: false,
    remoteSpeaking: false,
    errorMessage: null,
  };

  constructor(callbacks: VoiceControllerCallbacks) {
    this.callbacks = callbacks;
  }

  public initSession(seat: PlayerIndex) {
    const isReconnectSameSeat = !this.disposed && this.localSeat === seat && Boolean(this.localStream);
    this.disposed = false;
    this.localSeat = seat;

    const supported =
      typeof window !== 'undefined' &&
      typeof RTCPeerConnection !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia);

    if (isReconnectSameSeat && supported && this.localStream) {
      // Preserve active microphone state across transient WebSocket reconnects
      const trackEnabled = this.localStream.getAudioTracks().some((t) => t.enabled);
      this.updateState({
        micEnabled: trackEnabled,
        hasMicTrack: true,
        errorMessage: null,
      });
      this.callbacks.onSendSignal({ signalType: 'ready' });
      this.callbacks.onSendSignal({
        signalType: 'mic_state',
        muted: !trackEnabled,
        speaking: false,
      });
      return;
    }

    this.remoteSignalSpeaking = false;
    this.updateState({
      status: supported ? 'idle' : 'unsupported',
      micEnabled: false,
      hasMicTrack: false,
      localSpeaking: false,
      remoteSpeaking: false,
      errorMessage: supported
        ? null
        : 'Voice chat requires a browser with WebRTC & microphone support.',
    });

    if (supported) {
      // Announce readiness so an already-talking opponent can send an offer immediately
      this.callbacks.onSendSignal({ signalType: 'ready' });
    }
  }

  public async toggleMic(): Promise<void> {
    if (this.state.status === 'unsupported') return;

    // Also resume remote audio element if autoplay was previously blocked before user gesture
    this.tryResumeRemotePlayback();

    // If mic stream is already acquired, mute/unmute the audio track instantaneously
    if (this.localStream) {
      const nextEnabled = !this.state.micEnabled;
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = nextEnabled;
      });
      this.updateState({
        micEnabled: nextEnabled,
        hasMicTrack: true,
        localSpeaking: nextEnabled ? this.state.localSpeaking : false,
        errorMessage: null,
      });
      this.callbacks.onSendSignal({
        signalType: 'mic_state',
        muted: !nextEnabled,
        speaking: false,
      });
      return;
    }

    // Acquire microphone stream on first unmute click (user gesture)
    try {
      this.updateState({ status: 'connecting', errorMessage: null });
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (this.disposed) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      this.localStream = stream;
      this.attachLocalAnalyser(stream);
      this.ensurePeerConnection();

      if (this.pc) {
        const existingTrackIds = new Set(
          this.pc.getSenders().map((s) => s.track?.id).filter(Boolean)
        );
        stream.getAudioTracks().forEach((track) => {
          track.enabled = true;
          if (!existingTrackIds.has(track.id)) {
            this.pc!.addTrack(track, stream);
          }
        });
      }

      this.updateState({
        micEnabled: true,
        hasMicTrack: true,
        status: this.pc?.connectionState === 'connected' ? 'connected' : 'connecting',
        errorMessage: null,
      });

      this.callbacks.onSendSignal({
        signalType: 'mic_state',
        muted: false,
        speaking: false,
      });

      await this.negotiateOffer();
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : '';
      const isDenied =
        errName === 'NotAllowedError' || errName === 'PermissionDeniedError';
      const isNotFound = errName === 'NotFoundError' || errName === 'DevicesNotFoundError';

      this.updateState({
        status: isDenied ? 'denied' : 'idle',
        micEnabled: false,
        hasMicTrack: false,
        localSpeaking: false,
        errorMessage: isDenied
          ? 'Microphone access denied. Allow mic permission in your browser to use Voice Chat.'
          : isNotFound
            ? 'No microphone was detected on this device.'
            : 'Unable to access microphone right now.',
      });
    }
  }

  public toggleSpeakerMuted() {
    const nextMuted = !this.state.speakerMuted;
    if (this.remoteAudioEl) {
      this.remoteAudioEl.muted = nextMuted;
      if (!nextMuted) {
        this.tryResumeRemotePlayback();
      }
    }
    this.updateState({
      speakerMuted: nextMuted,
      remoteSpeaking: nextMuted ? false : this.remoteSignalSpeaking,
    });
  }

  public async handleSignal(fromSeat: PlayerIndex, payload: VoiceSignalPayload) {
    if (this.disposed || fromSeat === this.localSeat) return;

    if (payload.signalType === 'mic_state') {
      this.remoteSignalSpeaking = !payload.muted && payload.speaking;
      this.updateState({
        remoteSpeaking: this.state.speakerMuted ? false : this.remoteSignalSpeaking,
      });
      return;
    }

    if (payload.signalType === 'ready') {
      // Opponent joined or reconnected: if we have an open mic stream, send a fresh offer
      if (this.localStream) {
        if (
          this.pc &&
          (this.pc.connectionState === 'failed' ||
            this.pc.connectionState === 'closed' ||
            this.pc.signalingState !== 'stable')
        ) {
          this.resetPeerConnectionOnly();
        }
        await this.negotiateOffer();
      }
      return;
    }

    if (typeof RTCPeerConnection === 'undefined') return;

    try {
      this.ensurePeerConnection();
      if (!this.pc) return;

      const polite = this.localSeat === 1;

      if (payload.signalType === 'offer') {
        const offerCollision =
          this.makingOffer || this.pc.signalingState !== 'stable';

        if (offerCollision) {
          if (!polite) {
            // Impolite peer (Seat 0) ignores colliding incoming offer; Seat 1 will answer Seat 0's offer
            return;
          }
          // Polite peer (Seat 1) rolls back its local offer so it can accept Seat 0's offer cleanly
          try {
            await this.pc.setLocalDescription({ type: 'rollback' });
          } catch {
            this.resetPeerConnectionOnly();
            this.ensurePeerConnection();
            if (!this.pc) return;
          }
        }

        await this.pc.setRemoteDescription(
          new RTCSessionDescription({ type: 'offer', sdp: payload.sdp })
        );
        await this.flushPendingIce();

        const answer = await this.pc.createAnswer();
        await this.pc.setLocalDescription(answer);
        if (answer.sdp) {
          this.callbacks.onSendSignal({ signalType: 'answer', sdp: answer.sdp });
        }
        return;
      }

      if (payload.signalType === 'answer') {
        if (this.pc.signalingState === 'have-local-offer') {
          await this.pc.setRemoteDescription(
            new RTCSessionDescription({ type: 'answer', sdp: payload.sdp })
          );
          await this.flushPendingIce();
        }
        return;
      }

      if (payload.signalType === 'ice' && payload.candidate) {
        if (this.pc.remoteDescription && this.pc.remoteDescription.type) {
          await this.pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
        } else {
          this.pendingIceCandidates.push(payload.candidate);
        }
      }
    } catch {
      // Recover cleanly from any transient signaling race without disrupting gameplay
    }
  }

  public close() {
    this.disposed = true;
    this.makingOffer = false;
    this.remoteSignalSpeaking = false;

    if (this.meterInterval !== null) {
      window.clearInterval(this.meterInterval);
      this.meterInterval = null;
    }

    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }

    this.resetPeerConnectionOnly();

    if (this.remoteAudioEl) {
      this.remoteAudioEl.pause();
      this.remoteAudioEl.srcObject = null;
      this.remoteAudioEl.remove();
      this.remoteAudioEl = null;
    }

    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }

    this.localAnalyser = null;
    this.remoteAnalyser = null;
    this.remoteStream = null;

    this.updateState({
      status: 'idle',
      micEnabled: false,
      hasMicTrack: false,
      localSpeaking: false,
      remoteSpeaking: false,
      errorMessage: null,
    });
  }

  private resetPeerConnectionOnly() {
    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.ontrack = null;
      this.pc.onconnectionstatechange = null;
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
    this.pendingIceCandidates = [];
  }

  private ensurePeerConnection() {
    if (this.pc || typeof RTCPeerConnection === 'undefined') return;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.pc = pc;

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.callbacks.onSendSignal({
          signalType: 'ice',
          candidate: {
            candidate: event.candidate.candidate,
            sdpMid: event.candidate.sdpMid,
            sdpMLineIndex: event.candidate.sdpMLineIndex,
            usernameFragment: event.candidate.usernameFragment,
          },
        });
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      this.remoteStream = stream;
      this.attachRemoteAudio(stream);
      this.attachRemoteAnalyser(stream);
    };

    pc.onconnectionstatechange = () => {
      if (!this.pc) return;
      const conn = this.pc.connectionState;
      if (conn === 'connected') {
        this.updateState({ status: 'connected', errorMessage: null });
      } else if (conn === 'connecting') {
        this.updateState({ status: 'connecting' });
      } else if (conn === 'failed' || conn === 'disconnected') {
        this.remoteSignalSpeaking = false;
        this.updateState({
          status: 'idle',
          remoteSpeaking: false,
        });
      }
    };

    // Attach already-acquired local audio tracks if present
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((track) => {
        pc.addTrack(track, this.localStream!);
      });
    }
  }

  private async negotiateOffer() {
    this.ensurePeerConnection();
    if (!this.pc) return;
    try {
      this.makingOffer = true;
      const offer = await this.pc.createOffer({ offerToReceiveAudio: true });
      if (!this.pc || this.disposed) return;
      await this.pc.setLocalDescription(offer);
      if (offer.sdp) {
        this.callbacks.onSendSignal({ signalType: 'offer', sdp: offer.sdp });
      }
    } catch {
      // Ignore transient offer failure
    } finally {
      this.makingOffer = false;
    }
  }

  private async flushPendingIce() {
    if (!this.pc || !this.pendingIceCandidates.length) return;
    const queue = this.pendingIceCandidates.splice(0);
    for (const cand of queue) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // ignore stale candidates
      }
    }
  }

  private attachRemoteAudio(stream: MediaStream) {
    if (typeof document === 'undefined') return;
    if (!this.remoteAudioEl) {
      const el = document.createElement('audio');
      el.autoplay = true;
      el.setAttribute('playsinline', 'true');
      el.style.display = 'none';
      el.muted = this.state.speakerMuted;
      document.body.appendChild(el);
      this.remoteAudioEl = el;
    }
    this.remoteAudioEl.srcObject = stream;
    this.remoteAudioEl.muted = this.state.speakerMuted;
    this.tryResumeRemotePlayback();
  }

  private tryResumeRemotePlayback() {
    if (!this.remoteAudioEl || !this.remoteStream) return;
    this.remoteAudioEl.play().catch(() => {
      // Will resume automatically on next user click (e.g., pit click or speaker toggle)
    });
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.audioCtx = new Ctx();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  private attachLocalAnalyser(stream: MediaStream) {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      this.localAnalyser = analyser;
      this.startMeterLoop();
    } catch {
      // ignore audio graph errors
    }
  }

  private attachRemoteAnalyser(stream: MediaStream) {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      this.remoteAnalyser = analyser;
      this.startMeterLoop();
    } catch {
      // ignore audio graph errors
    }
  }

  private computeRms(analyser: AnalyserNode): number {
    const data = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(data);
    let sumSq = 0;
    for (let i = 0; i < data.length; i++) {
      const norm = (data[i] - 128) / 128;
      sumSq += norm * norm;
    }
    return Math.sqrt(sumSq / data.length);
  }

  private startMeterLoop() {
    if (this.meterInterval !== null) return;
    const SPEAK_THRESHOLD = 0.024;

    this.meterInterval = window.setInterval(() => {
      if (this.disposed) return;

      let nextLocalSpeaking = false;
      if (this.localAnalyser && this.state.micEnabled) {
        nextLocalSpeaking = this.computeRms(this.localAnalyser) > SPEAK_THRESHOLD;
      }

      // Combine remote analyser energy with signaled mic_state so Chromium's WebRTC
      // AnalyserNode silence quirk never erases the opponent's real speaking state.
      let nextRemoteSpeaking = false;
      if (!this.state.speakerMuted) {
        const analyserSpeaking =
          this.remoteAnalyser !== null &&
          this.computeRms(this.remoteAnalyser) > SPEAK_THRESHOLD;
        nextRemoteSpeaking = this.remoteSignalSpeaking || analyserSpeaking;
      }

      const localChanged = nextLocalSpeaking !== this.state.localSpeaking;
      const remoteChanged = nextRemoteSpeaking !== this.state.remoteSpeaking;

      if (localChanged) {
        this.callbacks.onSendSignal({
          signalType: 'mic_state',
          muted: !this.state.micEnabled,
          speaking: nextLocalSpeaking,
        });
      }

      if (localChanged || remoteChanged) {
        this.updateState({
          localSpeaking: nextLocalSpeaking,
          remoteSpeaking: nextRemoteSpeaking,
        });
      }
    }, 120);
  }

  private updateState(partial: Partial<VoiceStateSnapshot>) {
    this.state = { ...this.state, ...partial };
    this.callbacks.onStateChange({ ...this.state });
  }
}
