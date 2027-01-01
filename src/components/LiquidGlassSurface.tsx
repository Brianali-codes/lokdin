// src/components/LiquidGlassSurface.tsx
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import React, { memo, useId } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import Svg, {
  Defs,
  Ellipse,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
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
  subtle: 32,
  balanced: 58,
  frosted: 86,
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

  // Unique SVG gradient IDs so multiple glass panels on screen never collide
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');
  const idTopPrism = `lgTop_${uid}`;
  const idRightPrism = `lgRight_${uid}`;
  const idBottomPrism = `lgBot_${uid}`;

  const blurStrength = intensity ?? INTENSITY_MAP[glass.intensity];
  const useBlur = glass.enabled;
  const innerRadius = Math.max(0, radius - 1);

  // Smoky translucent optical glass tint (matches reference image)
  const defaultGlassTint = theme.isLight
    ? 'rgba(248, 250, 255, 0.42)'
    : 'rgba(14, 16, 22, 0.36)';

  const bg = glass.enabled
    ? backgroundColorOverride ?? defaultGlassTint
    : theme.surface;

  // UI-thread scroll-reactive specular glint
  const movingSheenStyle = useAnimatedStyle(() => {
    const y = activeScrollY.value;
    const shiftX = Math.sin(y * 0.008) * 44;
    const shiftY = Math.cos(y * 0.0055) * 7;
    const opacity = 0.28 + Math.abs(Math.sin(y * 0.01)) * 0.32;
    return {
      opacity,
      transform: [{ translateX: shiftX }, { translateY: shiftY }],
    };
  });

  // UI-thread subtle chromatic caustic drift along edges while scrolling
  const causticDriftStyle = useAnimatedStyle(() => {
    const y = activeScrollY.value;
    const dx = Math.sin(y * 0.0065) * 14;
    const dy = Math.cos(y * 0.005) * 4;
    return {
      transform: [{ translateX: dx }, { translateY: dy }],
    };
  });

  const rimBorderColors: [string, string, string, string] = theme.isLight
    ? [
        'rgba(255, 255, 255, 0.98)',
        'rgba(175, 225, 255, 0.55)',
        'rgba(255, 215, 175, 0.48)',
        'rgba(255, 255, 255, 0.85)',
      ]
    : [
        'rgba(255, 255, 255, 0.52)',
        'rgba(130, 215, 255, 0.24)',
        'rgba(255, 178, 118, 0.22)',
        'rgba(255, 255, 255, 0.28)',
      ];

  const sheenColors: [string, string, string] = theme.isLight
    ? ['transparent', 'rgba(255, 255, 255, 0.62)', 'transparent']
    : ['transparent', 'rgba(255, 255, 255, 0.16)', 'transparent'];

  const bottomCaustic = theme.isLight
    ? 'rgba(255, 255, 255, 0.55)'
    : 'rgba(255, 255, 255, 0.12)';

  const coreContent = (
    <View
      style={[
        styles.inner,
        {
          borderRadius: innerRadius,
          backgroundColor: bg,
        },
        contentStyle,
      ]}
    >
      {/* Layer 1: Prismatic Chromatic Edge Caustics (Warm Amber + Cool Cyan + Specular Core) */}
      {glass.enabled && refraction && (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, causticDriftStyle]}
        >
          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 320 140"
            preserveAspectRatio="none"
          >
            <Defs>
              {/* Top-center-right optical bloom */}
              <RadialGradient id={idTopPrism} cx="54%" cy="0%" rx="38%" ry="52%">
                <Stop
                  offset="0%"
                  stopColor="#FFFFFF"
                  stopOpacity={theme.isLight ? '0.68' : '0.46'}
                />
                <Stop
                  offset="34%"
                  stopColor="#8AD8FF"
                  stopOpacity={theme.isLight ? '0.32' : '0.26'}
                />
                <Stop
                  offset="64%"
                  stopColor="#FFA96B"
                  stopOpacity={theme.isLight ? '0.24' : '0.20'}
                />
                <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
              </RadialGradient>

              {/* Upper-right rim dispersion */}
              <RadialGradient id={idRightPrism} cx="96%" cy="28%" rx="26%" ry="48%">
                <Stop
                  offset="0%"
                  stopColor="#FFAE70"
                  stopOpacity={theme.isLight ? '0.34' : '0.30'}
                />
                <Stop
                  offset="45%"
                  stopColor="#78CFFF"
                  stopOpacity={theme.isLight ? '0.24' : '0.20'}
                />
                <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
              </RadialGradient>

              {/* Bottom-left counter-refraction */}
              <RadialGradient id={idBottomPrism} cx="14%" cy="100%" rx="34%" ry="54%">
                <Stop
                  offset="0%"
                  stopColor="#FFFFFF"
                  stopOpacity={theme.isLight ? '0.58' : '0.34'}
                />
                <Stop
                  offset="42%"
                  stopColor="#FFB076"
                  stopOpacity={theme.isLight ? '0.26' : '0.22'}
                />
                <Stop
                  offset="74%"
                  stopColor="#82D4FF"
                  stopOpacity={theme.isLight ? '0.18' : '0.14'}
                />
                <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
              </RadialGradient>
            </Defs>

            <Rect x="0" y="0" width="320" height="140" fill={`url(#${idTopPrism})`} />
            <Ellipse cx="305" cy="38" rx="90" ry="68" fill={`url(#${idRightPrism})`} />
            <Rect x="0" y="0" width="320" height="140" fill={`url(#${idBottomPrism})`} />
          </Svg>
        </Animated.View>
      )}

      {/* Layer 2: Scroll-reactive diagonal specular sheen */}
      {glass.enabled && glass.specularRim && (
        <Animated.View
          pointerEvents="none"
          style={[styles.glidingSheenWrap, movingSheenStyle]}
        >
          <LinearGradient
            colors={sheenColors}
            locations={[0, 0.5, 1]}
            start={{ x: 0, y: 0.1 }}
            end={{ x: 1, y: 0.9 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      )}

      {/* Layer 3: Curved-lip overhead specular highlight */}
      {glass.enabled && glass.specularRim && (
        <LinearGradient
          pointerEvents="none"
          colors={[theme.glassSpecular, 'rgba(255,255,255,0.03)', 'transparent']}
          locations={[0, 0.18, 0.48]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: innerRadius }]}
        />
      )}

      {/* Layer 4: Subtle bottom inner caustic bounce */}
      {glass.enabled && glass.specularRim && (
        <LinearGradient
          pointerEvents="none"
          colors={['transparent', bottomCaustic]}
          locations={[0.78, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: innerRadius }]}
        />
      )}

      {/* Layer 5: Crisp inner optical hairline rim */}
      {glass.enabled && glass.specularRim && (
        <View
          pointerEvents="none"
          style={[
            styles.innerHairline,
            {
              borderRadius: innerRadius,
              borderColor: theme.isLight
                ? 'rgba(255, 255, 255, 0.55)'
                : 'rgba(255, 255, 255, 0.14)',
            },
          ]}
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
      style={[styles.clip, { borderRadius: innerRadius }]}
    >
      {coreContent}
    </BlurView>
  ) : (
    <View style={[styles.clip, { borderRadius: innerRadius }]}>
      {coreContent}
    </View>
  );

  const framed =
    glass.enabled && glass.specularRim ? (
      <LinearGradient
        colors={rimBorderColors}
        locations={[0, 0.34, 0.68, 1]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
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
          shadowOpacity: theme.isLight ? 0.16 : 0.55,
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
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  bevelRing: {
    padding: 1.15,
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
  innerHairline: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    borderWidth: StyleSheet.hairlineWidth,
  },
  glidingSheenWrap: {
    position: 'absolute',
    top: -14,
    bottom: -14,
    left: -56,
    right: -56,
  },
});