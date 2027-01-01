// src/audio/visualizerEngine.ts
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { audioEngine } from './engine';

export const VIZ_BAND_COUNT = 24;

export interface SyncedAudioFrame {
  bands: number[];
  peaks: number[];
  waveform: number[];
  bassEnergy: number;
  midEnergy: number;
  highEnergy: number;
}

const ZERO_FRAME: SyncedAudioFrame = {
  bands: new Array(VIZ_BAND_COUNT).fill(0.06),
  peaks: new Array(VIZ_BAND_COUNT).fill(0.06),
  waveform: new Array(32).fill(0),
  bassEnergy: 0,
  midEnergy: 0,
  highEnergy: 0,
};

function computeSpectrumFromPcm(pcm: number[], sensitivity: number): number[] {
  const N = pcm.length;
  const out = new Array<number>(VIZ_BAND_COUNT).fill(0);
  if (N < 8) return out;

  const windowed = new Array<number>(N);
  for (let i = 0; i < N; i++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
    windowed[i] = (pcm[i] ?? 0) * w;
  }

  const maxBin = Math.floor(N / 2);
  for (let b = 0; b < VIZ_BAND_COUNT; b++) {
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
    const tilt = 0.85 + (b / VIZ_BAND_COUNT) * 0.65;
    const shaped = Math.pow(Math.min(1.6, mag * tilt * sensitivity), 0.78);
    out[b] = Math.max(0.05, Math.min(1, shaped));
  }
  return out;
}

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
  const inFlightRef = useRef(false);
  const tRef = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setFrame(ZERO_FRAME);
      return;
    }

    let active = true;
    const intervalMs = Platform.OS === 'web' ? 60 : 75;

    const id = setInterval(async () => {
      if (!active || inFlightRef.current) return;

      if (!isPlaying) {
        let anyAbove = false;
        const nextBands = prevBandsRef.current.map((v) => {
          const d = Math.max(0.05, v * 0.8);
          if (d > 0.06) anyAbove = true;
          return d;
        });
        const nextPeaks = peaksRef.current.map((p, i) =>
          Math.max(nextBands[i], p - 0.035)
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

      inFlightRef.current = true;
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
        const smoothedBands = new Array<number>(VIZ_BAND_COUNT);
        const nextPeaks = new Array<number>(VIZ_BAND_COUNT);

        for (let i = 0; i < VIZ_BAND_COUNT; i++) {
          const prev = prevBandsRef.current[i] ?? 0.05;
          const target = rawBands[i];
          const alpha = target > prev ? 0.72 : 0.30;
          const val = prev + (target - prev) * alpha;
          smoothedBands[i] = val;

          if (val >= (peaksRef.current[i] ?? 0)) {
            nextPeaks[i] = val;
            peakVelRef.current[i] = 0;
          } else {
            peakVelRef.current[i] = (peakVelRef.current[i] ?? 0) + 0.0055;
            nextPeaks[i] = Math.max(val, (peaksRef.current[i] ?? 0) - peakVelRef.current[i]);
          }
        }

        prevBandsRef.current = smoothedBands;
        peaksRef.current = nextPeaks;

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
      } finally {
        inFlightRef.current = false;
      }
    }, intervalMs);

    return () => {
      active = false;
      inFlightRef.current = false;
      clearInterval(id);
    };
  }, [enabled, isPlaying, sensitivity]);

  return frame;
}