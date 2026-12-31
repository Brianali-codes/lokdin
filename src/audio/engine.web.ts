let activeCrossfadeMs = 0;
// src/audio/engine.web.ts
import type {
  AudioInfoSnapshot,
  BluetoothCodecInfo,
  LokdinAudioEngineContract,
  MusicFolder,
  PeakTelemetry,
  PlaybackSnapshot,
  ScannedTrack,
  StreamEntry,
} from './engineContract';

let isPlaying = false;
let positionMs = 0;
const durationMs = 240000;
let currentIndex = 0;
const memFiles = new Map<string, string>();

export const audioEngine: LokdinAudioEngineContract = {
  async loadTrack() {
    positionMs = 0;
  },
  async loadTrackWithMetadata() {
    positionMs = 0;
  },
  async setQueue(_uris, startIndex) {
    currentIndex = startIndex;
    positionMs = 0;
  },
  async setQueueWithMetadata(_tracks, startIndex) {
    currentIndex = startIndex;
    positionMs = 0;
  },
  async play() {
    isPlaying = true;
  },
  async pause() {
    isPlaying = false;
  },
  async seekTo(ms) {
    positionMs = Math.max(0, Math.min(durationMs, ms));
  },
  async skipNext() {
    currentIndex += 1;
    positionMs = 0;
  },
  async skipPrevious() {
    currentIndex = Math.max(0, currentIndex - 1);
    positionMs = 0;
  },
  async setPlaybackSpeed() {},
  async setRepeatMode() {},
  async setShuffleEnabled() {},
  async setFavoriteState() {},
  async consumeFavoriteToggle() { return null; },
  async hasAllFilesAccess() { return true; },
  async requestAllFilesAccess() { return true; },
  async setFadeRamp() {},
  async setCrossfade(durationMs) { activeCrossfadeMs = Math.max(0, Math.min(12000, Math.round(durationMs))); },
  getCrossfadeMs() { return activeCrossfadeMs; },

  async setOutputOptions() {},
  async setHiResRateMatch() {},
  async setAudioFocusEnabled() {},
  async setResumeOnConnect() {},

  async getPlaybackSnapshot(): Promise<PlaybackSnapshot> {
    if (isPlaying) positionMs = (positionMs + 250) % durationMs;
    return { isPlaying, positionMs, durationMs, currentIndex };
  },
  async getAudioInfo(): Promise<AudioInfoSnapshot> {
    return {
      sourceSampleRateHz: 96000,
      sourceBitDepth: 24,
      outputSampleRateHz: 96000,
      outputBitDepth: 32,
      outputRoute: 'usb',
      deviceName: 'Web Mock DAC',
      deviceId: 'usb:web-mock',
      supportedSampleRates: [44100, 48000, 96000, 192000],
      audioApi: 'WebAudio',
      isResampled: false,
    };
  },
  async getBluetoothCodecInfo(): Promise<BluetoothCodecInfo> {
    return {
      connected: false,
      deviceName: 'None',
      codecName: 'Not Connected',
      sampleRateHz: 48000,
      bitsPerSample: 16,
      channelMode: 'Stereo',
      supportedEncodings: [],
      supportedSampleRates: [],
    };
  },
  async getPeakAndOverload(): Promise<PeakTelemetry> {
    return { peakL: isPlaying ? 0.45 : 0, peakR: isPlaying ? 0.42 : 0, overloaded: false };
  },
  async getVisualizerSamples(): Promise<number[]> {
    return new Array(64).fill(0);
  },

  async startEngine() {
    return true;
  },
  async stopEngine() {},
  async setPreampDb() {},
  async setReplayGainDb() {},
  async setHeadroomDb() {},
  async setLimiterEnabled() {},
  async setTestToneEnabled() {},
  async setSoftwareVolume() {},
  async updateBand() {},
  async setToneBass() {},
  async setToneTreble() {},
  async setStereoX() {},
  async setMono() {},
  async setBalance() {},
  async setReverb() {},

  async setSubBassSynth() {},
  async setAnalogColor() {},
  async setMultibandComp() {},
  async setSpatialFx() {},
  async setLoudness() {},
  async setOutputHygiene() {},
  async setDspBypass() {},
  async applyFullDspState() {},

  async getMusicFolders(): Promise<MusicFolder[]> {
    return [];
  },
  async scanLibrary(): Promise<ScannedTrack[]> {
    return [];
  },
  async getSidecarLyrics() {
    return null;
  },
  async saveSidecarLyrics() {
    return true;
  },
  async getDetailedTrackInfo() {
    return null;
  },
  async updateTrackMetadata() {
    return false;
  },
  async getEmbeddedArtworkBase64() {
    return null;
  },
  async readReplayGainDb() {
    return null;
  },
  async parsePlaylistStreams(): Promise<StreamEntry[]> {
    return [];
  },
  async writeAppFile(fileName, content) {
    memFiles.set(fileName, content);
    return true;
  },
  async readAppFile(fileName) {
    return memFiles.get(fileName) ?? null;
  },
};