// src/screens/DspRackScreen.tsx
import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { audioEngine } from '../audio/engine';
import type {
  EqChannelMode,
  EqFilterType,
  PeakTelemetry,
} from '../audio/engineContract';
import { StudioFader, StudioKnob } from '../components/StudioControls';
import { useLokdinApp } from '../context/LokdinAppContext';

export interface DspThemeTokens {
  background: string;
  surface: string;
  card: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  accentText: string;
  danger: string;
  success: string;
}

interface DspRackScreenProps {
  theme?: Partial<DspThemeTokens>;
}

const BAND_LABELS = ['31', '62', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'];
const BAND_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost': [6, 5, 3.5, 1.5, 0, 0, 0, 0.5, 1, 1],
  'V-Shape': [4.5, 3.5, 1.5, -1, -2, -1.5, 0.5, 2.5, 4, 4.5],
  Vocal: [-2, -1.5, -0.5, 1.5, 3.5, 4, 3, 1.5, 0, -1],
  Harman: [3.5, 2.5, 1, 0, -0.5, 0.5, 2, 2.5, 1, -0.5],
  Rock: [4, 3, 1.5, -1, -1.5, 0.5, 2.5, 3.5, 3.5, 3],
  Jazz: [2, 1.5, 0.5, 1, -1, -1, 0, 1.5, 2.5, 3],
};

const REVERB_PRESETS: Record<
  string,
  { roomSize: number; damping: number; wetMix: number; width: number }
> = {
  'Small Room': { roomSize: 28, damping: 65, wetMix: 18, width: 65 },
  Studio: { roomSize: 42, damping: 55, wetMix: 22, width: 80 },
  Hall: { roomSize: 70, damping: 40, wetMix: 34, width: 92 },
  Cathedral: { roomSize: 90, damping: 25, wetMix: 46, width: 100 },
  Stadium: { roomSize: 82, damping: 50, wetMix: 38, width: 100 },
};

const FILTER_TYPES: EqFilterType[] = [
  'peaking',
  'low_shelf',
  'high_shelf',
  'low_pass',
  'high_pass',
  'band_pass',
];

const CHANNELS: EqChannelMode[] = ['lr', 'left', 'right'];

export default function DspRackScreen(_props: DspRackScreenProps) {
  const { theme, dspThemeTokens } = useLokdinApp();

  const [section, setSection] = useState<'eq' | 'tone' | 'reverb'>('eq');
  const [eqMode, setEqMode] = useState<'graphic' | 'parametric'>('graphic');

  // Master & Metering
  const [eqEnabled, setEqEnabled] = useState(true);
  const [limiterEnabled, setLimiterEnabled] = useState(true);
  const [preampDb, setPreampDb] = useState(0);
  const [headroomDb, setHeadroomDb] = useState(0);
  const [peaks, setPeaks] = useState<PeakTelemetry>({
    peakL: 0,
    peakR: 0,
    overloaded: false,
  });

  // 10-band Graphic EQ
  const [activePreset, setActivePreset] = useState('Flat');
  const [bands, setBands] = useState<number[]>(EQ_PRESETS.Flat);

  // Parametric band editor (edits bands 10–13 in C++ engine)
  const [paramIdx, setParamIdx] = useState(0);
  const [paramBands, setParamBands] = useState<
    Array<{ freqHz: number; gainDb: number; q: number; type: EqFilterType; channel: EqChannelMode }>
  >([
    { freqHz: 80, gainDb: 2.5, q: 1.0, type: 'low_shelf', channel: 'lr' },
    { freqHz: 420, gainDb: -1.5, q: 1.8, type: 'peaking', channel: 'lr' },
    { freqHz: 3200, gainDb: 2.0, q: 1.4, type: 'peaking', channel: 'lr' },
    { freqHz: 10000, gainDb: 1.5, q: 0.7, type: 'high_shelf', channel: 'lr' },
  ]);

  // Tone & Spatial
  const [toneEnabled, setToneEnabled] = useState(true);
  const [bassPct, setBassPct] = useState(50);
  const [treblePct, setTreblePct] = useState(50);
  const [bassFreq, setBassFreq] = useState(90);
  const [trebleFreq, setTrebleFreq] = useState(8500);
  const [stereoXPct, setStereoXPct] = useState(50); // 50 = 1.0x normal, 100 = 2.0x wide
  const [balancePct, setBalancePct] = useState(50); // 0 = L, 50 = C, 100 = R
  const [mono, setMono] = useState(false);

  // Reverb
  const [reverbEnabled, setReverbEnabled] = useState(false);
  const [reverbPreset, setReverbPreset] = useState('Studio');
  const [roomSize, setRoomSize] = useState(42);
  const [damping, setDamping] = useState(55);
  const [wetMix, setWetMix] = useState(22);
  const [reverbWidth, setReverbWidth] = useState(80);

  // Poll real-time L/R peak telemetry from C++ Oboe callback
  useEffect(() => {
    let active = true;
    const id = setInterval(async () => {
      try {
        const t = await audioEngine.getPeakAndOverload();
        if (active) setPeaks(t);
      } catch {
        // ignore on web
      }
    }, 120);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  const pushGraphicBand = useCallback(
    (index: number, gainDb: number, enabled = eqEnabled) => {
      audioEngine.updateBand({
        index,
        type: 'peaking',
        freqHz: BAND_FREQS[index],
        gainDb,
        q: 1.4,
        enabled,
        channel: 'lr',
      });
    },
    [eqEnabled]
  );

  const handleBandChange = useCallback(
    (idx: number, nextDb: number) => {
      setActivePreset('Custom');
      setBands((prev) => {
        const copy = [...prev];
        copy[idx] = nextDb;
        return copy;
      });
      pushGraphicBand(idx, nextDb);
    },
    [pushGraphicBand]
  );

  const applyPreset = useCallback(
    (name: string) => {
      const vals = EQ_PRESETS[name];
      if (!vals) return;
      setActivePreset(name);
      setBands(vals);
      vals.forEach((g, idx) => pushGraphicBand(idx, g));
    },
    [pushGraphicBand]
  );

  const toggleEq = useCallback(() => {
    const next = !eqEnabled;
    setEqEnabled(next);
    bands.forEach((g, idx) => pushGraphicBand(idx, g, next));
  }, [eqEnabled, bands, pushGraphicBand]);

  const handlePreamp = useCallback((db: number) => {
    setPreampDb(db);
    audioEngine.setPreampDb(db);
  }, []);

  const handleParamUpdate = useCallback(
    (patch: Partial<(typeof paramBands)[number]>) => {
      setParamBands((prev) => {
        const updated = prev.map((b, i) => (i === paramIdx ? { ...b, ...patch } : b));
        const cur = updated[paramIdx];
        audioEngine.updateBand({
          index: 10 + paramIdx,
          type: cur.type,
          freqHz: cur.freqHz,
          gainDb: cur.gainDb,
          q: cur.q,
          enabled: eqEnabled,
          channel: cur.channel,
        });
        return updated;
      });
    },
    [paramIdx, eqEnabled]
  );

  const handleBassKnob = useCallback(
    (pct: number) => {
      setBassPct(pct);
      const gainDb = ((pct - 50) / 50) * 12;
      audioEngine.setToneBass({ freqHz: bassFreq, gainDb, q: 0.7, enabled: toneEnabled });
    },
    [bassFreq, toneEnabled]
  );

  const handleTrebleKnob = useCallback(
    (pct: number) => {
      setTreblePct(pct);
      const gainDb = ((pct - 50) / 50) * 12;
      audioEngine.setToneTreble({ freqHz: trebleFreq, gainDb, q: 0.7, enabled: toneEnabled });
    },
    [trebleFreq, toneEnabled]
  );

  const handleStereoX = useCallback((pct: number) => {
    setStereoXPct(pct);
    audioEngine.setStereoX((pct / 50) * 1.0); // 0.0 to 2.0
  }, []);

  const handleBalance = useCallback((pct: number) => {
    setBalancePct(pct);
    audioEngine.setBalance((pct - 50) / 50); // -1.0 to +1.0
  }, []);

  const pushReverb = useCallback(
    (en: boolean, r: number, d: number, w: number, wd: number) => {
      audioEngine.setReverb({
        enabled: en,
        roomSize: r / 100,
        damping: d / 100,
        wetMix: w / 100,
        width: wd / 100,
      });
    },
    []
  );

  const activeParam = paramBands[paramIdx];

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* Live Peak Meter & Master Strip */}
      <View
        style={[
          styles.meterCard,
          {
            backgroundColor: theme.surface,
            borderColor: peaks.overloaded ? theme.danger : theme.border,
            borderRadius: theme.radius,
          },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>64-BIT DSP RACK</Text>
          <View style={styles.rowGap}>
            <Pressable
              onPress={toggleEq}
              style={[
                styles.miniPill,
                {
                  backgroundColor: eqEnabled ? theme.accent : theme.surfaceAlt,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={{ color: eqEnabled ? dspThemeTokens.accentText : theme.text, fontWeight: '800', fontSize: 11 }}>
                EQ {eqEnabled ? 'ON' : 'BYPASS'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                const next = !limiterEnabled;
                setLimiterEnabled(next);
                audioEngine.setLimiterEnabled(next);
              }}
              style={[
                styles.miniPill,
                {
                  backgroundColor: limiterEnabled ? theme.accentSecondary : theme.surfaceAlt,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={{ color: limiterEnabled ? '#FFF' : theme.text, fontWeight: '800', fontSize: 11 }}>
                LIMIT {limiterEnabled ? 'ON' : 'OFF'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Stereo L/R Peak Bars */}
        <View style={styles.meterBars}>
          {(['L', 'R'] as const).map((ch) => {
            const val = ch === 'L' ? peaks.peakL : peaks.peakR;
            const pct = Math.min(100, Math.round(val * 100));
            return (
              <View key={ch} style={styles.meterRow}>
                <Text style={[styles.meterLabel, { color: theme.textMuted }]}>{ch}</Text>
                <View style={[styles.meterTrack, { backgroundColor: theme.knobTrack }]}>
                  <View
                    style={[
                      styles.meterFill,
                      {
                        width: `${pct}%`,
                        backgroundColor: pct > 92 ? theme.danger : theme.accent,
                      },
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </View>
      </View>

      {/* Segmented DSP Sub-Tabs */}
      <View
        style={[
          styles.segBar,
          { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
        ]}
      >
        {(
          [
            ['eq', 'Equalizer'],
            ['tone', 'Tone & Space'],
            ['reverb', 'Reverb'],
          ] as const
        ).map(([id, label]) => {
          const active = section === id;
          return (
            <Pressable
              key={id}
              onPress={() => setSection(id)}
              style={[
                styles.segBtn,
                { backgroundColor: active ? theme.accent : 'transparent', borderRadius: theme.radius - 4 },
              ]}
            >
              <Text
                style={{
                  color: active ? dspThemeTokens.accentText : theme.textMuted,
                  fontWeight: '800',
                  fontSize: 12,
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* TAB 1: GRAPHIC & PARAMETRIC EQ */}
      {section === 'eq' && (
        <View style={styles.panel}>
          {/* Mode Switch + Reset */}
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              {(['graphic', 'parametric'] as const).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setEqMode(m)}
                  style={[
                    styles.miniPill,
                    {
                      backgroundColor: eqMode === m ? theme.accent : theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: eqMode === m ? dspThemeTokens.accentText : theme.text,
                      fontWeight: '800',
                      fontSize: 11,
                    }}
                  >
                    {m.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={() => applyPreset('Flat')}>
              <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 12 }}>Reset Flat</Text>
            </Pressable>
          </View>

          {eqMode === 'graphic' ? (
            <>
              {/* Preset Strip */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ maxHeight: 38 }}
                contentContainerStyle={{ gap: 8 }}
              >
                {Object.keys(EQ_PRESETS).map((name) => {
                  const active = activePreset === name;
                  return (
                    <Pressable
                      key={name}
                      onPress={() => applyPreset(name)}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: active ? theme.accent : theme.surface,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? dspThemeTokens.accentText : theme.text,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Touch-Draggable Vertical Faders (Horizontal scroll only -> zero gesture clash) */}
              <View
                style={[
                  styles.faderRackCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    borderRadius: theme.radius,
                  },
                ]}
              >
                <Text style={[styles.hintText, { color: theme.textMuted }]}>
                  Drag faders up/down • Double-tap any fader to reset to 0 dB
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.faderRow}
                >
                  <StudioFader
                    label="PRE"
                    valueDb={preampDb}
                    minDb={-18}
                    maxDb={18}
                    accentColor={theme.accentSecondary}
                    theme={theme}
                    onChange={handlePreamp}
                  />
                  {BAND_LABELS.map((lbl, idx) => (
                    <StudioFader
                      key={lbl}
                      label={lbl}
                      valueDb={bands[idx]}
                      accentColor={theme.accent}
                      theme={theme}
                      onChange={(v) => handleBandChange(idx, v)}
                    />
                  ))}
                </ScrollView>
              </View>
            </>
          ) : (
            /* PARAMETRIC BAND EDITOR */
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
              ]}
            >
              <View style={styles.rowGap}>
                {paramBands.map((b, i) => (
                  <Pressable
                    key={i}
                    onPress={() => setParamIdx(i)}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: paramIdx === i ? theme.accent : theme.surfaceAlt,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: paramIdx === i ? dspThemeTokens.accentText : theme.text,
                        fontWeight: '800',
                        fontSize: 12,
                      }}
                    >
                      Band {i + 1}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.paramControlsRow}>
                <StudioFader
                  label="GAIN"
                  valueDb={activeParam.gainDb}
                  accentColor={theme.accent}
                  theme={theme}
                  onChange={(gainDb) => handleParamUpdate({ gainDb })}
                />
                <View style={{ flex: 1, gap: 12, alignItems: 'center' }}>
                  <View style={styles.knobPair}>
                    <StudioKnob
                      label="FREQ"
                      value={Math.round((Math.log10(activeParam.freqHz / 20) / Math.log10(20000 / 20)) * 100)}
                      defaultValue={50}
                      unit="%"
                      color={theme.accentSecondary}
                      theme={theme}
                      onChange={(pct) => {
                        const hz = Math.round(20 * Math.pow(1000, pct / 100));
                        handleParamUpdate({ freqHz: hz });
                      }}
                    />
                    <StudioKnob
                      label="Q"
                      value={Math.round(((activeParam.q - 0.3) / 9.7) * 100)}
                      defaultValue={12}
                      unit=""
                      color={theme.accent}
                      theme={theme}
                      onChange={(pct) => {
                        const q = Math.round((0.3 + (pct / 100) * 9.7) * 10) / 10;
                        handleParamUpdate({ q });
                      }}
                    />
                  </View>
                  <Text style={{ color: theme.text, fontFamily: 'monospace', fontWeight: '700' }}>
                    {activeParam.freqHz} Hz • Q {activeParam.q.toFixed(1)} • {activeParam.type.replace('_', ' ')}
                  </Text>
                </View>
              </View>

              {/* Filter Type & Channel Pills */}
              <View style={styles.wrapRow}>
                {FILTER_TYPES.map((ft) => (
                  <Pressable
                    key={ft}
                    onPress={() => handleParamUpdate({ type: ft })}
                    style={[
                      styles.miniPill,
                      {
                        backgroundColor: activeParam.type === ft ? theme.accent : theme.surfaceAlt,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: activeParam.type === ft ? dspThemeTokens.accentText : theme.text,
                        fontSize: 10,
                        fontWeight: '700',
                      }}
                    >
                      {ft.replace('_', ' ').toUpperCase()}
                    </Text>
                  </Pressable>
                ))}
                {CHANNELS.map((ch) => (
                  <Pressable
                    key={ch}
                    onPress={() => handleParamUpdate({ channel: ch })}
                    style={[
                      styles.miniPill,
                      {
                        backgroundColor: activeParam.channel === ch ? theme.accentSecondary : theme.surfaceAlt,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: activeParam.channel === ch ? '#FFF' : theme.text,
                        fontSize: 10,
                        fontWeight: '700',
                      }}
                    >
                      CH: {ch.toUpperCase()}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
        </View>
      )}

      {/* TAB 2: TONE & SPATIAL KNOBS */}
      {section === 'tone' && (
        <View style={styles.panel}>
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>TONE & SOUNDSTAGE</Text>
              <Switch
                value={toneEnabled}
                onValueChange={(v) => {
                  setToneEnabled(v);
                  audioEngine.setToneBass({
                    freqHz: bassFreq,
                    gainDb: ((bassPct - 50) / 50) * 12,
                    q: 0.7,
                    enabled: v,
                  });
                  audioEngine.setToneTreble({
                    freqHz: trebleFreq,
                    gainDb: ((treblePct - 50) / 50) * 12,
                    q: 0.7,
                    enabled: v,
                  });
                }}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            </View>

            <View style={styles.knobGrid}>
              <StudioKnob
                label="BASS"
                value={bassPct}
                defaultValue={50}
                color={theme.accentSecondary}
                theme={theme}
                onChange={handleBassKnob}
              />
              <StudioKnob
                label="TREBLE"
                value={treblePct}
                defaultValue={50}
                color={theme.accent}
                theme={theme}
                onChange={handleTrebleKnob}
              />
              <StudioKnob
                label="STEREO X"
                value={stereoXPct}
                defaultValue={50}
                color={theme.accent}
                theme={theme}
                onChange={handleStereoX}
              />
              <StudioKnob
                label="BALANCE"
                value={balancePct}
                defaultValue={50}
                color={theme.accentSecondary}
                theme={theme}
                onChange={handleBalance}
              />
            </View>

            {/* Center Freqs + Mono + Headroom */}
            <View style={styles.rowBetween}>
              <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '700' }}>
                Bass: {bassFreq}Hz • Treble: {(trebleFreq / 1000).toFixed(1)}kHz
              </Text>
              <Pressable
                onPress={() => {
                  const next = bassFreq === 90 ? 120 : bassFreq === 120 ? 60 : 90;
                  setBassFreq(next);
                  const nextT = trebleFreq === 8500 ? 12000 : trebleFreq === 12000 ? 6000 : 8500;
                  setTrebleFreq(nextT);
                }}
              >
                <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '800' }}>Cycle Freq</Text>
              </Pressable>
            </View>

            <View style={styles.rowBetween}>
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>True Mono Downmix</Text>
              <Switch
                value={mono}
                onValueChange={(v) => {
                  setMono(v);
                  audioEngine.setMono(v);
                }}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            </View>

            <View style={styles.rowBetween}>
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>
                No-DVC Headroom ({headroomDb} dB)
              </Text>
              <View style={styles.rowGap}>
                {[0, -3, -6].map((db) => (
                  <Pressable
                    key={db}
                    onPress={() => {
                      setHeadroomDb(db);
                      audioEngine.setHeadroomDb(db);
                    }}
                    style={[
                      styles.miniPill,
                      {
                        backgroundColor: headroomDb === db ? theme.accent : theme.surfaceAlt,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: headroomDb === db ? dspThemeTokens.accentText : theme.text,
                        fontSize: 11,
                        fontWeight: '800',
                      }}
                    >
                      {db}dB
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        </View>
      )}

      {/* TAB 3: REVERB ROOM SIMULATOR */}
      {section === 'reverb' && (
        <View style={styles.panel}>
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>ACOUSTIC REVERB</Text>
              <Switch
                value={reverbEnabled}
                onValueChange={(v) => {
                  setReverbEnabled(v);
                  pushReverb(v, roomSize, damping, wetMix, reverbWidth);
                }}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            </View>

            <View style={styles.wrapRow}>
              {Object.keys(REVERB_PRESETS).map((name) => {
                const active = reverbPreset === name;
                return (
                  <Pressable
                    key={name}
                    onPress={() => {
                      const p = REVERB_PRESETS[name];
                      setReverbPreset(name);
                      setReverbEnabled(true);
                      setRoomSize(p.roomSize);
                      setDamping(p.damping);
                      setWetMix(p.wetMix);
                      setReverbWidth(p.width);
                      pushReverb(true, p.roomSize, p.damping, p.wetMix, p.width);
                    }}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: active ? theme.accent : theme.surfaceAlt,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? dspThemeTokens.accentText : theme.text,
                        fontSize: 12,
                        fontWeight: '700',
                      }}
                    >
                      {name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.knobGrid}>
              <StudioKnob
                label="ROOM"
                value={roomSize}
                defaultValue={42}
                color={theme.accent}
                theme={theme}
                onChange={(v) => {
                  setRoomSize(v);
                  pushReverb(reverbEnabled, v, damping, wetMix, reverbWidth);
                }}
              />
              <StudioKnob
                label="DAMPING"
                value={damping}
                defaultValue={55}
                color={theme.accentSecondary}
                theme={theme}
                onChange={(v) => {
                  setDamping(v);
                  pushReverb(reverbEnabled, roomSize, v, wetMix, reverbWidth);
                }}
              />
              <StudioKnob
                label="WET MIX"
                value={wetMix}
                defaultValue={22}
                color={theme.accent}
                theme={theme}
                onChange={(v) => {
                  setWetMix(v);
                  pushReverb(reverbEnabled, roomSize, damping, v, reverbWidth);
                }}
              />
              <StudioKnob
                label="WIDTH"
                value={reverbWidth}
                defaultValue={80}
                color={theme.accentSecondary}
                theme={theme}
                onChange={(v) => {
                  setReverbWidth(v);
                  pushReverb(reverbEnabled, roomSize, damping, wetMix, v);
                }}
              />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 10, gap: 12 },
  meterCard: { borderWidth: 1, padding: 12, gap: 8 },
  meterBars: { gap: 5 },
  meterRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meterLabel: { fontSize: 10, fontWeight: '800', width: 12 },
  meterTrack: { flex: 1, height: 6, borderRadius: 99, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: 99 },
  segBar: { flexDirection: 'row', borderWidth: 1, padding: 4 },
  segBtn: { flex: 1, paddingVertical: 8, alignItems: 'center' },
  panel: { flex: 1, gap: 10 },
  card: { borderWidth: 1, padding: 14, gap: 14 },
  faderRackCard: { borderWidth: 1, paddingVertical: 14, paddingHorizontal: 10, gap: 10 },
  faderRow: { gap: 8, paddingHorizontal: 6, paddingVertical: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '900', letterSpacing: 1 },
  hintText: { fontSize: 11, textAlign: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  miniPill: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  presetChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  paramControlsRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  knobPair: { flexDirection: 'row', gap: 12, justifyContent: 'center' },
  knobGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
    rowGap: 16,
    paddingVertical: 4,
  },
});