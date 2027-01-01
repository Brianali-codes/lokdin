// src/audio/libraryCache.ts
import { audioEngine } from './engine';
import type { ScannedTrack } from './engineContract';

const LIBRARY_CACHE_FILE = 'lokdin_library_cache_v1.json';

export async function loadCachedLibrary(): Promise<ScannedTrack[] | null> {
  try {
    const raw = await audioEngine.readAppFile(LIBRARY_CACHE_FILE);
    if (!raw || !raw.trim()) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as ScannedTrack[];
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveCachedLibrary(tracks: ScannedTrack[]): Promise<void> {
  try {
    await audioEngine.writeAppFile(LIBRARY_CACHE_FILE, JSON.stringify(tracks));
  } catch {
    // ignore storage write errors
  }
}

export async function clearCachedLibrary(): Promise<void> {
  try {
    await audioEngine.writeAppFile(LIBRARY_CACHE_FILE, '[]');
  } catch {
    // ignore
  }
}