// src/audio/autoEq.ts
import type { EqBand, EqFilterType } from './engineContract';

export interface AutoEqPreset {
  id: string;
  name: string;
  source: string;
  preampDb: number;
  bands: EqBand[];
}

function mapAutoEqType(code: string): EqFilterType {
  const c = code.toUpperCase();
  if (c === 'LSC' || c === 'LS' || c === 'LOWSHELF') return 'low_shelf';
  if (c === 'HSC' || c === 'HS' || c === 'HIGHSHELF') return 'high_shelf';
  if (c === 'LP' || c === 'LPQ' || c === 'LOWPASS') return 'low_pass';
  if (c === 'HP' || c === 'HPQ' || c === 'HIGHPASS') return 'high_pass';
  if (c === 'BP' || c === 'BANDPASS') return 'band_pass';
  return 'peaking';
}

/**
 * Parses standard AutoEq / Squiglink / EqualizerAPO ParametricEQ .txt format:
 *   Preamp: -6.2 dB
 *   Filter 1: ON PK Fc 105 Hz Gain 5.5 dB Q 0.71
 */
export function parseAutoEqTxt(rawText: string, presetName = 'Imported AutoEq'): AutoEqPreset {
  let preampDb = 0;
  const bands: EqBand[] = [];
  const lines = rawText.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const preampMatch = line.match(/^Preamp:\s*([+-]?\d+(?:\.\d+)?)\s*dB/i);
    if (preampMatch) {
      preampDb = parseFloat(preampMatch[1]);
      continue;
    }

    const filterMatch = line.match(
      /^Filter\s+\d+:\s*(ON|OFF)\s+([A-Z]+)\s+Fc\s+(\d+(?:\.\d+)?)\s*Hz\s+Gain\s+([+-]?\d+(?:\.\d+)?)\s*dB(?:\s+Q\s+(\d+(?:\.\d+)?))?/i
    );
    if (filterMatch) {
      const enabled = filterMatch[1].toUpperCase() === 'ON';
      const type = mapAutoEqType(filterMatch[2]);
      const freqHz = parseFloat(filterMatch[3]);
      const gainDb = parseFloat(filterMatch[4]);
      const q = filterMatch[5] ? parseFloat(filterMatch[5]) : 1.0;

      bands.push({
        index: bands.length,
        type,
        freqHz,
        gainDb,
        q,
        enabled,
        channel: 'lr',
      });
    }
  }

  return {
    id: `autoeq_${Date.now()}`,
    name: presetName,
    source: 'Custom .txt',
    preampDb,
    bands,
  };
}

export function exportAutoEqTxt(name: string, preampDb: number, bands: EqBand[]): string {
  const typeToCode: Record<EqFilterType, string> = {
    peaking: 'PK',
    low_shelf: 'LSC',
    high_shelf: 'HSC',
    low_pass: 'LPQ',
    high_pass: 'HPQ',
    band_pass: 'BP',
  };
  const lines = [`# Lokdin AutoEq Export: ${name}`, `Preamp: ${preampDb.toFixed(1)} dB`];
  bands.forEach((b, i) => {
    lines.push(
      `Filter ${i + 1}: ${b.enabled ? 'ON' : 'OFF'} ${typeToCode[b.type]} Fc ${Math.round(b.freqHz)} Hz Gain ${b.gainDb.toFixed(1)} dB Q ${b.q.toFixed(2)}`
    );
  });
  return lines.join('\n');
}

export const BUILTIN_AUTOEQ_PRESETS: AutoEqPreset[] = [
  parseAutoEqTxt(
    `Preamp: -4.2 dB
Filter 1: ON LSC Fc 105 Hz Gain 4.0 dB Q 0.71
Filter 2: ON PK Fc 250 Hz Gain -1.8 dB Q 1.20
Filter 3: ON PK Fc 1600 Hz Gain 1.5 dB Q 1.60
Filter 4: ON PK Fc 3200 Hz Gain 2.4 dB Q 2.00
Filter 5: ON HSC Fc 9500 Hz Gain 1.8 dB Q 0.71`,
    'Harman Over-Ear 2018'
  ),
  parseAutoEqTxt(
    `Preamp: -5.4 dB
Filter 1: ON LSC Fc 95 Hz Gain 5.2 dB Q 0.70
Filter 2: ON PK Fc 210 Hz Gain -2.4 dB Q 1.10
Filter 3: ON PK Fc 1200 Hz Gain 1.2 dB Q 1.80
Filter 4: ON PK Fc 3000 Hz Gain 2.8 dB Q 1.70
Filter 5: ON PK Fc 6500 Hz Gain -2.2 dB Q 3.20
Filter 6: ON HSC Fc 11000 Hz Gain 2.0 dB Q 0.71`,
    'Sony WH-1000XM5 (Oratory1990)'
  ),
  parseAutoEqTxt(
    `Preamp: -3.6 dB
Filter 1: ON LSC Fc 85 Hz Gain 3.0 dB Q 0.71
Filter 2: ON PK Fc 280 Hz Gain -1.4 dB Q 1.30
Filter 3: ON PK Fc 2400 Hz Gain 2.2 dB Q 1.90
Filter 4: ON PK Fc 5800 Hz Gain -1.8 dB Q 3.00
Filter 5: ON HSC Fc 10000 Hz Gain 1.5 dB Q 0.71`,
    'Apple AirPods Pro 2 (Crinacle)'
  ),
  parseAutoEqTxt(
    `Preamp: -4.8 dB
Filter 1: ON LSC Fc 90 Hz Gain 4.5 dB Q 0.70
Filter 2: ON PK Fc 350 Hz Gain -1.5 dB Q 1.40
Filter 3: ON PK Fc 2800 Hz Gain 1.8 dB Q 2.10
Filter 4: ON PK Fc 7800 Hz Gain -3.1 dB Q 4.00
Filter 5: ON HSC Fc 12000 Hz Gain 2.2 dB Q 0.71`,
    'Moondrop Chu II (IEM Harman)'
  ),
  parseAutoEqTxt(
    `Preamp: -5.8 dB
Filter 1: ON LSC Fc 105 Hz Gain 5.5 dB Q 0.71
Filter 2: ON PK Fc 190 Hz Gain -1.6 dB Q 1.10
Filter 3: ON PK Fc 3100 Hz Gain -2.0 dB Q 2.40
Filter 4: ON PK Fc 5500 Hz Gain 2.6 dB Q 2.80
Filter 5: ON HSC Fc 10500 Hz Gain 1.8 dB Q 0.71`,
    'Sennheiser HD 600 (Oratory1990)'
  ),
  parseAutoEqTxt(
    `Preamp: -6.5 dB
Filter 1: ON LSC Fc 65 Hz Gain 6.5 dB Q 0.65
Filter 2: ON PK Fc 180 Hz Gain -2.0 dB Q 1.20
Filter 3: ON PK Fc 2500 Hz Gain 2.0 dB Q 1.50
Filter 4: ON HSC Fc 9000 Hz Gain 3.0 dB Q 0.71`,
    'Sub-Bass Club Monster'
  ),
];