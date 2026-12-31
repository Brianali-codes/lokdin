let activeCrossfadeMs = 0;
// src/audio/engine.ts
import { requireNativeModule } from 'expo';
import type {
  AudioApiMode,
  AudioInfoSnapshot,
  BluetoothCodecInfo,
  DetailedTrackInfo,
  EqChannelMode,
  EqFilterType,
  FadeCurveType,
  FullDspState,
  LokdinAudioEngineContract,
  MusicFolder,
  PeakTelemetry,
  PlaybackSnapshot,
  ScannedTrack,
  StreamEntry,
} from './engineContract';

const NativeLokdin = requireNativeModule('LokdinAudio');

const FILTER_TYPE_CODE: Record<EqFilterType, number> = {
  peaking: 0,
  low_shelf: 1,
  high_shelf: 2,
  low_pass: 3,
  high_pass: 4,
  band_pass: 5,
};

const CHANNEL_CODE: Record<EqChannelMode, number> = {
  lr: 0,
  left: 1,
  right: 2,
  mid: 3,
  side: 4,
};

const AUDIO_API_CODE: Record<AudioApiMode, number> = {
  auto: 0,
  aaudio: 1,
  opensles: 2,
};

const FADE_CURVE_CODE: Record<FadeCurveType, number> = {
  linear: 0,
  equal_power: 1,
  exponential: 2,
};

export const audioEngine: LokdinAudioEngineContract = {
  // --- Transport & Media3 Notification Queue ---
  async loadTrack(uri) {
    await NativeLokdin.loadTrack(uri);
  },

  async loadTrackWithMetadata(meta) { await NativeLokdin?.loadTrackWithMetadata?.({ uri: meta.uri, title: meta.title, artist: meta.artist, album: meta.album, artworkUri: meta.artworkUri ?? null }); },

  async setQueue(uris, startIndex) {
    await NativeLokdin.setQueue(uris, startIndex);
  },

  async setQueueWithMetadata(tracks, startIndex) {
    if (NativeLokdin.setQueueWithMetadata) {
      await NativeLokdin.setQueueWithMetadata(
        tracks.map((t) => ({
          uri: t.uri,
          title: t.title,
          artist: t.artist,
          album: t.album,
          artworkUri: t.artworkUri ?? null,
        })),
        startIndex
      );
    } else {
      await NativeLokdin.setQueue(
        tracks.map((t) => t.uri),
        startIndex
      );
    }
  },

  async play() {
    await NativeLokdin.play();
  },

  async pause() {
    await NativeLokdin.pause();
  },

  async seekTo(positionMs) {
    await NativeLokdin.seekTo(positionMs);
  },

  async skipNext() {
    await NativeLokdin.skipNext();
  },

  async skipPrevious() {
    await NativeLokdin.skipPrevious();
  },

  async setPlaybackSpeed(speed, pitch = 1.0) {
    await NativeLokdin.setPlaybackSpeed(speed, pitch);
  },

  async setRepeatMode(mode) {
    await NativeLokdin.setRepeatMode(mode);
  },
  async setShuffleEnabled(enabled: boolean) { await NativeLokdin?.setShuffleEnabled?.(enabled); },
  async setFavoriteState(isFavorite: boolean) { await NativeLokdin?.setFavoriteState?.(isFavorite); },
  async consumeFavoriteToggle() { return (await NativeLokdin?.consumeFavoriteToggle?.()) ?? null; },
  async hasAllFilesAccess() { return Boolean(await NativeLokdin?.hasAllFilesAccess?.()); },
  async requestAllFilesAccess() { return Boolean(await NativeLokdin?.requestAllFilesAccess?.()); },

  async setFadeRamp(targetGain, durationMs, curve = 'equal_power') {
    await NativeLokdin.setFadeRamp?.(targetGain, durationMs, FADE_CURVE_CODE[curve]);
  },
  async setCrossfade(durationMs: number, curve: FadeCurveType) { activeCrossfadeMs = Math.max(0, Math.min(12000, Math.round(durationMs))); const curveMap: Record<FadeCurveType, number> = { linear: 0, equal_power: 1, exponential: 2 }; await NativeLokdin?.setCrossfade?.(activeCrossfadeMs, curveMap[curve] ?? 1); },
  getCrossfadeMs() { return activeCrossfadeMs; },

  // --- Hardware Output & Routing ---
  async setOutputOptions(api, exclusive, bufferBurstMultiplier) {
    await NativeLokdin.setOutputOptions(AUDIO_API_CODE[api], exclusive, bufferBurstMultiplier);
  },

  async setHiResRateMatch(enabled) {
    await NativeLokdin.setHiResRateMatch?.(enabled);
  },

  async setAudioFocusEnabled(enabled) {
    await NativeLokdin.setAudioFocusEnabled(enabled);
  },

  async setResumeOnConnect(wired, bluetooth, usb) {
    await NativeLokdin.setResumeOnConnect(wired, bluetooth, usb);
  },

  // --- Telemetry & Inspectors ---
  async getPlaybackSnapshot(): Promise<PlaybackSnapshot> {
    return await NativeLokdin.getPlaybackSnapshot();
  },

  async getAudioInfo(): Promise<AudioInfoSnapshot> {
    const snap = await NativeLokdin.getAudioInfoSnapshot();
    return {
      sourceSampleRateHz: snap.sourceSampleRateHz ?? 44100,
      sourceBitDepth: snap.sourceBitDepth ?? 16,
      outputSampleRateHz: snap.outputSampleRateHz ?? 48000,
      outputBitDepth: snap.outputBitDepth ?? 32,
      outputRoute: snap.outputRoute ?? 'speaker',
      deviceName: snap.deviceName ?? 'Phone Speaker',
      deviceId: snap.deviceId ?? `${snap.outputRoute ?? 'speaker'}:default`,
      supportedSampleRates: snap.supportedSampleRates ?? [48000],
      audioApi: snap.audioApi ?? 'Oboe Auto',
      isResampled: Boolean(snap.isResampled),
    };
  },

  async getBluetoothCodecInfo(): Promise<BluetoothCodecInfo> {
    if (!NativeLokdin.getBluetoothCodecInfo) {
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
    }
    return await NativeLokdin.getBluetoothCodecInfo();
  },

  async getPeakAndOverload(): Promise<PeakTelemetry> {
    return await NativeLokdin.getPeakAndOverload();
  },

  async getVisualizerSamples(): Promise<number[]> {
    return await NativeLokdin.getVisualizerSamples();
  },

  // --- Core 64-Bit C++ DSP ---
  async startEngine(sampleRate = 0) {
    return await NativeLokdin.startEngine(sampleRate);
  },

  async stopEngine() {
    await NativeLokdin.stopEngine();
  },

  async setPreampDb(db) {
    await NativeLokdin.setPreampDb(db);
  },

  async setReplayGainDb(db) {
    await NativeLokdin.setReplayGainDb(db);
  },

  async setHeadroomDb(db) {
    await NativeLokdin.setHeadroomDb(db);
  },

  async setLimiterEnabled(enabled) {
    await NativeLokdin.setLimiterEnabled(enabled);
  },

  async setTestToneEnabled(enabled) {
    await NativeLokdin.setTestToneEnabled(enabled);
  },

  async setSoftwareVolume(linearGain) {
    await NativeLokdin.setSoftwareVolume?.(linearGain);
  },

  async updateBand(band) {
    await NativeLokdin.updateBand(
      band.index,
      FILTER_TYPE_CODE[band.type],
      band.freqHz,
      band.gainDb,
      band.q,
      band.enabled,
      CHANNEL_CODE[band.channel]
    );
  },

  async setToneBass(tone) {
    await NativeLokdin.setToneBass(tone.freqHz, tone.gainDb, tone.q, tone.enabled);
  },

  async setToneTreble(tone) {
    await NativeLokdin.setToneTreble(tone.freqHz, tone.gainDb, tone.q, tone.enabled);
  },

  async setStereoX(width) {
    await NativeLokdin.setStereoX(width);
  },

  async setMono(enabled) {
    await NativeLokdin.setMono(enabled);
  },

  async setBalance(balance) {
    await NativeLokdin.setBalance(balance);
  },

  async setReverb(reverb) {
    await NativeLokdin.setReverb(
      reverb.enabled,
      reverb.roomSize,
      reverb.damping,
      reverb.wetMix,
      reverb.width
    );
  },

  // --- Block 1 Advanced C++ DSP ---
  async setSubBassSynth(s) {
    await NativeLokdin.setSubBassSynth?.(s.drive, s.subMix, s.cutoffHz);
  },

  async setAnalogColor(s) {
    await NativeLokdin.setAnalogColor?.(s.tubeDrive, s.tapeDrive, s.exciterMix);
  },

  async setMultibandComp(s) {
    await NativeLokdin.setMultibandComp?.(
      s.lowThreshDb,
      s.midThreshDb,
      s.highThreshDb,
      s.ratio,
      s.makeupDb,
      s.mix
    );
  },

  async setSpatialFx(s) {
    await NativeLokdin.setSpatialFx?.(s.crossfeedAmount, s.haasMs, s.invertL, s.invertR);
  },

  async setLoudness(amount) {
    await NativeLokdin.setLoudness?.(amount);
  },

  async setOutputHygiene(dcBlocker, dither) {
    await NativeLokdin.setOutputHygiene?.(dcBlocker, dither);
  },

  async setDspBypass(bypass, loudnessMatched) {
    await NativeLokdin.setDspBypass?.(bypass, loudnessMatched);
  },

  async applyFullDspState(state: FullDspState) {
    await Promise.all([
      this.setPreampDb(state.preampDb),
      this.setHeadroomDb(state.headroomDb),
      this.setLimiterEnabled(state.limiterEnabled),
      this.setToneBass(state.bassTone),
      this.setToneTreble(state.trebleTone),
      this.setStereoX(state.stereoX),
      this.setMono(state.mono),
      this.setBalance(state.balance),
      this.setReverb(state.reverb),
      this.setSubBassSynth(state.subBass),
      this.setAnalogColor(state.analogColor),
      this.setMultibandComp(state.multibandComp),
      this.setSpatialFx(state.spatialFx),
      this.setLoudness(state.loudness),
      this.setOutputHygiene(state.dcBlocker, state.dither),
      ...state.bands.map((b) =>
        this.updateBand({ ...b, enabled: state.eqEnabled && b.enabled })
      ),
    ]);
  },

  // --- Library, Tag Editor, Lyrics, ReplayGain & Persistent App Storage ---
  async getMusicFolders(): Promise<MusicFolder[]> {
    return await NativeLokdin.getMusicFolders();
  },

  async scanLibrary(allowedFolders, minDurationMs = 5000): Promise<ScannedTrack[]> {
    return await NativeLokdin.scanLibrary(allowedFolders, minDurationMs);
  },

  async getSidecarLyrics(trackPath) {
    return await NativeLokdin.getSidecarLyrics(trackPath);
  },

  async saveSidecarLyrics(trackPath, lrcContent) {
    return Boolean(await NativeLokdin.saveSidecarLyrics?.(trackPath, lrcContent));
  },

  async getDetailedTrackInfo(uri, path): Promise<DetailedTrackInfo | null> {
    if (!NativeLokdin.getDetailedTrackInfo) return null;
    const info = await NativeLokdin.getDetailedTrackInfo(uri, path);
    if (!info || info.error) return null;
    return info as DetailedTrackInfo;
  },

  async updateTrackMetadata(uri, path, patch) {
    if (!NativeLokdin.updateTrackMetadata) return false;
    return Boolean(
      await NativeLokdin.updateTrackMetadata(
        uri,
        path,
        patch.title ?? null,
        patch.artist ?? null,
        patch.album ?? null,
        patch.genre ?? null,
        patch.year ?? null
      )
    );
  },

  async getEmbeddedArtworkBase64(uri) {
    return await NativeLokdin.getEmbeddedArtworkBase64(uri);
  },

  async readReplayGainDb(trackPath, preferAlbum = false) {
    if (!NativeLokdin.readReplayGainDb) return null;
    return await NativeLokdin.readReplayGainDb(trackPath, preferAlbum);
  },

  async parsePlaylistStreams(content): Promise<StreamEntry[]> {
    return await NativeLokdin.parsePlaylistStreams(content);
  },

  async writeAppFile(fileName, content) {
    if (!NativeLokdin.writeAppFile) return false;
    return Boolean(await NativeLokdin.writeAppFile(fileName, content));
  },

  async readAppFile(fileName) {
    if (!NativeLokdin.readAppFile) return null;
    return await NativeLokdin.readAppFile(fileName);
  },
};