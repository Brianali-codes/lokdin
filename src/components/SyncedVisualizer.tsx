// src/components/SyncedVisualizer.tsx
import React, { memo, useId } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  Line,
  Path,
  RadialGradient,
  Rect,
  Stop,
  LinearGradient as SvgGrad,
} from 'react-native-svg';
import type { SyncedAudioFrame } from '../audio/visualizerEngine';
import type { VisualizerColorMode, VisualizerMode } from '../theme/playerStyleStore';

const SCREEN_W = Dimensions.get('window').width;
const SCREEN_H = Dimensions.get('window').height;

interface SyncedVisualizerProps {
  mode: VisualizerMode;
  colorMode: VisualizerColorMode;
  frame: SyncedAudioFrame;
  accent: string;
  accentSecondary: string;
  neutralColor: string;
  width?: number;
  height?: number;
  ringSize?: number;
  fullscreen?: boolean;
  overlayOpacity?: number;
}

const SPECTRUM_STOPS = [
  '#38BDF8',
  '#60A5FA',
  '#818CF8',
  '#A78BFA',
  '#E879F9',
  '#F472B6',
  '#FB7185',
  '#FBBF24',
];

function getBandColor(
  idx: number,
  total: number,
  colorMode: VisualizerColorMode,
  accent: string,
  accentSecondary: string,
  neutralColor: string
): string {
  if (colorMode === 'mono') return neutralColor;
  if (colorMode === 'spectrum') {
    const pos = Math.min(
      SPECTRUM_STOPS.length - 1,
      Math.floor((idx / Math.max(1, total)) * SPECTRUM_STOPS.length)
    );
    return SPECTRUM_STOPS[pos];
  }
  return idx % 3 === 0 ? accentSecondary : accent;
}

export const SyncedVisualizer = memo(function SyncedVisualizer({
  mode,
  colorMode,
  frame,
  accent,
  accentSecondary,
  neutralColor,
  width,
  height,
  ringSize = 240,
  fullscreen = false,
  overlayOpacity = 0.42,
}: SyncedVisualizerProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');

  if (mode === 'off') return null;

  const W = width ?? (fullscreen ? SCREEN_W : SCREEN_W - 44);
  const H = height ?? (fullscreen ? SCREEN_H : 54);
  const { bands, peaks, waveform, bassEnergy, midEnergy, highEnergy } = frame;
  const count = bands.length;

  const gradStart =
    colorMode === 'mono' ? neutralColor : colorMode === 'spectrum' ? '#38BDF8' : accent;
  const gradMid =
    colorMode === 'mono' ? neutralColor : colorMode === 'spectrum' ? '#E879F9' : accentSecondary;
  const gradEnd =
    colorMode === 'mono' ? neutralColor : colorMode === 'spectrum' ? '#FBBF24' : accent;

  const wrapStyle = fullscreen
    ? [styles.fullscreenWrap, { opacity: overlayOpacity }]
    : styles.inlineWrap;

  // 1. PRISMATIC RIBBON (Dual harmonic audio-synced waves with soft glow)
  if (mode === 'ribbon') {
    const midY = H * (fullscreen ? 0.44 : 0.52);
    const amp = H * (fullscreen ? 0.16 : 0.44);
    const ptsA: string[] = [];
    const ptsB: string[] = [];
    const n = waveform.length;

    for (let i = 0; i < n; i++) {
      const x = (i / Math.max(1, n - 1)) * W;
      const bandBoost = bands[Math.floor((i / n) * count)] ?? 0.2;
      const env = Math.sin((i / Math.max(1, n - 1)) * Math.PI);
      const yA = midY + waveform[i] * amp * (0.65 + bassEnergy * 0.9) * env;
      const yB =
        midY -
        (waveform[(i + 4) % n] ?? 0) * amp * (0.5 + highEnergy * 0.85) * env -
        bandBoost * (fullscreen ? 26 : 8) * env;
      ptsA.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${yA.toFixed(1)}`);
      ptsB.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${yB.toFixed(1)}`);
    }

    const dA = ptsA.join(' ');
    const dB = ptsB.join(' ');

    return (
      <View pointerEvents="none" style={wrapStyle}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <Defs>
            <SvgGrad id={`ribA_${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor={gradStart} stopOpacity="0.15" />
              <Stop offset="35%" stopColor={gradStart} stopOpacity="0.95" />
              <Stop offset="68%" stopColor={gradMid} stopOpacity="0.95" />
              <Stop offset="100%" stopColor={gradEnd} stopOpacity="0.15" />
            </SvgGrad>
            <SvgGrad id={`ribB_${uid}`} x1="100%" y1="0%" x2="0%" y2="0%">
              <Stop offset="0%" stopColor={gradEnd} stopOpacity="0.1" />
              <Stop offset="50%" stopColor={gradEnd} stopOpacity="0.85" />
              <Stop offset="100%" stopColor={gradStart} stopOpacity="0.1" />
            </SvgGrad>
          </Defs>
          {/* Outer diffused glow */}
          <Path d={dA} fill="none" stroke={`url(#ribA_${uid})`} strokeWidth={fullscreen ? 12 : 6} opacity={0.28} strokeLinecap="round" />
          <Path d={dB} fill="none" stroke={`url(#ribB_${uid})`} strokeWidth={fullscreen ? 10 : 5} opacity={0.22} strokeLinecap="round" />
          {/* Crisp luminous cores */}
          <Path d={dA} fill="none" stroke={`url(#ribA_${uid})`} strokeWidth={fullscreen ? 2.8 : 2.2} strokeLinecap="round" />
          <Path d={dB} fill="none" stroke={`url(#ribB_${uid})`} strokeWidth={fullscreen ? 2.0 : 1.5} strokeLinecap="round" />
        </Svg>
      </View>
    );
  }

  // 2. LIQUID AURORA (Audio-reactive flowing ambient spectral clouds)
  if (mode === 'aurora') {
    const bassR = Math.min(W, H) * (0.26 + bassEnergy * 0.24);
    const midR = Math.min(W, H) * (0.22 + midEnergy * 0.22);
    const highR = Math.min(W, H) * (0.18 + highEnergy * 0.20);
    const driftX = (midEnergy - 0.5) * W * 0.14;
    const driftY = (bassEnergy - 0.4) * H * 0.08;

    return (
      <View pointerEvents="none" style={wrapStyle}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <Defs>
            <RadialGradient id={`aur1_${uid}`} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0%" stopColor={gradStart} stopOpacity="0.85" />
              <Stop offset="100%" stopColor={gradStart} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id={`aur2_${uid}`} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0%" stopColor={gradMid} stopOpacity="0.8" />
              <Stop offset="100%" stopColor={gradMid} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id={`aur3_${uid}`} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0%" stopColor={gradEnd} stopOpacity="0.75" />
              <Stop offset="100%" stopColor={gradEnd} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Ellipse cx={W * 0.26 + driftX} cy={H * 0.30 - driftY} rx={bassR} ry={bassR * 0.78} fill={`url(#aur1_${uid})`} />
          <Ellipse cx={W * 0.76 - driftX} cy={H * 0.44 + driftY} rx={midR} ry={midR * 0.88} fill={`url(#aur2_${uid})`} />
          <Ellipse cx={W * 0.48 + driftX * 0.6} cy={H * 0.72 - driftY} rx={highR} ry={highR * 0.7} fill={`url(#aur3_${uid})`} />
        </Svg>
      </View>
    );
  }

  // 3. ORBITAL STARBURST (24-spoke geometric audio burst)
  if (mode === 'starburst') {
    const cx = W / 2;
    const cy = fullscreen ? H * 0.42 : H / 2;
    const innerR = fullscreen ? Math.min(W, H) * 0.16 : Math.min(W, H) * 0.22;
    const maxLen = fullscreen ? Math.min(W, H) * 0.28 : Math.min(W, H) * 0.26;

    return (
      <View pointerEvents="none" style={wrapStyle}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <Circle
            cx={cx}
            cy={cy}
            r={innerR * (0.94 + bassEnergy * 0.16)}
            fill="none"
            stroke={gradStart}
            strokeWidth={1.5}
            opacity={0.45}
          />
          {bands.map((val, i) => {
            const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
            const len = Math.max(4, val * maxLen);
            const x1 = cx + Math.cos(angle) * innerR;
            const y1 = cy + Math.sin(angle) * innerR;
            const x2 = cx + Math.cos(angle) * (innerR + len);
            const y2 = cy + Math.sin(angle) * (innerR + len);
            const color = getBandColor(i, count, colorMode, accent, accentSecondary, neutralColor);
            const peakLen = Math.max(len + 3, (peaks[i] ?? val) * maxLen + 5);
            const px = cx + Math.cos(angle) * (innerR + peakLen);
            const py = cy + Math.sin(angle) * (innerR + peakLen);
            return (
              <React.Fragment key={i}>
                <Line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={color}
                  strokeWidth={fullscreen ? 3 : 2}
                  strokeLinecap="round"
                  opacity={0.82}
                />
                <Circle cx={px} cy={py} r={fullscreen ? 2.2 : 1.5} fill={color} opacity={0.95} />
              </React.Fragment>
            );
          })}
        </Svg>
      </View>
    );
  }

  // 4. TWIN ANALOG VU METERS (Left = Bass/Mid, Right = Mid/High)
  if (mode === 'vu') {
    const vuH = fullscreen ? 130 : H;
    const vuY = fullscreen ? H * 0.38 : 0;
    const meterW = Math.min(152, (W - 24) / 2);
    const leftVal = Math.min(1, bassEnergy * 0.72 + midEnergy * 0.38);
    const rightVal = Math.min(1, midEnergy * 0.62 + highEnergy * 0.48);

    const renderMeter = (ox: number, level: number) => {
      const cx = ox + meterW / 2;
      const cy = vuY + vuH * 0.92;
      const r = Math.min(meterW * 0.44, vuH * 0.78);
      const angle = (-135 + level * 90) * (Math.PI / 180);
      const nx = cx + Math.cos(angle) * r;
      const ny = cy + Math.sin(angle) * r;
      return (
        <>
          <Path
            d={`M ${cx - r * 0.78} ${cy - r * 0.62} A ${r} ${r} 0 0 1 ${cx + r * 0.78} ${cy - r * 0.62}`}
            fill="none"
            stroke={gradStart}
            strokeWidth={2}
            opacity={0.55}
          />
          <Path
            d={`M ${cx + r * 0.28} ${cy - r * 0.94} A ${r} ${r} 0 0 1 ${cx + r * 0.78} ${cy - r * 0.62}`}
            fill="none"
            stroke="#FB7185"
            strokeWidth={3}
            opacity={0.9}
          />
          <Line
            x1={cx}
            y1={cy}
            x2={nx}
            y2={ny}
            stroke={gradEnd}
            strokeWidth={2.4}
            strokeLinecap="round"
          />
          <Circle cx={cx} cy={cy} r={4.5} fill={neutralColor} />
        </>
      );
    };

    const startX = (W - (meterW * 2 + 16)) / 2;
    return (
      <View pointerEvents="none" style={wrapStyle}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          {renderMeter(startX, leftVal)}
          {renderMeter(startX + meterW + 16, rightVal)}
        </Svg>
      </View>
    );
  }

  // 5. RADIAL RING
  if (mode === 'ring') {
    const size = fullscreen ? Math.min(W, H) * 0.78 : ringSize;
    const cx = (fullscreen ? W : size) / 2;
    const cy = fullscreen ? H * 0.42 : size / 2;
    const baseR = size * 0.34;
    const maxSpoke = size * 0.14;
    const svgW = fullscreen ? W : size;
    const svgH = fullscreen ? H : size;

    return (
      <View pointerEvents="none" style={wrapStyle}>
        <Svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`}>
          {bands.map((val, i) => {
            const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
            const len = Math.max(3, val * maxSpoke);
            const x1 = cx + Math.cos(angle) * baseR;
            const y1 = cy + Math.sin(angle) * baseR;
            const x2 = cx + Math.cos(angle) * (baseR + len);
            const y2 = cy + Math.sin(angle) * (baseR + len);
            const color = getBandColor(i, count, colorMode, accent, accentSecondary, neutralColor);
            return (
              <Line
                key={i}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={color}
                strokeWidth={3.2}
                strokeLinecap="round"
                opacity={0.9}
              />
            );
          })}
        </Svg>
      </View>
    );
  }

  // 6. OSCILLOSCOPE WAVE
  if (mode === 'wave') {
    const midY = fullscreen ? H * 0.44 : H / 2;
    const amp = fullscreen ? H * 0.14 : H * 0.42;
    const d = waveform
      .map((s, i) => {
        const x = (i / Math.max(1, waveform.length - 1)) * W;
        const y = midY + s * amp;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');

    return (
      <View pointerEvents="none" style={wrapStyle}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <Defs>
            <SvgGrad id={`wv_${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor={gradStart} />
              <Stop offset="50%" stopColor={gradMid} />
              <Stop offset="100%" stopColor={gradEnd} />
            </SvgGrad>
          </Defs>
          <Path d={d} fill="none" stroke={`url(#wv_${uid})`} strokeWidth={fullscreen ? 3 : 2.2} strokeLinecap="round" />
        </Svg>
      </View>
    );
  }

  // 7. LED DOTS MATRIX
  if (mode === 'dots') {
    const rows = fullscreen ? 12 : 6;
    const colW = W / count;
    const baseY = fullscreen ? H * 0.64 : H;
    const areaH = fullscreen ? H * 0.34 : H;
    const rowH = areaH / rows;

    return (
      <View pointerEvents="none" style={wrapStyle}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          {bands.map((val, col) => {
            const litRows = Math.max(1, Math.round(val * rows));
            const color = getBandColor(col, count, colorMode, accent, accentSecondary, neutralColor);
            const cx = col * colW + colW / 2;
            return Array.from({ length: litRows }).map((_, r) => {
              const cy = baseY - (r + 0.5) * rowH;
              return (
                <Circle
                  key={`${col}-${r}`}
                  cx={cx}
                  cy={cy}
                  r={Math.min(colW * 0.28, rowH * 0.32)}
                  fill={color}
                  opacity={0.45 + (r / rows) * 0.55}
                />
              );
            });
          })}
        </Svg>
      </View>
    );
  }

  // 8. MIRROR BARS & 9. CLASSIC BARS WITH PEAK-HOLD CAPS
  const gap = fullscreen ? 5 : 4;
  const barW = Math.max(3, (W - gap * (count - 1)) / count);
  const maxBarH = fullscreen ? H * 0.30 : H - 6;
  const baselineY = fullscreen ? H * 0.58 : H;

  return (
    <View pointerEvents="none" style={wrapStyle}>
      <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {bands.map((val, i) => {
          const x = i * (barW + gap);
          const color = getBandColor(i, count, colorMode, accent, accentSecondary, neutralColor);

          if (mode === 'mirror') {
            const halfH = Math.max(3, val * (maxBarH / 2));
            const centerY = fullscreen ? H * 0.44 : H / 2;
            return (
              <Rect
                key={i}
                x={x}
                y={centerY - halfH}
                width={barW}
                height={halfH * 2}
                rx={barW / 2}
                fill={color}
                opacity={0.86}
              />
            );
          }

          const bh = Math.max(4, val * maxBarH);
          const peakY = baselineY - Math.max(bh + 3, (peaks[i] ?? val) * maxBarH + 3);
          return (
            <React.Fragment key={i}>
              <Rect
                x={x}
                y={baselineY - bh}
                width={barW}
                height={bh}
                rx={barW / 2}
                fill={color}
                opacity={0.85}
              />
              <Rect
                x={x}
                y={peakY}
                width={barW}
                height={2.5}
                rx={1.25}
                fill={neutralColor}
                opacity={0.8}
              />
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  inlineWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});