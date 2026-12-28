// src/audio/engine.ts
import { requireNativeModule } from 'expo-modules-core';
import {
    AudioInfoTelemetry,
    DspPreset,
    LokdinAudioEngine,
    PlaybackState,
    Track,
} from './engineContract';

const NativeLokdin = requireNativeModule('LokdinAudio');

let loadedTrack: Track | null = null;
let activeScope: 'output' | 'device' | 'track' = 'output';
let limiterOn = true;

export const audioEngine: LokdinAudioEngine = {
  async loadTrack(track: Track) {
    loadedTrack = track;
    await NativeLokdin.loadTrack(track.uri);
  },

  async play() {
    await NativeLokdin.play();
  },

  async pause() {
    await NativeLokdin.pause();
  },

  async seekTo(positionMs: number) {
    await NativeLokdin.seekTo(positionMs);
  },

  async applyPreset(preset: DspPreset, isProUnlocked: boolean) {
    if (preset.scope === 'track' && !isProUnlocked) return;
    activeScope = preset.scope;
    limiterOn = preset.limiterEnabled;

    await NativeLokdin.setPreampDb(preset.preampDb);
    await NativeLokdin.setLimiterEnabled(preset.limiterEnabled);

    const typeMap = {
      peaking: 0,
      lowshelf: 1,
      highshelf: 2,
      lowpass: 3,
      highpass: 4,
    };
    const chMap = { LR: 0, L: 1, R: 2 };

    for (let i = 0; i < preset.bands.length; i++) {
      const b = preset.bands[i];
      await NativeLokdin.updateBand(
        i,
        typeMap[b.type],
        b.frequencyHz,
        b.gainDb,
        b.q,
        b.enabled,
        chMap[b.channel]
      );
    }
  },

  async getAudioInfo(): Promise<AudioInfoTelemetry> {
    const snap = await NativeLokdin.getAudioInfoSnapshot();
    return {
      sourceSampleRateHz: snap.sourceSampleRateHz,
      sourceBitDepth: snap.sourceBitDepth,
      outputSampleRateHz: snap.outputSampleRateHz,
      outputBitDepth: snap.outputBitDepth,
      outputRoute: 'speaker',
      deviceName: 'Android Oboe DSP',
      isResampled: snap.isResampled,
      dvcActive: true,
      limiterActive: limiterOn,
      activePresetScope: activeScope,
    };
  },

  async getPlaybackState(): Promise<PlaybackState> {
    const snap = await NativeLokdin.getPlaybackSnapshot();
    return {
      isPlaying: snap.isPlaying,
      currentTrack: loadedTrack,
      positionMs: snap.positionMs,
      durationMs: snap.durationMs,
    };
  },
};