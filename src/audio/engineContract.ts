// src/audio/engineContract.ts

export type EqFilterType =
  | 'peaking'
  | 'low_shelf'
  | 'high_shelf'
  | 'low_pass'
  | 'high_pass'
  | 'band_pass';

export type EqChannelMode = 'lr' | 'left' | 'right' | 'mid' | 'side';
export type OutputRoute = 'speaker' | 'wired' | 'bluetooth' | 'usb';
export type AudioApiMode = 'auto' | 'aaudio' | 'opensles';
export type FadeCurveType = 'linear' | 'equal_power' | 'exponential';

export interface EqBand {
  index: number;
  type: EqFilterType;
  freqHz: number;
  gainDb: number;
  q: number;
  enabled: boolean;
  channel: EqChannelMode;
}

export interface ToneControl {
  freqHz: number;
  gainDb: number;
  q: number;
  enabled: boolean;
}

export interface ReverbSettings {
  enabled: boolean;
  roomSize: number; // 0..1
  damping: number;  // 0..1
  wetMix: number;   // 0..1
  width: number;    // 0..1
}

export interface SubBassSynthSettings {
  drive: number;    // 0..1
  subMix: number;   // 0..1
  cutoffHz: number; // 35..140
}

export interface AnalogColorSettings {
  tubeDrive: number;  // 0..1
  tapeDrive: number;  // 0..1
  exciterMix: number; // 0..1
}

export interface MultibandCompSettings {
  lowThreshDb: number;  // -40..0
  midThreshDb: number;  // -40..0
  highThreshDb: number; // -40..0
  ratio: number;        // 1..12
  makeupDb: number;     // -6..12
  mix: number;          // 0..1
}

export interface SpatialFxSettings {
  crossfeedAmount: number; // 0..1 (BS2B)
  haasMs: number;          // -30..+30
  invertL: boolean;
  invertR: boolean;
}

export interface FullDspState {
  id: string;
  name: string;
  scope: 'output' | 'device' | 'track' | 'custom';
  scopeKey: string; // e.g. 'bluetooth', 'bluetooth:aa:bb:cc', or trackId
  eqEnabled: boolean;
  preampDb: number;
  headroomDb: number;
  limiterEnabled: boolean;
  bands: EqBand[];
  bassTone: ToneControl;
  trebleTone: ToneControl;
  stereoX: number;
  mono: boolean;
  balance: number;
  reverb: ReverbSettings;
  subBass: SubBassSynthSettings;
  analogColor: AnalogColorSettings;
  multibandComp: MultibandCompSettings;
  spatialFx: SpatialFxSettings;
  loudness: number;
  dcBlocker: boolean;
  dither: boolean;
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
  deviceId: string;
  supportedSampleRates: number[];
  audioApi: string;
  isResampled: boolean;
}

export interface BluetoothCodecInfo {
  connected: boolean;
  deviceName: string;
  codecName: string;
  sampleRateHz: number;
  bitsPerSample: number;
  channelMode: string;
  supportedEncodings: string[];
  supportedSampleRates: number[];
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

export interface DetailedTrackInfo {
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  composer: string;
  genre: string;
  year: number;
  trackNumber: string;
  discNumber: string;
  bitrate: number;
  durationMs: number;
  mimeType: string;
  sampleRateHz: number;
  bitsPerSample: number;
  hasEmbeddedArt: boolean;
  fileSizeBytes: number;
  path: string;
}

export interface StreamEntry {
  title: string;
  uri: string;
}

export interface NotificationTrackMeta {
  uri: string;
  title: string;
  artist: string;
  album: string;
  artworkUri?: string | null;
}

export interface LokdinAudioEngineContract {
  // Transport & Media3 Notification Queue
  loadTrack(uri: string): Promise<void>;
  loadTrackWithMetadata(track: NotificationTrackMeta): Promise<void>;
  setQueue(uris: string[], startIndex: number): Promise<void>;
  setQueueWithMetadata(tracks: NotificationTrackMeta[], startIndex: number): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seekTo(positionMs: number): Promise<void>;
  skipNext(): Promise<void>;
  skipPrevious(): Promise<void>;
  setPlaybackSpeed(speed: number, pitch?: number): Promise<void>;
  setRepeatMode(mode: 0 | 1 | 2): Promise<void>;
  setShuffleEnabled?(enabled: boolean): Promise<void>;
  setFavoriteState?(isFavorite: boolean): Promise<void>;
  consumeFavoriteToggle?(): Promise<string | null>;
  hasAllFilesAccess?(): Promise<boolean>;
  requestAllFilesAccess?(): Promise<boolean>;
  setFadeRamp(targetGain: number, durationMs: number, curve?: FadeCurveType): Promise<void>;
  setCrossfade(durationMs: number, curve: FadeCurveType): Promise<void>;
  getCrossfadeMs(): number;

  // Hardware Output & Routing
  setOutputOptions(api: AudioApiMode, exclusive: boolean, bufferBurstMultiplier: number): Promise<void>;
  setHiResRateMatch(enabled: boolean): Promise<void>;
  setAudioFocusEnabled(enabled: boolean): Promise<void>;
  setResumeOnConnect(wired: boolean, bluetooth: boolean, usb: boolean): Promise<void>;

  // Telemetry & Hardware Inspectors
  getPlaybackSnapshot(): Promise<PlaybackSnapshot>;
  getAudioInfo(): Promise<AudioInfoSnapshot>;
  getBluetoothCodecInfo(): Promise<BluetoothCodecInfo>;
  getPeakAndOverload(): Promise<PeakTelemetry>;
  getVisualizerSamples(): Promise<number[]>;

  // Core 64-Bit C++ DSP
  startEngine(sampleRate?: number): Promise<boolean>;
  stopEngine(): Promise<void>;
  setPreampDb(db: number): Promise<void>;
  setReplayGainDb(db: number): Promise<void>;
  setHeadroomDb(db: number): Promise<void>;
  setLimiterEnabled(enabled: boolean): Promise<void>;
  setTestToneEnabled(enabled: boolean): Promise<void>;
  setSoftwareVolume(linearGain: number): Promise<void>;
  updateBand(band: EqBand): Promise<void>;
  setToneBass(tone: ToneControl): Promise<void>;
  setToneTreble(tone: ToneControl): Promise<void>;
  setStereoX(width: number): Promise<void>;
  setMono(enabled: boolean): Promise<void>;
  setBalance(balance: number): Promise<void>;
  setReverb(reverb: ReverbSettings): Promise<void>;

  // Block 1 Advanced C++ DSP
  setSubBassSynth(settings: SubBassSynthSettings): Promise<void>;
  setAnalogColor(settings: AnalogColorSettings): Promise<void>;
  setMultibandComp(settings: MultibandCompSettings): Promise<void>;
  setSpatialFx(settings: SpatialFxSettings): Promise<void>;
  setLoudness(amount: number): Promise<void>;
  setOutputHygiene(dcBlocker: boolean, dither: boolean): Promise<void>;
  setDspBypass(bypass: boolean, loudnessMatched: boolean): Promise<void>;
  applyFullDspState(state: FullDspState): Promise<void>;

  // Library, Tag Editor, Lyrics, ReplayGain & Persistent App Storage
  getMusicFolders(): Promise<MusicFolder[]>;
  scanLibrary(allowedFolders: string[], minDurationMs?: number): Promise<ScannedTrack[]>;
  getSidecarLyrics(trackPath: string): Promise<string | null>;
  saveSidecarLyrics(trackPath: string, lrcContent: string): Promise<boolean>;
  getDetailedTrackInfo(uri: string, path: string): Promise<DetailedTrackInfo | null>;
  updateTrackMetadata(
    uri: string,
    path: string,
    patch: { title?: string; artist?: string; album?: string; genre?: string; year?: number }
  ): Promise<boolean>;
  getEmbeddedArtworkBase64(uri: string): Promise<string | null>;
  readReplayGainDb(trackPath: string, preferAlbum?: boolean): Promise<number | null>;
  parsePlaylistStreams(content: string): Promise<StreamEntry[]>;
  writeAppFile(fileName: string, content: string): Promise<boolean>;
  readAppFile(fileName: string): Promise<string | null>;
}