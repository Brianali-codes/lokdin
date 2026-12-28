// src/audio/engine.ts
import { LokdinAudioEngine } from './engineContract';

// TODO: Bind to modules/lokdin-audio Kotlin MediaLibraryService + Oboe JNI
export const audioEngine: LokdinAudioEngine = {
  async loadTrack() {},
  async play() {},
  async pause() {},
  async seekTo() {},
  async applyPreset() {},
  async getAudioInfo() {
    return {
      sourceSampleRateHz: 44100,
      sourceBitDepth: 16,
      outputSampleRateHz: 48000,
      outputBitDepth: 24,
      outputRoute: 'speaker',
      deviceName: 'Android Native (Stub)',
      isResampled: true,
      dvcActive: false,
      limiterActive: true,
      activePresetScope: 'output',
    };
  },
  async getPlaybackState() {
    return { isPlaying: false, currentTrack: null, positionMs: 0, durationMs: 0 };
  },
};