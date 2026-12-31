// src/components/LiquidGlassSurface.tsx
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import React, { memo } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useLokdinApp } from '../context/LokdinAppContext';
import { useAppearance } from '../theme/appearanceStore';

interface LiquidGlassSurfaceProps {
  children: React.ReactNode;
  radius?: number;
  intensity?: number;
  refraction?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  backgroundColorOverride?: string;
}

const INTENSITY_MAP = {
  subtle: 36,
  balanced: 68,
  frosted: 92,
} as const;

export const LiquidGlassSurface = memo(function LiquidGlassSurface({
  children,
  radius = 28,
  intensity,
  refraction = true,
  style,
  contentStyle,
  backgroundColorOverride,
}: LiquidGlassSurfaceProps) {
  const { theme } = useLokdinApp();
  const { glass } = useAppearance();

  const blurStrength = intensity ?? INTENSITY_MAP[glass.intensity];
  const bg = glass.enabled
    ? backgroundColorOverride ?? theme.glassBg
    : theme.surface;
  const useBlur = glass.enabled && Platform.OS !== 'android';

  // Optical refraction tint shifts subtly between Dark and Light modes
  const prismColors: [string, string, string, string] = theme.isLight
    ? [
        'rgba(180, 230, 255, 0.30)',
        'rgba(255, 255, 255, 0.08)',
        'rgba(255, 255, 255, 0.02)',
        'rgba(255, 200, 175, 0.22)',
      ]
    : [
        'rgba(165, 225, 255, 0.16)',
        'rgba(255, 255, 255, 0.03)',
        'rgba(255, 255, 255, 0.00)',
        'rgba(255, 185, 150, 0.11)',
      ];

  const rimBorderColors: [string, string, string] = theme.isLight
    ? [
        'rgba(255, 255, 255, 0.96)',
        'rgba(255, 255, 255, 0.35)',
        'rgba(255, 255, 255, 0.72)',
      ]
    : [
        'rgba(255, 255, 255, 0.34)',
        'rgba(255, 255, 255, 0.07)',
        'rgba(255, 255, 255, 0.18)',
      ];

  const bottomCaustic = theme.isLight
    ? 'rgba(255, 255, 255, 0.55)'
    : 'rgba(255, 255, 255, 0.08)';

  const coreContent = (
    <View
      style={[
        styles.inner,
        {
          borderRadius: Math.max(0, radius - 1),
          backgroundColor: bg,
        },
        contentStyle,
      ]}
    >
      {/* Layer 1: Diagonal chromatic refraction dispersion */}
      {glass.enabled && refraction && (
        <LinearGradient
          pointerEvents="none"
          colors={prismColors}
          locations={[0, 0.35, 0.7, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: Math.max(0, radius - 1) }]}
        />
      )}

      {/* Layer 2: Overhead specular reflection (top curved lip) */}
      {glass.enabled && glass.specularRim && (
        <LinearGradient
          pointerEvents="none"
          colors={[theme.glassSpecular, 'rgba(255,255,255,0.03)', 'transparent']}
          locations={[0, 0.24, 0.56]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: Math.max(0, radius - 1) }]}
        />
      )}

      {/* Layer 3: Subtle bottom inner caustic bounce */}
      {glass.enabled && glass.specularRim && (
        <LinearGradient
          pointerEvents="none"
          colors={['transparent', bottomCaustic]}
          locations={[0.78, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: Math.max(0, radius - 1) }]}
        />
      )}

      {children}
    </View>
  );

  // Outer 1px refractive bevel ring wraps the clipped blur surface
  const framed = glass.enabled && glass.specularRim ? (
    <LinearGradient
      colors={rimBorderColors}
      locations={[0, 0.5, 1]}
      start={{ x: 0.15, y: 0 }}
      end={{ x: 0.85, y: 1 }}
      style={[styles.bevelRing, { borderRadius: radius }]}
    >
      {useBlur ? (
        <BlurView
          intensity={blurStrength}
          tint={theme.isLight ? 'light' : 'dark'}
          style={[styles.clip, { borderRadius: Math.max(0, radius - 1) }]}
        >
          {coreContent}
        </BlurView>
      ) : (
        <View style={[styles.clip, { borderRadius: Math.max(0, radius - 1) }]}>
          {coreContent}
        </View>
      )}
    </LinearGradient>
  ) : (
    <View
      style={[
        styles.flatFrame,
        { borderRadius: radius, borderColor: theme.border },
      ]}
    >
      {coreContent}
    </View>
  );

  return (
    <View
      style={[
        styles.shadowWrap,
        {
          borderRadius: radius,
          shadowColor: theme.isLight ? '#0F172A' : '#000000',
          shadowOpacity: theme.isLight ? 0.13 : 0.48,
        },
        style,
      ]}
    >
      {framed}
    </View>
  );
});

const styles = StyleSheet.create({
  shadowWrap: {
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14,
  },
  bevelRing: {
    padding: 1,
    overflow: 'hidden',
  },
  flatFrame: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  clip: {
    overflow: 'hidden',
  },
  inner: {
    overflow: 'hidden',
  },
});