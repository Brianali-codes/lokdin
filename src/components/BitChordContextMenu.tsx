// src/components/BitChordContextMenu.tsx
import type { LucideIcon } from 'lucide-react-native';
import React, { memo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLokdinApp } from '../context/LokdinAppContext';
import { hapticTap } from '../utils/haptics';
import { LiquidGlassSurface } from './LiquidGlassSurface';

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
    ? 'rgba(0,0,0,0.10)'
    : 'rgba(255,255,255,0.14)';
  const pressTint = theme.isLight
    ? 'rgba(0,0,0,0.06)'
    : 'rgba(255,255,255,0.08)';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable onPress={(e) => e.stopPropagation()} style={styles.popoverWrap}>
          <LiquidGlassSurface
            radius={26}
            intensity={82}
            contentStyle={styles.popoverInner}
          >
            {topActions.length > 0 && (
              <>
                <View style={styles.topActionsRow}>
                  {topActions.map((act) => (
                    <Pressable
                      key={act.label}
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
                    </Pressable>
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
                  <item.Icon size={20} color={theme.text} strokeWidth={1.8} />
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
        </Pressable>
      </Pressable>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.44)',
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    paddingRight: 18,
    paddingBottom: 30,
  },
  popoverWrap: {
    width: 268,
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
    paddingVertical: 12,
  },
  menuLabel: {
    fontSize: 14.5,
    fontWeight: '500',
  },
  menuSublabel: {
    fontSize: 12,
    marginTop: 1,
  },
});