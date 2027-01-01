// src/components/LiquidGlassSurface.tsx
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import React, { memo } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useGlassScroll } from '../context/GlassScrollContext';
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
  subtle: 28,
  balanced: 54,
  frosted: 82,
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
  const glassScroll = useGlassScroll();
  const fallbackScroll = useSharedValue(0);
  const activeScrollY = glassScroll?.scrollY ?? fallbackScroll;

  const blurStrength = intensity ?? INTENSITY_MAP[glass.intensity];
  const useBlur = glass.enabled;

  // Translucent optical tint lets real GPU backdrop blur shine through
  const defaultGlassTint = theme.isLight
    ? 'rgba(255, 255, 255, 0.46)'
    : 'rgba(18, 20, 26, 0.44)';

  const bg = glass.enabled
    ? backgroundColorOverride ?? defaultGlassTint
    : theme.surface;

  // UI-thread scroll-reactive specular light glint (zero JS re-renders)
  const movingSheenStyle = useAnimatedStyle(() => {
    const y = activeScrollY.value;
    const shiftX = Math.sin(y * 0.0085) * 42;
    const shiftY = Math.cos(y * 0.006) * 8;
    const opacity = 0.22 + Math.abs(Math.sin(y * 0.011)) * 0.34;
    return {
      opacity,
      transform: [{ translateX: shiftX }, { translateY: shiftY }],
    };
  });

  const prismColors: [string, string, string, string] = theme.isLight
    ? [
        'rgba(175, 228, 255, 0.28)',
        'rgba(255, 255, 255, 0.08)',
        'rgba(255, 255, 255, 0.02)',
        'rgba(255, 198, 170, 0.22)',
      ]
    : [
        'rgba(155, 220, 255, 0.16)',
        'rgba(255, 255, 255, 0.03)',
        'rgba(255, 255, 255, 0.00)',
        'rgba(255, 180, 148, 0.12)',
      ];

  const rimBorderColors: [string, string, string] = theme.isLight
    ? [
        'rgba(255, 255, 255, 0.96)',
        'rgba(255, 255, 255, 0.38)',
        'rgba(255, 255, 255, 0.78)',
      ]
    : [
        'rgba(255, 255, 255, 0.42)',
        'rgba(255, 255, 255, 0.09)',
        'rgba(255, 255, 255, 0.24)',
      ];

  const sheenColors: [string, string, string] = theme.isLight
    ? ['transparent', 'rgba(255, 255, 255, 0.65)', 'transparent']
    : ['transparent', 'rgba(255, 255, 255, 0.22)', 'transparent'];

  const bottomCaustic = theme.isLight
    ? 'rgba(255, 255, 255, 0.58)'
    : 'rgba(255, 255, 255, 0.11)';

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

      {/* Layer 2: Scroll-reactive gliding specular reflection */}
      {glass.enabled && glass.specularRim && (
        <Animated.View
          pointerEvents="none"
          style={[styles.glidingSheenWrap, movingSheenStyle]}
        >
          <LinearGradient
            colors={sheenColors}
            locations={[0, 0.5, 1]}
            start={{ x: 0, y: 0.15 }}
            end={{ x: 1, y: 0.85 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      )}

      {/* Layer 3: Overhead curved-lip specular highlight */}
      {glass.enabled && glass.specularRim && (
        <LinearGradient
          pointerEvents="none"
          colors={[theme.glassSpecular, 'rgba(255,255,255,0.04)', 'transparent']}
          locations={[0, 0.22, 0.54]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: Math.max(0, radius - 1) }]}
        />
      )}

      {/* Layer 4: Subtle bottom inner caustic bounce */}
      {glass.enabled && glass.specularRim && (
        <LinearGradient
          pointerEvents="none"
          colors={['transparent', bottomCaustic]}
          locations={[0.76, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: Math.max(0, radius - 1) }]}
        />
      )}

      {children}
    </View>
  );

  const blurInner = useBlur ? (
    <BlurView
      intensity={blurStrength}
      tint={theme.isLight ? 'light' : 'dark'}
      experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
      style={[styles.clip, { borderRadius: Math.max(0, radius - 1) }]}
    >
      {coreContent}
    </BlurView>
  ) : (
    <View style={[styles.clip, { borderRadius: Math.max(0, radius - 1) }]}>
      {coreContent}
    </View>
  );

  const framed =
    glass.enabled && glass.specularRim ? (
      <LinearGradient
        colors={rimBorderColors}
        locations={[0, 0.5, 1]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={[styles.bevelRing, { borderRadius: radius }]}
      >
        {blurInner}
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
          shadowOpacity: theme.isLight ? 0.14 : 0.48,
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
  glidingSheenWrap: {
    position: 'absolute',
    top: -12,
    bottom: -12,
    left: -50,
    right: -50,
  },
});