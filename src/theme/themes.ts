// src/theme/themes.ts
export type ThemeId = 'obsidian' | 'zen' | 'neumorphic' | 'sketch' | 'vinyl';
export type ColorMode = 'dark' | 'light';
export type GlassIntensityPreset = 'subtle' | 'balanced' | 'frosted';

export interface GlassSettings {
  enabled: boolean;
  intensity: GlassIntensityPreset;
  specularRim: boolean;
  bassGlow: boolean;
}

export const DEFAULT_GLASS_SETTINGS: GlassSettings = {
  enabled: true,
  intensity: 'balanced',
  specularRim: true,
  bassGlow: true,
};

export interface LokdinTheme {
  id: ThemeId;
  name: string;
  isPro: boolean;
  isLight: boolean;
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
  glassBg: string;
  glassBorder: string;
  glassSpecular: string;
  dockBg: string;
  pillActiveBg: string;
  pillActiveText: string;
}

export interface UiModuleConfig {
  showVisualizer: boolean;
  showAudioInfo: boolean;
  showEqRack: boolean;
  showToneKnobs: boolean;
  showLibrary: boolean;
}

const DARK_THEMES: Record<ThemeId, LokdinTheme> = {
  obsidian: {
    id: 'obsidian',
    name: 'Liquid Obsidian',
    isPro: false,
    isLight: false,
    bg: '#000000',
    surface: '#111216',
    surfaceAlt: '#17191F',
    border: 'rgba(255,255,255,0.10)',
    borderStyle: 'solid',
    borderWidth: 1,
    text: '#F8FAFC',
    textMuted: '#8B92A1',
    accent: '#8CE858',
    accentSecondary: '#F59E0B',
    danger: '#EF4444',
    knobTrack: '#1F242D',
    radius: 16,
    fontFamily: 'Montserrat_700Bold',
    glassBg: 'rgba(20, 22, 27, 0.84)',
    glassBorder: 'rgba(255, 255, 255, 0.14)',
    glassSpecular: 'rgba(255, 255, 255, 0.24)',
    dockBg: 'rgba(18, 20, 24, 0.88)',
    pillActiveBg: 'rgba(255, 255, 255, 0.15)',
    pillActiveText: '#FFFFFF',
  },
  zen: {
    id: 'zen',
    name: 'Zen Minimal',
    isPro: false,
    isLight: false,
    bg: '#0B0B0D',
    surface: '#141417',
    surfaceAlt: '#1C1C20',
    border: 'rgba(255,255,255,0.09)',
    borderStyle: 'solid',
    borderWidth: 1,
    text: '#FAFAFA',
    textMuted: '#787882',
    accent: '#E4E4E7',
    accentSecondary: '#A1A1AA',
    danger: '#F87171',
    knobTrack: '#27272A',
    radius: 20,
    fontFamily: 'Montserrat_600SemiBold',
    glassBg: 'rgba(22, 22, 26, 0.84)',
    glassBorder: 'rgba(255, 255, 255, 0.12)',
    glassSpecular: 'rgba(255, 255, 255, 0.20)',
    dockBg: 'rgba(18, 18, 21, 0.88)',
    pillActiveBg: 'rgba(255, 255, 255, 0.14)',
    pillActiveText: '#FFFFFF',
  },
  neumorphic: {
    id: 'neumorphic',
    name: 'Frosted Jade',
    isPro: true,
    isLight: false,
    bg: '#0C1413',
    surface: '#131E1D',
    surfaceAlt: '#1A2826',
    border: 'rgba(116, 214, 198, 0.14)',
    borderStyle: 'solid',
    borderWidth: 1,
    text: '#EBF5F3',
    textMuted: '#83A39D',
    accent: '#34D399',
    accentSecondary: '#5EEAD4',
    danger: '#F87171',
    knobTrack: '#213330',
    radius: 22,
    fontFamily: 'Montserrat_700Bold',
    glassBg: 'rgba(19, 31, 29, 0.86)',
    glassBorder: 'rgba(94, 234, 212, 0.18)',
    glassSpecular: 'rgba(255, 255, 255, 0.20)',
    dockBg: 'rgba(16, 27, 25, 0.90)',
    pillActiveBg: 'rgba(52, 211, 153, 0.18)',
    pillActiveText: '#34D399',
  },
  sketch: {
    id: 'sketch',
    name: 'Chalk Sketch',
    isPro: true,
    isLight: false,
    bg: '#131210',
    surface: '#1B1916',
    surfaceAlt: '#24211D',
    border: 'rgba(245, 239, 228, 0.26)',
    borderStyle: 'dashed',
    borderWidth: 1.5,
    text: '#F5EFE4',
    textMuted: '#A8A092',
    accent: '#F59E0B',
    accentSecondary: '#FDE68A',
    danger: '#F87171',
    knobTrack: '#2E2A25',
    radius: 10,
    fontFamily: 'monospace',
    glassBg: 'rgba(27, 25, 22, 0.90)',
    glassBorder: 'rgba(245, 239, 228, 0.28)',
    glassSpecular: 'rgba(255, 255, 255, 0.16)',
    dockBg: 'rgba(22, 20, 18, 0.92)',
    pillActiveBg: 'rgba(245, 158, 11, 0.20)',
    pillActiveText: '#F59E0B',
  },
  vinyl: {
    id: 'vinyl',
    name: 'Vinyl Editorial',
    isPro: true,
    isLight: false,
    bg: '#120E0C',
    surface: '#1C1613',
    surfaceAlt: '#261E1A',
    border: 'rgba(255, 225, 205, 0.12)',
    borderStyle: 'solid',
    borderWidth: 1,
    text: '#FAF3EC',
    textMuted: '#A8968B',
    accent: '#F06A43',
    accentSecondary: '#F4B886',
    danger: '#EF4444',
    knobTrack: '#332822',
    radius: 18,
    fontFamily: 'Montserrat_700Bold',
    glassBg: 'rgba(29, 22, 19, 0.86)',
    glassBorder: 'rgba(255, 220, 198, 0.16)',
    glassSpecular: 'rgba(255, 235, 220, 0.22)',
    dockBg: 'rgba(24, 18, 15, 0.90)',
    pillActiveBg: 'rgba(240, 106, 67, 0.20)',
    pillActiveText: '#F06A43',
  },
};

const LIGHT_THEMES: Record<ThemeId, LokdinTheme> = {
  obsidian: {
    id: 'obsidian',
    name: 'Liquid Obsidian',
    isPro: false,
    isLight: true,
    bg: '#F2F4F7',
    surface: '#FFFFFF',
    surfaceAlt: '#E6EAEF',
    border: 'rgba(15, 23, 42, 0.10)',
    borderStyle: 'solid',
    borderWidth: 1,
    text: '#0F172A',
    textMuted: '#5B6475',
    accent: '#16A34A',
    accentSecondary: '#D97706',
    danger: '#DC2626',
    knobTrack: '#D4DBE4',
    radius: 16,
    fontFamily: 'Montserrat_700Bold',
    glassBg: 'rgba(255, 255, 255, 0.84)',
    glassBorder: 'rgba(255, 255, 255, 0.90)',
    glassSpecular: 'rgba(255, 255, 255, 0.98)',
    dockBg: 'rgba(252, 253, 255, 0.90)',
    pillActiveBg: 'rgba(22, 163, 74, 0.14)',
    pillActiveText: '#16A34A',
  },
  zen: {
    id: 'zen',
    name: 'Zen Minimal',
    isPro: false,
    isLight: true,
    bg: '#F7F7F8',
    surface: '#FFFFFF',
    surfaceAlt: '#ECECEE',
    border: 'rgba(24, 24, 27, 0.09)',
    borderStyle: 'solid',
    borderWidth: 1,
    text: '#18181B',
    textMuted: '#71717A',
    accent: '#18181B',
    accentSecondary: '#52525B',
    danger: '#DC2626',
    knobTrack: '#D4D4D8',
    radius: 20,
    fontFamily: 'Montserrat_600SemiBold',
    glassBg: 'rgba(255, 255, 255, 0.86)',
    glassBorder: 'rgba(255, 255, 255, 0.90)',
    glassSpecular: 'rgba(255, 255, 255, 0.98)',
    dockBg: 'rgba(250, 250, 251, 0.92)',
    pillActiveBg: 'rgba(24, 24, 27, 0.10)',
    pillActiveText: '#18181B',
  },
  neumorphic: {
    id: 'neumorphic',
    name: 'Frosted Jade',
    isPro: true,
    isLight: true,
    bg: '#EDF2F1',
    surface: '#F7FAF9',
    surfaceAlt: '#E1EAE8',
    border: 'rgba(20, 38, 35, 0.10)',
    borderStyle: 'solid',
    borderWidth: 1,
    text: '#162422',
    textMuted: '#5B6E6B',
    accent: '#1F7A6C',
    accentSecondary: '#4B8B82',
    danger: '#C94A4A',
    knobTrack: '#CFDAD7',
    radius: 22,
    fontFamily: 'Montserrat_700Bold',
    glassBg: 'rgba(250, 252, 251, 0.86)',
    glassBorder: 'rgba(255, 255, 255, 0.85)',
    glassSpecular: 'rgba(255, 255, 255, 0.96)',
    dockBg: 'rgba(246, 250, 249, 0.90)',
    pillActiveBg: 'rgba(31, 122, 108, 0.14)',
    pillActiveText: '#1F7A6C',
  },
  sketch: {
    id: 'sketch',
    name: 'Chalk Sketch',
    isPro: true,
    isLight: true,
    bg: '#F6F1E7',
    surface: '#FBF8F1',
    surfaceAlt: '#ECE4D4',
    border: '#2B2926',
    borderStyle: 'dashed',
    borderWidth: 1.5,
    text: '#1E1D1B',
    textMuted: '#5F5A52',
    accent: '#2B2926',
    accentSecondary: '#B45309',
    danger: '#991B1B',
    knobTrack: '#DDD5C4',
    radius: 10,
    fontFamily: 'monospace',
    glassBg: 'rgba(251, 248, 241, 0.92)',
    glassBorder: 'rgba(43, 41, 38, 0.45)',
    glassSpecular: 'rgba(255, 255, 255, 0.85)',
    dockBg: 'rgba(251, 248, 241, 0.94)',
    pillActiveBg: 'rgba(43, 41, 38, 0.12)',
    pillActiveText: '#1E1D1B',
  },
  vinyl: {
    id: 'vinyl',
    name: 'Vinyl Editorial',
    isPro: true,
    isLight: true,
    bg: '#F4EDE4',
    surface: '#FFFFFF',
    surfaceAlt: '#EBE2D5',
    border: 'rgba(26, 22, 20, 0.10)',
    borderStyle: 'solid',
    borderWidth: 1,
    text: '#1A1614',
    textMuted: '#6E6259',
    accent: '#E05D38',
    accentSecondary: '#163B4C',
    danger: '#C83E2B',
    knobTrack: '#E6DDD0',
    radius: 18,
    fontFamily: 'Montserrat_700Bold',
    glassBg: 'rgba(255, 251, 246, 0.88)',
    glassBorder: 'rgba(255, 255, 255, 0.80)',
    glassSpecular: 'rgba(255, 255, 255, 0.95)',
    dockBg: 'rgba(253, 248, 242, 0.92)',
    pillActiveBg: 'rgba(224, 93, 56, 0.15)',
    pillActiveText: '#E05D38',
  },
};

export function getLokdinTheme(id: ThemeId, mode: ColorMode = 'dark'): LokdinTheme {
  return mode === 'light' ? LIGHT_THEMES[id] ?? LIGHT_THEMES.obsidian : DARK_THEMES[id] ?? DARK_THEMES.obsidian;
}

export const THEMES: Record<ThemeId, LokdinTheme> = DARK_THEMES;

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