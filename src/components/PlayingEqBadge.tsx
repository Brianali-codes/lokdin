// src/components/PlayingEqBadge.tsx
import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
    cancelAnimation,
    Easing,
    useAnimatedStyle,
    useSharedValue,
    withDelay,
    withRepeat,
    withSequence,
    withTiming,
} from 'react-native-reanimated';

interface PlayingEqBadgeProps {
  active: boolean;
  color: string;
  borderRadius?: number;
}

const EqBar = memo(function EqBar({
  delay,
  duration,
  color,
  active,
}: {
  delay: number;
  duration: number;
  color: string;
  active: boolean;
}) {
  const height = useSharedValue(5);

  useEffect(() => {
    if (active) {
      height.value = withDelay(
        delay,
        withRepeat(
          withSequence(
            withTiming(16, { duration, easing: Easing.inOut(Easing.quad) }),
            withTiming(4, { duration: Math.round(duration * 0.85), easing: Easing.inOut(Easing.quad) })
          ),
          -1,
          true
        )
      );
    } else {
      cancelAnimation(height);
      height.value = withTiming(5, { duration: 160 });
    }
  }, [active, delay, duration, height]);

  const animStyle = useAnimatedStyle(() => ({
    height: height.value,
  }));

  return <Animated.View style={[styles.bar, { backgroundColor: color }, animStyle]} />;
});

export const PlayingEqBadge = memo(function PlayingEqBadge({
  active,
  color,
  borderRadius = 10,
}: PlayingEqBadgeProps) {
  return (
    <View
      pointerEvents="none"
      style={[styles.overlay, { borderRadius }]}
    >
      <View style={styles.barsRow}>
        <EqBar delay={0} duration={360} color={color} active={active} />
        <EqBar delay={120} duration={300} color={color} active={active} />
        <EqBar delay={60} duration={420} color={color} active={active} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    backgroundColor: 'rgba(8, 10, 12, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2.5,
    height: 18,
  },
  bar: {
    width: 3,
    borderRadius: 2,
  },
});