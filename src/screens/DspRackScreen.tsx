// src/screens/DspRackScreen.tsx
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BUILTIN_AUTOEQ_PRESETS, parseAutoEqTxt } from '../audio/autoEq';
import { audioEngine } from '../audio/engine';
import type {
  EqChannelMode,
  EqFilterType,
  FullDspState,
  PeakTelemetry,
} from '../audio/engineContract';
import { DEFAULT_GRAPHIC_FREQS } from '../audio/persistence';
import { MiniPlayerBar } from '../components/MiniPlayerBar';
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

type DspSection = 'eq' | 'color' | 'dynamics' | 'spatial' | 'profiles';

const BAND_LABELS = ['31', '62', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'];

const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost': [6, 5, 3.5, 1.5, 0, 0, 0, 0.5, 1, 1],
  'V-Shape': [4.5, 3.5, 1.5, -1, -2, -1.5, 0.5, 2.5, 4, 4.5],
  Vocal: [-2, -1.5, -0.5, 1.5, 3.5, 4, 3, 1.5, 0, -1],
  Harman: [3.5, 2.5, 1, 0, -0.5, 0.5, 2, 2.5, 1, -0.5],
  Rock: [4, 3, 1.5, -1, -1.5, 0.5, 2.5, 3.5, 3.5, 3],
  Jazz: [2, 1.5, 0.5, 1, -1, -1, 0, 1.5, 2.5, 3],
};

const COMP_PRESETS: Record<
  string,
  { low: number; mid: number; high: number; ratio: number; makeup: number; mix: number }
> = {
  Off: { low: -18, mid: -18, high: -18, ratio: 3, makeup: 0, mix: 0 },
  'Gentle Glue': { low: -16, mid: -18, high: -18, ratio: 2.2, makeup: 1.5, mix: 0.35 },
  'Punchy Club': { low: -22, mid: -20, high: -18, ratio: 4.5, makeup: 3.0, mix: 0.6 },
  'OTT Smash': { low: -28, mid: -26, high: -24, ratio: 8.0, makeup: 5.5, mix: 0.8 },
};

const REVERB_PRESETS: Record<
  string,
  { roomSize: number; damping: number; wetMix: number; width: number }
> = {
  'Small Room': { roomSize: 0.28, damping: 0.65, wetMix: 0.18, width: 0.65 },
  Studio: { roomSize: 0.42, damping: 0.55, wetMix: 0.22, width: 0.8 },
  Hall: { roomSize: 0.7, damping: 0.4, wetMix: 0.34, width: 0.92 },
  Cathedral: { roomSize: 0.9, damping: 0.25, wetMix: 0.46, width: 1.0 },
  Stadium: { roomSize: 0.82, damping: 0.5, wetMix: 0.38, width: 1.0 },
};

const FILTER_TYPES: EqFilterType[] = [
  'peaking',
  'low_shelf',
  'high_shelf',
  'low_pass',
  'high_pass',
  'band_pass',
];

const CHANNELS: EqChannelMode[] = ['lr', 'left', 'right', 'mid', 'side'];

export default function DspRackScreen(_props: DspRackScreenProps) {
  const {
    theme,
    dspThemeTokens,
    currentTrack,
    activeDsp,
    updateActiveDsp,
    resetActiveDsp,
    savedDspProfiles,
    saveDspProfile,
    deleteDspProfile,
    customAutoEqPresets,
    addCustomAutoEqPreset,
    applyAutoEqPreset,
    replayGainMode,
    setReplayGainMode,
    activeRouteKey,
  } = useLokdinApp();

  const [section, setSection] = useState<DspSection>('eq');
  const [eqMode, setEqMode] = useState<'graphic' | 'parametric'>('graphic');
  const [spatialSub, setSpatialSub] = useState<'stage' | 'reverb'>('stage');
  const [colorSub, setColorSub] = useState<'sub' | 'analog'>('sub');

  // Master A/B Bypass & Software Micro-Volume
  const [abBypass, setAbBypass] = useState(false);
  const [loudnessMatched, setLoudnessMatched] = useState(true);
  const [swVolumePct, setSwVolumePct] = useState(100);
  const [peaks, setPeaks] = useState<PeakTelemetry>({
    peakL: 0,
    peakR: 0,
    overloaded: false,
  });

  // EQ UI helpers
  const [activePreset, setActivePreset] = useState('Flat');
  const [paramSlot, setParamSlot] = useState(0); // 0..3 -> band indices 10..13

  // AutoEq Importer Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [autoEqSearch, setAutoEqSearch] = useState('');
  const [importName, setImportName] = useState('');
  const [importTxt, setImportTxt] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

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

  const flashStatus = useCallback((msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg((cur) => (cur === msg ? null : cur)), 2400);
  }, []);

  // --- EQ Handlers ---
  const graphicGains = useMemo(
    () =>
      DEFAULT_GRAPHIC_FREQS.map((_, i) => activeDsp.bands[i]?.gainDb ?? 0),
    [activeDsp.bands]
  );

  const paramBandIndex = 10 + paramSlot;
  const activeParamBand = activeDsp.bands[paramBandIndex] ?? {
    index: paramBandIndex,
    type: 'peaking' as EqFilterType,
    freqHz: 1000,
    gainDb: 0,
    q: 1.4,
    enabled: false,
    channel: 'lr' as EqChannelMode,
  };

  const handleGraphicBandChange = useCallback(
    (idx: number, gainDb: number) => {
      setActivePreset('Custom');
      const nextBands = [...activeDsp.bands];
      const updated = {
        index: idx,
        type: 'peaking' as EqFilterType,
        freqHz: DEFAULT_GRAPHIC_FREQS[idx],
        gainDb,
        q: 1.4,
        enabled: true,
        channel: 'lr' as EqChannelMode,
      };
      nextBands[idx] = updated;
      updateActiveDsp({ bands: nextBands });
      audioEngine.updateBand({ ...updated, enabled: activeDsp.eqEnabled });
    },
    [activeDsp.bands, activeDsp.eqEnabled, updateActiveDsp]
  );

  const applyGraphicPreset = useCallback(
    (name: string) => {
      const vals = EQ_PRESETS[name];
      if (!vals) return;
      setActivePreset(name);
      const nextBands = [...activeDsp.bands];
      vals.forEach((gainDb, idx) => {
        const b = {
          index: idx,
          type: 'peaking' as EqFilterType,
          freqHz: DEFAULT_GRAPHIC_FREQS[idx],
          gainDb,
          q: 1.4,
          enabled: true,
          channel: 'lr' as EqChannelMode,
        };
        nextBands[idx] = b;
        audioEngine.updateBand({ ...b, enabled: activeDsp.eqEnabled });
      });
      updateActiveDsp({ bands: nextBands });
    },
    [activeDsp.bands, activeDsp.eqEnabled, updateActiveDsp]
  );

  const updateParamBand = useCallback(
    (patch: Partial<typeof activeParamBand>) => {
      const nextBands = [...activeDsp.bands];
      const merged = { ...activeParamBand, ...patch, index: paramBandIndex };
      nextBands[paramBandIndex] = merged;
      updateActiveDsp({ bands: nextBands });
      audioEngine.updateBand({ ...merged, enabled: activeDsp.eqEnabled && merged.enabled });
    },
    [activeDsp.bands, activeDsp.eqEnabled, activeParamBand, paramBandIndex, updateActiveDsp]
  );

  const toggleEq = useCallback(() => {
    const next = !activeDsp.eqEnabled;
    updateActiveDsp({ eqEnabled: next });
    activeDsp.bands.forEach((b) => audioEngine.updateBand({ ...b, enabled: next && b.enabled }));
  }, [activeDsp.eqEnabled, activeDsp.bands, updateActiveDsp]);

  const toggleAbBypass = useCallback(() => {
    const next = !abBypass;
    setAbBypass(next);
    audioEngine.setDspBypass(next, loudnessMatched);
  }, [abBypass, loudnessMatched]);

  // --- Save Profile (Output -> Device -> Track) ---
  const saveCurrentAsScope = useCallback(
    async (scope: 'output' | 'device' | 'track') => {
      const info = await audioEngine.getAudioInfo();
      let scopeKey: string = info.outputRoute;
      let label = `Output: ${info.outputRoute.toUpperCase()}`;

      if (scope === 'device') {
        scopeKey = info.deviceId || `${info.outputRoute}:default`;
        label = `Device: ${info.deviceName}`;
      } else if (scope === 'track') {
        if (!currentTrack) {
          flashStatus('Play a track first to save a per-track override.');
          return;
        }
        scopeKey = currentTrack.id;
        label = `Track: ${currentTrack.title}`;
      }

      const profile: FullDspState = {
        ...activeDsp,
        id: `prof_${scope}_${Date.now()}`,
        name: label,
        scope,
        scopeKey,
      };
      saveDspProfile(profile);
      flashStatus(`Saved ${label}`);
    },
    [activeDsp, currentTrack, saveDspProfile, flashStatus]
  );

  const allAutoEq = useMemo(() => {
    const combined = [...customAutoEqPresets, ...BUILTIN_AUTOEQ_PRESETS];
    const q = autoEqSearch.trim().toLowerCase();
    if (!q) return combined;
    return combined.filter((p) => p.name.toLowerCase().includes(q));
  }, [customAutoEqPresets, autoEqSearch]);

  const bassPct = Math.round(((activeDsp.bassTone.gainDb + 12) / 24) * 100);
  const treblePct = Math.round(((activeDsp.trebleTone.gainDb + 12) / 24) * 100);
  const stereoXPct = Math.round((activeDsp.stereoX / 2.0) * 100);
  const balancePct = Math.round(((activeDsp.balance + 1) / 2) * 100);
  const haasPct = Math.round(((activeDsp.spatialFx.haasMs + 30) / 60) * 100);

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* Live Peak Meter + Master Strip */}
      <View
        style={[
          styles.meterCard,
          {
            backgroundColor: theme.surface,
            borderColor: peaks.overloaded ? theme.danger : abBypass ? theme.accentSecondary : theme.border,
            borderRadius: theme.radius,
          },
        ]}
      >
        <View style={styles.rowBetween}>
          <View>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>64-BIT DSP RACK</Text>
            <Text style={{ color: theme.textMuted, fontSize: 10 }} numberOfLines={1}>
              {statusMsg ?? `${activeDsp.name} • ${activeRouteKey}`}
            </Text>
          </View>

          <View style={styles.rowGap}>
            <Pressable
              onPress={toggleAbBypass}
              style={[
                styles.miniPill,
                {
                  backgroundColor: abBypass ? theme.accentSecondary : theme.surfaceAlt,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={{ color: abBypass ? '#FFF' : theme.text, fontWeight: '900', fontSize: 10 }}>
                {abBypass ? 'A/B: DRY' : 'A/B: WET'}
              </Text>
            </Pressable>

            <Pressable
              onPress={toggleEq}
              style={[
                styles.miniPill,
                {
                  backgroundColor: activeDsp.eqEnabled ? theme.accent : theme.surfaceAlt,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: activeDsp.eqEnabled ? dspThemeTokens.accentText : theme.text,
                  fontWeight: '800',
                  fontSize: 10,
                }}
              >
                EQ {activeDsp.eqEnabled ? 'ON' : 'OFF'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                const next = !activeDsp.limiterEnabled;
                updateActiveDsp({ limiterEnabled: next });
                audioEngine.setLimiterEnabled(next);
              }}
              style={[
                styles.miniPill,
                {
                  backgroundColor: activeDsp.limiterEnabled ? theme.accentSecondary : theme.surfaceAlt,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: activeDsp.limiterEnabled ? '#FFF' : theme.text,
                  fontWeight: '800',
                  fontSize: 10,
                }}
              >
                LMT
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

      {/* 5-Section Horizontal Segmented Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ maxHeight: 38 }}
        contentContainerStyle={{ gap: 6 }}
      >
        {(
          [
            ['eq', 'EQ / Mid-Side'],
            ['color', 'Bass & Analog'],
            ['dynamics', '3-Band Comp'],
            ['spatial', 'Spatial & Reverb'],
            ['profiles', 'AutoEq & Profiles'],
          ] as [DspSection, string][]
        ).map(([id, label]) => {
          const active = section === id;
          return (
            <Pressable
              key={id}
              onPress={() => setSection(id)}
              style={[
                styles.presetChip,
                {
                  backgroundColor: active ? theme.accent : theme.surface,
                  borderColor: active ? theme.accent : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? dspThemeTokens.accentText : theme.text,
                  fontWeight: '800',
                  fontSize: 12,
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* =================================================================== */}
      {/* TAB 1: GRAPHIC & PARAMETRIC MID/SIDE EQ                             */}
      {/* =================================================================== */}
      {section === 'eq' && (
        <View style={styles.panel}>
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
                    {m === 'graphic' ? '10-BAND' : 'PARAMETRIC (M/S)'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              onPress={() => {
                resetActiveDsp();
                setActivePreset('Flat');
                flashStatus('Reset all DSP to Flat');
              }}
            >
              <Text style={{ color: theme.danger, fontWeight: '800', fontSize: 11 }}>Reset All</Text>
            </Pressable>
          </View>

          {eqMode === 'graphic' ? (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ maxHeight: 34 }}
                contentContainerStyle={{ gap: 6 }}
              >
                {Object.keys(EQ_PRESETS).map((name) => {
                  const active = activePreset === name;
                  return (
                    <Pressable
                      key={name}
                      onPress={() => applyGraphicPreset(name)}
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
                          fontSize: 11,
                          fontWeight: '700',
                        }}
                      >
                        {name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <View
                style={[
                  styles.faderRackCard,
                  { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
                ]}
              >
                <Text style={[styles.hintText, { color: theme.textMuted }]}>
                  Drag faders vertically • Double-tap any fader to reset to 0 dB
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.faderRow}
                >
                  <StudioFader
                    label="PRE"
                    valueDb={activeDsp.preampDb}
                    minDb={-18}
                    maxDb={18}
                    accentColor={theme.accentSecondary}
                    theme={theme}
                    onChange={(preampDb) => {
                      updateActiveDsp({ preampDb });
                      audioEngine.setPreampDb(preampDb);
                    }}
                  />
                  {BAND_LABELS.map((lbl, idx) => (
                    <StudioFader
                      key={lbl}
                      label={lbl}
                      valueDb={graphicGains[idx]}
                      accentColor={theme.accent}
                      theme={theme}
                      onChange={(v) => handleGraphicBandChange(idx, v)}
                    />
                  ))}
                </ScrollView>
              </View>
            </>
          ) : (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
              ]}
            >
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  {[0, 1, 2, 3].map((slot) => (
                    <Pressable
                      key={slot}
                      onPress={() => setParamSlot(slot)}
                      style={[
                        styles.miniPill,
                        {
                          backgroundColor: paramSlot === slot ? theme.accent : theme.surfaceAlt,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: paramSlot === slot ? dspThemeTokens.accentText : theme.text,
                          fontWeight: '800',
                          fontSize: 11,
                        }}
                      >
                        P{slot + 1}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <View style={styles.rowGap}>
                  <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700' }}>Active</Text>
                  <Switch
                    value={activeParamBand.enabled}
                    onValueChange={(enabled) => updateParamBand({ enabled })}
                    trackColor={{ true: theme.accent, false: theme.border }}
                  />
                </View>
              </View>

              <View style={styles.paramControlsRow}>
                <StudioFader
                  label="GAIN"
                  valueDb={activeParamBand.gainDb}
                  accentColor={theme.accent}
                  theme={theme}
                  onChange={(gainDb) => updateParamBand({ gainDb, enabled: true })}
                />
                <View style={{ flex: 1, gap: 8, alignItems: 'center' }}>
                  <View style={styles.knobPair}>
                    <StudioKnob
                      label="FREQ"
                      value={Math.round(
                        (Math.log10(Math.max(20, activeParamBand.freqHz) / 20) / Math.log10(1000)) * 100
                      )}
                      defaultValue={50}
                      unit="%"
                      color={theme.accentSecondary}
                      theme={theme}
                      onChange={(pct) => {
                        const hz = Math.round(20 * Math.pow(1000, pct / 100));
                        updateParamBand({ freqHz: hz, enabled: true });
                      }}
                    />
                    <StudioKnob
                      label="Q"
                      value={Math.round(((activeParamBand.q - 0.3) / 9.7) * 100)}
                      defaultValue={12}
                      unit=""
                      color={theme.accent}
                      theme={theme}
                      onChange={(pct) => {
                        const q = Math.round((0.3 + (pct / 100) * 9.7) * 10) / 10;
                        updateParamBand({ q, enabled: true });
                      }}
                    />
                  </View>
                  <Text style={{ color: theme.text, fontFamily: 'monospace', fontSize: 11, fontWeight: '700' }}>
                    {Math.round(activeParamBand.freqHz)} Hz • Q {activeParamBand.q.toFixed(1)} •{' '}
                    {activeParamBand.channel.toUpperCase()}
                  </Text>
                </View>
              </View>

              {/* Channel Routing: LR / L / R / MID / SIDE */}
              <View style={styles.wrapRow}>
                {CHANNELS.map((ch) => (
                  <Pressable
                    key={ch}
                    onPress={() => updateParamBand({ channel: ch, enabled: true })}
                    style={[
                      styles.miniPill,
                      {
                        backgroundColor:
                          activeParamBand.channel === ch ? theme.accentSecondary : theme.surfaceAlt,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: activeParamBand.channel === ch ? '#FFF' : theme.text,
                        fontSize: 10,
                        fontWeight: '800',
                      }}
                    >
                      {ch === 'mid' ? 'MID (VOCAL/KICK)' : ch === 'side' ? 'SIDE (WIDTH)' : ch.toUpperCase()}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {/* Filter Types */}
              <View style={styles.wrapRow}>
                {FILTER_TYPES.map((ft) => (
                  <Pressable
                    key={ft}
                    onPress={() => updateParamBand({ type: ft, enabled: true })}
                    style={[
                      styles.miniPill,
                      {
                        backgroundColor:
                          activeParamBand.type === ft ? theme.accent : theme.surfaceAlt,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: activeParamBand.type === ft ? dspThemeTokens.accentText : theme.text,
                        fontSize: 10,
                        fontWeight: '700',
                      }}
                    >
                      {ft.replace('_', ' ').toUpperCase()}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
        </View>
      )}

      {/* =================================================================== */}
      {/* TAB 2: SUB-BASS HARMONIC SYNTH, TONE, LOUDNESS & ANALOG COLOR       */}
      {/* =================================================================== */}
      {section === 'color' && (
        <View style={styles.panel}>
          <View style={styles.rowGap}>
            {(
              [
                ['sub', 'Sub-Bass Synth & Tone'],
                ['analog', 'Tube / Tape / Air Exciter'],
              ] as const
            ).map(([id, label]) => (
              <Pressable
                key={id}
                onPress={() => setColorSub(id)}
                style={[
                  styles.miniPill,
                  {
                    backgroundColor: colorSub === id ? theme.accent : theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: colorSub === id ? dspThemeTokens.accentText : theme.text,
                    fontWeight: '800',
                    fontSize: 11,
                  }}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>

          {colorSub === 'sub' ? (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                SUB-BASS HARMONIC SYNTH & TONE
              </Text>
              <View style={styles.knobGrid}>
                <StudioKnob
                  label="SUB MIX"
                  value={Math.round(activeDsp.subBass.subMix * 100)}
                  defaultValue={0}
                  color={theme.accentSecondary}
                  theme={theme}
                  onChange={(pct) => {
                    const next = { ...activeDsp.subBass, subMix: pct / 100 };
                    updateActiveDsp({ subBass: next });
                    audioEngine.setSubBassSynth(next);
                  }}
                />
                <StudioKnob
                  label="SUB DRIVE"
                  value={Math.round(activeDsp.subBass.drive * 100)}
                  defaultValue={30}
                  color={theme.accentSecondary}
                  theme={theme}
                  onChange={(pct) => {
                    const next = { ...activeDsp.subBass, drive: pct / 100 };
                    updateActiveDsp({ subBass: next });
                    audioEngine.setSubBassSynth(next);
                  }}
                />
                <StudioKnob
                  label="BASS TONE"
                  value={bassPct}
                  defaultValue={50}
                  color={theme.accent}
                  theme={theme}
                  onChange={(pct) => {
                    const gainDb = ((pct - 50) / 50) * 12;
                    const next = { ...activeDsp.bassTone, gainDb, enabled: true };
                    updateActiveDsp({ bassTone: next });
                    audioEngine.setToneBass(next);
                  }}
                />
                <StudioKnob
                  label="TREBLE"
                  value={treblePct}
                  defaultValue={50}
                  color={theme.accent}
                  theme={theme}
                  onChange={(pct) => {
                    const gainDb = ((pct - 50) / 50) * 12;
                    const next = { ...activeDsp.trebleTone, gainDb, enabled: true };
                    updateActiveDsp({ trebleTone: next });
                    audioEngine.setToneTreble(next);
                  }}
                />
              </View>

              <View style={styles.rowBetween}>
                <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '700' }}>
                  Sub Cutoff: {Math.round(activeDsp.subBass.cutoffHz)} Hz
                </Text>
                <View style={styles.rowGap}>
                  {[55, 75, 95, 120].map((hz) => (
                    <Pressable
                      key={hz}
                      onPress={() => {
                        const next = { ...activeDsp.subBass, cutoffHz: hz };
                        updateActiveDsp({ subBass: next });
                        audioEngine.setSubBassSynth(next);
                      }}
                      style={[
                        styles.miniPill,
                        {
                          backgroundColor:
                            Math.round(activeDsp.subBass.cutoffHz) === hz
                              ? theme.accent
                              : theme.surfaceAlt,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color:
                            Math.round(activeDsp.subBass.cutoffHz) === hz
                              ? dspThemeTokens.accentText
                              : theme.text,
                          fontSize: 10,
                          fontWeight: '800',
                        }}
                      >
                        {hz}Hz
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>
          ) : (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                ANALOG SATURATION, AIR & LOUDNESS
              </Text>
              <View style={styles.knobGrid}>
                <StudioKnob
                  label="TUBE WARM"
                  value={Math.round(activeDsp.analogColor.tubeDrive * 100)}
                  defaultValue={0}
                  color={theme.accentSecondary}
                  theme={theme}
                  onChange={(pct) => {
                    const next = { ...activeDsp.analogColor, tubeDrive: pct / 100 };
                    updateActiveDsp({ analogColor: next });
                    audioEngine.setAnalogColor(next);
                  }}
                />
                <StudioKnob
                  label="TAPE SAT"
                  value={Math.round(activeDsp.analogColor.tapeDrive * 100)}
                  defaultValue={0}
                  color={theme.accentSecondary}
                  theme={theme}
                  onChange={(pct) => {
                    const next = { ...activeDsp.analogColor, tapeDrive: pct / 100 };
                    updateActiveDsp({ analogColor: next });
                    audioEngine.setAnalogColor(next);
                  }}
                />
                <StudioKnob
                  label="AIR EXCITE"
                  value={Math.round(activeDsp.analogColor.exciterMix * 100)}
                  defaultValue={0}
                  color={theme.accent}
                  theme={theme}
                  onChange={(pct) => {
                    const next = { ...activeDsp.analogColor, exciterMix: pct / 100 };
                    updateActiveDsp({ analogColor: next });
                    audioEngine.setAnalogColor(next);
                  }}
                />
                <StudioKnob
                  label="LOUDNESS"
                  value={Math.round(activeDsp.loudness * 100)}
                  defaultValue={0}
                  color={theme.accent}
                  theme={theme}
                  onChange={(pct) => {
                    const amount = pct / 100;
                    updateActiveDsp({ loudness: amount });
                    audioEngine.setLoudness(amount);
                  }}
                />
              </View>
              <Text style={[styles.hintText, { color: theme.textMuted }]}>
                Tube = warm even harmonics • Tape = soft analog glue • Air = 3.8kHz+ sparkle • Loudness = Fletcher-Munson
              </Text>
            </View>
          )}
        </View>
      )}

      {/* =================================================================== */}
      {/* TAB 3: 3-BAND MULTIBAND COMPRESSOR, HEADROOM & REPLAYGAIN           */}
      {/* =================================================================== */}
      {section === 'dynamics' && (
        <View style={styles.panel}>
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              3-BAND MULTIBAND COMPRESSOR (OTT)
            </Text>

            <View style={styles.wrapRow}>
              {Object.entries(COMP_PRESETS).map(([name, p]) => (
                <Pressable
                  key={name}
                  onPress={() => {
                    const next = {
                      lowThreshDb: p.low,
                      midThreshDb: p.mid,
                      highThreshDb: p.high,
                      ratio: p.ratio,
                      makeupDb: p.makeup,
                      mix: p.mix,
                    };
                    updateActiveDsp({ multibandComp: next });
                    audioEngine.setMultibandComp(next);
                  }}
                  style={[
                    styles.miniPill,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  <Text style={{ color: theme.text, fontSize: 11, fontWeight: '700' }}>{name}</Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.knobGrid}>
              <StudioKnob
                label="COMP MIX"
                value={Math.round(activeDsp.multibandComp.mix * 100)}
                defaultValue={0}
                color={theme.accent}
                theme={theme}
                onChange={(pct) => {
                  const next = { ...activeDsp.multibandComp, mix: pct / 100 };
                  updateActiveDsp({ multibandComp: next });
                  audioEngine.setMultibandComp(next);
                }}
              />
              <StudioKnob
                label="RATIO"
                value={Math.round(((activeDsp.multibandComp.ratio - 1) / 11) * 100)}
                defaultValue={18}
                unit="%"
                color={theme.accentSecondary}
                theme={theme}
                onChange={(pct) => {
                  const ratio = Math.round((1 + (pct / 100) * 11) * 10) / 10;
                  const next = { ...activeDsp.multibandComp, ratio };
                  updateActiveDsp({ multibandComp: next });
                  audioEngine.setMultibandComp(next);
                }}
              />
              <StudioKnob
                label="MAKEUP"
                value={Math.round(((activeDsp.multibandComp.makeupDb + 6) / 18) * 100)}
                defaultValue={33}
                unit="%"
                color={theme.accent}
                theme={theme}
                onChange={(pct) => {
                  const makeupDb = Math.round((-6 + (pct / 100) * 18) * 10) / 10;
                  const next = { ...activeDsp.multibandComp, makeupDb };
                  updateActiveDsp({ multibandComp: next });
                  audioEngine.setMultibandComp(next);
                }}
              />
              <StudioKnob
                label="MICRO VOL"
                value={swVolumePct}
                defaultValue={100}
                color={theme.accentSecondary}
                theme={theme}
                onChange={(pct) => {
                  setSwVolumePct(pct);
                  // Logarithmic curve for smooth 100-step volume control
                  const linear = pct === 0 ? 0 : Math.pow(pct / 100, 2);
                  audioEngine.setSoftwareVolume(linear);
                }}
              />
            </View>

            <View style={styles.rowBetween}>
              <Text style={{ color: theme.text, fontSize: 12, fontWeight: '700' }}>
                ReplayGain
              </Text>
              <View style={styles.rowGap}>
                {(['off', 'track', 'album'] as const).map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setReplayGainMode(m)}
                    style={[
                      styles.miniPill,
                      {
                        backgroundColor: replayGainMode === m ? theme.accent : theme.surfaceAlt,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: replayGainMode === m ? dspThemeTokens.accentText : theme.text,
                        fontSize: 10,
                        fontWeight: '800',
                      }}
                    >
                      {m.toUpperCase()}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.rowBetween}>
              <Text style={{ color: theme.text, fontSize: 12, fontWeight: '700' }}>
                No-DVC Headroom
              </Text>
              <View style={styles.rowGap}>
                {[0, -3, -6, -9].map((db) => (
                  <Pressable
                    key={db}
                    onPress={() => {
                      updateActiveDsp({ headroomDb: db });
                      audioEngine.setHeadroomDb(db);
                    }}
                    style={[
                      styles.miniPill,
                      {
                        backgroundColor:
                          activeDsp.headroomDb === db ? theme.accent : theme.surfaceAlt,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color:
                          activeDsp.headroomDb === db ? dspThemeTokens.accentText : theme.text,
                        fontSize: 10,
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

      {/* =================================================================== */}
      {/* TAB 4: SPATIAL (BS2B CROSSFEED, HAAS 3D, STEREOX) & REVERB          */}
      {/* =================================================================== */}
      {section === 'spatial' && (
        <View style={styles.panel}>
          <View style={styles.rowGap}>
            {(
              [
                ['stage', 'Soundstage / Crossfeed / Haas'],
                ['reverb', 'Acoustic Reverb'],
              ] as const
            ).map(([id, label]) => (
              <Pressable
                key={id}
                onPress={() => setSpatialSub(id)}
                style={[
                  styles.miniPill,
                  {
                    backgroundColor: spatialSub === id ? theme.accent : theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: spatialSub === id ? dspThemeTokens.accentText : theme.text,
                    fontWeight: '800',
                    fontSize: 11,
                  }}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>

          {spatialSub === 'stage' ? (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
              ]}
            >
              <View style={styles.knobGrid}>
                <StudioKnob
                  label="STEREO X"
                  value={stereoXPct}
                  defaultValue={50}
                  color={theme.accent}
                  theme={theme}
                  onChange={(pct) => {
                    const width = (pct / 50) * 1.0;
                    updateActiveDsp({ stereoX: width });
                    audioEngine.setStereoX(width);
                  }}
                />
                <StudioKnob
                  label="CROSSFEED"
                  value={Math.round(activeDsp.spatialFx.crossfeedAmount * 100)}
                  defaultValue={0}
                  color={theme.accentSecondary}
                  theme={theme}
                  onChange={(pct) => {
                    const next = { ...activeDsp.spatialFx, crossfeedAmount: pct / 100 };
                    updateActiveDsp({ spatialFx: next });
                    audioEngine.setSpatialFx(next);
                  }}
                />
                <StudioKnob
                  label="HAAS 3D"
                  value={haasPct}
                  defaultValue={50}
                  unit="%"
                  color={theme.accent}
                  theme={theme}
                  onChange={(pct) => {
                    const haasMs = Math.round(((pct - 50) / 50) * 30 * 10) / 10;
                    const next = { ...activeDsp.spatialFx, haasMs };
                    updateActiveDsp({ spatialFx: next });
                    audioEngine.setSpatialFx(next);
                  }}
                />
                <StudioKnob
                  label="BALANCE"
                  value={balancePct}
                  defaultValue={50}
                  color={theme.accentSecondary}
                  theme={theme}
                  onChange={(pct) => {
                    const balance = (pct - 50) / 50;
                    updateActiveDsp({ balance });
                    audioEngine.setBalance(balance);
                  }}
                />
              </View>

              <Text style={[styles.hintText, { color: theme.textMuted }]}>
                Haas Delay: {activeDsp.spatialFx.haasMs > 0 ? `+${activeDsp.spatialFx.haasMs}` : activeDsp.spatialFx.haasMs} ms • BS2B Crossfeed: {Math.round(activeDsp.spatialFx.crossfeedAmount * 100)}%
              </Text>

              <View style={styles.wrapRow}>
                <Pressable
                  onPress={() => {
                    const mono = !activeDsp.mono;
                    updateActiveDsp({ mono });
                    audioEngine.setMono(mono);
                  }}
                  style={[
                    styles.miniPill,
                    {
                      backgroundColor: activeDsp.mono ? theme.accent : theme.surfaceAlt,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: activeDsp.mono ? dspThemeTokens.accentText : theme.text,
                      fontWeight: '800',
                      fontSize: 11,
                    }}
                  >
                    Mono: {activeDsp.mono ? 'ON' : 'OFF'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    const next = { ...activeDsp.spatialFx, invertL: !activeDsp.spatialFx.invertL };
                    updateActiveDsp({ spatialFx: next });
                    audioEngine.setSpatialFx(next);
                  }}
                  style={[
                    styles.miniPill,
                    {
                      backgroundColor: activeDsp.spatialFx.invertL ? theme.accentSecondary : theme.surfaceAlt,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: activeDsp.spatialFx.invertL ? '#FFF' : theme.text,
                      fontWeight: '800',
                      fontSize: 11,
                    }}
                  >
                    Invert L: {activeDsp.spatialFx.invertL ? 'Ø' : 'OFF'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    const next = { ...activeDsp.spatialFx, invertR: !activeDsp.spatialFx.invertR };
                    updateActiveDsp({ spatialFx: next });
                    audioEngine.setSpatialFx(next);
                  }}
                  style={[
                    styles.miniPill,
                    {
                      backgroundColor: activeDsp.spatialFx.invertR ? theme.accentSecondary : theme.surfaceAlt,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: activeDsp.spatialFx.invertR ? '#FFF' : theme.text,
                      fontWeight: '800',
                      fontSize: 11,
                    }}
                  >
                    Invert R: {activeDsp.spatialFx.invertR ? 'Ø' : 'OFF'}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>ACOUSTIC REVERB</Text>
                <Switch
                  value={activeDsp.reverb.enabled}
                  onValueChange={(enabled) => {
                    const next = { ...activeDsp.reverb, enabled };
                    updateActiveDsp({ reverb: next });
                    audioEngine.setReverb(next);
                  }}
                  trackColor={{ true: theme.accent, false: theme.border }}
                />
              </View>

              <View style={styles.wrapRow}>
                {Object.entries(REVERB_PRESETS).map(([name, p]) => (
                  <Pressable
                    key={name}
                    onPress={() => {
                      const next = { enabled: true, ...p };
                      updateActiveDsp({ reverb: next });
                      audioEngine.setReverb(next);
                    }}
                    style={[
                      styles.miniPill,
                      { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                    ]}
                  >
                    <Text style={{ color: theme.text, fontSize: 11, fontWeight: '700' }}>{name}</Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.knobGrid}>
                <StudioKnob
                  label="ROOM"
                  value={Math.round(activeDsp.reverb.roomSize * 100)}
                  defaultValue={42}
                  color={theme.accent}
                  theme={theme}
                  onChange={(pct) => {
                    const next = { ...activeDsp.reverb, roomSize: pct / 100 };
                    updateActiveDsp({ reverb: next });
                    audioEngine.setReverb(next);
                  }}
                />
                <StudioKnob
                  label="DAMPING"
                  value={Math.round(activeDsp.reverb.damping * 100)}
                  defaultValue={55}
                  color={theme.accentSecondary}
                  theme={theme}
                  onChange={(pct) => {
                    const next = { ...activeDsp.reverb, damping: pct / 100 };
                    updateActiveDsp({ reverb: next });
                    audioEngine.setReverb(next);
                  }}
                />
                <StudioKnob
                  label="WET MIX"
                  value={Math.round(activeDsp.reverb.wetMix * 100)}
                  defaultValue={22}
                  color={theme.accent}
                  theme={theme}
                  onChange={(pct) => {
                    const next = { ...activeDsp.reverb, wetMix: pct / 100 };
                    updateActiveDsp({ reverb: next });
                    audioEngine.setReverb(next);
                  }}
                />
                <StudioKnob
                  label="WIDTH"
                  value={Math.round(activeDsp.reverb.width * 100)}
                  defaultValue={80}
                  color={theme.accentSecondary}
                  theme={theme}
                  onChange={(pct) => {
                    const next = { ...activeDsp.reverb, width: pct / 100 };
                    updateActiveDsp({ reverb: next });
                    audioEngine.setReverb(next);
                  }}
                />
              </View>
            </View>
          )}
        </View>
      )}

      {/* =================================================================== */}
      {/* TAB 5: AUTOEQ IMPORTER, PROFILES (OUTPUT->DEVICE->TRACK) & HYGIENE  */}
      {/* =================================================================== */}
      {section === 'profiles' && (
        <ScrollView style={styles.panel} contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
          {/* Save Current DSP to Hierarchy */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              LOCK-IN PROFILE AUTO-SWITCHING
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 11 }}>
              Precedence: Per-Track Override → Per-Device ({activeRouteKey}) → Per-Output
            </Text>
            <View style={styles.wrapRow}>
              <Pressable
                onPress={() => saveCurrentAsScope('output')}
                style={[styles.miniPill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 11 }}>Save to Output</Text>
              </Pressable>
              <Pressable
                onPress={() => saveCurrentAsScope('device')}
                style={[styles.miniPill, { backgroundColor: theme.accent, borderColor: theme.accent }]}
              >
                <Text style={{ color: dspThemeTokens.accentText, fontWeight: '800', fontSize: 11 }}>
                  Save to This Device
                </Text>
              </Pressable>
              <Pressable
                onPress={() => saveCurrentAsScope('track')}
                style={[styles.miniPill, { backgroundColor: theme.accentSecondary, borderColor: theme.border }]}
              >
                <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 11 }}>Save to This Song</Text>
              </Pressable>
            </View>

            {savedDspProfiles.length > 0 && (
              <View style={{ gap: 6 }}>
                {savedDspProfiles.map((prof) => (
                  <View
                    key={prof.id}
                    style={[
                      styles.profileRow,
                      { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                    ]}
                  >
                    <Pressable
                      onPress={() => {
                        updateActiveDsp(prof);
                        audioEngine.applyFullDspState(prof);
                        flashStatus(`Loaded ${prof.name}`);
                      }}
                      style={{ flex: 1 }}
                    >
                      <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }} numberOfLines={1}>
                        {prof.name}
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 10 }}>
                        {prof.scope.toUpperCase()} • {prof.scopeKey}
                      </Text>
                    </Pressable>
                    <Pressable onPress={() => deleteDspProfile(prof.id)} style={{ padding: 6 }}>
                      <Text style={{ color: theme.danger, fontWeight: '800', fontSize: 12 }}>✕</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* AutoEq Headphone Library + .txt Importer */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>AUTOEQ / SQUIGLINK</Text>
              <Pressable
                onPress={() => setShowImportModal(true)}
                style={[styles.miniPill, { backgroundColor: theme.accent, borderColor: theme.accent }]}
              >
                <Text style={{ color: dspThemeTokens.accentText, fontWeight: '800', fontSize: 11 }}>
                  + Import .txt
                </Text>
              </Pressable>
            </View>

            <TextInput
              value={autoEqSearch}
              onChangeText={setAutoEqSearch}
              placeholder="Filter headphones / IEMs..."
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                { backgroundColor: theme.surfaceAlt, borderColor: theme.border, color: theme.text },
              ]}
            />

            {allAutoEq.map((preset) => (
              <Pressable
                key={preset.id}
                onPress={async () => {
                  await applyAutoEqPreset(preset);
                  flashStatus(`Applied AutoEq: ${preset.name}`);
                }}
                style={[
                  styles.profileRow,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>
                    {preset.name}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 10 }}>
                    Preamp {preset.preampDb.toFixed(1)} dB • {preset.bands.length} Parametric Bands
                  </Text>
                </View>
                <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 11 }}>Apply</Text>
              </Pressable>
            ))}
          </View>

          {/* Audiophile Output Hygiene */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: theme.text }]}>AUDIOPHILE OUTPUT HYGIENE</Text>
            <View style={styles.rowBetween}>
              <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>
                5 Hz DC Offset Blocker
              </Text>
              <Switch
                value={activeDsp.dcBlocker}
                onValueChange={(dcBlocker) => {
                  updateActiveDsp({ dcBlocker });
                  audioEngine.setOutputHygiene(dcBlocker, activeDsp.dither);
                }}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            </View>
            <View style={styles.rowBetween}>
              <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>
                24-bit TPDF Dithering
              </Text>
              <Switch
                value={activeDsp.dither}
                onValueChange={(dither) => {
                  updateActiveDsp({ dither });
                  audioEngine.setOutputHygiene(activeDsp.dcBlocker, dither);
                }}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            </View>
            <View style={styles.rowBetween}>
              <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>
                Loudness-Matched A/B Bypass
              </Text>
              <Switch
                value={loudnessMatched}
                onValueChange={(v) => {
                  setLoudnessMatched(v);
                  audioEngine.setDspBypass(abBypass, v);
                }}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            </View>
          </View>
        </ScrollView>
      )}

      {/* Persistent Mini-Player */}
      <MiniPlayerBar />

      {/* AutoEq / Squiglink .txt Import Modal */}
      <Modal
        visible={showImportModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowImportModal(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowImportModal(false)}>
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              IMPORT AUTOEQ / SQUIGLINK .TXT
            </Text>
            <TextInput
              value={importName}
              onChangeText={setImportName}
              placeholder="Preset Name (e.g. Truthear Zero Red)"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                { backgroundColor: theme.surfaceAlt, borderColor: theme.border, color: theme.text },
              ]}
            />
            <TextInput
              value={importTxt}
              onChangeText={setImportTxt}
              multiline
              numberOfLines={6}
              placeholder={'Preamp: -4.5 dB\nFilter 1: ON PK Fc 105 Hz Gain 4.2 dB Q 0.71'}
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.border,
                  color: theme.text,
                  height: 130,
                  textAlignVertical: 'top',
                  fontFamily: 'monospace',
                  fontSize: 11,
                },
              ]}
            />
            <View style={styles.rowBetween}>
              <Pressable onPress={() => setShowImportModal(false)}>
                <Text style={{ color: theme.textMuted, fontWeight: '700' }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  const parsed = parseAutoEqTxt(importTxt, importName.trim() || 'Imported AutoEq');
                  if (parsed.bands.length === 0) {
                    flashStatus('No valid Filter lines found in text.');
                    return;
                  }
                  addCustomAutoEqPreset(parsed);
                  await applyAutoEqPreset(parsed);
                  setImportName('');
                  setImportTxt('');
                  setShowImportModal(false);
                  flashStatus(`Imported ${parsed.name} (${parsed.bands.length} bands)`);
                }}
                style={[styles.miniPill, { backgroundColor: theme.accent, borderColor: theme.accent }]}
              >
                <Text style={{ color: dspThemeTokens.accentText, fontWeight: '800', fontSize: 12 }}>
                  Import & Apply
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 10, gap: 10 },
  meterCard: { borderWidth: 1, padding: 10, gap: 8 },
  meterBars: { gap: 4 },
  meterRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meterLabel: { fontSize: 10, fontWeight: '800', width: 12 },
  meterTrack: { flex: 1, height: 5, borderRadius: 99, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: 99 },
  panel: { flex: 1, gap: 10 },
  card: { borderWidth: 1, padding: 12, gap: 12 },
  faderRackCard: { borderWidth: 1, paddingVertical: 12, paddingHorizontal: 8, gap: 8 },
  faderRow: { gap: 8, paddingHorizontal: 6, paddingVertical: 4 },
  sectionTitle: { fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  hintText: { fontSize: 10, textAlign: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  rowGap: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  miniPill: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5 },
  presetChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 },
  paramControlsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  knobPair: { flexDirection: 'row', gap: 10, justifyContent: 'center' },
  knobGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
    rowGap: 12,
    paddingVertical: 2,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: { borderWidth: 1, padding: 16, gap: 12 },
});