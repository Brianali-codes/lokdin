import React, { createContext, useContext, useMemo, useState } from 'react';
import type { ScannedTrack } from '../audio/engineContract';
import type { DspThemeTokens } from '../screens/DspRackScreen';
import { type LokdinTheme, type ThemeId, THEMES } from '../theme/themes';

interface LokdinAppContextValue {
  themeId: ThemeId;
  setThemeId: (id: ThemeId) => void;
  theme: LokdinTheme;
  dspThemeTokens: DspThemeTokens;
  currentTrack: ScannedTrack | null;
  setCurrentTrack: (track: ScannedTrack | null) => void;
  queue: ScannedTrack[];
  setQueue: (tracks: ScannedTrack[]) => void;
}

const LokdinAppContext = createContext<LokdinAppContextValue | null>(null);

function mapToDspTokens(theme: LokdinTheme): DspThemeTokens {
  const darkAccentText = theme.id === 'obsidian' || theme.id === 'zen';
  return {
    background: theme.bg,
    surface: theme.surfaceAlt,
    card: theme.surface,
    border: theme.border,
    text: theme.text,
    textMuted: theme.textMuted,
    accent: theme.accent,
    accentText: darkAccentText ? '#090B0E' : '#FFFFFF',
    danger: theme.danger,
    success: theme.accent,
  };
}

export function LokdinAppProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setThemeId] = useState<ThemeId>('obsidian');
  const [currentTrack, setCurrentTrack] = useState<ScannedTrack | null>(null);
  const [queue, setQueue] = useState<ScannedTrack[]>([]);

  const value = useMemo<LokdinAppContextValue>(() => {
    const theme = THEMES[themeId];
    return {
      themeId,
      setThemeId,
      theme,
      dspThemeTokens: mapToDspTokens(theme),
      currentTrack,
      setCurrentTrack,
      queue,
      setQueue,
    };
  }, [themeId, currentTrack, queue]);

  return <LokdinAppContext.Provider value={value}>{children}</LokdinAppContext.Provider>;
}

export function useLokdinApp(): LokdinAppContextValue {
  const ctx = useContext(LokdinAppContext);
  if (!ctx) {
    throw new Error('useLokdinApp must be used inside LokdinAppProvider');
  }
  return ctx;
}