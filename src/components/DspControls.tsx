// src/components/DspControls.tsx
import { memo, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LokdinTheme } from '../theme/themes';

interface RotaryKnobProps {
  label: string;
  value: number; // 0 to 100
  unit?: string;
  color: string;
  theme: LokdinTheme;
  onChange: (next: number) => void;
}

export const RotaryKnob = memo(function RotaryKnob({
  label,
  value,
  unit = '%',
  color,
  theme,
  onChange,
}: RotaryKnobProps) {
  const angleDeg = -135 + (value / 100) * 270;

  return (
    <View style={styles.knobWrap}>
      <Text style={[styles.knobLabel, { color: theme.textMuted, fontFamily: theme.fontFamily }]}>
        {label}
      </Text>
      <View
        style={[
          styles.knobRing,
          {
            backgroundColor: theme.surfaceAlt,
            borderColor: color,
            borderStyle: theme.borderStyle,
          },
        ]}
      >
        <View
          style={[
            styles.knobDial,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              transform: [{ rotate: `${angleDeg}deg` }],
            },
          ]}
        >
          <View style={[styles.knobIndicator, { backgroundColor: color }]} />
        </View>
      </View>
      <Text style={[styles.knobValue, { color: theme.text, fontFamily: theme.fontFamily }]}>
        {Math.round(value)}
        {unit}
      </Text>
      <View style={styles.knobStepRow}>
        <Pressable
          onPress={() => onChange(Math.max(0, value - 5))}
          style={[styles.stepBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
        >
          <Text style={[styles.stepText, { color: theme.text }]}>−</Text>
        </Pressable>
        <Pressable
          onPress={() => onChange(Math.min(100, value + 5))}
          style={[styles.stepBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
        >
          <Text style={[styles.stepText, { color: theme.text }]}>+</Text>
        </Pressable>
      </View>
    </View>
  );
});

interface VerticalFaderProps {
  label: string;
  valueDb: number; // -12 to +12 (or -24 to +24 for preamp)
  minDb?: number;
  maxDb?: number;
  accentColor: string;
  theme: LokdinTheme;
  onChange: (nextDb: number) => void;
}

export const VerticalFader = memo(function VerticalFader({
  label,
  valueDb,
  minDb = -12,
  maxDb = 12,
  accentColor,
  theme,
  onChange,
}: VerticalFaderProps) {
  const pct = ((valueDb - minDb) / (maxDb - minDb)) * 100;

  return (
    <View style={styles.faderCol}>
      <Pressable
        onPress={() => onChange(Math.min(maxDb, +(valueDb + 1.5).toFixed(1)))}
        style={styles.faderHit}
      >
        <Text style={[styles.faderPlus, { color: theme.textMuted }]}>+</Text>
      </Pressable>

      <View style={[styles.faderTrack, { backgroundColor: theme.knobTrack }]}>
        <View
          style={[
            styles.faderFill,
            { height: `${Math.max(4, Math.min(100, pct))}%`, backgroundColor: accentColor },
          ]}
        />
        <View
          style={[
            styles.faderThumb,
            {
              bottom: `${Math.max(0, Math.min(88, pct - 6))}%`,
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        />
      </View>

      <Pressable
        onPress={() => onChange(Math.max(minDb, +(valueDb - 1.5).toFixed(1)))}
        style={styles.faderHit}
      >
        <Text style={[styles.faderPlus, { color: theme.textMuted }]}>−</Text>
      </Pressable>

      <Text style={[styles.faderLabel, { color: theme.text, fontFamily: theme.fontFamily }]}>
        {label}
      </Text>
      <Text style={[styles.faderVal, { color: theme.textMuted, fontFamily: theme.fontFamily }]}>
        {valueDb > 0 ? `+${valueDb.toFixed(1)}` : valueDb.toFixed(1)}
      </Text>
    </View>
  );
});

interface VisualizerProps {
  isPlaying: boolean;
  theme: LokdinTheme;
}

export const SpectrumVisualizer = memo(function SpectrumVisualizer({
  isPlaying,
  theme,
}: VisualizerProps) {
  const [bars, setBars] = useState<number[]>(() => Array.from({ length: 24 }, () => 18));

  useEffect(() => {
    if (!isPlaying) {
      setBars(Array.from({ length: 24 }, () => 12));
      return;
    }
    const id = setInterval(() => {
      setBars((prev) =>
        prev.map((_, idx) => {
          const bassBoost = idx < 6 ? 25 : 0;
          return Math.min(100, Math.max(10, Math.floor(Math.random() * 75) + bassBoost));
        })
      );
    }, 110);
    return () => clearInterval(id);
  }, [isPlaying]);

  return (
    <View
      style={[
        styles.vizBox,
        {
          backgroundColor: theme.surfaceAlt,
          borderColor: theme.border,
          borderStyle: theme.borderStyle,
          borderRadius: theme.radius / 1.5,
        },
      ]}
    >
      {bars.map((h, i) => (
        <View
          key={i}
          style={[
            styles.vizBar,
            {
              height: `${h}%`,
              backgroundColor: i < 8 ? theme.accent : theme.accentSecondary,
              opacity: isPlaying ? 0.9 : 0.35,
            },
          ]}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  knobWrap: { alignItems: 'center', gap: 6, width: 108 },
  knobLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  knobRing: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  knobDial: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: 'center',
    paddingTop: 6,
  },
  knobIndicator: { width: 4, height: 14, borderRadius: 2 },
  knobValue: { fontSize: 12, fontWeight: '700' },
  knobStepRow: { flexDirection: 'row', gap: 8 },
  stepBtn: {
    width: 28,
    height: 24,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 14, fontWeight: '800', lineHeight: 16 },
  faderCol: { alignItems: 'center', width: 42, gap: 4 },
  faderHit: { paddingHorizontal: 10, paddingVertical: 2 },
  faderPlus: { fontSize: 13, fontWeight: '800' },
  faderTrack: {
    width: 6,
    height: 124,
    borderRadius: 3,
    justifyContent: 'flex-end',
    alignItems: 'center',
    position: 'relative',
  },
  faderFill: { width: 6, borderRadius: 3 },
  faderThumb: {
    position: 'absolute',
    width: 22,
    height: 14,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  faderLabel: { fontSize: 10, fontWeight: '700', marginTop: 2 },
  faderVal: { fontSize: 9 },
  vizBox: {
    height: 64,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 3,
  },
  vizBar: { flex: 1, borderRadius: 2 },
});