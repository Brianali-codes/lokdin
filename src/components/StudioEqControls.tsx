// src/components/StudioEqControls.tsx
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, {
    Circle,
    Defs,
    Line,
    Path,
    Stop,
    LinearGradient as SvgLinearGradient,
} from 'react-native-svg';
import type { EqBand } from '../audio/engineContract';
import { hapticSnap } from '../utils/haptics';

interface EqCurveGraphProps {
  bands: EqBand[];
  bassGainDb: number;
  trebleGainDb: number;
  eqEnabled: boolean;
  toneEnabled: boolean;
  accent?: string;
  height?: number;
}

const LOG_MIN = Math.log10(20);
const LOG_MAX = Math.log10(20000);
const SAMPLE_POINTS = 48;

function evaluateCurveDb(
  freqHz: number,
  bands: EqBand[],
  bassGainDb: number,
  trebleGainDb: number,
  eqEnabled: boolean,
  toneEnabled: boolean
): number {
  let total = 0;
  const logF = Math.log10(Math.max(20, freqHz));

  if (eqEnabled) {
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i];
      if (!b.enabled || Math.abs(b.gainDb) < 0.05) continue;
      const logFc = Math.log10(Math.max(20, b.freqHz));
      const dist = logF - logFc;

      if (b.type === 'low_shelf') {
        const slope = 1 / (1 + Math.exp(dist * 6.5));
        total += b.gainDb * slope;
      } else if (b.type === 'high_shelf') {
        const slope = 1 / (1 + Math.exp(-dist * 6.5));
        total += b.gainDb * slope;
      } else {
        const bw = 0.28 / Math.max(0.35, Math.min(4.0, b.q));
        total += b.gainDb * Math.exp(-(dist * dist) / (2 * bw * bw));
      }
    }
  }

  if (toneEnabled) {
    if (Math.abs(bassGainDb) > 0.05) {
      const lowSlope = 1 / (1 + Math.exp((logF - Math.log10(110)) * 5.2));
      total += bassGainDb * lowSlope;
    }
    if (Math.abs(trebleGainDb) > 0.05) {
      const highSlope = 1 / (1 + Math.exp(-(logF - Math.log10(7500)) * 5.2));
      total += trebleGainDb * highSlope;
    }
  }

  return Math.max(-15, Math.min(15, total));
}

export const EqCurveGraph = memo(function EqCurveGraph({
  bands,
  bassGainDb,
  trebleGainDb,
  eqEnabled,
  toneEnabled,
  accent = '#8CE858',
  height = 88,
}: EqCurveGraphProps) {
  const [width, setWidth] = useState(320);

  const { linePath, areaPath, gridXs } = useMemo(() => {
    const padY = 10;
    const usableH = height - padY * 2;
    const midY = height / 2;

    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i <= SAMPLE_POINTS; i++) {
      const t = i / SAMPLE_POINTS;
      const freq = Math.pow(10, LOG_MIN + t * (LOG_MAX - LOG_MIN));
      const db = evaluateCurveDb(freq, bands, bassGainDb, trebleGainDb, eqEnabled, toneEnabled);
      const x = t * width;
      const y = midY - (db / 15) * (usableH / 2);
      pts.push({ x, y });
    }

    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const cx = ((prev.x + cur.x) / 2).toFixed(1);
      const cy = ((prev.y + cur.y) / 2).toFixed(1);
      d += ` Q ${prev.x.toFixed(1)} ${prev.y.toFixed(1)} ${cx} ${cy}`;
    }
    const last = pts[pts.length - 1];
    d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;

    const area = `${d} L ${width.toFixed(1)} ${midY.toFixed(1)} L 0 ${midY.toFixed(1)} Z`;

    const gridFreqs = [62, 250, 1000, 4000, 16000];
    const xs = gridFreqs.map(
      (f) => ((Math.log10(f) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * width
    );

    return { linePath: d, areaPath: area, gridXs: xs };
  }, [bands, bassGainDb, trebleGainDb, eqEnabled, toneEnabled, width, height]);

  return (
    <View
      onLayout={(e) => setWidth(Math.max(100, e.nativeEvent.layout.width))}
      style={[styles.curveBox, { height }]}
    >
      <Svg width={width} height={height}>
        <Defs>
          <SvgLinearGradient id="eqCurveGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={accent} stopOpacity="0.42" />
            <Stop offset="100%" stopColor={accent} stopOpacity="0.03" />
          </SvgLinearGradient>
        </Defs>

        {/* Vertical frequency gridlines */}
        {gridXs.map((gx, idx) => (
          <Line
            key={idx}
            x1={gx}
            y1={6}
            x2={gx}
            y2={height - 6}
            stroke="rgba(255,255,255,0.07)"
            strokeWidth={1}
          />
        ))}

        {/* 0 dB center axis */}
        <Line
          x1={0}
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="rgba(255,255,255,0.16)"
          strokeDasharray="3 4"
          strokeWidth={1}
        />

        {/* Filled response area */}
        <Path d={areaPath} fill="url(#eqCurveGrad)" />

        {/* Glowing curve stroke */}
        <Path
          d={linePath}
          fill="none"
          stroke={eqEnabled || toneEnabled ? accent : '#525660'}
          strokeWidth={2.4}
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
});

interface GlowingFaderProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  unit?: string;
  accent?: string;
  height?: number;
  width?: number;
  onChange: (next: number) => void;
}

export const GlowingFader = memo(function GlowingFader({
  label,
  value,
  min = -12,
  max = 12,
  unit = '',
  accent = '#8CE858',
  height = 176,
  width = 40,
  onChange,
}: GlowingFaderProps) {
  const startValRef = useRef(value);
  const lastSnappedZeroRef = useRef(Math.abs(value) < 0.05);

  const ratio = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const zeroRatio = Math.max(0, Math.min(1, (0 - min) / (max - min)));
  const thumbH = 34;
  const travel = height - thumbH;
  const thumbBottom = ratio * travel;

  // Fill bar spans from 0 dB center line to current value
  const zeroPx = zeroRatio * height;
  const valPx = ratio * height;
  const fillBottom = Math.min(zeroPx, valPx);
  const fillHeight = Math.max(2, Math.abs(valPx - zeroPx));

  const applyFromY = useCallback(
    (y: number) => {
      const clampedY = Math.max(0, Math.min(height, y));
      const nextRatio = 1 - clampedY / height;
      let raw = min + nextRatio * (max - min);
      if (min < 0 && max > 0 && Math.abs(raw) < 0.45) {
        raw = 0;
        if (!lastSnappedZeroRef.current) {
          hapticSnap();
          lastSnappedZeroRef.current = true;
        }
      } else {
        lastSnappedZeroRef.current = false;
      }
      onChange(Math.round(raw * 10) / 10);
    },
    [height, min, max, onChange]
  );

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .activeOffsetY([-4, 4])
      .onBegin(() => {
        startValRef.current = value;
      })
      .onUpdate((e) => {
        const deltaRatio = -e.translationY / height;
        let next = startValRef.current + deltaRatio * (max - min);
        next = Math.max(min, Math.min(max, next));
        if (min < 0 && max > 0 && Math.abs(next) < 0.45) {
          next = 0;
          if (!lastSnappedZeroRef.current) {
            hapticSnap();
            lastSnappedZeroRef.current = true;
          }
        } else {
          lastSnappedZeroRef.current = false;
        }
        onChange(Math.round(next * 10) / 10);
      });

    const tap = Gesture.Tap()
      .runOnJS(true)
      .onEnd((e) => {
        hapticSnap();
        applyFromY(e.y);
      });

    return Gesture.Race(pan, tap);
  }, [value, height, min, max, onChange, applyFromY]);

  const formattedVal =
    value > 0 ? `+${value.toFixed(1)}` : value.toFixed(1);

  return (
    <View style={[styles.faderCol, { width }]}>
      <GestureDetector gesture={gesture}>
        <View style={[styles.faderHit, { height, width }]}>
          {/* Recessed dark slot */}
          <View style={[styles.faderTrack, { height }]}>
            {/* 0 dB tick */}
            <View style={[styles.zeroTick, { bottom: zeroPx }]} />
            {/* Glowing neon bar */}
            <View
              style={[
                styles.faderGlowFill,
                {
                  bottom: fillBottom,
                  height: fillHeight,
                  backgroundColor: accent,
                  shadowColor: accent,
                },
              ]}
            />
          </View>

          {/* Hardware pill cap */}
          <View style={[styles.faderThumb, { bottom: thumbBottom }]}>
            <View style={[styles.faderThumbNotch, { backgroundColor: Math.abs(value) > 0.1 ? accent : '#D4D6DC' }]} />
          </View>
        </View>
      </GestureDetector>

      <Text style={styles.faderFreqLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.faderValText, { color: Math.abs(value) > 0.1 ? accent : '#7B808C' }]}>
        {formattedVal}
        {unit}
      </Text>
    </View>
  );
});

interface GlowingRotaryKnobProps {
  label: string;
  value: number; // 0..100 normalized
  displayText: string;
  accent?: string;
  size?: number;
  onChange: (next: number) => void;
}

export const GlowingRotaryKnob = memo(function GlowingRotaryKnob({
  label,
  value,
  displayText,
  accent = '#F59E0B',
  size = 86,
  onChange,
}: GlowingRotaryKnobProps) {
  const startValRef = useRef(value);
  const clamped = Math.max(0, Math.min(100, value));

  const strokeW = 4.5;
  const r = (size - strokeW * 2) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * r;
  const sweepFraction = 0.75; // 270-degree dial arc
  const arcLen = circumference * sweepFraction;
  const activeLen = arcLen * (clamped / 100);
  const indicatorAngle = -135 + (clamped / 100) * 270;

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .onBegin(() => {
        startValRef.current = clamped;
      })
      .onUpdate((e) => {
        const delta = (-e.translationY + e.translationX * 0.4) * 0.65;
        const next = Math.max(0, Math.min(100, Math.round(startValRef.current + delta)));
        if (next === 0 || next === 50 || next === 100) {
          if (next !== clamped) hapticSnap();
        }
        onChange(next);
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .runOnJS(true)
      .onEnd(() => {
        hapticSnap();
        onChange(0);
      });

    return Gesture.Race(pan, doubleTap);
  }, [clamped, onChange]);

  return (
    <View style={styles.knobWrap}>
      <GestureDetector gesture={gesture}>
        <View style={[styles.knobContainer, { width: size, height: size }]}>
          <Svg width={size} height={size}>
            {/* Background track arc */}
            <Circle
              cx={cx}
              cy={cy}
              r={r}
              fill="#15171C"
              stroke="#272B35"
              strokeWidth={strokeW}
              strokeDasharray={`${arcLen} ${circumference}`}
              strokeLinecap="round"
              rotation={135}
              origin={`${cx}, ${cy}`}
            />
            {/* Glowing active arc */}
            {clamped > 0 && (
              <Circle
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={accent}
                strokeWidth={strokeW}
                strokeDasharray={`${activeLen} ${circumference}`}
                strokeLinecap="round"
                rotation={135}
                origin={`${cx}, ${cy}`}
              />
            )}
          </Svg>

          {/* Brushed matte inner dial with rotated tick */}
          <View
            style={[
              styles.knobCap,
              {
                width: size - 18,
                height: size - 18,
                borderRadius: (size - 18) / 2,
                transform: [{ rotate: `${indicatorAngle}deg` }],
              },
            ]}
          >
            <View style={[styles.knobTick, { backgroundColor: clamped > 0 ? accent : '#9EA4B0' }]} />
          </View>
        </View>
      </GestureDetector>

      <View style={styles.knobLabelWrap}>
        <Text style={styles.knobTitle}>{label}</Text>
        <Text style={[styles.knobValue, { color: clamped > 0 ? accent : '#8E94A0' }]}>
          {displayText}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  curveBox: {
    width: '100%',
    borderRadius: 14,
    backgroundColor: '#101216',
    borderWidth: 1,
    borderColor: '#21242D',
    overflow: 'hidden',
  },
  faderCol: {
    alignItems: 'center',
    gap: 6,
  },
  faderHit: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  faderTrack: {
    width: 6,
    borderRadius: 3,
    backgroundColor: '#1D2028',
    position: 'relative',
    overflow: 'hidden',
  },
  zeroTick: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  faderGlowFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderRadius: 3,
    shadowOpacity: 0.85,
    shadowRadius: 8,
    elevation: 4,
  },
  faderThumb: {
    position: 'absolute',
    width: 26,
    height: 34,
    borderRadius: 13,
    backgroundColor: '#232731',
    borderWidth: 1,
    borderColor: '#3A404F',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 6,
    elevation: 6,
  },
  faderThumbNotch: {
    width: 11,
    height: 2.5,
    borderRadius: 2,
  },
  faderFreqLabel: {
    color: '#D4D8E1',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  faderValText: {
    fontSize: 9,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  knobWrap: {
    alignItems: 'center',
    gap: 6,
  },
  knobContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  knobCap: {
    position: 'absolute',
    backgroundColor: '#1D2028',
    borderWidth: 1,
    borderColor: '#2E3340',
    alignItems: 'center',
    paddingTop: 7,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 5,
  },
  knobTick: {
    width: 3,
    height: 12,
    borderRadius: 2,
  },
  knobLabelWrap: {
    alignItems: 'center',
  },
  knobTitle: {
    color: '#E5E7EB',
    fontSize: 12,
    fontWeight: '800',
  },
  knobValue: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
    marginTop: 1,
  },
});