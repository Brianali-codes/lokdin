export type FilterType =
  | 'peaking'
  | 'lowShelf'
  | 'highShelf'
  | 'lowPass'
  | 'highPass'
  | 'bandPass';

export type ChannelMode = 'lr' | 'left' | 'right';
export type OutputRoute = 'speaker' | 'wired' | 'bluetooth' | 'usb';
export type AudioApiMode = 'auto' | 'aaudio' | 'opensles';
export type RepeatMode = 'off' | 'one' | 'all';

export interface EqBand {
  index: number;
  type: FilterType;
  freqHz: number;
  gainDb: number;
  q: number;
  enabled: boolean;
  channel: ChannelMode;
}

export interface ToneControl {
  freqHz: number;
  gainDb: number;
  q: number;
  enabled: boolean;
}

export interface ReverbSettings {
  enabled: boolean;
  presetName: 'Custom' | 'Small Room' | 'Hall' | 'Cathedral' | 'Stadium';
  roomSize: number; // 0..1
  damping: number;  // 0..1
  wetMix: number;   // 0..1
  width: number;    // 0..1
}

export interface DspProfile {
  id: string;
  name: string;
  scope: 'output' | 'device' | 'track';
  scopeKey: string; // e.g. 'bluetooth', 'WH-1000XM5', or trackId
  mode: 'graphic' | 'parametric';
  preampDb: number;
  replayGainDb: number;
  headroomDb: number;
  limiterEnabled: boolean;
  bassTone: ToneControl;
  trebleTone: ToneControl;
  stereoX: number;  // 0..2 (1.0 = normal)
  mono: boolean;
  balance: number;  // -1..1 (0 = center)
  reverb: ReverbSettings;
  bands: EqBand[];
}

export interface PlaybackSnapshot {
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  currentIndex: number;
}

export interface AudioInfoSnapshot {
  sourceSampleRateHz: number;
  sourceBitDepth: number;
  outputSampleRateHz: number;
  outputBitDepth: number;
  outputRoute: OutputRoute;
  deviceName: string;
  audioApi: string;
  isResampled: boolean;
}

export interface PeakTelemetry {
  peakL: number;
  peakR: number;
  overloaded: boolean;
}

export interface MusicFolder {
  path: string;
  name: string;
  trackCount: number;
}

export interface ScannedTrack {
  id: string;
  uri: string;
  path: string;
  fileName?: string;
  folderPath: string;
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  composer?: string;
  genre?: string;
  year?: number;
  trackNumber: number;
  discNumber?: number;
  durationMs: number;
  dateAdded?: number;
  dateModified?: number;
  sizeBytes?: number;
  mimeType?: string;
  bitrate?: number;
  artworkUri?: string | null;
  isCueTrack: boolean;
  cuePath?: string;
  startMs?: number;
  endMs?: number;
}

export interface StreamEntry {
  title: string;
  uri: string;
}

export interface LokdinAudioEngineContract {
  // Transport & Gapless Queue
  loadTrack(uri: string): Promise<void>;
  setQueue(uris: string[], startIndex: number): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seekTo(positionMs: number): Promise<void>;
  skipNext(): Promise<void>;
  skipPrevious(): Promise<void>;
  setPlaybackSpeed(speed: number, pitch?: number): Promise<void>;
  setRepeatMode(mode: RepeatMode): Promise<void>;

  // Hardware & Routing
  setOutputOptions(api: AudioApiMode, exclusive: boolean, bufferBurstMultiplier: number): Promise<void>;
  setAudioFocusEnabled(enabled: boolean): Promise<void>;
  setResumeOnConnect(wired: boolean, bluetooth: boolean, usb: boolean): Promise<void>;

  // Telemetry & Visualizers
  getPlaybackSnapshot(): Promise<PlaybackSnapshot>;
  getAudioInfo(): Promise<AudioInfoSnapshot>;
  getPeakAndOverload(): Promise<PeakTelemetry>;
  getVisualizerSamples(): Promise<number[]>;

  // 64-Bit C++ DSP
  startEngine(sampleRate?: number): Promise<boolean>;
  stopEngine(): Promise<void>;
  setPreampDb(db: number): Promise<void>;
  setReplayGainDb(db: number): Promise<void>;
  setHeadroomDb(db: number): Promise<void>;
  setLimiterEnabled(enabled: boolean): Promise<void>;
  setTestToneEnabled(enabled: boolean): Promise<void>;
  updateBand(band: EqBand): Promise<void>;
  setToneBass(tone: ToneControl): Promise<void>;
  setToneTreble(tone: ToneControl): Promise<void>;
  setStereoX(width: number): Promise<void>;
  setMono(enabled: boolean): Promise<void>;
  setBalance(balance: number): Promise<void>;
  setReverb(reverb: ReverbSettings): Promise<void>;
  applyDspProfile(profile: DspProfile): Promise<void>;

  // Library, CUE, Lyrics & Playlists
  getMusicFolders(): Promise<MusicFolder[]>;
  scanLibrary(allowedFolders: string[], minDurationMs?: number): Promise<ScannedTrack[]>;
  parseCueFile(cuePath: string): Promise<ScannedTrack[]>;
  getSidecarLyrics(trackPath: string): Promise<string | null>;
  getEmbeddedArtworkBase64(uri: string): Promise<string | null>;
  parsePlaylistContent(content: string): Promise<StreamEntry[]>;
  readTextFile(filePath: string): Promise<string | null>;
  writeTextFile(filePath: string, content: string): Promise<boolean>;
}