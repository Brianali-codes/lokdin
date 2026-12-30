// src/theme/themes.ts
export type ThemeId = 'vinyl' | 'obsidian' | 'zen' | 'neumorphic' | 'sketch';

export interface LokdinTheme {
  id: ThemeId;
  name: string;
  isPro: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  borderStyle: 'solid' | 'dashed';
  borderWidth: number;
  text: string;
  textMuted: string;
  accent: string;
  accentSecondary: string;
  danger: string;
  knobTrack: string;
  radius: number;
  fontFamily?: string;
}

export interface UiModuleConfig {
  showVisualizer: boolean;
  showAudioInfo: boolean;
  showEqRack: boolean;
  showToneKnobs: boolean;
  showLibrary: boolean;
}

export const THEMES: Record<ThemeId, LokdinTheme> = {
  vinyl: {
    id: 'vinyl',
    name: 'Lokdin Editorial',
    isPro: false,
    bg: '#F5F2EE',
    surface: '#FFFFFF',
    surfaceAlt: '#EAE5DF',
    border: '#E2DBD2',
    borderStyle: 'solid',
    borderWidth: 1,
    text: '#141414',
    textMuted: '#78716A',
    accent: '#E86A42',
    accentSecondary: '#142F3E',
    danger: '#D64531',
    knobTrack: '#DFD8CF',
    radius: 22,
  },
  obsidian: {
    id: 'obsidian',
    name: 'Obsidian Studio',
    isPro: false,
    bg: '#0B0C0E',
    surface: '#14161A',
    surfaceAlt: '#1D2026',
    border: '#262A32',
    borderStyle: 'solid',
    borderWidth: 1,
    text: '#F4F5F7',
    textMuted: '#8B929E',
    accent: '#E86A42',
    accentSecondary: '#7ED957',
    danger: '#EF4444',
    knobTrack: '#22262E',
    radius: 18,
  },
  zen: {
    id: 'zen',
    name: 'Zen Minimal',
    isPro: false,
    bg: '#0E0E10',
    surface: '#161619',
    surfaceAlt: '#1E1E22',
    border: '#27272A',
    borderStyle: 'solid',
    borderWidth: 1,
    text: '#FAFAFA',
    textMuted: '#71717A',
    accent: '#E4E4E7',
    accentSecondary: '#A1A1AA',
    danger: '#F87171',
    knobTrack: '#27272A',
    radius: 20,
  },
  neumorphic: {
    id: 'neumorphic',
    name: 'Neumorphic Tactile',
    isPro: true,
    bg: '#DCE5E3',
    surface: '#E5EEEC',
    surfaceAlt: '#D0DCDA',
    border: '#FFFFFF',
    borderStyle: 'solid',
    borderWidth: 1.5,
    text: '#1F2D2B',
    textMuted: '#5C706D',
    accent: '#2D6A62',
    accentSecondary: '#4B8B82',
    danger: '#C94A4A',
    knobTrack: '#C5D3D0',
    radius: 24,
  },
  sketch: {
    id: 'sketch',
    name: 'Pencil Sketch',
    isPro: true,
    bg: '#F6F1E7',
    surface: '#FBF8F1',
    surfaceAlt: '#EFE8D8',
    border: '#2B2926',
    borderStyle: 'dashed',
    borderWidth: 1.5,
    text: '#1E1D1B',
    textMuted: '#5F5A52',
    accent: '#2B2926',
    accentSecondary: '#B45309',
    danger: '#991B1B',
    knobTrack: '#DDD5C4',
    radius: 8,
    fontFamily: 'monospace',
  },
};

export const DEFAULT_UI_MODULES: UiModuleConfig = {
  showVisualizer: true,
  showAudioInfo: true,
  showEqRack: true,
  showToneKnobs: true,
  showLibrary: true,
};

export const ZEN_UI_MODULES: UiModuleConfig = {
  showVisualizer: false,
  showAudioInfo: false,
  showEqRack: false,
  showToneKnobs: false,
  showLibrary: false,
};