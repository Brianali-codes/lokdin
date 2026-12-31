// src/components/SwipeableTrackRow.tsx
import { ListStart, Star, Trash2 } from 'lucide-react-native';
import React, { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
    Extrapolation,
    interpolate,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
} from 'react-native-reanimated';
import { useLokdinApp } from '../context/LokdinAppContext';
import { hapticMedium, hapticSnap } from '../utils/haptics';
import { MOTION } from './MotionPrimitives';

interface SwipeableTrackRowProps {
  children: React.ReactNode;
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  rightLabel?: string;
  leftLabel?: string;
  leftMode?: 'like' | 'remove';
  isLiked?: boolean;
}

const TRIGGER_THRESHOLD = 62;

export const SwipeableTrackRow = memo(function SwipeableTrackRow({
  children,
  onSwipeRight,
  onSwipeLeft,
  rightLabel = 'Play Next',
  leftLabel,
  leftMode = 'like',
  isLiked = false,
}: SwipeableTrackRowProps) {
  const { theme } = useLokdinApp();
  const translateX = useSharedValue(0);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-18, 18])
        .failOffsetY([-12, 12])
        .runOnJS(true)
        .onUpdate((e) => {
          const maxR = onSwipeRight ? 96 : 0;
          const minL = onSwipeLeft ? -96 : 0;
          translateX.value = Math.max(minL, Math.min(maxR, e.translationX * 0.78));
        })
        .onEnd((e) => {
          if (onSwipeRight && e.translationX > TRIGGER_THRESHOLD) {
            hapticSnap();
            onSwipeRight();
          } else if (onSwipeLeft && e.translationX < -TRIGGER_THRESHOLD) {
            hapticMedium();
            onSwipeLeft();
          }
          translateX.value = withSpring(0, MOTION.glide);
        })
        .onFinalize(() => {
          translateX.value = withSpring(0, MOTION.glide);
        }),
    [translateX, onSwipeRight, onSwipeLeft]
  );

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const rightPillStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [8, 56], [0, 1], Extrapolation.CLAMP),
    transform: [
      { scale: interpolate(translateX.value, [8, 64], [0.82, 1], Extrapolation.CLAMP) },
    ],
  }));

  const leftPillStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-56, -8], [1, 0], Extrapolation.CLAMP),
    transform: [
      { scale: interpolate(translateX.value, [-64, -8], [1, 0.82], Extrapolation.CLAMP) },
    ],
  }));

  const resolvedLeftLabel =
    leftLabel ?? (leftMode === 'remove' ? 'Remove' : isLiked ? 'Unlike' : 'Like');
  const leftColor = leftMode === 'remove' ? theme.danger : theme.accent;
  const accentBtnText = theme.isLight ? '#FFFFFF' : '#090B0E';

  return (
    <View style={styles.wrap}>
      {/* Background Action Reveals */}
      <View pointerEvents="none" style={styles.actionsLayer}>
        {onSwipeRight ? (
          <Animated.View
            style={[
              styles.actionPill,
              { backgroundColor: theme.accent },
              rightPillStyle,
            ]}
          >
            <ListStart size={14} color={accentBtnText} strokeWidth={2.4} />
            <Text style={[styles.actionText, { color: accentBtnText }]}>
              {rightLabel}
            </Text>
          </Animated.View>
        ) : (
          <View />
        )}

        {onSwipeLeft ? (
          <Animated.View
            style={[
              styles.actionPill,
              { backgroundColor: leftColor },
              leftPillStyle,
            ]}
          >
            {leftMode === 'remove' ? (
              <Trash2 size={14} color="#FFFFFF" strokeWidth={2.4} />
            ) : (
              <Star
                size={14}
                color={accentBtnText}
                fill={isLiked ? 'transparent' : accentBtnText}
                strokeWidth={2.4}
              />
            )}
            <Text
              style={[
                styles.actionText,
                { color: leftMode === 'remove' ? '#FFFFFF' : accentBtnText },
              ]}
            >
              {resolvedLeftLabel}
            </Text>
          </Animated.View>
        ) : (
          <View />
        )}
      </View>

      {/* Foreground Draggable Row */}
      <GestureDetector gesture={panGesture}>
        <View>
          <Animated.View style={rowStyle}>{children}</Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  actionsLayer: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  actionText: {
    fontSize: 11,
    fontWeight: '800',
  },
});