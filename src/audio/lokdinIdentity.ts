// src/audio/lokdinIdentity.ts
import type { OutputRoute, ScannedTrack } from './engineContract';
import type { TrackUserMeta } from './libraryUtils';

/* -------------------------------------------------------------------------- */
/* 1. VIBE CRATES & SMART PLAYLISTS                                           */
/* -------------------------------------------------------------------------- */
export const DEFAULT_VIBE_TAGS = [
  'Late Night',
  'Deep Focus',
  'Bass Heavy',
  'Hype / Gym',
  'Chill',
  'Driving',
] as const;

export interface SmartCrateRule {
  id: string;
  name: string;
  vibeTag?: string;
  minRating?: number;       // 1..5
  minPlayCount?: number;
  maxPlayCount?: number;    // e.g. 0 = unplayed gems
  losslessOnly?: boolean;   // FLAC / WAV / ALAC / DSD
  minDurationSec?: number;
  maxDurationSec?: number;
  genreContains?: string;
}

export const BUILTIN_SMART_CRATES: SmartCrateRule[] = [
  {
    id: 'crate_hi_res',
    name: 'Lossless Audiophile',
    losslessOnly: true,
  },
  {
    id: 'crate_top_bangers',
    name: '4★+ Heavy Rotation',
    minRating: 4,
    minPlayCount: 1,
  },
  {
    id: 'crate_unplayed',
    name: 'Unplayed Gems',
    maxPlayCount: 0,
  },
  {
    id: 'crate_late_night',
    name: 'Late Night Vibe',
    vibeTag: 'Late Night',
  },
  {
    id: 'crate_deep_focus',
    name: 'Deep Focus Session',
    vibeTag: 'Deep Focus',
  },
  {
    id: 'crate_bass_heavy',
    name: 'Bass Heavy Crate',
    vibeTag: 'Bass Heavy',
  },
];

export function isLosslessTrack(track: ScannedTrack): boolean {
  const mime = (track.mimeType || '').toLowerCase();
  const path = (track.path || track.uri || '').toLowerCase();
  return (
    mime.includes('flac') ||
    mime.includes('wav') ||
    mime.includes('alac') ||
    mime.includes('dsd') ||
    path.endsWith('.flac') ||
    path.endsWith('.wav') ||
    path.endsWith('.alac') ||
    path.endsWith('.ape') ||
    path.endsWith('.wv') ||
    path.endsWith('.dsf')
  );
}

export function evaluateSmartCrate(
  tracks: ScannedTrack[],
  rule: SmartCrateRule,
  trackMeta: Record<string, TrackUserMeta>,
  vibeTagsByTrack: Record<string, string[]>
): ScannedTrack[] {
  return tracks.filter((t) => {
    const meta = trackMeta[t.id];
    const playCount = meta?.playCount ?? 0;
    const rating = meta?.rating ?? 0;
    const vibes = vibeTagsByTrack[t.id] ?? [];

    if (rule.vibeTag && !vibes.includes(rule.vibeTag)) return false;
    if (rule.minRating !== undefined && rating < rule.minRating) return false;
    if (rule.minPlayCount !== undefined && playCount < rule.minPlayCount) return false;
    if (rule.maxPlayCount !== undefined && playCount > rule.maxPlayCount) return false;
    if (rule.losslessOnly && !isLosslessTrack(t)) return false;
    if (rule.minDurationSec !== undefined && t.durationMs < rule.minDurationSec * 1000) return false;
    if (rule.maxDurationSec !== undefined && t.durationMs > rule.maxDurationSec * 1000) return false;
    if (
      rule.genreContains &&
      !(t.genre || '').toLowerCase().includes(rule.genreContains.toLowerCase())
    ) {
      return false;
    }
    return true;
  });
}

/* -------------------------------------------------------------------------- */
/* 2. LOCK-IN CONTEXT PROFILES (TIME / ROUTE / VOLUME CEILING)                */
/* -------------------------------------------------------------------------- */
export interface LockInContextRule {
  id: string;
  name: string;
  enabled: boolean;
  /** Optional route match: 'any' | 'speaker' | 'wired' | 'bluetooth' | 'usb' */
  routeMatch: 'any' | OutputRoute;
  /** Optional time window in 24h hours (0..23). Supports overnight windows like 22 -> 6 */
  startHour?: number;
  endHour?: number;
  /** Software volume ceiling (0.1..1.0) to protect ears at night or during focus */
  volumeCeiling: number;
  /** Optional saved DSP profile ID to auto-load when rule triggers */
  dspProfileId?: string;
  /** Optional loudness boost (0..1) for quiet listening */
  loudnessOverride?: number;
}

export const DEFAULT_LOCKIN_RULES: LockInContextRule[] = [
  {
    id: 'rule_late_night',
    name: 'Late Night Ear-Safe (22:00–06:00)',
    enabled: false,
    routeMatch: 'any',
    startHour: 22,
    endHour: 6,
    volumeCeiling: 0.65,
    loudnessOverride: 0.45,
  },
  {
    id: 'rule_study_focus',
    name: 'Deep Focus Wired/USB',
    enabled: false,
    routeMatch: 'wired',
    volumeCeiling: 0.8,
  },
  {
    id: 'rule_commute_bt',
    name: 'Bluetooth Commute Punch',
    enabled: false,
    routeMatch: 'bluetooth',
    volumeCeiling: 0.95,
  },
];

export function isHourInWindow(hour: number, startHour?: number, endHour?: number): boolean {
  if (startHour === undefined || endHour === undefined) return true;
  if (startHour === endHour) return true;
  if (startHour < endHour) {
    return hour >= startHour && hour < endHour;
  }
  // Overnight window (e.g. 22 -> 6)
  return hour >= startHour || hour < endHour;
}

export function resolveActiveLockInRule(
  rules: LockInContextRule[],
  route: OutputRoute,
  nowDate: Date = new Date()
): LockInContextRule | null {
  const hour = nowDate.getHours();
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.routeMatch !== 'any' && rule.routeMatch !== route) continue;
    if (!isHourInWindow(hour, rule.startHour, rule.endHour)) continue;
    return rule;
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* 3. LISTENING RECEIPTS, SKIP-POINT HEATMAPS & HARDWARE LOGS                 */
/* -------------------------------------------------------------------------- */
export interface SkipEvent {
  trackId: string;
  trackTitle: string;
  positionMs: number;
  durationMs: number;
  ratio: number; // 0..1
  timestamp: number;
}

export interface ListeningStats {
  totalListenSeconds: number;
  currentStreakDays: number;
  lastListenDateKey: string; // YYYY-MM-DD
  routeSeconds: Record<OutputRoute, number>;
  /** 5 buckets: [0-20%, 20-40%, 40-60%, 60-80%, 80-100%] */
  skipHeatmapBuckets: [number, number, number, number, number];
  recentSkips: SkipEvent[];
}

export interface SessionCheckpoint {
  trackId: string;
  trackTitle: string;
  positionMs: number;
  queueTrackIds: string[];
  savedAt: number;
}

export function createEmptyListeningStats(): ListeningStats {
  return {
    totalListenSeconds: 0,
    currentStreakDays: 0,
    lastListenDateKey: '',
    routeSeconds: { speaker: 0, wired: 0, bluetooth: 0, usb: 0 },
    skipHeatmapBuckets: [0, 0, 0, 0, 0],
    recentSkips: [],
  };
}

export function getDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeNextStreak(prevDateKey: string, prevStreak: number, todayKey: string): number {
  if (prevDateKey === todayKey) return Math.max(1, prevStreak);
  if (!prevDateKey) return 1;

  const prev = new Date(`${prevDateKey}T00:00:00`).getTime();
  const today = new Date(`${todayKey}T00:00:00`).getTime();
  const diffDays = Math.round((today - prev) / 86400000);
  return diffDays === 1 ? prevStreak + 1 : 1;
}

export function bucketForSkipRatio(ratio: number): 0 | 1 | 2 | 3 | 4 {
  const clamped = Math.max(0, Math.min(0.999, ratio));
  return Math.floor(clamped * 5) as 0 | 1 | 2 | 3 | 4;
}

export function formatListeningReceipt(
  stats: ListeningStats,
  tracks: ScannedTrack[],
  trackMeta: Record<string, TrackUserMeta>
): string {
  const mins = Math.round(stats.totalListenSeconds / 60);
  const hours = (stats.totalListenSeconds / 3600).toFixed(1);

  const topTracks = [...tracks]
    .map((t) => ({ track: t, plays: trackMeta[t.id]?.playCount ?? 0 }))
    .filter((x) => x.plays > 0)
    .sort((a, b) => b.plays - a.plays)
    .slice(0, 5);

  const topRoute = (Object.entries(stats.routeSeconds) as [OutputRoute, number][])
    .sort((a, b) => b[1] - a[1])[0];

  const lines = [
    '================================',
    '     LOKDIN LISTENING RECEIPT   ',
    '================================',
    `TOTAL TIME : ${mins} min (${hours} hrs)`,
    `STREAK     : ${stats.currentStreakDays} day(s)`,
    `TOP OUTPUT : ${topRoute ? topRoute[0].toUpperCase() : 'SPEAKER'}`,
    '--------------------------------',
    'TOP TRACKS:',
    ...(topTracks.length > 0
      ? topTracks.map((x, i) => `0${i + 1}. ${x.track.title.slice(0, 22)} (${x.plays}x)`)
      : ['   (No plays logged yet)']),
    '--------------------------------',
    `SKIP HEATMAP (0% -> 100%):`,
    `[${stats.skipHeatmapBuckets.join(' | ')}]`,
    '================================',
  ];
  return lines.join('\n');
}