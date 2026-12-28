import { requireOptionalNativeModule } from 'expo-modules-core';
import type {
    AudioApiMode,
    AudioInfoSnapshot,
    ChannelMode,
    DspProfile,
    EqBand,
    FilterType,
    LokdinAudioEngineContract,
    MusicFolder,
    PeakTelemetry,
    PlaybackSnapshot,
    RepeatMode,
    ReverbSettings,
    ScannedTrack,
    StreamEntry,
    ToneControl,
} from './engineContract';

const NativeLokdin = requireOptionalNativeModule<any>('LokdinAudio');

const FILTER_TYPE_CODE: Record<FilterType, number> = {
  peaking: 0,
  lowShelf: 1,
  highShelf: 2,
  lowPass: 3,
  highPass: 4,
  bandPass: 5,
};

const CHANNEL_MODE_CODE: Record<ChannelMode, number> = {
  lr: 0,
  left: 1,
  right: 2,
};

const AUDIO_API_CODE: Record<AudioApiMode, number> = {
  auto: 0,
  aaudio: 1,
  opensles: 2,
};

const REPEAT_MODE_CODE: Record<RepeatMode, number> = {
  off: 0,
  one: 1,
  all: 2,
};

async function safeCall<T>(method: string, args: any[], fallback: T): Promise<T> {
  const fn = NativeLokdin?.[method];
  if (typeof fn !== 'function') return fallback;
  try {
    return await fn(...args);
  } catch (err) {
    console.warn(`[LokdinAudio] ${method} failed:`, err);
    return fallback;
  }
}

export const audioEngine: LokdinAudioEngineContract = {
  // --- Transport & Gapless Queue ---
  async loadTrack(uri) {
    await safeCall('loadTrack', [uri], undefined);
  },

  async setQueue(uris, startIndex) {
    await safeCall('setQueue', [uris, startIndex], undefined);
  },

  async play() {
    await safeCall('play', [], undefined);
  },

  async pause() {
    await safeCall('pause', [], undefined);
  },

  async seekTo(positionMs) {
    await safeCall('seekTo', [positionMs], undefined);
  },

  async skipNext() {
    await safeCall('skipNext', [], undefined);
  },

  async skipPrevious() {
    await safeCall('skipPrevious', [], undefined);
  },

  async setPlaybackSpeed(speed, pitch = 1.0) {
    await safeCall('setPlaybackSpeed', [speed, pitch], undefined);
  },

  async setRepeatMode(mode) {
    await safeCall('setRepeatMode', [REPEAT_MODE_CODE[mode]], undefined);
  },

  // --- Hardware & Routing ---
  async setOutputOptions(api, exclusive, bufferBurstMultiplier) {
    await safeCall(
      'setOutputOptions',
      [AUDIO_API_CODE[api], exclusive, bufferBurstMultiplier],
      undefined
    );
  },

  async setAudioFocusEnabled(enabled) {
    await safeCall('setAudioFocusEnabled', [enabled], undefined);
  },

  async setResumeOnConnect(wired, bluetooth, usb) {
    await safeCall('setResumeOnConnect', [wired, bluetooth, usb], undefined);
  },

  // --- Telemetry & Visualizers ---
  async getPlaybackSnapshot(): Promise<PlaybackSnapshot> {
    const res = await safeCall('getPlaybackSnapshot', [], null);
    return {
      isPlaying: Boolean(res?.isPlaying),
      positionMs: Number(res?.positionMs ?? 0),
      durationMs: Number(res?.durationMs ?? 0),
      currentIndex: Number(res?.currentIndex ?? 0),
    };
  },

  async getAudioInfo(): Promise<AudioInfoSnapshot> {
    const res = await safeCall('getAudioInfoSnapshot', [], null);
    return {
      sourceSampleRateHz: Number(res?.sourceSampleRateHz ?? 44100),
      sourceBitDepth: Number(res?.sourceBitDepth ?? 16),
      outputSampleRateHz: Number(res?.outputSampleRateHz ?? 48000),
      outputBitDepth: Number(res?.outputBitDepth ?? 32),
      outputRoute: res?.outputRoute ?? 'speaker',
      deviceName: res?.deviceName ?? 'Phone Speaker',
      audioApi: res?.audioApi ?? 'Oboe Auto',
      isResampled: Boolean(res?.isResampled ?? true),
    };
  },

  async getPeakAndOverload(): Promise<PeakTelemetry> {
    const res = await safeCall('getPeakAndOverload', [], null);
    return {
      peakL: Number(res?.peakL ?? 0),
      peakR: Number(res?.peakR ?? 0),
      overloaded: Boolean(res?.overloaded ?? false),
    };
  },

  async getVisualizerSamples(): Promise<number[]> {
    return safeCall<number[]>('getVisualizerSamples', [], new Array(64).fill(0));
  },

  // --- 64-Bit C++ DSP ---
  async startEngine(sampleRate = 0) {
    return safeCall<boolean>('startEngine', [sampleRate], false);
  },

  async stopEngine() {
    await safeCall('stopEngine', [], undefined);
  },

  async setPreampDb(db) {
    await safeCall('setPreampDb', [db], undefined);
  },

  async setReplayGainDb(db) {
    await safeCall('setReplayGainDb', [db], undefined);
  },

  async setHeadroomDb(db) {
    await safeCall('setHeadroomDb', [db], undefined);
  },

  async setLimiterEnabled(enabled) {
    await safeCall('setLimiterEnabled', [enabled], undefined);
  },

  async setTestToneEnabled(enabled) {
    await safeCall('setTestToneEnabled', [enabled], undefined);
  },

  async updateBand(band: EqBand) {
    await safeCall(
      'updateBand',
      [
        band.index,
        FILTER_TYPE_CODE[band.type],
        band.freqHz,
        band.gainDb,
        band.q,
        band.enabled,
        CHANNEL_MODE_CODE[band.channel],
      ],
      undefined
    );
  },

  async setToneBass(tone: ToneControl) {
    await safeCall('setToneBass', [tone.freqHz, tone.gainDb, tone.q, tone.enabled], undefined);
  },

  async setToneTreble(tone: ToneControl) {
    await safeCall('setToneTreble', [tone.freqHz, tone.gainDb, tone.q, tone.enabled], undefined);
  },

  async setStereoX(width) {
    await safeCall('setStereoX', [width], undefined);
  },

  async setMono(enabled) {
    await safeCall('setMono', [enabled], undefined);
  },

  async setBalance(balance) {
    await safeCall('setBalance', [balance], undefined);
  },

  async setReverb(reverb: ReverbSettings) {
    await safeCall(
      'setReverb',
      [reverb.enabled, reverb.roomSize, reverb.damping, reverb.wetMix, reverb.width],
      undefined
    );
  },

  async applyDspProfile(profile: DspProfile) {
    await Promise.all([
      this.setPreampDb(profile.preampDb),
      this.setReplayGainDb(profile.replayGainDb),
      this.setHeadroomDb(profile.headroomDb),
      this.setLimiterEnabled(profile.limiterEnabled),
      this.setToneBass(profile.bassTone),
      this.setToneTreble(profile.trebleTone),
      this.setStereoX(profile.stereoX),
      this.setMono(profile.mono),
      this.setBalance(profile.balance),
      this.setReverb(profile.reverb),
      ...profile.bands.map((b) => this.updateBand(b)),
    ]);
  },

  // --- Library, CUE, Lyrics & Playlists ---
  async getMusicFolders(): Promise<MusicFolder[]> {
    return safeCall<MusicFolder[]>('getMusicFolders', [], []);
  },

  async scanLibrary(allowedFolders, minDurationMs = 5000): Promise<ScannedTrack[]> {
    return safeCall<ScannedTrack[]>('scanLibrary', [allowedFolders, minDurationMs], []);
  },

  async parseCueFile(cuePath): Promise<ScannedTrack[]> {
    return safeCall<ScannedTrack[]>('parseCueFile', [cuePath], []);
  },

  async getSidecarLyrics(trackPath) {
    return safeCall<string | null>('getSidecarLyrics', [trackPath], null);
  },

  async getEmbeddedArtworkBase64(uri) {
    return safeCall<string | null>('getEmbeddedArtworkBase64', [uri], null);
  },

  async parsePlaylistContent(content): Promise<StreamEntry[]> {
    return safeCall<StreamEntry[]>('parsePlaylistContent', [content], []);
  },

  async readTextFile(filePath) {
    return safeCall<string | null>('readTextFile', [filePath], null);
  },

  async writeTextFile(filePath, content) {
    return safeCall<boolean>('writeTextFile', [filePath, content], false);
  },
};

/**
 * Resolves active DSP profile using strict precedence:
 * Output -> Device -> Per-Track override.
 */
export function resolveActiveDspProfile(
  profiles: DspProfile[],
  outputRoute: string,
  deviceName: string,
  trackId?: string
): DspProfile | undefined {
  if (trackId) {
    const trackMatch = profiles.find((p) => p.scope === 'track' && p.scopeKey === trackId);
    if (trackMatch) return trackMatch;
  }
  const deviceMatch = profiles.find(
    (p) => p.scope === 'device' && p.scopeKey.toLowerCase() === deviceName.toLowerCase()
  );
  if (deviceMatch) return deviceMatch;

  return profiles.find((p) => p.scope === 'output' && p.scopeKey === outputRoute);
}