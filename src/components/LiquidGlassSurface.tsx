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

  const inner = (
    <View
      style={[
        styles.inner,
        {
          borderRadius: radius,
          backgroundColor: bg,
          borderColor: glass.enabled ? theme.glassBorder : theme.border,
        },
        contentStyle,
      ]}
    >
      {glass.enabled && glass.specularRim && (
        <LinearGradient
          pointerEvents="none"
          colors={[theme.glassSpecular, 'rgba(255,255,255,0.02)', 'transparent']}
          locations={[0, 0.22, 0.6]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
        />
      )}
      {children}
    </View>
  );

  return (
    <View
      style={[
        styles.shadowWrap,
        {
          borderRadius: radius,
          shadowColor: theme.isLight ? '#1A1A1A' : '#000000',
          shadowOpacity: theme.isLight ? 0.14 : 0.48,
        },
        style,
      ]}
    >
      {useBlur ? (
        <BlurView
          intensity={blurStrength}
          tint={theme.isLight ? 'light' : 'dark'}
          style={[styles.clip, { borderRadius: radius }]}
        >
          {inner}
        </BlurView>
      ) : (
        <View style={[styles.clip, { borderRadius: radius }]}>{inner}</View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  shadowWrap: {
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
  clip: { overflow: 'hidden' },
  inner: { borderWidth: 1, overflow: 'hidden' },
});