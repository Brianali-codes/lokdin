// src/components/HomeScreenCustomizerCard.tsx
import { ArrowDown, ArrowUp, RotateCcw } from 'lucide-react-native';
import { memo } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useHomeLayout } from '../theme/homeLayoutStore';
import type { LokdinTheme } from '../theme/themes';
import { hapticMedium, hapticSnap } from '../utils/haptics';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { SpringPressable } from './MotionPrimitives';

interface HomeScreenCustomizerCardProps {
  theme: LokdinTheme;
}

export const HomeScreenCustomizerCard = memo(function HomeScreenCustomizerCard({
  theme,
}: HomeScreenCustomizerCardProps) {
  const { sections, toggleHomeSection, moveHomeSection, resetHomeLayout } = useHomeLayout();

  return (
    <LiquidGlassSurface radius={22} contentStyle={styles.card}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.text }]}>Home Screen Sections</Text>
          <Text style={[styles.sub, { color: theme.textMuted }]}>
            Toggle visibility and reorder every row on Home
          </Text>
        </View>
        <SpringPressable
          scaleTo={0.92}
          onPress={() => {
            hapticMedium();
            resetHomeLayout();
          }}
          style={[styles.resetBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
        >
          <RotateCcw size={13} color={theme.textMuted} />
          <Text style={[styles.resetText, { color: theme.textMuted }]}>Reset</Text>
        </SpringPressable>
      </View>

      <View style={styles.list}>
        {sections.map((sec, idx) => (
          <View
            key={sec.id}
            style={[
              styles.row,
              {
                backgroundColor: theme.surfaceAlt,
                borderColor: theme.border,
                opacity: sec.enabled ? 1 : 0.6,
              },
            ]}
          >
            <View style={styles.arrows}>
              <SpringPressable
                scaleTo={0.88}
                disabled={idx === 0}
                onPress={() => {
                  hapticSnap();
                  moveHomeSection(sec.id, -1);
                }}
                style={[styles.arrowBtn, idx === 0 && { opacity: 0.25 }]}
              >
                <ArrowUp size={15} color={theme.text} />
              </SpringPressable>
              <SpringPressable
                scaleTo={0.88}
                disabled={idx === sections.length - 1}
                onPress={() => {
                  hapticSnap();
                  moveHomeSection(sec.id, 1);
                }}
                style={[styles.arrowBtn, idx === sections.length - 1 && { opacity: 0.25 }]}
              >
                <ArrowDown size={15} color={theme.text} />
              </SpringPressable>
            </View>

            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>{sec.label}</Text>
              <Text style={[styles.rowSub, { color: theme.textMuted }]}>{sec.description}</Text>
            </View>

            <Switch
              value={sec.enabled}
              onValueChange={() => {
                hapticSnap();
                toggleHomeSection(sec.id);
              }}
              trackColor={{ true: theme.accent, false: theme.knobTrack }}
            />
          </View>
        ))}
      </View>
    </LiquidGlassSurface>
  );
});

const styles = StyleSheet.create({
  card: { padding: 14, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { fontSize: 15, fontWeight: '800' },
  sub: { fontSize: 11.5, marginTop: 2 },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  resetText: { fontSize: 11, fontWeight: '700' },
  list: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  arrows: { gap: 2 },
  arrowBtn: { padding: 2 },
  rowTitle: { fontSize: 13.5, fontWeight: '700' },
  rowSub: { fontSize: 11, marginTop: 1 },
});