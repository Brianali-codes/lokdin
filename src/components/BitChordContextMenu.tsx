// src/components/BitChordContextMenu.tsx
import type { LucideIcon } from 'lucide-react-native';
import React, { memo, useEffect } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { useLokdinApp } from '../context/LokdinAppContext';
import { hapticTap } from '../utils/haptics';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { MOTION, SpringPressable } from './MotionPrimitives';

export interface ContextMenuTopAction {
  label: string;
  Icon: LucideIcon;
  active?: boolean;
  onPress: () => void;
}

export interface ContextMenuItem {
  label: string;
  sublabel?: string;
  Icon: LucideIcon;
  dividerAbove?: boolean;
  onPress: () => void;
}

interface BitChordContextMenuProps {
  visible: boolean;
  onClose: () => void;
  topActions?: ContextMenuTopAction[];
  items: ContextMenuItem[];
}

export const BitChordContextMenu = memo(function BitChordContextMenu({
  visible,
  onClose,
  topActions = [],
  items,
}: BitChordContextMenuProps) {
  const { theme } = useLokdinApp();
  const dividerColor = theme.isLight
    ? 'rgba(0,0,0,0.09)'
    : 'rgba(255,255,255,0.12)';
  const pressTint = theme.isLight
    ? 'rgba(0,0,0,0.05)'
    : 'rgba(255,255,255,0.07)';

  const backdropOpacity = useSharedValue(0);
  const popScale = useSharedValue(0.88);
  const popTranslateY = useSharedValue(22);

  useEffect(() => {
    if (visible) {
      backdropOpacity.value = 0;
      popScale.value = 0.88;
      popTranslateY.value = 22;

      backdropOpacity.value = withTiming(1, { duration: 180 });
      popScale.value = withSpring(1, MOTION.sheet);
      popTranslateY.value = withSpring(0, MOTION.sheet);
    }
  }, [visible, backdropOpacity, popScale, popTranslateY]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const popoverStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
    transform: [
      { translateY: popTranslateY.value },
      { scale: popScale.value },
    ],
  }));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <Animated.View style={[styles.popoverWrap, popoverStyle]}>
          <LiquidGlassSurface
            radius={28}
            intensity={84}
            contentStyle={styles.popoverInner}
          >
            {topActions.length > 0 && (
              <>
                <View style={styles.topActionsRow}>
                  {topActions.map((act) => (
                    <SpringPressable
                      key={act.label}
                      scaleTo={0.9}
                      onPress={() => {
                        hapticTap();
                        act.onPress();
                        onClose();
                      }}
                      style={styles.topActionBtn}
                    >
                      <act.Icon
                        size={22}
                        color={act.active ? theme.accent : theme.text}
                        fill={act.active ? theme.accent : 'transparent'}
                        strokeWidth={1.9}
                      />
                      <Text style={[styles.topActionLabel, { color: theme.text }]}>
                        {act.label}
                      </Text>
                    </SpringPressable>
                  ))}
                </View>
                <View style={[styles.divider, { backgroundColor: dividerColor }]} />
              </>
            )}

            {items.map((item, idx) => (
              <React.Fragment key={`${item.label}-${idx}`}>
                {item.dividerAbove && (
                  <View style={[styles.divider, { backgroundColor: dividerColor }]} />
                )}
                <Pressable
                  onPress={() => {
                    hapticTap();
                    item.onPress();
                    onClose();
                  }}
                  style={({ pressed }) => [
                    styles.menuRow,
                    pressed && { backgroundColor: pressTint },
                  ]}
                >
                  <item.Icon size={19} color={theme.text} strokeWidth={1.85} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.menuLabel, { color: theme.text }]}>
                      {item.label}
                    </Text>
                    {item.sublabel ? (
                      <Text
                        style={[styles.menuSublabel, { color: theme.textMuted }]}
                        numberOfLines={1}
                      >
                        {item.sublabel}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              </React.Fragment>
            ))}
          </LiquidGlassSurface>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.46)',
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    paddingRight: 18,
    paddingBottom: 30,
  },
  popoverWrap: {
    width: 272,
  },
  popoverInner: {
    paddingVertical: 8,
  },
  topActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  topActionBtn: {
    alignItems: 'center',
    gap: 5,
    minWidth: 64,
  },
  topActionLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 16,
    marginVertical: 4,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 12.5,
  },
  menuLabel: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  menuSublabel: {
    fontSize: 12,
    marginTop: 1,
  },
});