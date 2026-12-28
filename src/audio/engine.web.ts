// src/audio/engine.web.ts
import {
    AudioInfoTelemetry,
    DspPreset,
    LokdinAudioEngine,
    OutputRoute,
    PlaybackState,
    Track,
} from './engineContract';

class WebMockAudioEngine implements LokdinAudioEngine {
  private isPlaying = false;
  private currentTrack: Track | null = null;
  private positionMs = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  private outputRoute: OutputRoute = 'usb_dac';
  private deviceName = 'Mock USB-C DAC (UAC 2.0)';
  private activePreset: DspPreset = {
    id: 'default-output',
    name: 'Flat Reference',
    scope: 'output',
    scopeKey: 'usb_dac',
    preampDb: 0,
    limiterEnabled: true,
    dvcEnabled: true,
    bands: [],
  };

  async loadTrack(track: Track): Promise<void> {
    this.currentTrack = track;
    this.positionMs = 0;
  }

  async play(): Promise<void> {
    if (!this.currentTrack || this.isPlaying) return;
    this.isPlaying = true;
    this.timer = setInterval(() => {
      if (!this.currentTrack) return;
      this.positionMs += 250;
      if (this.positionMs >= this.currentTrack.durationMs) {
        this.positionMs = 0;
      }
    }, 250);
  }

  async pause(): Promise<void> {
    this.isPlaying = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async seekTo(positionMs: number): Promise<void> {
    this.positionMs = Math.max(0, positionMs);
  }

  async applyPreset(preset: DspPreset, isProUnlocked: boolean): Promise<void> {
    // Enforce entitlement boundary outside DSP callback
    if (preset.scope === 'track' && !isProUnlocked) {
      console.warn('[Lokdin] Per-track overrides require Lock-In Pro.');
      return;
    }
    this.activePreset = preset;
  }

  simulateRouteChange(route: OutputRoute, deviceName: string): void {
    this.outputRoute = route;
    this.deviceName = deviceName;
  }

  async getAudioInfo(): Promise<AudioInfoTelemetry> {
    const srcRate = this.currentTrack?.sampleRateHz ?? 44100;
    const srcDepth = this.currentTrack?.bitDepth ?? 16;
    // Simulate Android AudioFlinger resampling on speaker/BT vs bit-perfect on USB DAC
    const isResampled = this.outputRoute === 'speaker' || this.outputRoute === 'bluetooth';
    const outRate = isResampled ? 48000 : srcRate;

    return {
      sourceSampleRateHz: srcRate,
      sourceBitDepth: srcDepth,
      outputSampleRateHz: outRate,
      outputBitDepth: this.outputRoute === 'usb_dac' ? 32 : 24,
      outputRoute: this.outputRoute,
      deviceName: this.deviceName,
      isResampled,
      dvcActive: this.activePreset.dvcEnabled && this.outputRoute !== 'cast',
      limiterActive: this.activePreset.limiterEnabled,
      activePresetScope: this.activePreset.scope,
    };
  }

  async getPlaybackState(): Promise<PlaybackState> {
    return {
      isPlaying: this.isPlaying,
      currentTrack: this.currentTrack,
      positionMs: this.positionMs,
      durationMs: this.currentTrack?.durationMs ?? 0,
    };
  }
}

export const audioEngine: LokdinAudioEngine = new WebMockAudioEngine();