// src/context/LokdinAppContext.tsx
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { AutoEqPreset } from '../audio/autoEq';
import { audioEngine } from '../audio/engine';
import { loadCachedLibrary, saveCachedLibrary } from "../audio/libraryCache";
import type {
  EqBand,
  FullDspState,
  NotificationTrackMeta,
  OutputRoute,
  ScannedTrack,
} from '../audio/engineContract';
import type { TrackUserMeta } from '../audio/libraryUtils';
import {
  bucketForSkipRatio,
  computeNextStreak,
  createEmptyListeningStats,
  DEFAULT_LOCKIN_RULES,
  getDateKey,
  resolveActiveLockInRule,
  type ListeningStats,
  type LockInContextRule,
  type SessionCheckpoint,
  type SmartCrateRule,
} from '../audio/lokdinIdentity';
import {
  createDefaultDspState,
  loadPersistedState,
  resolveActiveDspProfile,
  savePersistedState,
  type PersistedBookmark,
  type PersistedLokdinState,
  type PersistedPlaylist,
  type TrackTrimOverride,
} from '../audio/persistence';
import type { DspThemeTokens } from '../screens/DspRackScreen';
import { THEMES, getLokdinTheme, type LokdinTheme, type ThemeId } from '../theme/themes';
import { useAppearance } from '../theme/appearanceStore';

export type Playlist = PersistedPlaylist;
export type TrackBookmark = PersistedBookmark;

function toNotificationMeta(t: ScannedTrack): NotificationTrackMeta {
  return {
    uri: t.uri,
    title: t.title,
    artist: t.artist,
    album: t.album,
    artworkUri: t.artworkUri ?? null,
  };
}

interface LokdinAppContextValue {
  hydrated: boolean;
  themeId: ThemeId;
  setThemeId: (id: ThemeId) => void;
  theme: LokdinTheme;
  dspThemeTokens: DspThemeTokens;

  // Library & Playback
  allTracks: ScannedTrack[];
  setAllTracks: (tracks: ScannedTrack[]) => void;
  currentTrack: ScannedTrack | null;
  setCurrentTrack: (track: ScannedTrack | null) => void;
  queue: ScannedTrack[];
  setQueue: (tracks: ScannedTrack[]) => void;

  // Queue Management & Panic Rewind
  playTrackFromList: (track: ScannedTrack, list: ScannedTrack[], index: number) => Promise<void>;
  playNext: (track: ScannedTrack) => Promise<void>;
  addToQueue: (track: ScannedTrack) => Promise<void>;
  removeFromQueue: (index: number) => Promise<void>;
  clearQueue: () => void;
  undoQueue: () => Promise<void>;
  canUndoQueue: boolean;
  stashQueue: () => void;
  restoreStashedQueue: () => Promise<void>;
  hasStashedQueue: boolean;

  // Playlists
  playlists: Playlist[];
  createPlaylist: (name: string, initialTrackId?: string) => Playlist;
  deletePlaylist: (playlistId: string) => void;
  addTrackToPlaylist: (playlistId: string, trackId: string) => boolean;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  exportPlaylistM3u8: (playlistId: string) => string;

  // Favorites, Ratings & Play History
  trackMeta: Record<string, TrackUserMeta>;
  toggleFavorite: (trackId: string) => void;
  setTrackRating: (trackId: string, rating: number) => void;
  recordPlay: (trackId: string) => void;

  // Bookmarks & Per-Track Intro/Outro Skips
  bookmarks: TrackBookmark[];
  addBookmark: (track: ScannedTrack, positionMs: number, label?: string) => void;
  removeBookmark: (bookmarkId: string) => void;
  trackTrims: Record<string, TrackTrimOverride>;
  setTrackTrim: (trackId: string, trim: TrackTrimOverride) => void;

  // DSP State, Profiles (Output -> Device -> Track), AutoEq & ReplayGain
  activeDsp: FullDspState;
  updateActiveDsp: (patch: Partial<FullDspState>) => void;
  resetActiveDsp: () => void;
  savedDspProfiles: FullDspState[];
  saveDspProfile: (profile: FullDspState) => void;
  deleteDspProfile: (profileId: string) => void;
  customAutoEqPresets: AutoEqPreset[];
  addCustomAutoEqPreset: (preset: AutoEqPreset) => void;
  applyAutoEqPreset: (preset: AutoEqPreset) => Promise<void>;
  replayGainMode: 'off' | 'track' | 'album';
  setReplayGainMode: (mode: 'off' | 'track' | 'album') => void;
  activeRouteKey: string;

  // Lokdin Differentiators: Vibe Crates, Lock-In Rules, Deep Stats & Session Resume
  vibeTagsByTrack: Record<string, string[]>;
  toggleTrackVibeTag: (trackId: string, tag: string) => void;
  customSmartCrates: SmartCrateRule[];
  addCustomSmartCrate: (rule: SmartCrateRule) => void;
  deleteCustomSmartCrate: (id: string) => void;
  lockInRules: LockInContextRule[];
  activeLockInRule: LockInContextRule | null;
  toggleLockInRule: (ruleId: string) => void;
  updateLockInRule: (ruleId: string, patch: Partial<LockInContextRule>) => void;
  stats: ListeningStats;
  recordSkipEvent: (track: ScannedTrack, positionMs: number, durationMs: number) => void;
  resetListeningStats: () => void;
  lastSession: SessionCheckpoint | null;
  resumeLastSession: () => Promise<boolean>;

  // Portable Backup & Restore (.lokdin-settings)
  exportBackupJson: () => string;
  importBackupJson: (raw: string) => boolean;
}

const LokdinAppContext = createContext<LokdinAppContextValue | null>(null);

export function LokdinAppProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const { colorMode } = useAppearance();
  const [themeId, setThemeId] = useState<ThemeId>('vinyl');
  const [allTracks, setAllTracksState] = useState<ScannedTrack[]>([]);
  const setAllTracks = useCallback((tracks: ScannedTrack[]) => {
    setAllTracksState(tracks);
    if (tracks.length > 0) saveCachedLibrary(tracks).catch(() => {});
  }, []);
  useEffect(() => {
    let active = true;
    loadCachedLibrary().then((cached) => {
      if (active && cached && cached.length > 0) {
        setAllTracksState((prev) => (prev.length > 0 ? prev : cached));
      }
    });
    return () => { active = false; };
  }, []);
  const [currentTrack, setCurrentTrack] = useState<ScannedTrack | null>(null);
  const [queue, setQueueState] = useState<ScannedTrack[]>([]);
  const [queueHistory, setQueueHistory] = useState<ScannedTrack[][]>([]);
  const [stashedQueue, setStashedQueue] = useState<ScannedTrack[] | null>(null);

  const [playlists, setPlaylists] = useState<Playlist[]>([
    { id: 'pl_favorites', name: 'Favorites', createdAt: Date.now(), trackIds: [] },
  ]);
  const [trackMeta, setTrackMeta] = useState<Record<string, TrackUserMeta>>({});
  const [bookmarks, setBookmarks] = useState<TrackBookmark[]>([]);
  const [trackTrims, setTrackTrims] = useState<Record<string, TrackTrimOverride>>({});

  // DSP & Audio Routing State
  const [activeDsp, setActiveDsp] = useState<FullDspState>(() => createDefaultDspState());
  const [savedDspProfiles, setSavedDspProfiles] = useState<FullDspState[]>([]);
  const [customAutoEqPresets, setCustomAutoEqPresets] = useState<AutoEqPreset[]>([]);
  const [replayGainMode, setReplayGainMode] = useState<'off' | 'track' | 'album'>('track');
  const [activeRouteKey, setActiveRouteKey] = useState('speaker:default');

  // Lokdin Differentiators State
  const [vibeTagsByTrack, setVibeTagsByTrack] = useState<Record<string, string[]>>({});
  const [customSmartCrates, setCustomSmartCrates] = useState<SmartCrateRule[]>([]);
  const [lockInRules, setLockInRules] = useState<LockInContextRule[]>(DEFAULT_LOCKIN_RULES);
  const [activeLockInRule, setActiveLockInRule] = useState<LockInContextRule | null>(null);
  const [stats, setStats] = useState<ListeningStats>(() => createEmptyListeningStats());
  const [lastSession, setLastSession] = useState<SessionCheckpoint | null>(null);

  const lastAutoAppliedProfileRef = useRef<string | null>(null);
  const lastLockInIdRef = useRef<string | null>(null);
  const currentTrackRef = useRef<ScannedTrack | null>(null);
  const queueRef = useRef<ScannedTrack[]>([]);
  currentTrackRef.current = currentTrack;
  queueRef.current = queue;

  // 1. Hydrate from on-disk JSON on startup
  useEffect(() => {
    let mounted = true;
    loadPersistedState().then((saved) => {
      if (!mounted) return;
      if (saved) {
        if (saved.themeId && THEMES[saved.themeId]) setThemeId(saved.themeId);
        if (Array.isArray(saved.playlists) && saved.playlists.length > 0) setPlaylists(saved.playlists);
        if (saved.trackMeta) setTrackMeta(saved.trackMeta);
        if (Array.isArray(saved.bookmarks)) setBookmarks(saved.bookmarks);
        if (saved.trackTrims) setTrackTrims(saved.trackTrims);
        if (saved.replayGainMode) setReplayGainMode(saved.replayGainMode);
        if (saved.activeDsp) {
          const merged = createDefaultDspState(saved.activeDsp);
          setActiveDsp(merged);
          audioEngine.applyFullDspState(merged).catch(() => {});
        }
        if (Array.isArray(saved.savedDspProfiles)) setSavedDspProfiles(saved.savedDspProfiles);
        if (Array.isArray(saved.customAutoEqPresets)) setCustomAutoEqPresets(saved.customAutoEqPresets);
        if (saved.vibeTagsByTrack) setVibeTagsByTrack(saved.vibeTagsByTrack);
        if (Array.isArray(saved.customSmartCrates)) setCustomSmartCrates(saved.customSmartCrates);
        if (Array.isArray(saved.lockInRules) && saved.lockInRules.length > 0) {
          setLockInRules(saved.lockInRules);
        }
        if (saved.stats) {
          setStats({ ...createEmptyListeningStats(), ...saved.stats });
        }
        if (saved.lastSession) setLastSession(saved.lastSession);
      }
      setHydrated(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // 2. Debounced auto-save to disk whenever persisted state changes
  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      const payload: PersistedLokdinState = {
        version: 1,
        themeId,
        playlists,
        trackMeta,
        bookmarks,
        trackTrims,
        replayGainMode,
        activeDsp,
        savedDspProfiles,
        customAutoEqPresets,
        vibeTagsByTrack,
        customSmartCrates,
        lockInRules,
        stats,
        lastSession,
      };
      savePersistedState(payload).catch(() => {});
    }, 500);
    return () => clearTimeout(timer);
  }, [
    hydrated,
    themeId,
    playlists,
    trackMeta,
    bookmarks,
    trackTrims,
    replayGainMode,
    activeDsp,
    savedDspProfiles,
    customAutoEqPresets,
    vibeTagsByTrack,
    customSmartCrates,
    lockInRules,
    stats,
    lastSession,
  ]);

  // 3. Auto-apply Output -> Device -> Track DSP + Lock-In Context Rules + Stats/Session Logger
  useEffect(() => {
    if (!hydrated) return;
    let active = true;

    const tick = async () => {
      try {
        const [info, pb] = await Promise.all([
          audioEngine.getAudioInfo(),
          audioEngine.getPlaybackSnapshot(),
        ]);
        if (!active) return;

        const route = info.outputRoute as OutputRoute;
        const routeKey = info.deviceId || `${route}:default`;
        setActiveRouteKey(routeKey);

        // A. Output -> Device -> Track DSP profile auto-switch
        const track = currentTrackRef.current;
        const match = resolveActiveDspProfile(savedDspProfiles, route, routeKey, track?.id);
        const matchSig = match ? `${match.id}:${routeKey}:${track?.id ?? ''}` : null;
        if (match && matchSig !== lastAutoAppliedProfileRef.current) {
          lastAutoAppliedProfileRef.current = matchSig;
          setActiveDsp(match);
          await audioEngine.applyFullDspState(match);
        }

        // B. Lock-In Context Rule evaluator (time + route -> volume ceiling & loudness)
        const rule = resolveActiveLockInRule(lockInRules, route);
        setActiveLockInRule(rule);
        const ruleId = rule?.id ?? null;
        if (ruleId !== lastLockInIdRef.current) {
          lastLockInIdRef.current = ruleId;
          if (rule) {
            await audioEngine.setSoftwareVolume(rule.volumeCeiling);
            if (rule.loudnessOverride !== undefined) {
              await audioEngine.setLoudness(rule.loudnessOverride);
            }
          } else {
            await audioEngine.setSoftwareVolume(1.0);
          }
        }

        // C. Log active listening time, streak, hardware route & session checkpoint (every 5s)
        if (pb.isPlaying && track) {
          const today = getDateKey();
          setStats((prev) => ({
            ...prev,
            totalListenSeconds: prev.totalListenSeconds + 5,
            currentStreakDays: computeNextStreak(prev.lastListenDateKey, prev.currentStreakDays, today),
            lastListenDateKey: today,
            routeSeconds: {
              ...prev.routeSeconds,
              [route]: (prev.routeSeconds[route] ?? 0) + 5,
            },
          }));

          setLastSession({
            trackId: track.id,
            trackTitle: track.title,
            positionMs: pb.positionMs,
            queueTrackIds: queueRef.current.slice(0, 100).map((q) => q.id),
            savedAt: Date.now(),
          });
        }
      } catch {
        // ignore transient errors
      }
    };

    tick();
    const id = setInterval(tick, 5000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [hydrated, savedDspProfiles, lockInRules]);

  // 4. Auto-apply ReplayGain when track or mode changes
  useEffect(() => {
    if (!currentTrack?.path || replayGainMode === 'off') {
      audioEngine.setReplayGainDb(0).catch(() => {});
      return;
    }
    let mounted = true;
    audioEngine
      .readReplayGainDb(currentTrack.path, replayGainMode === 'album')
      .then((db) => {
        if (mounted) audioEngine.setReplayGainDb(db ?? 0).catch(() => {});
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [currentTrack?.path, replayGainMode]);

  const theme = getLokdinTheme(themeId, colorMode);

  const dspThemeTokens = useMemo<DspThemeTokens>(
    () => ({
      background: theme.bg,
      surface: theme.surface,
      card: theme.surfaceAlt,
      border: theme.border,
      text: theme.text,
      textMuted: theme.textMuted,
      accent: theme.accent,
      accentText: theme.id === 'obsidian' || theme.id === 'zen' ? '#090B0E' : '#FFFFFF',
      danger: theme.danger,
      success: theme.accent,
    }),
    [theme]
  );

  const pushQueueUndo = useCallback((prev: ScannedTrack[]) => {
    if (prev.length === 0) return;
    setQueueHistory((hist) => [...hist.slice(-9), prev]);
  }, []);

  const setQueue = useCallback(
    (next: ScannedTrack[]) => {
      setQueueState((prev) => {
        pushQueueUndo(prev);
        return next;
      });
    },
    [pushQueueUndo]
  );

  const recordPlay = useCallback((trackId: string) => {
    setTrackMeta((prev) => {
      const existing = prev[trackId] ?? { playCount: 0, rating: 0, lastPlayedAt: 0 };
      return {
        ...prev,
        [trackId]: {
          ...existing,
          playCount: existing.playCount + 1,
          lastPlayedAt: Date.now(),
        },
      };
    });
  }, []);

  const playTrackFromList = useCallback(
    async (track: ScannedTrack, list: ScannedTrack[], index: number) => {
      setQueue(list);
      setCurrentTrack(track);
      recordPlay(track.id);
      await audioEngine.setQueueWithMetadata(list.map(toNotificationMeta), index);

      const trim = trackTrims[track.id];
      const startAt =
        track.isCueTrack && track.startMs && track.startMs > 0
          ? track.startMs
          : trim?.introSkipMs && trim.introSkipMs > 0
          ? trim.introSkipMs
          : 0;
      if (startAt > 0) await audioEngine.seekTo(startAt);
      await audioEngine.play();
    },
    [setQueue, recordPlay, trackTrims]
  );

  const playNext = useCallback(
    async (track: ScannedTrack) => {
      const currentIdx = currentTrack ? queue.findIndex((t) => t.id === currentTrack.id) : -1;
      const insertAt = currentIdx >= 0 ? currentIdx + 1 : 0;
      const nextQueue = [...queue];
      nextQueue.splice(insertAt, 0, track);
      setQueue(nextQueue);

      const snap = await audioEngine.getPlaybackSnapshot();
      await audioEngine.setQueueWithMetadata(
        nextQueue.map(toNotificationMeta),
        Math.max(0, currentIdx)
      );
      if (snap.positionMs > 0) await audioEngine.seekTo(snap.positionMs);
      if (snap.isPlaying) await audioEngine.play();
    },
    [currentTrack, queue, setQueue]
  );

  const addToQueue = useCallback(
    async (track: ScannedTrack) => {
      const nextQueue = [...queue, track];
      setQueue(nextQueue);
      if (queue.length === 0) {
        setCurrentTrack(track);
        await audioEngine.setQueueWithMetadata([toNotificationMeta(track)], 0);
      }
    },
    [queue, setQueue]
  );

  const removeFromQueue = useCallback(
    async (index: number) => {
      const nextQueue = queue.filter((_, i) => i !== index);
      setQueue(nextQueue);
      if (nextQueue.length > 0) {
        const curIdx = currentTrack ? nextQueue.findIndex((t) => t.id === currentTrack.id) : 0;
        const snap = await audioEngine.getPlaybackSnapshot();
        await audioEngine.setQueueWithMetadata(
          nextQueue.map(toNotificationMeta),
          Math.max(0, curIdx)
        );
        if (curIdx >= 0 && snap.positionMs > 0) await audioEngine.seekTo(snap.positionMs);
        if (snap.isPlaying) await audioEngine.play();
      }
    },
    [queue, currentTrack, setQueue]
  );

  const clearQueue = useCallback(() => {
    pushQueueUndo(queue);
    setQueueState([]);
  }, [queue, pushQueueUndo]);

  const undoQueue = useCallback(async () => {
    if (queueHistory.length === 0) return;
    const restored = queueHistory[queueHistory.length - 1];
    setQueueHistory((h) => h.slice(0, -1));
    setQueueState(restored);
    if (restored.length > 0) {
      await audioEngine.setQueueWithMetadata(restored.map(toNotificationMeta), 0);
    }
  }, [queueHistory]);

  const stashQueue = useCallback(() => {
    if (queue.length === 0) return;
    setStashedQueue(queue);
  }, [queue]);

  const restoreStashedQueue = useCallback(async () => {
    if (!stashedQueue || stashedQueue.length === 0) return;
    pushQueueUndo(queue);
    setQueueState(stashedQueue);
    setCurrentTrack(stashedQueue[0]);
    await audioEngine.setQueueWithMetadata(stashedQueue.map(toNotificationMeta), 0);
    await audioEngine.play();
  }, [stashedQueue, queue, pushQueueUndo]);

  // --- Playlists ---
  const createPlaylist = useCallback((name: string, initialTrackId?: string): Playlist => {
    const clean = name.trim() || `Playlist ${Date.now().toString().slice(-3)}`;
    const created: Playlist = {
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      createdAt: Date.now(),
      trackIds: initialTrackId ? [initialTrackId] : [],
    };
    setPlaylists((prev) => [...prev, created]);
    return created;
  }, []);

  const deletePlaylist = useCallback((playlistId: string) => {
    if (playlistId === 'pl_favorites') return;
    setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
  }, []);

  const addTrackToPlaylist = useCallback((playlistId: string, trackId: string): boolean => {
    let added = false;
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId || p.trackIds.includes(trackId)) return p;
        added = true;
        return { ...p, trackIds: [...p.trackIds, trackId] };
      })
    );
    return added;
  }, []);

  const removeTrackFromPlaylist = useCallback((playlistId: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlistId
          ? { ...p, trackIds: p.trackIds.filter((id) => id !== trackId) }
          : p
      )
    );
  }, []);

  const exportPlaylistM3u8 = useCallback(
    (playlistId: string): string => {
      const pl = playlists.find((p) => p.id === playlistId);
      if (!pl) return '';
      const trackMap = new Map(allTracks.map((t) => [t.id, t]));
      const lines = ['#EXTM3U', `#PLAYLIST:${pl.name}`];
      for (const id of pl.trackIds) {
        const t = trackMap.get(id);
        if (!t) continue;
        lines.push(`#EXTINF:${Math.round(t.durationMs / 1000)},${t.artist} - ${t.title}`);
        lines.push(t.path || t.uri);
      }
      return lines.join('\n');
    },
    [playlists, allTracks]
  );

  // --- Favorites, Ratings, Bookmarks & Trims ---
  const setTrackRating = useCallback((trackId: string, rating: number) => {
    const safe = Math.max(0, Math.min(5, Math.round(rating)));
    setTrackMeta((prev) => {
      const existing = prev[trackId] ?? { playCount: 0, rating: 0, lastPlayedAt: 0 };
      return { ...prev, [trackId]: { ...existing, rating: safe } };
    });
    if (safe >= 4) {
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === 'pl_favorites' && !p.trackIds.includes(trackId)
            ? { ...p, trackIds: [...p.trackIds, trackId] }
            : p
        )
      );
    }
  }, []);

  const toggleFavorite = useCallback((trackId: string) => {
    setPlaylists((prev) => {
      const fav = prev.find((p) => p.id === 'pl_favorites');
      const isFav = fav?.trackIds.includes(trackId) ?? false;
      setTrackMeta((m) => {
        const existing = m[trackId] ?? { playCount: 0, rating: 0, lastPlayedAt: 0 };
        return { ...m, [trackId]: { ...existing, rating: isFav ? 0 : 5 } };
      });
      return prev.map((p) => {
        if (p.id !== 'pl_favorites') return p;
        return {
          ...p,
          trackIds: isFav
            ? p.trackIds.filter((id) => id !== trackId)
            : [...p.trackIds, trackId],
        };
      });
    });
  }, []);

  const addBookmark = useCallback(
    (track: ScannedTrack, positionMs: number, label?: string) => {
      setBookmarks((prev) => [
        {
          id: `bm_${Date.now()}`,
          trackId: track.id,
          trackTitle: track.title,
          trackUri: track.uri,
          positionMs,
          label: label?.trim() || track.title,
          createdAt: Date.now(),
        },
        ...prev,
      ]);
    },
    []
  );

  const removeBookmark = useCallback((bookmarkId: string) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
  }, []);

  const setTrackTrim = useCallback((trackId: string, trim: TrackTrimOverride) => {
    setTrackTrims((prev) => ({ ...prev, [trackId]: trim }));
  }, []);

  // --- DSP State & Profiles ---
  const updateActiveDsp = useCallback((patch: Partial<FullDspState>) => {
    setActiveDsp((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetActiveDsp = useCallback(() => {
    const fresh = createDefaultDspState();
    setActiveDsp(fresh);
    audioEngine.applyFullDspState(fresh).catch(() => {});
  }, []);

  const saveDspProfile = useCallback((profile: FullDspState) => {
    setSavedDspProfiles((prev) => {
      const exists = prev.findIndex(
        (p) => p.id === profile.id || (p.scope === profile.scope && p.scopeKey === profile.scopeKey)
      );
      if (exists >= 0) {
        const copy = [...prev];
        copy[exists] = profile;
        return copy;
      }
      return [...prev, profile];
    });
  }, []);

  const deleteDspProfile = useCallback((profileId: string) => {
    setSavedDspProfiles((prev) => prev.filter((p) => p.id !== profileId));
  }, []);

  const addCustomAutoEqPreset = useCallback((preset: AutoEqPreset) => {
    setCustomAutoEqPresets((prev) => [preset, ...prev]);
  }, []);

  const applyAutoEqPreset = useCallback(async (preset: AutoEqPreset) => {
    const cleared: EqBand[] = Array.from({ length: 20 }, (_, index) => ({
      index,
      type: 'peaking' as const,
      freqHz: 1000,
      gainDb: 0,
      q: 1.0,
      enabled: false,
      channel: 'lr' as const,
    }));
    preset.bands.forEach((b, idx) => {
      if (idx < 20) cleared[idx] = { ...b, index: idx };
    });

    setActiveDsp((prev) => {
      const next: FullDspState = {
        ...prev,
        name: preset.name,
        eqEnabled: true,
        preampDb: preset.preampDb,
        bands: cleared,
      };
      audioEngine.applyFullDspState(next).catch(() => {});
      return next;
    });
  }, []);

  // --- Lokdin Differentiators: Vibe Tags, Smart Crates, Lock-In Rules, Skip Heatmap, Session Resume ---
  const toggleTrackVibeTag = useCallback((trackId: string, tag: string) => {
    setVibeTagsByTrack((prev) => {
      const existing = prev[trackId] ?? [];
      const has = existing.includes(tag);
      return {
        ...prev,
        [trackId]: has ? existing.filter((t) => t !== tag) : [...existing, tag],
      };
    });
  }, []);

  const addCustomSmartCrate = useCallback((rule: SmartCrateRule) => {
    setCustomSmartCrates((prev) => [...prev, rule]);
  }, []);

  const deleteCustomSmartCrate = useCallback((id: string) => {
    setCustomSmartCrates((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const toggleLockInRule = useCallback((ruleId: string) => {
    setLockInRules((prev) =>
      prev.map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r))
    );
  }, []);

  const updateLockInRule = useCallback((ruleId: string, patch: Partial<LockInContextRule>) => {
    setLockInRules((prev) =>
      prev.map((r) => (r.id === ruleId ? { ...r, ...patch } : r))
    );
  }, []);

  const recordSkipEvent = useCallback(
    (track: ScannedTrack, positionMs: number, durationMs: number) => {
      if (durationMs <= 1000 || positionMs < 1500) return;
      const ratio = Math.max(0, Math.min(1, positionMs / durationMs));
      if (ratio >= 0.94) return; // natural finish, not a bail-out skip
      const bucket = bucketForSkipRatio(ratio);

      setStats((prev) => {
        const nextBuckets: [number, number, number, number, number] = [...prev.skipHeatmapBuckets];
        nextBuckets[bucket] += 1;
        return {
          ...prev,
          skipHeatmapBuckets: nextBuckets,
          recentSkips: [
            {
              trackId: track.id,
              trackTitle: track.title,
              positionMs,
              durationMs,
              ratio,
              timestamp: Date.now(),
            },
            ...prev.recentSkips.slice(0, 29),
          ],
        };
      });
    },
    []
  );

  const resetListeningStats = useCallback(() => {
    setStats(createEmptyListeningStats());
  }, []);

  const resumeLastSession = useCallback(async (): Promise<boolean> => {
    if (!lastSession || allTracks.length === 0) return false;
    const byId = new Map(allTracks.map((t) => [t.id, t]));
    const restoredQueue = lastSession.queueTrackIds
      .map((id) => byId.get(id))
      .filter((t): t is ScannedTrack => Boolean(t));
    const target = byId.get(lastSession.trackId) ?? restoredQueue[0];
    if (!target) return false;

    const list = restoredQueue.length > 0 ? restoredQueue : [target];
    const idx = Math.max(0, list.findIndex((t) => t.id === target.id));
    setQueue(list);
    setCurrentTrack(target);
    await audioEngine.setQueueWithMetadata(list.map(toNotificationMeta), idx);
    await audioEngine.seekTo(lastSession.positionMs);
    await audioEngine.play();
    return true;
  }, [lastSession, allTracks, setQueue]);

  // --- Portable Backup & Restore ---
  const exportBackupJson = useCallback(() => {
    const payload: PersistedLokdinState = {
      version: 1,
      themeId,
      playlists,
      trackMeta,
      bookmarks,
      trackTrims,
      replayGainMode,
      activeDsp,
      savedDspProfiles,
      customAutoEqPresets,
      vibeTagsByTrack,
      customSmartCrates,
      lockInRules,
      stats,
      lastSession,
    };
    return JSON.stringify(payload, null, 2);
  }, [
    themeId,
    playlists,
    trackMeta,
    bookmarks,
    trackTrims,
    replayGainMode,
    activeDsp,
    savedDspProfiles,
    customAutoEqPresets,
    vibeTagsByTrack,
    customSmartCrates,
    lockInRules,
    stats,
    lastSession,
  ]);

  const importBackupJson = useCallback((raw: string): boolean => {
    try {
      const parsed = JSON.parse(raw) as Partial<PersistedLokdinState>;
      if (!parsed || typeof parsed !== 'object') return false;
      if (parsed.themeId && THEMES[parsed.themeId]) setThemeId(parsed.themeId);
      if (Array.isArray(parsed.playlists)) setPlaylists(parsed.playlists);
      if (parsed.trackMeta) setTrackMeta(parsed.trackMeta);
      if (Array.isArray(parsed.bookmarks)) setBookmarks(parsed.bookmarks);
      if (parsed.trackTrims) setTrackTrims(parsed.trackTrims);
      if (parsed.replayGainMode) setReplayGainMode(parsed.replayGainMode);
      if (parsed.activeDsp) {
        const merged = createDefaultDspState(parsed.activeDsp);
        setActiveDsp(merged);
        audioEngine.applyFullDspState(merged).catch(() => {});
      }
      if (Array.isArray(parsed.savedDspProfiles)) setSavedDspProfiles(parsed.savedDspProfiles);
      if (Array.isArray(parsed.customAutoEqPresets)) setCustomAutoEqPresets(parsed.customAutoEqPresets);
      if (parsed.vibeTagsByTrack) setVibeTagsByTrack(parsed.vibeTagsByTrack);
      if (Array.isArray(parsed.customSmartCrates)) setCustomSmartCrates(parsed.customSmartCrates);
      if (Array.isArray(parsed.lockInRules)) setLockInRules(parsed.lockInRules);
      if (parsed.stats) setStats({ ...createEmptyListeningStats(), ...parsed.stats });
      if (parsed.lastSession) setLastSession(parsed.lastSession);
      return true;
    } catch {
      return false;
    }
  }, []);

  const value = useMemo<LokdinAppContextValue>(
    () => ({
      hydrated,
      themeId,
      setThemeId,
      theme,
      dspThemeTokens,
      allTracks,
      setAllTracks,
      currentTrack,
      setCurrentTrack,
      queue,
      setQueue,
      playTrackFromList,
      playNext,
      addToQueue,
      removeFromQueue,
      clearQueue,
      undoQueue,
      canUndoQueue: queueHistory.length > 0,
      stashQueue,
      restoreStashedQueue,
      hasStashedQueue: Boolean(stashedQueue && stashedQueue.length > 0),
      playlists,
      createPlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      exportPlaylistM3u8,
      trackMeta,
      toggleFavorite,
      setTrackRating,
      recordPlay,
      bookmarks,
      addBookmark,
      removeBookmark,
      trackTrims,
      setTrackTrim,
      activeDsp,
      updateActiveDsp,
      resetActiveDsp,
      savedDspProfiles,
      saveDspProfile,
      deleteDspProfile,
      customAutoEqPresets,
      addCustomAutoEqPreset,
      applyAutoEqPreset,
      replayGainMode,
      setReplayGainMode,
      activeRouteKey,
      vibeTagsByTrack,
      toggleTrackVibeTag,
      customSmartCrates,
      addCustomSmartCrate,
      deleteCustomSmartCrate,
      lockInRules,
      activeLockInRule,
      toggleLockInRule,
      updateLockInRule,
      stats,
      recordSkipEvent,
      resetListeningStats,
      lastSession,
      resumeLastSession,
      exportBackupJson,
      importBackupJson,
    }),
    [
      hydrated,
      themeId,
      theme,
      dspThemeTokens,
      allTracks,
      currentTrack,
      queue,
      setQueue,
      playTrackFromList,
      playNext,
      addToQueue,
      removeFromQueue,
      clearQueue,
      undoQueue,
      queueHistory.length,
      stashQueue,
      restoreStashedQueue,
      stashedQueue,
      playlists,
      createPlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      exportPlaylistM3u8,
      trackMeta,
      toggleFavorite,
      setTrackRating,
      recordPlay,
      bookmarks,
      addBookmark,
      removeBookmark,
      trackTrims,
      setTrackTrim,
      activeDsp,
      updateActiveDsp,
      resetActiveDsp,
      savedDspProfiles,
      saveDspProfile,
      deleteDspProfile,
      customAutoEqPresets,
      addCustomAutoEqPreset,
      applyAutoEqPreset,
      replayGainMode,
      activeRouteKey,
      vibeTagsByTrack,
      toggleTrackVibeTag,
      customSmartCrates,
      addCustomSmartCrate,
      deleteCustomSmartCrate,
      lockInRules,
      activeLockInRule,
      toggleLockInRule,
      updateLockInRule,
      stats,
      recordSkipEvent,
      resetListeningStats,
      lastSession,
      resumeLastSession,
      exportBackupJson,
      importBackupJson,
    ]
  );

  return <LokdinAppContext.Provider value={value}>{children}</LokdinAppContext.Provider>;
}

export function useLokdinApp() {
  const ctx = useContext(LokdinAppContext);
  if (!ctx) throw new Error('useLokdinApp must be used inside LokdinAppProvider');
  return ctx;
}