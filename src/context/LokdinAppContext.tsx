// src/context/LokdinAppContext.tsx
import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { audioEngine } from '../audio/engine';
import type { ScannedTrack } from '../audio/engineContract';
import type { TrackUserMeta } from '../audio/libraryUtils';
import type { DspThemeTokens } from '../screens/DspRackScreen';
import { THEMES, type LokdinTheme, type ThemeId } from '../theme/themes';

export interface Playlist {
  id: string;
  name: string;
  createdAt: number;
  trackIds: string[];
}

export interface TrackBookmark {
  id: string;
  trackId: string;
  trackTitle: string;
  trackUri: string;
  positionMs: number;
  label: string;
  createdAt: number;
}

interface LokdinAppContextValue {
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

  // Bookmarks
  bookmarks: TrackBookmark[];
  addBookmark: (track: ScannedTrack, positionMs: number, label?: string) => void;
  removeBookmark: (bookmarkId: string) => void;
}

const LokdinAppContext = createContext<LokdinAppContextValue | null>(null);

export function LokdinAppProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setThemeId] = useState<ThemeId>('obsidian');
  const [allTracks, setAllTracks] = useState<ScannedTrack[]>([]);
  const [currentTrack, setCurrentTrack] = useState<ScannedTrack | null>(null);
  const [queue, setQueueState] = useState<ScannedTrack[]>([]);
  const [queueHistory, setQueueHistory] = useState<ScannedTrack[][]>([]);
  const [stashedQueue, setStashedQueue] = useState<ScannedTrack[] | null>(null);

  const [playlists, setPlaylists] = useState<Playlist[]>([
    { id: 'pl_favorites', name: 'Favorites', createdAt: Date.now(), trackIds: [] },
  ]);
  const [trackMeta, setTrackMeta] = useState<Record<string, TrackUserMeta>>({});
  const [bookmarks, setBookmarks] = useState<TrackBookmark[]>([]);

  const theme = THEMES[themeId];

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
      await audioEngine.setQueue(
        list.map((t) => t.uri),
        index
      );
      if (track.isCueTrack && track.startMs && track.startMs > 0) {
        await audioEngine.seekTo(track.startMs);
      }
      await audioEngine.play();
    },
    [setQueue, recordPlay]
  );

  const playNext = useCallback(
    async (track: ScannedTrack) => {
      const currentIdx = currentTrack ? queue.findIndex((t) => t.id === currentTrack.id) : -1;
      const insertAt = currentIdx >= 0 ? currentIdx + 1 : 0;
      const nextQueue = [...queue];
      nextQueue.splice(insertAt, 0, track);
      setQueue(nextQueue);

      const snap = await audioEngine.getPlaybackSnapshot();
      await audioEngine.setQueue(
        nextQueue.map((t) => t.uri),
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
        await audioEngine.setQueue([track.uri], 0);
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
        await audioEngine.setQueue(
          nextQueue.map((t) => t.uri),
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
      await audioEngine.setQueue(
        restored.map((t) => t.uri),
        0
      );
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
    await audioEngine.setQueue(
      stashedQueue.map((t) => t.uri),
      0
    );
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
        if (p.id !== playlistId) return p;
        if (p.trackIds.includes(trackId)) return p; // duplicate detector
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
        const secs = Math.round(t.durationMs / 1000);
        lines.push(`#EXTINF:${secs},${t.artist} - ${t.title}`);
        lines.push(t.path || t.uri);
      }
      return lines.join('\n');
    },
    [playlists, allTracks]
  );

  // --- Favorites & Ratings ---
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

  // --- Bookmarks ---
  const addBookmark = useCallback(
    (track: ScannedTrack, positionMs: number, label?: string) => {
      const bm: TrackBookmark = {
        id: `bm_${Date.now()}`,
        trackId: track.id,
        trackTitle: track.title,
        trackUri: track.uri,
        positionMs,
        label: label?.trim() || track.title,
        createdAt: Date.now(),
      };
      setBookmarks((prev) => [bm, ...prev]);
    },
    []
  );

  const removeBookmark = useCallback((bookmarkId: string) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
  }, []);

  const value = useMemo<LokdinAppContextValue>(
    () => ({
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
    }),
    [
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
    ]
  );

  return <LokdinAppContext.Provider value={value}>{children}</LokdinAppContext.Provider>;
}

export function useLokdinApp() {
  const ctx = useContext(LokdinAppContext);
  if (!ctx) throw new Error('useLokdinApp must be used inside LokdinAppProvider');
  return ctx;
}