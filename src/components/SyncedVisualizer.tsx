// src/components/SyncedVisualizer.tsx
import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import type { SyncedAudioFrame } from '../audio/visualizerEngine';
import type { VisualizerColorMode, VisualizerMode } from '../theme/playerStyleStore';

interface SyncedVisualizerProps {
  mode: VisualizerMode;
  colorMode: VisualizerColorMode;
  frame: SyncedAudioFrame;
  accent: string;
  accentSecondary: string;
  neutralColor: string;
  height?: number;
  ringSize?: number;
}

const SPECTRUM_PALETTE = [
  '#38BDF8',
  '#34D399',
  '#8CE858',
  '#FACC15',
  '#FB923C',
  '#F43F5E',
];

function getBandColor(
  index: number,
  total: number,
  colorMode: VisualizerColorMode,
  accent: string,
  accentSecondary: string,
  neutralColor: string
): string {
  if (colorMode === 'mono') return neutralColor;
  if (colorMode === 'spectrum') {
    const idx = Math.min(
      SPECTRUM_PALETTE.length - 1,
      Math.floor((index / Math.max(1, total)) * SPECTRUM_PALETTE.length)
    );
    return SPECTRUM_PALETTE[idx];
  }
  return index % 5 === 0 ? accentSecondary : accent;
}

export const SyncedVisualizer = memo(function SyncedVisualizer({
  mode,
  colorMode,
  frame,
  accent,
  accentSecondary,
  neutralColor,
  height = 44,
  ringSize = 264,
}: SyncedVisualizerProps) {
  const { bands, peaks, waveform } = frame;

  const wavePath = useMemo(() => {
    if (mode !== 'wave') return '';
    const w = 320;
    const mid = height / 2;
    const pts = waveform.length;
    const coords: string[] = [];
    for (let i = 0; i < pts; i++) {
      const x = (i / (pts - 1)) * w;
      const y = mid + waveform[i] * (height * 0.44);
      coords.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return coords.join(' ');
  }, [mode, waveform, height]);

  if (mode === 'off') return null;

  // 1. STUDIO SPECTRUM BARS WITH GRAVITY PEAK-HOLD CAPS
  if (mode === 'bars') {
    return (
      <View style={[styles.stripWrap, { height }]}>
        {bands.map((val, i) => {
          const col = getBandColor(i, bands.length, colorMode, accent, accentSecondary, neutralColor);
          const barH = Math.max(3, Math.round(val * (height - 4)));
          const capBottom = Math.min(height - 3, Math.max(barH + 2, Math.round(peaks[i] * (height - 3))));
          return (
            <View key={i} style={[styles.barSlot, { height }]}>
              <View
                style={[
                  styles.barCap,
                  { bottom: capBottom, backgroundColor: col, opacity: 0.9 },
                ]}
              />
              <View
                style={[
                  styles.barFill,
                  { height: barH, backgroundColor: col, opacity: 0.78 + val * 0.22 },
                ]}
              />
            </View>
          );
        })}
      </View>
    );
  }

  // 2. MIRROR SYMMETRICAL SPECTRUM
  if (mode === 'mirror') {
    return (
      <View style={[styles.mirrorWrap, { height }]}>
        {bands.map((val, i) => {
          const col = getBandColor(i, bands.length, colorMode, accent, accentSecondary, neutralColor);
          const barH = Math.max(4, Math.round(val * height));
          return (
            <View
              key={i}
              style={[
                styles.mirrorBar,
                { height: barH, backgroundColor: col, opacity: 0.72 + val * 0.28 },
              ]}
            />
          );
        })}
      </View>
    );
  }

  // 3. LIVE OSCILLOSCOPE WAVEFORM RIBBON
  if (mode === 'wave') {
    const strokeCol = colorMode === 'mono' ? neutralColor : accent;
    return (
      <View style={[styles.waveWrap, { height }]}>
        <Svg width="100%" height={height} viewBox={`0 0 320 ${height}`}>
          <Line
            x1={0}
            y1={height / 2}
            x2={320}
            y2={height / 2}
            stroke={neutralColor}
            strokeOpacity={0.18}
            strokeWidth={1}
          />
          <Path
            d={wavePath}
            fill="none"
            stroke={strokeCol}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </View>
    );
  }

  // 4. LED MATRIX DOT COLUMNS
  if (mode === 'dots') {
    const rows = 6;
    return (
      <View style={[styles.stripWrap, { height }]}>
        {bands.map((val, i) => {
          const litCount = Math.max(1, Math.round(val * rows));
          const col = getBandColor(i, bands.length, colorMode, accent, accentSecondary, neutralColor);
          return (
            <View key={i} style={styles.dotCol}>
              {Array.from({ length: rows }).map((_, r) => {
                const rowFromBottom = rows - 1 - r;
                const lit = rowFromBottom < litCount;
                return (
                  <View
                    key={r}
                    style={[
                      styles.dotCell,
                      {
                        backgroundColor: lit ? col : neutralColor,
                        opacity: lit ? 0.95 : 0.14,
                      },
                    ]}
                  />
                );
              })}
            </View>
          );
        })}
      </View>
    );
  }

  // 5. RADIAL AUDIO HALO RING (For Vinyl / CD / Orb stages)
  const cx = ringSize / 2;
  const cy = ringSize / 2;
  const baseR = ringSize * 0.41;
  const spokeCount = bands.length * 2;

  return (
    <View pointerEvents="none" style={{ width: ringSize, height: ringSize }}>
      <Svg width={ringSize} height={ringSize} viewBox={`0 0 ${ringSize} ${ringSize}`}>
        <Circle
          cx={cx}
          cy={cy}
          r={baseR}
          fill="none"
          stroke={accent}
          strokeOpacity={0.22 + frame.bassEnergy * 0.35}
          strokeWidth={1.5}
        />
        {Array.from({ length: spokeCount }).map((_, i) => {
          const bandIdx = i % bands.length;
          const val = bands[bandIdx];
          const angle = (i / spokeCount) * Math.PI * 2 - Math.PI / 2;
          const len = 4 + val * (ringSize * 0.085);
          const x1 = cx + Math.cos(angle) * baseR;
          const y1 = cy + Math.sin(angle) * baseR;
          const x2 = cx + Math.cos(angle) * (baseR + len);
          const y2 = cy + Math.sin(angle) * (baseR + len);
          const col = getBandColor(bandIdx, bands.length, colorMode, accent, accentSecondary, neutralColor);
          return (
            <Line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={col}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeOpacity={0.65 + val * 0.35}
            />
          );
        })}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  stripWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 3,
    width: '100%',
  },
  barSlot: {
    flex: 1,
    justifyContent: 'flex-end',
    position: 'relative',
  },
  barFill: {
    width: '100%',
    borderRadius: 3,
  },
  barCap: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2.5,
    borderRadius: 2,
  },
  mirrorWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 3,
    width: '100%',
  },
  mirrorBar: {
    flex: 1,
    borderRadius: 4,
  },
  waveWrap: {
    width: '100%',
    justifyContent: 'center',
  },
  dotCol: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    height: '100%',
    paddingVertical: 2,
  },
  dotCell: {
    width: 4.5,
    height: 4.5,
    borderRadius: 2.5,
  },
});