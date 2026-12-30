// src/audio/persistence.ts
import type { ThemeId } from '../theme/themes';
import type { AutoEqPreset } from './autoEq';
import { audioEngine } from './engine';
import type { EqBand, FullDspState, OutputRoute } from './engineContract';
import type { TrackUserMeta } from './libraryUtils';
import type {
    ListeningStats,
    LockInContextRule,
    SessionCheckpoint,
    SmartCrateRule,
} from './lokdinIdentity';

export const STATE_FILE_NAME = 'lokdin_state_v1.json';

export const DEFAULT_GRAPHIC_FREQS = [
  31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000,
];

export interface PersistedPlaylist {
  id: string;
  name: string;
  createdAt: number;
  trackIds: string[];
}

export interface PersistedBookmark {
  id: string;
  trackId: string;
  trackTitle: string;
  trackUri: string;
  positionMs: number;
  label: string;
  createdAt: number;
}

export interface TrackTrimOverride {
  introSkipMs?: number;
  outroStopMs?: number;
}

export interface PersistedLokdinState {
  version: 1;
  themeId: ThemeId;
  playlists: PersistedPlaylist[];
  trackMeta: Record<string, TrackUserMeta>;
  bookmarks: PersistedBookmark[];
  trackTrims: Record<string, TrackTrimOverride>;
  replayGainMode: 'off' | 'track' | 'album';
  activeDsp: FullDspState;
  savedDspProfiles: FullDspState[];
  customAutoEqPresets: AutoEqPreset[];

  // Lokdin Identity (Block 4B)
  vibeTagsByTrack: Record<string, string[]>;
  customSmartCrates: SmartCrateRule[];
  lockInRules: LockInContextRule[];
  stats: ListeningStats;
  lastSession: SessionCheckpoint | null;
}

export function createDefaultEqBands(): EqBand[] {
  const graphic: EqBand[] = DEFAULT_GRAPHIC_FREQS.map((freqHz, index) => ({
    index,
    type: 'peaking',
    freqHz,
    gainDb: 0,
    q: 1.4,
    enabled: true,
    channel: 'lr',
  }));

  const parametric: EqBand[] = [
    { index: 10, type: 'low_shelf', freqHz: 80, gainDb: 0, q: 0.71, enabled: false, channel: 'lr' },
    { index: 11, type: 'peaking', freqHz: 420, gainDb: 0, q: 1.6, enabled: false, channel: 'mid' },
    { index: 12, type: 'peaking', freqHz: 3200, gainDb: 0, q: 1.4, enabled: false, channel: 'side' },
    { index: 13, type: 'high_shelf', freqHz: 10000, gainDb: 0, q: 0.71, enabled: false, channel: 'lr' },
  ];

  return [...graphic, ...parametric];
}

export function createDefaultDspState(overrides?: Partial<FullDspState>): FullDspState {
  return {
    id: 'dsp_default',
    name: 'Default Flat',
    scope: 'output',
    scopeKey: 'speaker',
    eqEnabled: true,
    preampDb: 0,
    headroomDb: 0,
    limiterEnabled: true,
    bands: createDefaultEqBands(),
    bassTone: { freqHz: 90, gainDb: 0, q: 0.7, enabled: true },
    trebleTone: { freqHz: 8500, gainDb: 0, q: 0.7, enabled: true },
    stereoX: 1.0,
    mono: false,
    balance: 0,
    reverb: { enabled: false, roomSize: 0.42, damping: 0.55, wetMix: 0.22, width: 0.8 },
    subBass: { drive: 0, subMix: 0, cutoffHz: 75 },
    analogColor: { tubeDrive: 0, tapeDrive: 0, exciterMix: 0 },
    multibandComp: {
      lowThreshDb: -18,
      midThreshDb: -18,
      highThreshDb: -18,
      ratio: 3.0,
      makeupDb: 0,
      mix: 0,
    },
    spatialFx: { crossfeedAmount: 0, haasMs: 0, invertL: false, invertR: false },
    loudness: 0,
    dcBlocker: true,
    dither: true,
    ...overrides,
  };
}

/**
 * Enforces Lokdin's strict preset hierarchy:
 *   Per-Track override > Per-Device profile > Per-Output baseline
 */
export function resolveActiveDspProfile(
  profiles: FullDspState[],
  outputRoute: OutputRoute,
  deviceId: string,
  trackId?: string
): FullDspState | undefined {
  if (trackId) {
    const trackMatch = profiles.find((p) => p.scope === 'track' && p.scopeKey === trackId);
    if (trackMatch) return trackMatch;
  }

  const normalizedDevice = deviceId.trim().toLowerCase();
  if (normalizedDevice) {
    const deviceMatch = profiles.find(
      (p) => p.scope === 'device' && p.scopeKey.trim().toLowerCase() === normalizedDevice
    );
    if (deviceMatch) return deviceMatch;
  }

  return profiles.find((p) => p.scope === 'output' && p.scopeKey === outputRoute);
}

export async function loadPersistedState(): Promise<Partial<PersistedLokdinState> | null> {
  try {
    const raw = await audioEngine.readAppFile(STATE_FILE_NAME);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedLokdinState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function savePersistedState(state: PersistedLokdinState): Promise<boolean> {
  try {
    return await audioEngine.writeAppFile(STATE_FILE_NAME, JSON.stringify(state));
  } catch {
    return false;
  }
}