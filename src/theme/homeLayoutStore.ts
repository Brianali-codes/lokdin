// src/theme/homeLayoutStore.ts
import { useEffect, useState } from 'react';
import { audioEngine } from '../audio/engine';

const HOME_LAYOUT_FILE = 'lokdin_home_layout_v1.json';

export type HomeSectionId =
  | 'jumpBack'
  | 'spotlight'
  | 'favorites'
  | 'albums'
  | 'artists'
  | 'quickPicks';

export interface HomeSectionConfig {
  id: HomeSectionId;
  label: string;
  description: string;
  enabled: boolean;
}

export const DEFAULT_HOME_SECTIONS: HomeSectionConfig[] = [
  {
    id: 'jumpBack',
    label: 'Jump Back In',
    description: '2-column quick resume grid at the top',
    enabled: true,
  },
  {
    id: 'spotlight',
    label: 'New Songs',
    description: 'Featured horizontal spotlight row',
    enabled: true,
  },
  {
    id: 'favorites',
    label: 'Your Favorites',
    description: 'Horizontal row of liked tracks',
    enabled: true,
  },
  {
    id: 'albums',
    label: 'Albums',
    description: 'Grouped album covers from your library',
    enabled: true,
  },
  {
    id: 'artists',
    label: 'Artists',
    description: 'Circular artist shortcuts',
    enabled: true,
  },
  {
    id: 'quickPicks',
    label: 'Quick Picks',
    description: '4-row swipeable track mix columns',
    enabled: true,
  },
];

let currentSections: HomeSectionConfig[] = DEFAULT_HOME_SECTIONS.map((s) => ({ ...s }));
let hydrated = false;
const listeners = new Set<(s: HomeSectionConfig[]) => void>();

function notify() {
  for (const fn of listeners) fn(currentSections);
}

function persist() {
  audioEngine
    .writeAppFile(HOME_LAYOUT_FILE, JSON.stringify(currentSections))
    .catch(() => {});
}

export function hydrateHomeLayoutOnce() {
  if (hydrated) return;
  hydrated = true;
  audioEngine
    .readAppFile(HOME_LAYOUT_FILE)
    .then((raw) => {
      if (!raw) return;
      const parsed = JSON.parse(raw) as HomeSectionConfig[];
      if (!Array.isArray(parsed) || parsed.length === 0) return;

      // Merge with defaults in case new sections are added later
      const validIds = new Set(DEFAULT_HOME_SECTIONS.map((d) => d.id));
      const merged: HomeSectionConfig[] = [];
      const seen = new Set<HomeSectionId>();

      for (const item of parsed) {
        if (validIds.has(item.id) && !seen.has(item.id)) {
          const def = DEFAULT_HOME_SECTIONS.find((d) => d.id === item.id)!;
          merged.push({ ...def, enabled: Boolean(item.enabled) });
          seen.add(item.id);
        }
      }
      for (const def of DEFAULT_HOME_SECTIONS) {
        if (!seen.has(def.id)) merged.push({ ...def });
      }
      currentSections = merged;
      notify();
    })
    .catch(() => {});
}

export function toggleHomeSection(id: HomeSectionId) {
  currentSections = currentSections.map((s) =>
    s.id === id ? { ...s, enabled: !s.enabled } : s
  );
  notify();
  persist();
}

export function moveHomeSection(id: HomeSectionId, direction: -1 | 1) {
  const idx = currentSections.findIndex((s) => s.id === id);
  const nextIdx = idx + direction;
  if (idx < 0 || nextIdx < 0 || nextIdx >= currentSections.length) return;
  const copy = [...currentSections];
  const [item] = copy.splice(idx, 1);
  copy.splice(nextIdx, 0, item);
  currentSections = copy;
  notify();
  persist();
}

export function resetHomeLayout() {
  currentSections = DEFAULT_HOME_SECTIONS.map((s) => ({ ...s }));
  notify();
  persist();
}

export function useHomeLayout() {
  const [sections, setSections] = useState<HomeSectionConfig[]>(currentSections);

  useEffect(() => {
    hydrateHomeLayoutOnce();
    const onChange = (next: HomeSectionConfig[]) => setSections(next);
    listeners.add(onChange);
    setSections(currentSections);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  return {
    sections,
    toggleHomeSection,
    moveHomeSection,
    resetHomeLayout,
  };
}