// src/theme/playerStyleStore.ts
import { useEffect, useState } from 'react';
import { audioEngine } from '../audio/engine';

const PLAYER_STYLE_FILE = 'lokdin_player_style_v1.json';

export type ArtworkStyle =
  | 'dissolve'
  | 'framed'
  | 'vinyl'
  | 'cd'
  | 'orb'
  | 'cassette'
  | 'jewel';
export type ArtworkRadius = 'sharp' | 'rounded' | 'soft';
export type ArtworkShadow = 'none' | 'soft' | 'aura';
export type VinylFinish =
  | 'classic'
  | 'smoke'
  | 'gold'
  | 'accent'
  | 'frosted'
  | 'holographic'
  | 'splatter';
export type BackdropStyle = 'blur' | 'vignette' | 'aura' | 'minimal';
export type VisualizerMode =
  | 'off'
  | 'bars'
  | 'mirror'
  | 'wave'
  | 'ring'
  | 'dots'
  | 'ribbon'
  | 'aurora'
  | 'starburst'
  | 'vu';
export type VisualizerColorMode = 'accent' | 'mono' | 'spectrum';
export type ScrubberStyle = 'waveform' | 'bar' | 'minimal';

export interface PlayerStyleSettings {
  artworkStyle: ArtworkStyle;
  artworkRadius: ArtworkRadius;
  artworkShadow: ArtworkShadow;
  bassPulse: boolean;
  showReflection: boolean;
  vinylFinish: VinylFinish;
  backdropStyle: BackdropStyle;
  visualizerMode: VisualizerMode;
  visualizerSensitivity: number;
  visualizerColorMode: VisualizerColorMode;
  visualizerFullscreen: boolean;
  visualizerOpacity: number;
  scrubberStyle: ScrubberStyle;
  lyricsGlow: boolean;
  adaptiveAccent: boolean;
}

export const DEFAULT_PLAYER_STYLE: PlayerStyleSettings = {
  artworkStyle: 'dissolve',
  artworkRadius: 'rounded',
  artworkShadow: 'aura',
  bassPulse: true,
  showReflection: true,
  vinylFinish: 'classic',
  backdropStyle: 'blur',
  visualizerMode: 'ribbon',
  visualizerSensitivity: 1.2,
  visualizerColorMode: 'spectrum',
  visualizerFullscreen: true,
  visualizerOpacity: 0.42,
  scrubberStyle: 'waveform',
  lyricsGlow: true,
  adaptiveAccent: true,
};

let currentStyle: PlayerStyleSettings = { ...DEFAULT_PLAYER_STYLE };
let hydrated = false;
const listeners = new Set<(s: PlayerStyleSettings) => void>();

function notify() {
  for (const fn of listeners) fn(currentStyle);
}

function persist() {
  audioEngine
    .writeAppFile(PLAYER_STYLE_FILE, JSON.stringify(currentStyle))
    .catch(() => {});
}

export function hydratePlayerStyleOnce() {
  if (hydrated) return;
  hydrated = true;
  audioEngine
    .readAppFile(PLAYER_STYLE_FILE)
    .then((raw) => {
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PlayerStyleSettings>;
      currentStyle = { ...DEFAULT_PLAYER_STYLE, ...parsed };
      notify();
    })
    .catch(() => {});
}

export function updatePlayerStyle(patch: Partial<PlayerStyleSettings>) {
  currentStyle = { ...currentStyle, ...patch };
  notify();
  persist();
}

export function resetPlayerStyle() {
  currentStyle = { ...DEFAULT_PLAYER_STYLE };
  notify();
  persist();
}

export function usePlayerStyle() {
  const [style, setStyle] = useState<PlayerStyleSettings>(currentStyle);

  useEffect(() => {
    hydratePlayerStyleOnce();
    const onChange = (next: PlayerStyleSettings) => setStyle(next);
    listeners.add(onChange);
    setStyle(currentStyle);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  return {
    playerStyle: style,
    updatePlayerStyle,
    resetPlayerStyle,
  };
}