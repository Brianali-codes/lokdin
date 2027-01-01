// src/components/TactileRotaryKnob.tsx
import { memo, useId, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withSpring,
} from 'react-native-reanimated';
import Svg, {
    Circle,
    Defs,
    Line,
    Path,
    RadialGradient,
    Stop,
    LinearGradient as SvgGrad,
} from 'react-native-svg';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';

interface TactileRotaryKnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  bipolar?: boolean;
  size?: number;
  valueLabel: string;
  accent: string;
  textColor: string;
  mutedColor: string;
  isLight?: boolean;
  onChange: (next: number) => void;
}

const START_DEG = -135;
const SWEEP_DEG = 270;
const TICK_COUNT = 21;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  if (Math.abs(endAngle - startAngle) < 0.5) return '';
  const a0 = Math.min(startAngle, endAngle);
  const a1 = Math.max(startAngle, endAngle);
  const start = polarToCartesian(cx, cy, r, a0);
  const end = polarToCartesian(cx, cy, r, a1);
  const largeArc = a1 - a0 > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(
    2
  )} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export const TactileRotaryKnob = memo(function TactileRotaryKnob({
  label,
  value,
  min,
  max,
  step = 0.5,
  defaultValue,
  bipolar = false,
  size = 86,
  valueLabel,
  accent,
  textColor,
  mutedColor,
  isLight = false,
  onChange,
}: TactileRotaryKnobProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');

  const pressed = useSharedValue(0);
  const startValRef = useRef(value);
  const lastEmitRef = useRef(value);
  const centerVal = defaultValue ?? (bipolar ? (min + max) / 2 : min);

  const ratio = clamp((value - min) / Math.max(0.0001, max - min), 0, 1);
  const currentDeg = START_DEG + ratio * SWEEP_DEG;
  const zeroRatio = bipolar ? clamp((0 - min) / Math.max(0.0001, max - min), 0, 1) : 0;
  const zeroDeg = START_DEG + zeroRatio * SWEEP_DEG;

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .activeOffsetY([-4, 4])
      .activeOffsetX([-8, 8])
      .runOnJS(true)
      .onBegin(() => {
        startValRef.current = value;
        lastEmitRef.current = value;
        pressed.value = withSpring(1, { damping: 16, stiffness: 260 });
        hapticTap();
      })
      .onUpdate((e) => {
        // Vertical drag up increases, plus subtle horizontal right assist
        const deltaPx = -e.translationY + e.translationX * 0.35;
        const span = max - min;
        const raw = clamp(startValRef.current + (deltaPx / 150) * span, min, max);
        let snapped = Math.round(raw / step) * step;

        // Subtle magnetic detent at 0 for bipolar knobs
        if (bipolar && Math.abs(snapped) < step * 0.6) {
          snapped = 0;
        }
        snapped = Number(clamp(snapped, min, max).toFixed(2));

        if (snapped !== lastEmitRef.current) {
          if (bipolar && snapped === 0 && lastEmitRef.current !== 0) {
            hapticMedium();
          } else if (Math.abs(snapped - lastEmitRef.current) >= step) {
            hapticTap();
          }
          lastEmitRef.current = snapped;
          onChange(snapped);
        }
      })
      .onFinalize(() => {
        pressed.value = withSpring(0, { damping: 16, stiffness: 220 });
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .runOnJS(true)
      .onEnd(() => {
        hapticSnap();
        onChange(centerVal);
      });

    return Gesture.Simultaneous(pan, doubleTap);
  }, [value, min, max, step, bipolar, centerVal, onChange, pressed]);

  const knobScaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + pressed.value * 0.045 }],
  }));

  const cx = size / 2;
  const cy = size / 2;
  const arcR = size * 0.43;
  const tickInnerR = size * 0.45;
  const tickOuterR = size * 0.49;
  const wellR = size * 0.36;
  const capR = size * 0.31;

  const trackArc = describeArc(cx, cy, arcR, START_DEG, START_DEG + SWEEP_DEG);
  const activeArc = bipolar
    ? describeArc(cx, cy, arcR, zeroDeg, currentDeg)
    : describeArc(cx, cy, arcR, START_DEG, currentDeg);

  const ptrStart = polarToCartesian(cx, cy, capR * 0.28, currentDeg);
  const ptrEnd = polarToCartesian(cx, cy, capR * 0.84, currentDeg);

  const ticks = useMemo(() => {
    const arr: { x1: number; y1: number; x2: number; y2: number; lit: boolean; major: boolean }[] = [];
    for (let i = 0; i < TICK_COUNT; i++) {
      const t = i / (TICK_COUNT - 1);
      const deg = START_DEG + t * SWEEP_DEG;
      const major = i === 0 || i === TICK_COUNT - 1 || i === Math.floor(TICK_COUNT / 2);
      const p1 = polarToCartesian(cx, cy, tickInnerR, deg);
      const p2 = polarToCartesian(cx, cy, major ? tickOuterR + 1.5 : tickOuterR, deg);
      const lit = bipolar
        ? (currentDeg >= zeroDeg && deg >= zeroDeg && deg <= currentDeg) ||
          (currentDeg < zeroDeg && deg <= zeroDeg && deg >= currentDeg)
        : deg <= currentDeg + 0.5;
      arr.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, lit, major });
    }
    return arr;
  }, [cx, cy, tickInnerR, tickOuterR, bipolar, currentDeg, zeroDeg]);

  return (
    <View style={[styles.root, { width: size + 16 }]}>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[styles.knobHit, { width: size, height: size }, knobScaleStyle]}>
          <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <Defs>
              {/* Recessed chassis well */}
              <RadialGradient id={`well_${uid}`} cx="50%" cy="55%" rx="50%" ry="50%">
                <Stop offset="0%" stopColor={isLight ? '#CBD5E1' : '#050608'} stopOpacity="1" />
                <Stop offset="82%" stopColor={isLight ? '#94A3B8' : '#090B10'} stopOpacity="1" />
                <Stop offset="100%" stopColor={isLight ? '#E2E8F0' : '#1E222B'} stopOpacity="1" />
              </RadialGradient>

              {/* Brushed metallic knob cap */}
              <SvgGrad id={`cap_${uid}`} x1="15%" y1="0%" x2="85%" y2="100%">
                <Stop offset="0%" stopColor={isLight ? '#F8FAFC' : '#3B404C'} />
                <Stop offset="48%" stopColor={isLight ? '#E2E8F0' : '#20242D'} />
                <Stop offset="100%" stopColor={isLight ? '#CBD5E1' : '#12151B'} />
              </SvgGrad>

              {/* Top specular chamfer rim */}
              <SvgGrad id={`rim_${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={isLight ? '0.95' : '0.52'} />
                <Stop offset="50%" stopColor="#8AD8FF" stopOpacity="0.24" />
                <Stop offset="100%" stopColor="#000000" stopOpacity="0.45" />
              </SvgGrad>
            </Defs>

            {/* Radial precision tick marks */}
            {ticks.map((tk, i) => (
              <Line
                key={i}
                x1={tk.x1}
                y1={tk.y1}
                x2={tk.x2}
                y2={tk.y2}
                stroke={tk.lit ? accent : isLight ? 'rgba(15,23,42,0.22)' : 'rgba(255,255,255,0.18)'}
                strokeWidth={tk.major ? 1.8 : 1.1}
                strokeLinecap="round"
                opacity={tk.lit ? 0.95 : 0.7}
              />
            ))}

            {/* Background LED arc track */}
            <Path
              d={trackArc}
              fill="none"
              stroke={isLight ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.12)'}
              strokeWidth={3.2}
              strokeLinecap="round"
            />

            {/* Glowing active LED arc */}
            {activeArc ? (
              <>
                <Path
                  d={activeArc}
                  fill="none"
                  stroke={accent}
                  strokeWidth={6.5}
                  strokeLinecap="round"
                  opacity={0.24}
                />
                <Path
                  d={activeArc}
                  fill="none"
                  stroke={accent}
                  strokeWidth={3.2}
                  strokeLinecap="round"
                />
              </>
            ) : null}

            {/* Recessed shadow well */}
            <Circle cx={cx} cy={cy} r={wellR} fill={`url(#well_${uid})`} />

            {/* Knurled outer grip skirt */}
            <Circle
              cx={cx}
              cy={cy + 1.5}
              r={capR + 2.2}
              fill="none"
              stroke={isLight ? 'rgba(15,23,42,0.28)' : 'rgba(0,0,0,0.65)'}
              strokeWidth={3}
              strokeDasharray="2.5 2.5"
            />

            {/* Machined metallic dial cap */}
            <Circle
              cx={cx}
              cy={cy}
              r={capR}
              fill={`url(#cap_${uid})`}
              stroke={`url(#rim_${uid})`}
              strokeWidth={1.6}
            />

            {/* Subtle inner milled groove ring */}
            <Circle
              cx={cx}
              cy={cy}
              r={capR * 0.76}
              fill="none"
              stroke={isLight ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.08)'}
              strokeWidth={1}
            />

            {/* Glowing hardware pointer notch */}
            <Line
              x1={ptrStart.x}
              y1={ptrStart.y}
              x2={ptrEnd.x}
              y2={ptrEnd.y}
              stroke={accent}
              strokeWidth={3.2}
              strokeLinecap="round"
            />
          </Svg>
        </Animated.View>
      </GestureDetector>

      <Text style={[styles.label, { color: textColor }]} numberOfLines={1}>
        {label}
      </Text>
      <View
        style={[
          styles.readoutPill,
          {
            backgroundColor: isLight ? 'rgba(15,23,42,0.07)' : 'rgba(255,255,255,0.07)',
            borderColor: isLight ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.10)',
          },
        ]}
      >
        <Text style={[styles.readoutText, { color: accent }]} numberOfLines={1}>
          {valueLabel}
        </Text>
      </View>
      <Text style={[styles.hint, { color: mutedColor }]}>2× reset</Text>
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    gap: 4,
  },
  knobHit: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.2,
    marginTop: 1,
  },
  readoutPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    minWidth: 52,
    alignItems: 'center',
  },
  readoutText: {
    fontSize: 10.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  hint: {
    fontSize: 8.5,
    fontWeight: '600',
    opacity: 0.55,
  },
});