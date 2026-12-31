// src/components/PlayerArtworkStage.tsx
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Disc3 } from 'lucide-react-native';
import { memo, useEffect, useMemo } from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
    cancelAnimation,
    Easing,
    Extrapolation,
    FadeIn,
    interpolate,
    useAnimatedStyle,
    useSharedValue,
    withRepeat,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Path, Stop, LinearGradient as SvgGrad } from 'react-native-svg';
import type { SyncedAudioFrame } from '../audio/visualizerEngine';
import type { useLokdinApp } from '../context/LokdinAppContext';
import type {
    ArtworkRadius,
    PlayerStyleSettings,
    VinylFinish,
} from '../theme/playerStyleStore';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';
import { MOTION } from './MotionPrimitives';
import { SyncedVisualizer } from './SyncedVisualizer';
import { TrackArtwork } from './TrackArtwork';

const SCREEN_W = Dimensions.get('window').width;
const CARD_SIZE = Math.min(268, SCREEN_W - 76);
const DISC_SIZE = Math.min(244, SCREEN_W - 96);
const ORB_SIZE = Math.min(206, SCREEN_W - 134);

interface PlayerArtworkStageProps {
  styleSettings: PlayerStyleSettings;
  audioFrame: SyncedAudioFrame;
  isPlaying: boolean;
  uri?: string;
  artworkUri?: string | null;
  resolvedBackdropUri?: string | null;
  theme: ReturnType<typeof useLokdinApp>['theme'];
  onDoubleTap: () => void;
  onSingleTap?: () => void;
  onSwipeNext?: () => void;
  onSwipePrev?: () => void;
}

function getCornerRadius(r: ArtworkRadius): number {
  if (r === 'sharp') return 8;
  if (r === 'soft') return 36;
  return 22;
}

function getVinylPalette(finish: VinylFinish, accent: string) {
  switch (finish) {
    case 'smoke':
      return {
        discFill: '#24272F',
        grooveA: 'rgba(255,255,255,0.14)',
        grooveB: 'rgba(255,255,255,0.08)',
        ring: 'rgba(255,255,255,0.45)',
      };
    case 'gold':
      return {
        discFill: '#6B5220',
        grooveA: 'rgba(255,235,175,0.28)',
        grooveB: 'rgba(255,215,120,0.14)',
        ring: '#F6D365',
      };
    case 'accent':
      return {
        discFill: `${accent}CC`,
        grooveA: 'rgba(255,255,255,0.24)',
        grooveB: 'rgba(0,0,0,0.18)',
        ring: '#FFFFFF',
      };
    default:
      return {
        discFill: '#111316',
        grooveA: 'rgba(255,255,255,0.10)',
        grooveB: 'rgba(255,255,255,0.06)',
        ring: accent,
      };
  }
}

export const PlayerArtworkStage = memo(function PlayerArtworkStage({
  styleSettings,
  audioFrame,
  isPlaying,
  uri,
  artworkUri,
  resolvedBackdropUri,
  theme,
  onDoubleTap,
  onSingleTap,
  onSwipeNext,
  onSwipePrev,
}: PlayerArtworkStageProps) {
  const {
    artworkStyle,
    artworkRadius,
    artworkShadow,
    bassPulse,
    showReflection,
    vinylFinish,
    visualizerMode,
    visualizerColorMode,
  } = styleSettings;

  const spin = useSharedValue(0);
  const armAngle = useSharedValue(isPlaying ? 24 : -4);
  const bassScale = useSharedValue(1);
  const auraOpacity = useSharedValue(0.25);
  const swipeX = useSharedValue(0);

  const isSpinningStage = artworkStyle === 'vinyl' || artworkStyle === 'cd';
  const spinDuration = artworkStyle === 'cd' ? 5200 : 7500;

  useEffect(() => {
    armAngle.value = withSpring(isPlaying ? 24 : -4, {
      damping: 15,
      stiffness: 110,
      mass: 0.9,
    });

    if (isPlaying && isSpinningStage) {
      spin.value = withRepeat(
        withTiming(spin.value + 360, {
          duration: spinDuration,
          easing: Easing.linear,
        }),
        -1,
        false
      );
    } else {
      cancelAnimation(spin);
    }
  }, [isPlaying, isSpinningStage, spinDuration, spin, armAngle]);

  useEffect(() => {
    const energy = bassPulse && isPlaying ? audioFrame.bassEnergy : 0;
    bassScale.value = withTiming(1 + energy * 0.045, { duration: 90 });
    auraOpacity.value = withTiming(0.22 + energy * 0.52, { duration: 95 });
  }, [audioFrame.bassEnergy, bassPulse, isPlaying, bassScale, auraOpacity]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value % 360}deg` }],
  }));

  const armStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -27 },
      { translateY: -60 },
      { rotate: `${armAngle.value}deg` },
      { translateX: 27 },
      { translateY: 60 },
    ],
  }));

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: bassScale.value }],
  }));

  const auraAnimStyle = useAnimatedStyle(() => ({
    opacity: auraOpacity.value,
    transform: [{ scale: 0.98 + (bassScale.value - 1) * 2.2 }],
  }));

  const swipeAnimStyle = useAnimatedStyle(() => {
    const tilt = interpolate(swipeX.value, [-130, 0, 130], [-7, 0, 7], Extrapolation.CLAMP);
    const op = interpolate(Math.abs(swipeX.value), [0, 140], [1, 0.55], Extrapolation.CLAMP);
    return {
      opacity: op,
      transform: [{ translateX: swipeX.value }, { rotate: `${tilt}deg` }],
    };
  });

  const stageGesture = useMemo(() => {
    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .runOnJS(true)
      .onEnd(() => {
        hapticMedium();
        onDoubleTap();
      });

    const singleTap = Gesture.Tap()
      .numberOfTaps(1)
      .runOnJS(true)
      .onEnd(() => {
        if (onSingleTap) {
          hapticTap();
          onSingleTap();
        }
      });

    const panX = Gesture.Pan()
      .activeOffsetX([-18, 18])
      .failOffsetY([-16, 16])
      .runOnJS(true)
      .onUpdate((e) => {
        swipeX.value = Math.max(-140, Math.min(140, e.translationX * 0.72));
      })
      .onEnd((e) => {
        if (e.translationX < -64 || e.velocityX < -650) {
          hapticSnap();
          onSwipeNext?.();
        } else if (e.translationX > 64 || e.velocityX > 650) {
          hapticSnap();
          onSwipePrev?.();
        }
        swipeX.value = withSpring(0, MOTION.glide);
      })
      .onFinalize(() => {
        swipeX.value = withSpring(0, MOTION.glide);
      });

    return Gesture.Simultaneous(panX, Gesture.Exclusive(doubleTap, singleTap));
  }, [swipeX, onDoubleTap, onSingleTap, onSwipeNext, onSwipePrev]);

  const showRadialRing = visualizerMode === 'ring';
  const cornerR = getCornerRadius(artworkRadius);

  // 1. DISSOLVE (FULL-BLEED HERO AT TOP OF PLAYER)
  if (artworkStyle === 'dissolve') {
    return (
      <GestureDetector gesture={stageGesture}>
        <View style={styles.dissolveTapZone}>
          {showRadialRing && (
            <Animated.View style={[styles.dissolveRingCenter, swipeAnimStyle]}>
              <SyncedVisualizer
                mode="ring"
                colorMode={visualizerColorMode}
                frame={audioFrame}
                accent={theme.accent}
                accentSecondary={theme.accentSecondary}
                neutralColor={theme.text}
                ringSize={230}
              />
            </Animated.View>
          )}
        </View>
      </GestureDetector>
    );
  }

  // 2. FRAMED STUDIO CARD
  if (artworkStyle === 'framed') {
    const shadowStyle =
      artworkShadow === 'none'
        ? undefined
        : artworkShadow === 'aura'
        ? {
            shadowColor: theme.accent,
            shadowOpacity: theme.isLight ? 0.3 : 0.45,
            shadowRadius: 28,
            shadowOffset: { width: 0, height: 14 },
            elevation: 18,
          }
        : {
            shadowColor: '#000000',
            shadowOpacity: theme.isLight ? 0.18 : 0.55,
            shadowRadius: 22,
            shadowOffset: { width: 0, height: 12 },
            elevation: 14,
          };

    return (
      <Animated.View entering={FadeIn.duration(220)} style={styles.stageCenter}>
        <GestureDetector gesture={stageGesture}>
          <View style={styles.stageInner}>
            <Animated.View style={[styles.stageInner, swipeAnimStyle]}>
              {artworkShadow === 'aura' && (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.auraHalo,
                    {
                      width: CARD_SIZE + 26,
                      height: CARD_SIZE + 26,
                      borderRadius: cornerR + 14,
                      backgroundColor: theme.accent,
                    },
                    auraAnimStyle,
                  ]}
                />
              )}

              <Animated.View style={[pulseStyle, shadowStyle]}>
                <View
                  style={[
                    styles.cardFrame,
                    {
                      width: CARD_SIZE,
                      height: CARD_SIZE,
                      borderRadius: cornerR,
                      borderColor: theme.glassBorder,
                    },
                  ]}
                >
                  <TrackArtwork
                    uri={uri}
                    artworkUri={artworkUri}
                    size={CARD_SIZE}
                    borderRadius={cornerR}
                    theme={theme}
                  />
                  <LinearGradient
                    pointerEvents="none"
                    colors={['rgba(255,255,255,0.22)', 'transparent']}
                    locations={[0, 0.28]}
                    style={[StyleSheet.absoluteFill, { borderRadius: cornerR }]}
                  />
                </View>
              </Animated.View>

              {showReflection && (
                <View
                  pointerEvents="none"
                  style={[
                    styles.reflectionBox,
                    { width: CARD_SIZE * 0.94, borderRadius: cornerR },
                  ]}
                >
                  {resolvedBackdropUri ? (
                    <Image
                      source={{ uri: resolvedBackdropUri }}
                      style={styles.reflectionImage}
                      contentFit="cover"
                      blurRadius={8}
                    />
                  ) : (
                    <View
                      style={[
                        StyleSheet.absoluteFill,
                        { backgroundColor: `${theme.accent}24` },
                      ]}
                    />
                  )}
                  <LinearGradient
                    colors={['transparent', theme.bg]}
                    locations={[0, 0.85]}
                    style={StyleSheet.absoluteFill}
                  />
                </View>
              )}
            </Animated.View>
          </View>
        </GestureDetector>
      </Animated.View>
    );
  }

  // 3. VINYL TURNTABLE
  if (artworkStyle === 'vinyl') {
    const half = DISC_SIZE / 2;
    const labelSize = Math.round(DISC_SIZE * 0.44);
    const vp = getVinylPalette(vinylFinish, theme.accent);

    return (
      <Animated.View entering={FadeIn.duration(220)} style={styles.stageCenter}>
        <GestureDetector gesture={stageGesture}>
          <View style={styles.stageInner}>
            <Animated.View style={[styles.stageInner, swipeAnimStyle]}>
              <View style={styles.discStageBox}>
                {showRadialRing && (
                  <View pointerEvents="none" style={styles.radialOverlay}>
                    <SyncedVisualizer
                      mode="ring"
                      colorMode={visualizerColorMode}
                      frame={audioFrame}
                      accent={theme.accent}
                      accentSecondary={theme.accentSecondary}
                      neutralColor={theme.text}
                      ringSize={DISC_SIZE + 54}
                    />
                  </View>
                )}

                <Animated.View style={pulseStyle}>
                  <View
                    style={[
                      styles.vinylPlatterRing,
                      {
                        borderColor: `${theme.accent}50`,
                        backgroundColor: theme.isLight
                          ? 'rgba(0,0,0,0.06)'
                          : 'rgba(0,0,0,0.34)',
                      },
                    ]}
                  >
                    <Animated.View
                      style={[
                        {
                          width: DISC_SIZE,
                          height: DISC_SIZE,
                          alignItems: 'center',
                          justifyContent: 'center',
                        },
                        spinStyle,
                      ]}
                    >
                      <Svg
                        width={DISC_SIZE}
                        height={DISC_SIZE}
                        viewBox={`0 0 ${DISC_SIZE} ${DISC_SIZE}`}
                      >
                        <Circle cx={half} cy={half} r={half - 2} fill={vp.discFill} />
                        <Circle cx={half} cy={half} r={half * 0.91} fill="none" stroke={vp.grooveA} strokeWidth={1.2} />
                        <Circle cx={half} cy={half} r={half * 0.82} fill="none" stroke={vp.grooveB} strokeWidth={1} />
                        <Circle cx={half} cy={half} r={half * 0.72} fill="none" stroke={vp.grooveA} strokeWidth={1.2} />
                        <Circle cx={half} cy={half} r={half * 0.62} fill="none" stroke={vp.grooveB} strokeWidth={1} />
                        <Circle cx={half} cy={half} r={half * 0.49} fill="none" stroke={vp.ring} strokeWidth={1.7} opacity={0.82} />
                      </Svg>

                      <View
                        style={[
                          styles.centerLabel,
                          {
                            width: labelSize,
                            height: labelSize,
                            borderRadius: labelSize / 2,
                          },
                        ]}
                      >
                        <TrackArtwork
                          uri={uri}
                          artworkUri={artworkUri}
                          size={labelSize}
                          borderRadius={labelSize / 2}
                          theme={theme}
                        />
                        <View style={styles.spindleHole} />
                      </View>
                    </Animated.View>
                  </View>
                </Animated.View>

                <Animated.View pointerEvents="none" style={[styles.tonearmWrap, armStyle]}>
                  <Svg width={90} height={156} viewBox="0 0 90 156">
                    <Circle
                      cx={64}
                      cy={22}
                      r={14}
                      fill="#252830"
                      stroke="rgba(255,255,255,0.28)"
                      strokeWidth={1.5}
                    />
                    <Circle cx={64} cy={22} r={6} fill={theme.accent} />
                    <Path
                      d="M64 26 L62 94 Q60 114 44 128"
                      stroke="#D4D8E0"
                      strokeWidth={4.2}
                      strokeLinecap="round"
                      fill="none"
                    />
                    <Path
                      d="M46 125 L35 138 L42 144 L53 131 Z"
                      fill="#1C1F26"
                      stroke="rgba(255,255,255,0.38)"
                      strokeWidth={1.2}
                    />
                    <Circle cx={37} cy={141} r={2.2} fill={theme.accent} />
                  </Svg>
                </Animated.View>
              </View>

              <Text style={[styles.stageHint, { color: theme.textMuted }]}>
                Swipe to skip · Tap for Desk Mode · Double-tap style
              </Text>
            </Animated.View>
          </View>
        </GestureDetector>
      </Animated.View>
    );
  }

  // 4. SPINNING CD
  if (artworkStyle === 'cd') {
    const half = DISC_SIZE / 2;
    return (
      <Animated.View entering={FadeIn.duration(220)} style={styles.stageCenter}>
        <GestureDetector gesture={stageGesture}>
          <View style={styles.stageInner}>
            <Animated.View style={[styles.stageInner, swipeAnimStyle]}>
              <View style={styles.discStageBox}>
                {showRadialRing && (
                  <View pointerEvents="none" style={styles.radialOverlay}>
                    <SyncedVisualizer
                      mode="ring"
                      colorMode={visualizerColorMode}
                      frame={audioFrame}
                      accent={theme.accent}
                      accentSecondary={theme.accentSecondary}
                      neutralColor={theme.text}
                      ringSize={DISC_SIZE + 54}
                    />
                  </View>
                )}

                <Animated.View style={pulseStyle}>
                  <View style={[styles.cdTrayFrame, { borderColor: theme.glassBorder }]}>
                    <Animated.View
                      style={[
                        {
                          width: DISC_SIZE,
                          height: DISC_SIZE,
                          borderRadius: half,
                          overflow: 'hidden',
                          alignItems: 'center',
                          justifyContent: 'center',
                        },
                        spinStyle,
                      ]}
                    >
                      <TrackArtwork
                        uri={uri}
                        artworkUri={artworkUri}
                        size={DISC_SIZE}
                        borderRadius={half}
                        theme={theme}
                      />

                      <Svg
                        width={DISC_SIZE}
                        height={DISC_SIZE}
                        viewBox={`0 0 ${DISC_SIZE} ${DISC_SIZE}`}
                        style={StyleSheet.absoluteFill}
                      >
                        <Defs>
                          <SvgGrad id="cdPrism" x1="0" y1="0" x2="1" y2="1">
                            <Stop offset="0%" stopColor="#60A5FA" stopOpacity="0.28" />
                            <Stop offset="35%" stopColor="#FFFFFF" stopOpacity="0.06" />
                            <Stop offset="65%" stopColor="#F472B6" stopOpacity="0.22" />
                            <Stop offset="100%" stopColor="#34D399" stopOpacity="0.26" />
                          </SvgGrad>
                        </Defs>
                        <Circle cx={half} cy={half} r={half} fill="url(#cdPrism)" />
                        <Circle
                          cx={half}
                          cy={half}
                          r={half - 1.5}
                          fill="none"
                          stroke="rgba(255,255,255,0.45)"
                          strokeWidth={2}
                        />
                        <Circle
                          cx={half}
                          cy={half}
                          r={half * 0.27}
                          fill="rgba(255,255,255,0.22)"
                          stroke="rgba(255,255,255,0.55)"
                          strokeWidth={1.5}
                        />
                        <Circle
                          cx={half}
                          cy={half}
                          r={half * 0.12}
                          fill={theme.bg}
                          stroke="rgba(255,255,255,0.4)"
                          strokeWidth={1.2}
                        />
                      </Svg>
                    </Animated.View>
                  </View>
                </Animated.View>
              </View>

              <Text style={[styles.stageHint, { color: theme.textMuted }]}>
                Swipe to skip · Tap for Desk Mode · Double-tap style
              </Text>
            </Animated.View>
          </View>
        </GestureDetector>
      </Animated.View>
    );
  }

  // 5. PULSE ORB
  return (
    <Animated.View entering={FadeIn.duration(220)} style={styles.stageCenter}>
      <GestureDetector gesture={stageGesture}>
        <View style={styles.stageInner}>
          <Animated.View style={[styles.stageInner, swipeAnimStyle]}>
            <View style={styles.discStageBox}>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.orbAura,
                  {
                    width: ORB_SIZE + 54,
                    height: ORB_SIZE + 54,
                    borderRadius: (ORB_SIZE + 54) / 2,
                    borderColor: theme.accent,
                    backgroundColor: `${theme.accent}18`,
                  },
                  auraAnimStyle,
                ]}
              />

              {visualizerMode !== 'off' && (
                <View pointerEvents="none" style={styles.radialOverlay}>
                  <SyncedVisualizer
                    mode="ring"
                    colorMode={visualizerColorMode}
                    frame={audioFrame}
                    accent={theme.accent}
                    accentSecondary={theme.accentSecondary}
                    neutralColor={theme.text}
                    ringSize={ORB_SIZE + 68}
                  />
                </View>
              )}

              <Animated.View style={pulseStyle}>
                <View
                  style={[
                    styles.orbFrame,
                    {
                      width: ORB_SIZE,
                      height: ORB_SIZE,
                      borderRadius: ORB_SIZE / 2,
                      borderColor: `${theme.accent}88`,
                    },
                  ]}
                >
                  {uri || artworkUri ? (
                    <TrackArtwork
                      uri={uri}
                      artworkUri={artworkUri}
                      size={ORB_SIZE}
                      borderRadius={ORB_SIZE / 2}
                      theme={theme}
                    />
                  ) : (
                    <Disc3 size={68} color={theme.textMuted} />
                  )}
                </View>
              </Animated.View>
            </View>
          </Animated.View>
        </View>
      </GestureDetector>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  dissolveTapZone: {
    flex: 1,
    minHeight: 160,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dissolveRingCenter: { opacity: 0.85 },
  stageCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  auraHalo: { position: 'absolute', top: -10 },
  cardFrame: { overflow: 'hidden', borderWidth: 1 },
  reflectionBox: {
    height: 30,
    overflow: 'hidden',
    opacity: 0.28,
    marginTop: -4,
  },
  reflectionImage: {
    width: '100%',
    height: CARD_SIZE,
    transform: [{ scaleY: -1 }],
  },
  discStageBox: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radialOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vinylPlatterRing: {
    padding: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  centerLabel: {
    position: 'absolute',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  spindleHole: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#0A0B0A',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.45)',
  },
  tonearmWrap: {
    position: 'absolute',
    top: -8,
    right: -18,
    width: 90,
    height: 156,
  },
  cdTrayFrame: {
    padding: 6,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  orbAura: { position: 'absolute', borderWidth: 1.5 },
  orbFrame: {
    overflow: 'hidden',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageHint: { fontSize: 11, fontWeight: '600' },
});