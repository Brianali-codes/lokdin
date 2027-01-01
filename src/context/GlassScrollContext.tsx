// src/context/GlassScrollContext.tsx
import React, { createContext, useContext } from 'react';
import { type SharedValue, useSharedValue } from 'react-native-reanimated';

interface GlassScrollContextValue {
  scrollY: SharedValue<number>;
}

const GlassScrollContext = createContext<GlassScrollContextValue | null>(null);

export function GlassScrollProvider({ children }: { children: React.ReactNode }) {
  const scrollY = useSharedValue(0);
  return (
    <GlassScrollContext.Provider value={{ scrollY }}>
      {children}
    </GlassScrollContext.Provider>
  );
}

export function useGlassScroll(): GlassScrollContextValue | null {
  return useContext(GlassScrollContext);
}