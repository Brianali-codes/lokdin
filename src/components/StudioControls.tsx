// src/components/StudioControls.tsx
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
    LayoutChangeEvent,
    PanResponder,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { audioEngine } from '../audio/engine';
import type { LokdinTheme } from '../theme/themes';

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

/* -------------------------------------------------------------------------- */
/* 1. INTERACTIVE SEEKBAR (Classic & Waveform styles)                         */
/* -------------------------------------------------------------------------- */
interface StudioSeekbarProps {
  positionMs: number;
  durationMs: number;
  styleMode?: 'waveform' | 'classic';
  theme: LokdinTheme;
  onSeek: (ms: number) => void;
}

const WAVE_BARS = [
  24, 42, 65, 50, 82, 95, 60, 45, 78, 90, 55, 38, 70, 88, 62, 48,
  84, 96, 72, 52, 68, 80, 44, 35, 64, 92, 76, 58, 40, 74, 86, 54,
  36, 60, 78, 46,
];

export const StudioSeekbar = memo(function StudioSeekbar({
  positionMs,
  durationMs,
  styleMode = 'waveform',
  theme,
  onSeek,
}: StudioSeekbarProps) {
  const [barWidth, setBarWidth] = useState(1);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const barWidthRef = useRef(1);
  const durationRef = useRef(durationMs);
  durationRef.current = durationMs;

  const activeRatio =
    dragRatio !== null
      ? dragRatio
      : durationMs > 0
      ? clamp(positionMs / durationMs, 0, 1)
      : 0;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          const x = evt.nativeEvent.locationX;
          setDragRatio(clamp(x / barWidthRef.current, 0, 1));
        },
        onPanResponderMove: (evt) => {
          const x = evt.nativeEvent.locationX;
          setDragRatio(clamp(x / barWidthRef.current, 0, 1));
        },
        onPanResponderRelease: (evt) => {
          const ratio = clamp(evt.nativeEvent.locationX / barWidthRef.current, 0, 1);
          setDragRatio(null);
          if (durationRef.current > 0) {
            onSeek(Math.round(ratio * durationRef.current));
          }
        },
        onPanResponderTerminate: () => setDragRatio(null),
      }),
    [onSeek]
  );

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = Math.max(1, e.nativeEvent.layout.width);
    barWidthRef.current = w;
    setBarWidth(w);
  };

  return (
    <View
      onLayout={handleLayout}
      {...panResponder.panHandlers}
      style={styles.seekHitArea}
    >
      {styleMode === 'waveform' ? (
        <View style={styles.waveRow} pointerEvents="none">
          {WAVE_BARS.map((h, i) => {
            const barPos = (i + 0.5) / WAVE_BARS.length;
            const played = barPos <= activeRatio;
            return (
              <View
                key={i}
                style={[
                  styles.waveBar,
                  {
                    height: `${h}%`,
                    backgroundColor: played ? theme.accent : theme.knobTrack,
                    opacity: played ? 1 : 0.65,
                  },
                ]}
              />
            );
          })}
        </View>
      ) : (
        <View style={[styles.classicTrack, { backgroundColor: theme.knobTrack }]} pointerEvents="none">
          <View
            style={[
              styles.classicFill,
              { width: `${activeRatio * 100}%`, backgroundColor: theme.accent },
            ]}
          />
          <View
            style={[
              styles.classicThumb,
              {
                left: Math.max(0, activeRatio * barWidth - 8),
                backgroundColor: theme.accent,
                borderColor: theme.bg,
              },
            ]}
          />
        </View>
      )}
    </View>
  );
});

/* -------------------------------------------------------------------------- */
/* 2. TOUCH-DRAGGABLE VERTICAL FADER (Double-tap resets to 0 dB)              */
/* -------------------------------------------------------------------------- */
interface StudioFaderProps {
  label: string;
  valueDb: number;
  minDb?: number;
  maxDb?: number;
  accentColor: string;
  theme: LokdinTheme;
  onChange: (nextDb: number) => void;
}

export const StudioFader = memo(function StudioFader({
  label,
  valueDb,
  minDb = -12,
  maxDb = 12,
  accentColor,
  theme,
  onChange,
}: StudioFaderProps) {
  const startValRef = useRef(valueDb);
  const lastTapRef = useRef(0);
  const trackHeight = 136;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          const now = Date.now();
          if (now - lastTapRef.current < 260) {
            onChange(0);
            lastTapRef.current = 0;
            return;
          }
          lastTapRef.current = now;
          startValRef.current = valueDb;
        },
        onPanResponderMove: (_, gesture) => {
          const deltaRatio = -gesture.dy / trackHeight;
          const next = clamp(
            startValRef.current + deltaRatio * (maxDb - minDb),
            minDb,
            maxDb
          );
          onChange(Math.round(next * 10) / 10);
        },
      }),
    [valueDb, minDb, maxDb, onChange]
  );

  const pct = ((valueDb - minDb) / (maxDb - minDb)) * 100;

  return (
    <View style={styles.faderCol}>
      <Text style={[styles.faderVal, { color: theme.textMuted, fontFamily: theme.fontFamily }]}>
        {valueDb > 0 ? `+${valueDb.toFixed(1)}` : valueDb.toFixed(1)}
      </Text>

      <View {...panResponder.panHandlers} style={styles.faderTouchZone}>
        <View style={[styles.faderTrack, { backgroundColor: theme.knobTrack, height: trackHeight }]}>
          <View style={[styles.faderZeroMark, { backgroundColor: theme.border }]} />
          <View
            style={[
              styles.faderFill,
              { height: `${clamp(pct, 2, 100)}%`, backgroundColor: accentColor },
            ]}
          />
          <View
            style={[
              styles.faderThumb,
              {
                bottom: `${clamp(pct - 6, 0, 88)}%`,
                backgroundColor: theme.surface,
                borderColor: accentColor,
              },
            ]}
          />
        </View>
      </View>

      <Text style={[styles.faderLabel, { color: theme.text, fontFamily: theme.fontFamily }]}>
        {label}
      </Text>
    </View>
  );
});

/* -------------------------------------------------------------------------- */
/* 3. TOUCH-DRAGGABLE ROTARY KNOB (Drag up/down, double-tap resets)           */
/* -------------------------------------------------------------------------- */
interface StudioKnobProps {
  label: string;
  value: number; // 0 to 100
  defaultValue?: number;
  unit?: string;
  color: string;
  theme: LokdinTheme;
  onChange: (next: number) => void;
}

export const StudioKnob = memo(function StudioKnob({
  label,
  value,
  defaultValue = 50,
  unit = '%',
  color,
  theme,
  onChange,
}: StudioKnobProps) {
  const startValRef = useRef(value);
  const lastTapRef = useRef(0);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          const now = Date.now();
          if (now - lastTapRef.current < 260) {
            onChange(defaultValue);
            lastTapRef.current = 0;
            return;
          }
          lastTapRef.current = now;
          startValRef.current = value;
        },
        onPanResponderMove: (_, gesture) => {
          const next = clamp(startValRef.current - gesture.dy * 0.65, 0, 100);
          onChange(Math.round(next));
        },
      }),
    [value, defaultValue, onChange]
  );

  const angleDeg = -135 + (value / 100) * 270;

  return (
    <View style={styles.knobWrap}>
      <Text style={[styles.knobLabel, { color: theme.textMuted, fontFamily: theme.fontFamily }]}>
        {label}
      </Text>
      <View
        {...panResponder.panHandlers}
        style={[
          styles.knobOuter,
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
          <View style={[styles.knobPointer, { backgroundColor: color }]} />
        </View>
      </View>
      <Text style={[styles.knobValue, { color: theme.text, fontFamily: theme.fontFamily }]}>
        {Math.round(value)}
        {unit}
      </Text>
    </View>
  );
});

/* -------------------------------------------------------------------------- */
/* 4. LIVE REACTIVE SPECTRUM VISUALIZER (Reads C++ PCM tap)                   */
/* -------------------------------------------------------------------------- */
interface ReactiveVisualizerProps {
  isPlaying: boolean;
  theme: LokdinTheme;
  barCount?: number;
  height?: number;
}

export const ReactiveVisualizer = memo(function ReactiveVisualizer({
  isPlaying,
  theme,
  barCount = 24,
  height = 54,
}: ReactiveVisualizerProps) {
  const [bars, setBars] = useState<number[]>(() => Array.from({ length: barCount }, () => 10));

  useEffect(() => {
    if (!isPlaying) {
      setBars(Array.from({ length: barCount }, () => 10));
      return;
    }
    let mounted = true;
    const id = setInterval(async () => {
      try {
        const samples = await audioEngine.getVisualizerSamples();
        if (!mounted) return;
        if (samples && samples.length > 0) {
          const step = Math.max(1, Math.floor(samples.length / barCount));
          const next = Array.from({ length: barCount }, (_, idx) => {
            const raw = Math.abs(samples[Math.min(samples.length - 1, idx * step)] ?? 0);
            return clamp(Math.round(raw * 240) + 12, 10, 100);
          });
          setBars(next);
          return;
        }
      } catch {
        // Fallback for web/mock
      }
      if (mounted) {
        setBars((prev) =>
          prev.map((_, idx) => clamp(Math.floor(Math.random() * 68) + (idx < 6 ? 20 : 10), 10, 100))
        );
      }
    }, 90);

    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, [isPlaying, barCount]);

  return (
    <View style={[styles.vizWrap, { height }]}>
      {bars.map((h, i) => (
        <View
          key={i}
          style={[
            styles.vizBar,
            {
              height: `${h}%`,
              backgroundColor: i < barCount / 3 ? theme.accent : theme.accentSecondary,
              opacity: isPlaying ? 0.92 : 0.25,
            },
          ]}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  seekHitArea: {
    height: 44,
    justifyContent: 'center',
    width: '100%',
  },
  waveRow: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 3,
  },
  waveBar: {
    flex: 1,
    borderRadius: 99,
  },
  classicTrack: {
    height: 5,
    borderRadius: 99,
    justifyContent: 'center',
    position: 'relative',
  },
  classicFill: {
    height: 5,
    borderRadius: 99,
  },
  classicThumb: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  faderCol: { alignItems: 'center', width: 44, gap: 6 },
  faderTouchZone: { paddingHorizontal: 14, paddingVertical: 4 },
  faderTrack: {
    width: 6,
    borderRadius: 99,
    justifyContent: 'flex-end',
    alignItems: 'center',
    position: 'relative',
  },
  faderZeroMark: {
    position: 'absolute',
    top: '50%',
    width: 16,
    height: 1,
  },
  faderFill: { width: 6, borderRadius: 99 },
  faderThumb: {
    position: 'absolute',
    width: 24,
    height: 14,
    borderRadius: 4,
    borderWidth: 2,
  },
  faderLabel: { fontSize: 10, fontWeight: '800' },
  faderVal: { fontSize: 10, fontFamily: 'monospace' },
  knobWrap: { alignItems: 'center', gap: 6, width: 96 },
  knobLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  knobOuter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  knobDial: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    alignItems: 'center',
    paddingTop: 6,
  },
  knobPointer: { width: 4, height: 15, borderRadius: 2 },
  knobValue: { fontSize: 12, fontWeight: '800' },
  vizWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 3,
    width: '100%',
  },
  vizBar: { flex: 1, borderRadius: 99 },
});