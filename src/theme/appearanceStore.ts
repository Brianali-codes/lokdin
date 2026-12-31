// src/theme/appearanceStore.ts
import { useEffect, useState } from 'react';
import { audioEngine } from '../audio/engine';
import {
    type ColorMode,
    DEFAULT_GLASS_SETTINGS,
    type GlassSettings,
} from './themes';

const APPEARANCE_FILE = 'lokdin_appearance_v1.json';

export interface AppearanceState {
  colorMode: ColorMode;
  glass: GlassSettings;
}

let currentState: AppearanceState = {
  colorMode: 'dark',
  glass: { ...DEFAULT_GLASS_SETTINGS },
};

let hydrated = false;
const listeners = new Set<(s: AppearanceState) => void>();

function notify() {
  for (const fn of listeners) fn(currentState);
}

function persist() {
  audioEngine
    .writeAppFile(APPEARANCE_FILE, JSON.stringify(currentState))
    .catch(() => {});
}

export function hydrateAppearanceOnce() {
  if (hydrated) return;
  hydrated = true;
  audioEngine
    .readAppFile(APPEARANCE_FILE)
    .then((raw) => {
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<AppearanceState>;
      currentState = {
        colorMode: parsed.colorMode === 'light' ? 'light' : 'dark',
        glass: {
          ...DEFAULT_GLASS_SETTINGS,
          ...(parsed.glass ?? {}),
        },
      };
      notify();
    })
    .catch(() => {});
}

export function setGlobalColorMode(mode: ColorMode) {
  currentState = { ...currentState, colorMode: mode };
  notify();
  persist();
}

export function updateGlobalGlass(patch: Partial<GlassSettings>) {
  currentState = {
    ...currentState,
    glass: { ...currentState.glass, ...patch },
  };
  notify();
  persist();
}

export function useAppearance() {
  const [state, setState] = useState<AppearanceState>(currentState);

  useEffect(() => {
    hydrateAppearanceOnce();
    const onChange = (next: AppearanceState) => setState(next);
    listeners.add(onChange);
    setState(currentState);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  return {
    colorMode: state.colorMode,
    setColorMode: setGlobalColorMode,
    glass: state.glass,
    updateGlass: updateGlobalGlass,
  };
}