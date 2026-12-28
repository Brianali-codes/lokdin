// src/audio/engineContract.ts

export type OutputRoute = 'speaker' | 'wired' | 'bluetooth' | 'usb_dac' | 'cast';
export type PresetScope = 'output' | 'device' | 'track';
export type FilterType = 'peaking' | 'lowshelf' | 'highshelf' | 'lowpass' | 'highpass';

export interface Track {
  uri: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  format: 'FLAC' | 'OPUS' | 'MP3' | 'WAV' | 'ALAC';
  sampleRateHz: number;
  bitDepth: number;
}

export interface ParametricBand {
  id: string;
  enabled: boolean;
  frequencyHz: number;
  gainDb: number;
  q: number;
  type: FilterType;
  channel: 'LR' | 'L' | 'R';
}

export interface DspPreset {
  id: string;
  name: string;
  scope: PresetScope;
  scopeKey: string;
  preampDb: number;
  limiterEnabled: boolean;
  dvcEnabled: boolean;
  bands: ParametricBand[];
}

export interface AudioInfoTelemetry {
  sourceSampleRateHz: number;
  sourceBitDepth: number;
  outputSampleRateHz: number;
  outputBitDepth: number;
  outputRoute: OutputRoute;
  deviceName: string;
  isResampled: boolean;
  dvcActive: boolean;
  limiterActive: boolean;
  activePresetScope: PresetScope;
}

export interface PlaybackState {
  isPlaying: boolean;
  currentTrack: Track | null;
  positionMs: number;
  durationMs: number;
}

export interface LokdinAudioEngine {
  loadTrack(track: Track): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seekTo(positionMs: number): Promise<void>;
  applyPreset(preset: DspPreset, isProUnlocked: boolean): Promise<void>;
  getAudioInfo(): Promise<AudioInfoTelemetry>;
  getPlaybackState(): Promise<PlaybackState>;
  // Helper for testing route changes in web mock
  simulateRouteChange?(route: OutputRoute, deviceName: string): void;
}