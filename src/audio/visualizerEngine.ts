// src/audio/visualizerEngine.ts
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { audioEngine } from './engine';

export const VIZ_BAND_COUNT = 24;

export interface SyncedAudioFrame {
  bands: number[];       // 24 frequency-binned magnitudes [0..1]
  peaks: number[];       // 24 gravity peak-hold caps [0..1]
  waveform: number[];    // 32 normalized time-domain samples [-1..1]
  bassEnergy: number;    // 0..1 low-end punch for artwork pulse / aura
  midEnergy: number;     // 0..1 vocal/mid presence
  highEnergy: number;    // 0..1 shimmer/treble
}

const ZERO_FRAME: SyncedAudioFrame = {
  bands: new Array(VIZ_BAND_COUNT).fill(0.06),
  peaks: new Array(VIZ_BAND_COUNT).fill(0.06),
  waveform: new Array(32).fill(0),
  bassEnergy: 0,
  midEnergy: 0,
  highEnergy: 0,
};

/**
 * Lightweight real-time DFT over the 64-sample PCM buffer from LokdinDspEngine.
 * Uses Hann windowing + logarithmic bin weighting so sub-bass, mids, and highs
 * separate cleanly instead of looking like random static.
 */
function computeSpectrumFromPcm(pcm: number[], sensitivity: number): number[] {
  const N = pcm.length;
  const out = new Array<number>(VIZ_BAND_COUNT).fill(0);
  if (N < 8) return out;

  // Apply Hann window to remove spectral leakage
  const windowed = new Array<number>(N);
  for (let i = 0; i < N; i++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
    windowed[i] = (pcm[i] ?? 0) * w;
  }

  const maxBin = Math.floor(N / 2);
  for (let b = 0; b < VIZ_BAND_COUNT; b++) {
    // Logarithmic bin mapping across 1..maxBin
    const k = 1 + Math.pow(b / (VIZ_BAND_COUNT - 1), 1.35) * (maxBin - 1);
    let re = 0;
    let im = 0;
    const step = (2 * Math.PI * k) / N;
    for (let n = 0; n < N; n++) {
      const ang = step * n;
      re += windowed[n] * Math.cos(ang);
      im -= windowed[n] * Math.sin(ang);
    }
    const mag = Math.sqrt(re * re + im * im) / (N * 0.28);
    // Gentle treble tilt compensation so highs remain visible
    const tilt = 0.85 + (b / VIZ_BAND_COUNT) * 0.65;
    const shaped = Math.pow(Math.min(1.6, mag * tilt * sensitivity), 0.78);
    out[b] = Math.max(0.05, Math.min(1, shaped));
  }
  return out;
}

/** Musical preview generator used ONLY on Web where engine.web.ts has no native PCM */
function buildWebPreviewPcm(t: number): number[] {
  const arr = new Array<number>(64);
  const kick = Math.pow(Math.max(0, Math.sin(t * 6.2)), 6);
  const snare = Math.pow(Math.max(0, Math.sin(t * 3.1 + 1.5)), 8);
  for (let i = 0; i < 64; i++) {
    const p = i / 64;
    const low = Math.sin(p * Math.PI * 2 * 2 + t * 8) * (0.28 + kick * 0.55);
    const mid = Math.sin(p * Math.PI * 2 * 7 - t * 13) * (0.16 + snare * 0.35);
    const high = Math.sin(p * Math.PI * 2 * 18 + t * 21) * 0.12;
    arr[i] = Math.max(-1, Math.min(1, low + mid + high));
  }
  return arr;
}

export function useSyncedAudioLevels(
  enabled: boolean,
  isPlaying: boolean,
  sensitivity = 1.15
): SyncedAudioFrame {
  const [frame, setFrame] = useState<SyncedAudioFrame>(ZERO_FRAME);
  const prevBandsRef = useRef<number[]>(new Array(VIZ_BAND_COUNT).fill(0.06));
  const peaksRef = useRef<number[]>(new Array(VIZ_BAND_COUNT).fill(0.06));
  const peakVelRef = useRef<number[]>(new Array(VIZ_BAND_COUNT).fill(0));
  const tRef = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setFrame(ZERO_FRAME);
      return;
    }

    let active = true;
    const intervalMs = 55; // ~18fps JS tick, smoothed visually

    const id = setInterval(async () => {
      if (!active) return;

      if (!isPlaying) {
        // Smooth decay to rest when paused
        let anyAbove = false;
        const nextBands = prevBandsRef.current.map((v) => {
          const d = Math.max(0.05, v * 0.82);
          if (d > 0.06) anyAbove = true;
          return d;
        });
        const nextPeaks = peaksRef.current.map((p, i) =>
          Math.max(nextBands[i], p - 0.03)
        );
        prevBandsRef.current = nextBands;
        peaksRef.current = nextPeaks;
        if (anyAbove) {
          setFrame({
            bands: nextBands,
            peaks: nextPeaks,
            waveform: new Array(32).fill(0),
            bassEnergy: 0,
            midEnergy: 0,
            highEnergy: 0,
          });
        }
        return;
      }

      try {
        let rawPcm: number[];
        let hwPeak = 0;

        if (Platform.OS === 'web') {
          tRef.current += intervalMs / 1000;
          rawPcm = buildWebPreviewPcm(tRef.current);
          hwPeak = 0.55;
        } else {
          const [samples, peakInfo] = await Promise.all([
            audioEngine.getVisualizerSamples(),
            audioEngine.getPeakAndOverload(),
          ]);
          rawPcm = samples && samples.length >= 8 ? samples : new Array(64).fill(0);
          hwPeak = Math.max(peakInfo.peakL, peakInfo.peakR);
        }

        const rawBands = computeSpectrumFromPcm(rawPcm, sensitivity);

        // Fast attack (0.68), smooth release (0.28) + gravity peak-hold caps
        const smoothedBands = new Array<number>(VIZ_BAND_COUNT);
        const nextPeaks = new Array<number>(VIZ_BAND_COUNT);

        for (let i = 0; i < VIZ_BAND_COUNT; i++) {
          const prev = prevBandsRef.current[i] ?? 0.05;
          const target = rawBands[i];
          const alpha = target > prev ? 0.68 : 0.28;
          const val = prev + (target - prev) * alpha;
          smoothedBands[i] = val;

          if (val >= (peaksRef.current[i] ?? 0)) {
            nextPeaks[i] = val;
            peakVelRef.current[i] = 0;
          } else {
            peakVelRef.current[i] = (peakVelRef.current[i] ?? 0) + 0.0045;
            nextPeaks[i] = Math.max(val, (peaksRef.current[i] ?? 0) - peakVelRef.current[i]);
          }
        }

        prevBandsRef.current = smoothedBands;
        peaksRef.current = nextPeaks;

        // Downsample 64 PCM samples to 32 smooth waveform points
        const waveform = new Array<number>(32);
        const step = rawPcm.length / 32;
        for (let i = 0; i < 32; i++) {
          waveform[i] = Math.max(-1, Math.min(1, (rawPcm[Math.floor(i * step)] ?? 0) * sensitivity));
        }

        const avg = (start: number, end: number) => {
          let sum = 0;
          for (let i = start; i < end; i++) sum += smoothedBands[i];
          return sum / Math.max(1, end - start);
        };

        const bassEnergy = Math.min(1, Math.max(avg(0, 5), hwPeak * 0.85));
        const midEnergy = Math.min(1, avg(5, 14));
        const highEnergy = Math.min(1, avg(14, VIZ_BAND_COUNT));

        if (active) {
          setFrame({
            bands: smoothedBands,
            peaks: nextPeaks,
            waveform,
            bassEnergy,
            midEnergy,
            highEnergy,
          });
        }
      } catch {
        // ignore transient bridge errors
      }
    }, intervalMs);

    return () => {
      active = false;
      clearInterval(id);
    };
  }, [enabled, isPlaying, sensitivity]);

  return frame;
}