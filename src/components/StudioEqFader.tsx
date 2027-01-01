// src/components/StudioEqFader.tsx
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withSpring,
} from 'react-native-reanimated';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';

interface StudioEqFaderProps {
  freqLabel: string;
  gainDb: number;
  minDb?: number;
  maxDb?: number;
  trackHeight?: number;
  accent: string;
  textColor: string;
  mutedColor: string;
  isLight?: boolean;
  onChange: (nextDb: number) => void;
}

const CAP_H = 34;
const CAP_W = 30;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export const StudioEqFader = memo(function StudioEqFader({
  freqLabel,
  gainDb,
  minDb = -12,
  maxDb = 12,
  trackHeight = 216,
  accent,
  textColor,
  mutedColor,
  isLight = false,
  onChange,
}: StudioEqFaderProps) {
  const grabbed = useSharedValue(0);
  const startDbRef = useRef(gainDb);
  const lastDbRef = useRef(gainDb);

  const usableTravel = trackHeight - CAP_H;
  const ratio = clamp((gainDb - minDb) / (maxDb - minDb), 0, 1);
  const capTop = (1 - ratio) * usableTravel;

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .activeOffsetY([-3, 3])
      .failOffsetX([-20, 20])
      .runOnJS(true)
      .onBegin(() => {
        startDbRef.current = gainDb;
        lastDbRef.current = gainDb;
        grabbed.value = withSpring(1, { damping: 16, stiffness: 280 });
        hapticTap();
      })
      .onUpdate((e) => {
        const deltaDb = (-e.translationY / Math.max(1, usableTravel)) * (maxDb - minDb);
        let next = Math.round((startDbRef.current + deltaDb) * 2) / 2;
        if (Math.abs(next) < 0.35) next = 0;
        next = clamp(next, minDb, maxDb);

        if (next !== lastDbRef.current) {
          if (next === 0 && lastDbRef.current !== 0) {
            hapticMedium();
          }
          lastDbRef.current = next;
          onChange(next);
        }
      })
      .onFinalize(() => {
        grabbed.value = withSpring(0, { damping: 16, stiffness: 240 });
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .runOnJS(true)
      .onEnd(() => {
        hapticSnap();
        onChange(0);
      });

    return Gesture.Simultaneous(pan, doubleTap);
  }, [gainDb, minDb, maxDb, usableTravel, onChange, grabbed]);

  const capAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + grabbed.value * 0.08 }],
  }));

  const centerY = trackHeight / 2;
  const capCenterY = capTop + CAP_H / 2;
  const fillTop = Math.min(centerY, capCenterY);
  const fillHeight = Math.abs(capCenterY - centerY);

  const isBoosted = Math.abs(gainDb) >= 0.5;
  const dbLabel = `${gainDb > 0 ? '+' : ''}${gainDb.toFixed(1)}`;

  return (
    <View style={styles.col}>
      <Text
        style={[
          styles.dbText,
          { color: isBoosted ? accent : mutedColor },
        ]}
      >
        {dbLabel}
      </Text>

      <GestureDetector gesture={gesture}>
        <View style={[styles.hitZone, { height: trackHeight }]}>
          {/* Precision horizontal console ticks (+12, +6, 0, -6, -12) */}
          {[0.08, 0.29, 0.5, 0.71, 0.92].map((pos, i) => {
            const isZero = i === 2;
            return (
              <View
                key={i}
                pointerEvents="none"
                style={[
                  styles.tickRow,
                  { top: pos * trackHeight - 0.5 },
                ]}
              >
                <View
                  style={[
                    styles.tickMark,
                    {
                      width: isZero ? 11 : 7,
                      backgroundColor: isZero
                        ? accent
                        : isLight
                        ? 'rgba(15,23,42,0.22)'
                        : 'rgba(255,255,255,0.20)',
                      opacity: isZero ? 0.75 : 0.85,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.tickMark,
                    {
                      width: isZero ? 11 : 7,
                      backgroundColor: isZero
                        ? accent
                        : isLight
                        ? 'rgba(15,23,42,0.22)'
                        : 'rgba(255,255,255,0.20)',
                      opacity: isZero ? 0.75 : 0.85,
                    },
                  ]}
                />
              </View>
            );
          })}

          {/* Recessed Milled Fader Track Slot */}
          <View
            pointerEvents="none"
            style={[
              styles.slot,
              {
                height: trackHeight - 12,
                backgroundColor: isLight ? 'rgba(15,23,42,0.14)' : 'rgba(0,0,0,0.68)',
                borderColor: isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.10)',
              },
            ]}
          >
            {/* Bipolar LED Meter Fill */}
            <View
              style={[
                styles.fillBar,
                {
                  top: Math.max(0, fillTop - 6),
                  height: fillHeight,
                  backgroundColor: accent,
                },
              ]}
            />
          </View>

          {/* Tactile 3D Machined Fader Cap */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.capWrap,
              { top: capTop },
              capAnimStyle,
            ]}
          >
            <LinearGradient
              colors={
                isLight
                  ? ['#FFFFFF', '#E2E8F0', '#CBD5E1']
                  : ['#4A505E', '#252932', '#14171D']
              }
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={[
                styles.capBody,
                {
                  borderColor: isLight
                    ? 'rgba(15,23,42,0.25)'
                    : 'rgba(255,255,255,0.28)',
                },
              ]}
            >
              {/* Tactile top/bottom grip ridges */}
              <View style={[styles.gripLine, { opacity: isLight ? 0.25 : 0.35 }]} />
              {/* Center glowing LED indicator slit */}
              <View
                style={[
                  styles.ledSlit,
                  {
                    backgroundColor: isBoosted ? accent : isLight ? '#334155' : '#E2E8F0',
                    shadowColor: accent,
                  },
                ]}
              />
              <View style={[styles.gripLine, { opacity: isLight ? 0.25 : 0.35 }]} />
            </LinearGradient>
          </Animated.View>
        </View>
      </GestureDetector>

      <Text style={[styles.freqText, { color: textColor }]}>{freqLabel}</Text>
    </View>
  );
});

const styles = StyleSheet.create({
  col: {
    width: 48,
    alignItems: 'center',
    gap: 7,
  },
  dbText: {
    fontSize: 10.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  hitZone: {
    width: 46,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  tickRow: {
    position: 'absolute',
    left: 2,
    right: 2,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tickMark: {
    height: 1.5,
    borderRadius: 1,
  },
  slot: {
    width: 8,
    borderRadius: 4,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  fillBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderRadius: 3,
    opacity: 0.9,
  },
  capWrap: {
    position: 'absolute',
    width: CAP_W,
    height: CAP_H,
    shadowColor: '#000000',
    shadowOpacity: 0.55,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  capBody: {
    flex: 1,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  gripLine: {
    width: 14,
    height: 1.2,
    borderRadius: 1,
    backgroundColor: '#FFFFFF',
  },
  ledSlit: {
    width: 18,
    height: 3.2,
    borderRadius: 2,
    shadowOpacity: 0.85,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  freqText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
});