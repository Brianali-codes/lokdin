import type { ScannedTrack } from './engineContract';

export type LibraryCategoryId =
  | 'all_songs'
  | 'folders'
  | 'folders_hierarchy'
  | 'albums'
  | 'artists'
  | 'album_artists'
  | 'composers'
  | 'genres'
  | 'years'
  | 'playlists'
  | 'queue'
  | 'most_played'
  | 'top_rated'
  | 'low_rated'
  | 'recently_added'
  | 'recently_played'
  | 'long'
  | 'streams'
  | 'bookmarks'
  | 'cue_sheets';

export interface LibraryCategoryDef {
  id: LibraryCategoryId;
  label: string;
}

export const LIBRARY_CATEGORIES: LibraryCategoryDef[] = [
  { id: 'all_songs', label: 'All Songs' },
  { id: 'folders', label: 'Folders' },
  { id: 'folders_hierarchy', label: 'Folders Hierarchy' },
  { id: 'albums', label: 'Albums' },
  { id: 'artists', label: 'Artists' },
  { id: 'album_artists', label: 'Album Artists' },
  { id: 'composers', label: 'Composers' },
  { id: 'genres', label: 'Genres' },
  { id: 'years', label: 'Years' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'queue', label: 'Queue' },
  { id: 'most_played', label: 'Most Played' },
  { id: 'top_rated', label: 'Top Rated' },
  { id: 'low_rated', label: 'Low Rated' },
  { id: 'recently_added', label: 'Recently Added' },
  { id: 'recently_played', label: 'Recently Played' },
  { id: 'long', label: 'Long (10m+)' },
  { id: 'streams', label: 'Streams' },
  { id: 'bookmarks', label: 'Bookmarks' },
  { id: 'cue_sheets', label: 'CUE Sheets' },
];

export type SortOrderId =
  | 'title'
  | 'artist'
  | 'album'
  | 'albumArtist'
  | 'trackNumber'
  | 'discNumber'
  | 'fileName'
  | 'folderPath'
  | 'dateAdded'
  | 'dateModified'
  | 'duration'
  | 'year'
  | 'genre'
  | 'composer'
  | 'bitrate'
  | 'size'
  | 'playCount'
  | 'rating'
  | 'lastPlayed'
  | 'format'
  | 'cueOnly'
  | 'random';

export const SORT_ORDERS: Array<{ id: SortOrderId; label: string }> = [
  { id: 'title', label: 'Title' },
  { id: 'artist', label: 'Artist' },
  { id: 'album', label: 'Album' },
  { id: 'albumArtist', label: 'Album Artist' },
  { id: 'trackNumber', label: 'Track #' },
  { id: 'discNumber', label: 'Disc #' },
  { id: 'fileName', label: 'Filename' },
  { id: 'folderPath', label: 'Folder Path' },
  { id: 'dateAdded', label: 'Date Added' },
  { id: 'dateModified', label: 'Date Modified' },
  { id: 'duration', label: 'Duration' },
  { id: 'year', label: 'Year' },
  { id: 'genre', label: 'Genre' },
  { id: 'composer', label: 'Composer' },
  { id: 'bitrate', label: 'Bitrate' },
  { id: 'size', label: 'File Size' },
  { id: 'playCount', label: 'Play Count' },
  { id: 'rating', label: 'Rating' },
  { id: 'lastPlayed', label: 'Recently Played' },
  { id: 'format', label: 'Audio Format' },
  { id: 'cueOnly', label: 'CUE Tracks First' },
  { id: 'random', label: 'Random' },
];

export interface TrackUserMeta {
  playCount: number;
  rating: number; // 0..5
  lastPlayedAt: number;
}

export interface LrcLine {
  timeMs: number;
  text: string;
}

export function splitMultiValueTag(raw?: string, delimiters: string[] = [';', '/', '|']): string[] {
  if (!raw || !raw.trim()) return [];
  const escaped = delimiters.map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const parts = raw
    .split(new RegExp(escaped, 'g'))
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? Array.from(new Set(parts)) : [raw.trim()];
}

export function formatDurationMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function sortTracks(
  tracks: ScannedTrack[],
  order: SortOrderId,
  reverse: boolean,
  metaMap: Record<string, TrackUserMeta> = {}
): ScannedTrack[] {
  const copy = [...tracks];
  if (order === 'random') {
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  const dir = reverse ? -1 : 1;
  copy.sort((a, b) => {
    const ma = metaMap[a.id];
    const mb = metaMap[b.id];
    let cmp = 0;

    switch (order) {
      case 'title':
        cmp = a.title.localeCompare(b.title);
        break;
      case 'artist':
        cmp = a.artist.localeCompare(b.artist);
        break;
      case 'album':
        cmp = a.album.localeCompare(b.album);
        break;
      case 'albumArtist':
        cmp = a.albumArtist.localeCompare(b.albumArtist);
        break;
      case 'trackNumber':
        cmp = (a.trackNumber ?? 0) - (b.trackNumber ?? 0);
        break;
      case 'discNumber':
        cmp = (a.discNumber ?? 1) - (b.discNumber ?? 1);
        break;
      case 'fileName':
        cmp = (a.fileName ?? a.title).localeCompare(b.fileName ?? b.title);
        break;
      case 'folderPath':
        cmp = a.folderPath.localeCompare(b.folderPath);
        break;
      case 'dateAdded':
        cmp = (b.dateAdded ?? 0) - (a.dateAdded ?? 0);
        break;
      case 'dateModified':
        cmp = (b.dateModified ?? 0) - (a.dateModified ?? 0);
        break;
      case 'duration':
        cmp = a.durationMs - b.durationMs;
        break;
      case 'year':
        cmp = (b.year ?? 0) - (a.year ?? 0);
        break;
      case 'genre':
        cmp = (a.genre ?? '').localeCompare(b.genre ?? '');
        break;
      case 'composer':
        cmp = (a.composer ?? '').localeCompare(b.composer ?? '');
        break;
      case 'bitrate':
        cmp = (b.bitrate ?? 0) - (a.bitrate ?? 0);
        break;
      case 'size':
        cmp = (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0);
        break;
      case 'playCount':
        cmp = (mb?.playCount ?? 0) - (ma?.playCount ?? 0);
        break;
      case 'rating':
        cmp = (mb?.rating ?? 0) - (ma?.rating ?? 0);
        break;
      case 'lastPlayed':
        cmp = (mb?.lastPlayedAt ?? 0) - (ma?.lastPlayedAt ?? 0);
        break;
      case 'format':
        cmp = (a.mimeType ?? '').localeCompare(b.mimeType ?? '');
        break;
      case 'cueOnly':
        cmp = Number(b.isCueTrack) - Number(a.isCueTrack);
        break;
    }
    return cmp * dir;
  });

  return copy;
}

export function filterByCategory(
  tracks: ScannedTrack[],
  category: LibraryCategoryId,
  metaMap: Record<string, TrackUserMeta> = {}
): ScannedTrack[] {
  switch (category) {
    case 'long':
      return tracks.filter((t) => t.durationMs >= 10 * 60 * 1000);
    case 'cue_sheets':
      return tracks.filter((t) => t.isCueTrack);
    case 'most_played':
      return tracks
        .filter((t) => (metaMap[t.id]?.playCount ?? 0) > 0)
        .sort((a, b) => (metaMap[b.id]?.playCount ?? 0) - (metaMap[a.id]?.playCount ?? 0));
    case 'top_rated':
      return tracks.filter((t) => (metaMap[t.id]?.rating ?? 0) >= 4);
    case 'low_rated':
      return tracks.filter((t) => {
        const r = metaMap[t.id]?.rating ?? 0;
        return r > 0 && r <= 2;
      });
    case 'recently_played':
      return tracks
        .filter((t) => (metaMap[t.id]?.lastPlayedAt ?? 0) > 0)
        .sort((a, b) => (metaMap[b.id]?.lastPlayedAt ?? 0) - (metaMap[a.id]?.lastPlayedAt ?? 0));
    case 'recently_added':
      return [...tracks].sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0));
    default:
      return tracks;
  }
}

export function parseLrc(raw: string): LrcLine[] {
  const lines: LrcLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const row of raw.split(/\r?\n/)) {
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    regex.lastIndex = 0;

    while ((match = regex.exec(row)) !== null) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracRaw = match[3] ?? '0';
      const ms = fracRaw.length === 2 ? Number(fracRaw) * 10 : Number(fracRaw.padEnd(3, '0'));
      timestamps.push(mins * 60_000 + secs * 1_000 + ms);
    }

    const text = row.replace(regex, '').trim();
    if (!text) continue;

    if (timestamps.length === 0) {
      lines.push({ timeMs: -1, text });
    } else {
      for (const timeMs of timestamps) {
        lines.push({ timeMs, text });
      }
    }
  }

  return lines.sort((a, b) => a.timeMs - b.timeMs);
}