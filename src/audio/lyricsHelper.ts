// src/audio/lyricsHelper.ts
import { audioEngine } from './engine';
import type { ScannedTrack } from './engineContract';
import { type LrcLine, parseLrc } from './libraryUtils';

export interface LoadedLyricsResult {
  raw: string;
  lines: LrcLine[];
  source: 'local' | 'cached' | 'online';
}

function cacheKey(track: ScannedTrack): string {
  const safeId = (track.id || track.title).replace(/[^a-zA-Z0-9_-]/g, '_');
  return `lrc_${safeId}.lrc`;
}

/**
 * 1) Checks local sidecar .lrc / embedded MP3 & FLAC tags
 * 2) Checks Lokdin's offline app-storage cache
 */
export async function loadOfflineLyrics(
  track: ScannedTrack | null
): Promise<LoadedLyricsResult | null> {
  if (!track) return null;

  if (track.path) {
    try {
      const localRaw = await audioEngine.getSidecarLyrics(track.path);
      if (localRaw && localRaw.trim().length > 0) {
        return { raw: localRaw, lines: parseLrc(localRaw), source: 'local' };
      }
    } catch {
      // fall through to app cache
    }
  }

  try {
    const cachedRaw = await audioEngine.readAppFile(cacheKey(track));
    if (cachedRaw && cachedRaw.trim().length > 0) {
      return { raw: cachedRaw, lines: parseLrc(cachedRaw), source: 'cached' };
    }
  } catch {
    // ignore
  }

  return null;
}

/**
 * Fetches synced lyrics from LRCLIB and immediately caches them offline
 * so the Player screen and Synced Lyrics screen stay 100% in sync.
 */
export async function fetchAndCacheLyrics(
  track: ScannedTrack | null
): Promise<LoadedLyricsResult | null> {
  if (!track?.title) return null;

  try {
    const q = new URLSearchParams({
      track_name: track.title,
      artist_name: track.artist && track.artist !== 'Unknown Artist' ? track.artist : '',
    });
    const res = await fetch(`https://lrclib.net/api/get?${q.toString()}`);
    let raw = '';

    if (res.ok) {
      const data = await res.json();
      raw = data.syncedLyrics || data.plainLyrics || '';
    }

    // Fallback to LRCLIB search endpoint if exact match misses
    if (!raw) {
      const sRes = await fetch(
        `https://lrclib.net/api/search?q=${encodeURIComponent(
          `${track.title} ${track.artist !== 'Unknown Artist' ? track.artist : ''}`.trim()
        )}`
      );
      if (sRes.ok) {
        const list = await sRes.json();
        if (Array.isArray(list) && list.length > 0) {
          const best = list.find((x: { syncedLyrics?: string }) => x.syncedLyrics) ?? list[0];
          raw = best?.syncedLyrics || best?.plainLyrics || '';
        }
      }
    }

    if (!raw.trim()) return null;

    // Cache offline immediately so player.tsx always has them
    await audioEngine.writeAppFile(cacheKey(track), raw).catch(() => {});
    if (track.path) {
      await audioEngine.saveSidecarLyrics(track.path, raw).catch(() => {});
    }

    return { raw, lines: parseLrc(raw), source: 'online' };
  } catch {
    return null;
  }
}