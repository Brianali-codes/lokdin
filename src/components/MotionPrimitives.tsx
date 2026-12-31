// src/components/MotionPrimitives.tsx
import React, { memo, useCallback } from 'react';
import {
    Pressable,
    type PressableProps,
    type StyleProp,
    type ViewStyle,
} from 'react-native';
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { hapticTap } from '../utils/haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Cohesive physics language shared across all gestures & transitions */
export const MOTION = {
  /** Snappy tactile response for buttons, pills & cards */
  press: { damping: 18, stiffness: 380, mass: 0.7 },
  /** Fluid, organic glide for sliding indicators & dock transitions */
  glide: { damping: 22, stiffness: 240, mass: 0.85 },
  /** Plush spring for Player maximize/minimize & sheets */
  sheet: { damping: 24, stiffness: 210, mass: 0.95 },
} as const;

interface SpringPressableProps extends Omit<PressableProps, 'style'> {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  haptic?: boolean;
}

export const SpringPressable = memo(function SpringPressable({
  children,
  style,
  scaleTo = 0.965,
  haptic = false,
  onPressIn,
  onPressOut,
  onPress,
  ...rest
}: SpringPressableProps) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const handlePressIn = useCallback(
    (e: Parameters<NonNullable<PressableProps['onPressIn']>>[0]) => {
      scale.value = withSpring(scaleTo, MOTION.press);
      opacity.value = withTiming(0.92, { duration: 90 });
      onPressIn?.(e);
    },
    [scale, opacity, scaleTo, onPressIn]
  );

  const handlePressOut = useCallback(
    (e: Parameters<NonNullable<PressableProps['onPressOut']>>[0]) => {
      scale.value = withSpring(1, MOTION.press);
      opacity.value = withTiming(1, { duration: 140 });
      onPressOut?.(e);
    },
    [scale, opacity, onPressOut]
  );

  const handlePress = useCallback(
    (e: Parameters<NonNullable<PressableProps['onPress']>>[0]) => {
      if (haptic) hapticTap();
      onPress?.(e);
    },
    [haptic, onPress]
  );

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return (
    <AnimatedPressable
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={handlePress}
      style={[style, animStyle]}
      {...rest}
    >
      {children}
    </AnimatedPressable>
  );
});