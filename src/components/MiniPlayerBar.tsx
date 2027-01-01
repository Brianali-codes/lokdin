// src/components/MiniPlayerBar.tsx
import { usePathname, useRouter } from 'expo-router';
import { FastForward, Pause, Play } from 'lucide-react-native';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { audioEngine } from '../audio/engine';
import { useLokdinApp } from '../context/LokdinAppContext';
import { useAppearance } from '../theme/appearanceStore';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { MOTION } from './MotionPrimitives';
import { TrackArtwork } from './TrackArtwork';

const SWIPE_X_THRESHOLD = 48;
const SWIPE_UP_THRESHOLD = -36;

export const DockedSpotifyMiniPlayer = memo(function DockedSpotifyMiniPlayer() {
  const router = useRouter();
  const pathname = usePathname();
  const { theme, currentTrack } = useLokdinApp();
  const { glass } = useAppearance();
  const [isPlaying, setIsPlaying] = useState(false);

  const isVisible = Boolean(currentTrack) && pathname !== '/player';
  const syncInFlightRef = useRef(false);
  const peakInFlightRef = useRef(false);

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const pressScale = useSharedValue(1);
  const bassGlow = useSharedValue(0);
  const progress = useSharedValue(0);

  const sync = useCallback(async () => {
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    try {
      const snap = await audioEngine.getPlaybackSnapshot();
      setIsPlaying((prev) => (prev === snap.isPlaying ? prev : snap.isPlaying));
      const dur = snap.durationMs || currentTrack?.durationMs || 0;
      const ratio = dur > 0 ? Math.max(0, Math.min(1, snap.positionMs / dur)) : 0;
      progress.value = withTiming(ratio, { duration: 700 });
    } catch {
      // ignore
    } finally {
      syncInFlightRef.current = false;
    }
  }, [currentTrack?.durationMs, progress]);

  useEffect(() => {
    if (!isVisible) return;
    sync();
    const id = setInterval(sync, 750);
    return () => clearInterval(id);
  }, [isVisible, sync]);

  useEffect(() => {
    if (!isVisible || !isPlaying || !glass.enabled || !glass.bassGlow) {
      bassGlow.value = withTiming(0, { duration: 220 });
      return;
    }
    let active = true;
    const id = setInterval(async () => {
      if (!active || peakInFlightRef.current) return;
      peakInFlightRef.current = true;
      try {
        const p = await audioEngine.getPeakAndOverload();
        if (!active) return;
        const level = Math.min(1, Math.max(0, Math.max(p.peakL, p.peakR)));
        bassGlow.value = withTiming(level, { duration: 190 });
      } catch {
        // ignore
      } finally {
        peakInFlightRef.current = false;
      }
    }, 200);
    return () => {
      active = false;
      peakInFlightRef.current = false;
      clearInterval(id);
    };
  }, [isVisible, isPlaying, bassGlow, glass.enabled, glass.bassGlow]);

  const openPlayer = useCallback(() => {
    hapticTap();
    router.push('/player');
  }, [router]);

  const handleToggle = useCallback(async () => {
    hapticMedium();
    if (isPlaying) await audioEngine.pause();
    else await audioEngine.play();
    await sync();
  }, [isPlaying, sync]);

  const handleNext = useCallback(async () => {
    hapticSnap();
    await audioEngine.skipNext();
    await sync();
  }, [sync]);

  const handlePrev = useCallback(async () => {
    hapticSnap();
    await audioEngine.skipPrevious();
    await sync();
  }, [sync]);

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(10)
        .runOnJS(true)
        .onUpdate((e) => {
          if (Math.abs(e.translationY) > Math.abs(e.translationX) && e.translationY < 0) {
            translateY.value = Math.max(-52, e.translationY * 0.65);
            translateX.value = withSpring(0, MOTION.press);
          } else {
            translateX.value = Math.max(-72, Math.min(72, e.translationX * 0.55));
            translateY.value = withSpring(0, MOTION.press);
          }
        })
        .onEnd((e) => {
          if (e.translationY < SWIPE_UP_THRESHOLD || e.velocityY < -650) {
            openPlayer();
          } else if (e.translationX < -SWIPE_X_THRESHOLD) {
            handleNext();
          } else if (e.translationX > SWIPE_X_THRESHOLD) {
            handlePrev();
          }
          translateX.value = withSpring(0, MOTION.glide);
          translateY.value = withSpring(0, MOTION.glide);
        })
        .onFinalize(() => {
          translateX.value = withSpring(0, MOTION.glide);
          translateY.value = withSpring(0, MOTION.glide);
        }),
    [translateX, translateY, openPlayer, handleNext, handlePrev]
  );

  const motionStyle = useAnimatedStyle(() => {
    const tilt = interpolate(translateX.value, [-72, 0, 72], [-1.2, 0, 1.2]);
    const liftScale = interpolate(translateY.value, [-52, 0], [1.03, 1]);
    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
        { rotate: `${tilt}deg` },
        { scale: pressScale.value * liftScale },
      ],
    };
  });

  const rimGlowStyle = useAnimatedStyle(() => ({
    opacity: bassGlow.value * 0.52,
  }));

  const progressThreadStyle = useAnimatedStyle(() => ({
    width: `${Math.round(progress.value * 100)}%`,
  }));

  if (!currentTrack) return null;

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[styles.wrap, motionStyle]}>
        <Pressable
          onPressIn={() => {
            pressScale.value = withSpring(0.975, MOTION.press);
          }}
          onPressOut={() => {
            pressScale.value = withSpring(1, MOTION.press);
          }}
          onPress={openPlayer}
        >
          <LiquidGlassSurface radius={28} intensity={76}>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.reactiveRim,
                { borderColor: theme.accent },
                rimGlowStyle,
              ]}
            />

            <View style={styles.innerRow}>
              <TrackArtwork
                uri={currentTrack.uri}
                artworkUri={currentTrack.artworkUri}
                size={42}
                borderRadius={10}
                theme={theme}
              />

              <View style={styles.meta}>
                <Text
                  style={[styles.title, { color: theme.text, fontFamily: theme.fontFamily }]}
                  numberOfLines={1}
                >
                  {currentTrack.title}
                </Text>
                <Text style={[styles.artist, { color: theme.textMuted }]} numberOfLines={1}>
                  {currentTrack.artist}
                </Text>
              </View>

              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  handleToggle();
                }}
                style={styles.iconBtn}
              >
                {isPlaying ? (
                  <Pause size={21} color={theme.text} fill={theme.text} />
                ) : (
                  <Play size={21} color={theme.text} fill={theme.text} />
                )}
              </Pressable>

              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  handleNext();
                }}
                style={styles.iconBtn}
              >
                <FastForward size={21} color={theme.text} fill={theme.text} />
              </Pressable>
            </View>

            <View
              pointerEvents="none"
              style={[
                styles.progressTrack,
                {
                  backgroundColor: theme.isLight
                    ? 'rgba(0,0,0,0.08)'
                    : 'rgba(255,255,255,0.10)',
                },
              ]}
            >
              <Animated.View
                style={[
                  styles.progressFill,
                  { backgroundColor: theme.accent },
                  progressThreadStyle,
                ]}
              />
            </View>
          </LiquidGlassSurface>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
});

export const MiniPlayerBar = memo(function MiniPlayerBar() {
  return null;
});

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: 14,
    marginBottom: 8,
  },
  reactiveRim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 27,
    borderWidth: 1.5,
  },
  innerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 10,
  },
  meta: { flex: 1, gap: 1 },
  title: { fontSize: 14, fontWeight: '700' },
  artist: { fontSize: 12, fontWeight: '500' },
  iconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 0,
    height: 2,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
});