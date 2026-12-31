// src/theme/adaptiveAccent.ts
import type { ScannedTrack } from '../audio/engineContract';

interface AdaptivePalette {
  accent: string;
  accentSecondary: string;
}

/** Curated, contrast-checked Dark Mode accents (vibrant on obsidian/blur) */
const DARK_PALETTES: AdaptivePalette[] = [
  { accent: '#8CE858', accentSecondary: '#F59E0B' }, // Electric Lime & Amber
  { accent: '#38BDF8', accentSecondary: '#A855F7' }, // Sky Cyan & Violet
  { accent: '#FB7185', accentSecondary: '#FBBF24' }, // Coral Rose & Gold
  { accent: '#34D399', accentSecondary: '#38BDF8' }, // Emerald Mint & Ice
  { accent: '#F97316', accentSecondary: '#F43F5E' }, // Sunset Orange & Crimson
  { accent: '#C084FC', accentSecondary: '#F472B6' }, // Orchid & Pink
  { accent: '#FACC15', accentSecondary: '#FB923C' }, // Warm Gold & Tangerine
  { accent: '#2DD4BF', accentSecondary: '#818CF8' }, // Teal & Indigo
  { accent: '#60A5FA', accentSecondary: '#34D399' }, // Cobalt & Mint
  { accent: '#F472B6', accentSecondary: '#38BDF8' }, // Magenta & Cyan
];

/** Curated, contrast-checked Light Mode accents (rich saturation on paper/frost) */
const LIGHT_PALETTES: AdaptivePalette[] = [
  { accent: '#2F8F3D', accentSecondary: '#C26D00' },
  { accent: '#0284C7', accentSecondary: '#7C3AED' },
  { accent: '#E11D48', accentSecondary: '#D97706' },
  { accent: '#059669', accentSecondary: '#0284C7' },
  { accent: '#EA580C', accentSecondary: '#BE123C' },
  { accent: '#7C3AED', accentSecondary: '#DB2777' },
  { accent: '#CA8A04', accentSecondary: '#EA580C' },
  { accent: '#0D9488', accentSecondary: '#4F46E5' },
  { accent: '#2563EB', accentSecondary: '#059669' },
  { accent: '#DB2777', accentSecondary: '#0284C7' },
];

const paletteCache = new Map<string, AdaptivePalette>();

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Returns a consistent, high-contrast accent pair for the current album/track.
 * Every track on the same album shares the same color identity.
 */
export function getAdaptiveTrackAccent(
  track: ScannedTrack | null,
  isLight: boolean
): AdaptivePalette | null {
  if (!track) return null;
  const seed = `${(track.album || track.title).trim().toLowerCase()}::${(track.artist || '').trim().toLowerCase()}`;
  const cacheKey = `${isLight ? 'L' : 'D'}:${seed}`;
  const cached = paletteCache.get(cacheKey);
  if (cached) return cached;

  const list = isLight ? LIGHT_PALETTES : DARK_PALETTES;
  const chosen = list[hashSeed(seed) % list.length];
  paletteCache.set(cacheKey, chosen);
  return chosen;
}