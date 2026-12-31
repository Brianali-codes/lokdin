// src/components/MiniPlayerBar.tsx
import { useRouter } from 'expo-router';
import { FastForward, Pause, Play } from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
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
import { TrackArtwork } from './TrackArtwork';

const SWIPE_THRESHOLD = 52;

export const DockedSpotifyMiniPlayer = memo(function DockedSpotifyMiniPlayer() {
  const router = useRouter();
  const { theme, currentTrack } = useLokdinApp();
  const { glass } = useAppearance();
  const [isPlaying, setIsPlaying] = useState(false);

  // UI-thread shared values (zero React re-renders during gesture or bass pulse)
  const translateX = useSharedValue(0);
  const bassGlow = useSharedValue(0);

  const sync = useCallback(async () => {
    try {
      const snap = await audioEngine.getPlaybackSnapshot();
      setIsPlaying(snap.isPlaying);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    sync();
    const id = setInterval(sync, 450);
    return () => clearInterval(id);
  }, [sync]);

  // Lightweight 10fps peak poll ONLY while playing -> drives Reanimated UI-thread rim glow
  useEffect(() => {
    if (!isPlaying || !glass.enabled || !glass.bassGlow) {
      bassGlow.value = withTiming(0, { duration: 220 });
      return;
    }
    let active = true;
    const id = setInterval(async () => {
      try {
        const p = await audioEngine.getPeakAndOverload();
        if (!active) return;
        const level = Math.min(1, Math.max(0, Math.max(p.peakL, p.peakR)));
        bassGlow.value = withTiming(level, { duration: 100 });
      } catch {
        // ignore
      }
    }, 105);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [isPlaying, bassGlow, glass.enabled, glass.bassGlow]);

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

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-14, 14])
        .failOffsetY([-12, 12])
        .runOnJS(true)
        .onUpdate((e) => {
          translateX.value = Math.max(-72, Math.min(72, e.translationX * 0.55));
        })
        .onEnd((e) => {
          if (e.translationX < -SWIPE_THRESHOLD) {
            handleNext();
          } else if (e.translationX > SWIPE_THRESHOLD) {
            handlePrev();
          }
          translateX.value = withSpring(0, { damping: 18, stiffness: 260 });
        })
        .onFinalize(() => {
          translateX.value = withSpring(0, { damping: 18, stiffness: 260 });
        }),
    [translateX, handleNext, handlePrev]
  );

  const slideAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const rimGlowStyle = useAnimatedStyle(() => ({
    opacity: bassGlow.value * 0.55,
  }));

  if (!currentTrack) return null;

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View style={[styles.wrap, slideAnimStyle]}>
        <Pressable
          onPress={() => {
            hapticTap();
            router.push('/player');
          }}
        >
          <LiquidGlassSurface radius={28} intensity={76}>
            {/* Audio-reactive accent rim overlay */}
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
          </LiquidGlassSurface>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
});

/** No-op export so legacy screen imports never duplicate the docked mini-player */
export const MiniPlayerBar = memo(function MiniPlayerBar() {
  return null;
});

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: 14,
    marginBottom: 8,
  },
  reactiveRim: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    borderRadius: 28,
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
});