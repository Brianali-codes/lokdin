import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
    Text,
    useColorScheme,
    View,
} from 'react-native';
import { audioEngine } from '../audio/engine';
import type {
    AudioInfoSnapshot,
    ChannelMode,
    EqBand,
    FilterType,
    PeakTelemetry,
    ReverbSettings,
    ToneControl,
} from '../audio/engineContract';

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
  /** Pass your active Lokdin theme tokens here to override the automatic Light/Dark defaults */
  theme?: Partial<DspThemeTokens>;
}

const DEFAULT_GRAPHIC_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

const REVERB_PRESETS: Record<
  Exclude<ReverbSettings['presetName'], 'Custom'>,
  Omit<ReverbSettings, 'enabled' | 'presetName'>
> = {
  'Small Room': { roomSize: 0.32, damping: 0.65, wetMix: 0.18, width: 0.65 },
  Hall: { roomSize: 0.62, damping: 0.45, wetMix: 0.28, width: 0.85 },
  Cathedral: { roomSize: 0.88, damping: 0.28, wetMix: 0.4, width: 1.0 },
  Stadium: { roomSize: 0.78, damping: 0.55, wetMix: 0.32, width: 0.95 },
};

const FILTER_TYPES: FilterType[] = [
  'peaking',
  'lowShelf',
  'highShelf',
  'lowPass',
  'highPass',
  'bandPass',
];

const CHANNELS: ChannelMode[] = ['lr', 'left', 'right'];

function formatFreq(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(hz % 1000 === 0 ? 0 : 1)}k` : `${Math.round(hz)}`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createInitialBands(): EqBand[] {
  return DEFAULT_GRAPHIC_FREQS.map((freqHz, index) => ({
    index,
    type: 'peaking',
    freqHz,
    gainDb: 0,
    q: 1.4,
    enabled: true,
    channel: 'lr',
  }));
}

interface TactileBarProps {
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
  palette: DspThemeTokens;
}

const TactileBar: React.FC<TactileBarProps> = React.memo(
  ({ label, valueLabel, value, min, max, step, onChange, palette }) => {
    const trackWidth = useRef(1);
    const pct = clamp((value - min) / (max - min), 0, 1);

    const handleTouch = (locationX: number) => {
      const ratio = clamp(locationX / Math.max(1, trackWidth.current), 0, 1);
      const raw = min + ratio * (max - min);
      const snapped = Math.round(raw / step) * step;
      onChange(Number(clamp(snapped, min, max).toFixed(2)));
    };

    return (
      <View style={styles.controlRow}>
        <View style={styles.controlHeader}>
          <Text style={[styles.controlLabel, { color: palette.text }]}>{label}</Text>
          <View style={styles.stepperGroup}>
            <Pressable
              onPress={() => onChange(Number(clamp(value - step, min, max).toFixed(2)))}
              style={[styles.stepBtn, { borderColor: palette.border, backgroundColor: palette.surface }]}
            >
              <Text style={{ color: palette.text, fontWeight: '700' }}>−</Text>
            </Pressable>
            <Text style={[styles.controlValue, { color: palette.accent }]}>{valueLabel}</Text>
            <Pressable
              onPress={() => onChange(Number(clamp(value + step, min, max).toFixed(2)))}
              style={[styles.stepBtn, { borderColor: palette.border, backgroundColor: palette.surface }]}
            >
              <Text style={{ color: palette.text, fontWeight: '700' }}>+</Text>
            </Pressable>
          </View>
        </View>

        <View
          onLayout={(e) => {
            trackWidth.current = e.nativeEvent.layout.width;
          }}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={(e) => handleTouch(e.nativeEvent.locationX)}
          onResponderMove={(e) => handleTouch(e.nativeEvent.locationX)}
          style={[styles.barTrack, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <View
            style={[
              styles.barFill,
              { width: `${pct * 100}%`, backgroundColor: palette.accent },
            ]}
          />
        </View>
      </View>
    );
  }
);

export default function DspRackScreen({ theme }: DspRackScreenProps) {
  const scheme = useColorScheme();
  const palette = useMemo<DspThemeTokens>(() => {
    const isDark = scheme !== 'light';
    const base: DspThemeTokens = isDark
      ? {
          background: '#0D0E12',
          surface: '#161820',
          card: '#1D202A',
          border: '#2B2F3D',
          text: '#F3F4F6',
          textMuted: '#9CA3AF',
          accent: '#F59E0B',
          accentText: '#111827',
          danger: '#EF4444',
          success: '#22C55E',
        }
      : {
          background: '#F4F5F7',
          surface: '#E9ECF1',
          card: '#FFFFFF',
          border: '#D5DAE2',
          text: '#111827',
          textMuted: '#6B7280',
          accent: '#D97706',
          accentText: '#FFFFFF',
          danger: '#DC2626',
          success: '#16A34A',
        };
    return { ...base, ...theme };
  }, [scheme, theme]);

  const [activeTab, setActiveTab] = useState<'eq' | 'tone' | 'reverb'>('eq');
  const [eqMode, setEqMode] = useState<'graphic' | 'parametric'>('graphic');
  const [selectedBandIdx, setSelectedBandIdx] = useState(0);

  // Gain staging
  const [preampDb, setPreampDb] = useState(0);
  const [replayGainDb, setReplayGainDb] = useState(0);
  const [headroomDb, setHeadroomDb] = useState(-1.5);
  const [limiterEnabled, setLimiterEnabled] = useState(true);

  // EQ bands
  const [bands, setBands] = useState<EqBand[]>(createInitialBands);

  // Tone & Space
  const [bassTone, setBassTone] = useState<ToneControl>({
    freqHz: 90,
    gainDb: 0,
    q: 0.7,
    enabled: true,
  });
  const [trebleTone, setTrebleTone] = useState<ToneControl>({
    freqHz: 8500,
    gainDb: 0,
    q: 0.7,
    enabled: true,
  });
  const [stereoX, setStereoX] = useState(1.0);
  const [mono, setMono] = useState(false);
  const [balance, setBalance] = useState(0);

  // Reverb
  const [reverb, setReverb] = useState<ReverbSettings>({
    enabled: false,
    presetName: 'Hall',
    roomSize: 0.62,
    damping: 0.45,
    wetMix: 0.28,
    width: 0.85,
  });

  // Live telemetry + Audio Info sheet
  const [audioInfo, setAudioInfo] = useState<AudioInfoSnapshot | null>(null);
  const [peaks, setPeaks] = useState<PeakTelemetry>({ peakL: 0, peakR: 0, overloaded: false });
  const [showAudioInfo, setShowAudioInfo] = useState(false);

  useEffect(() => {
    let mounted = true;
    const poll = async () => {
      const [info, peak] = await Promise.all([
        audioEngine.getAudioInfo(),
        audioEngine.getPeakAndOverload(),
      ]);
      if (!mounted) return;
      setAudioInfo(info);
      setPeaks(peak);
    };
    poll();
    const id = setInterval(poll, 250);
    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, []);

  const updateBand = useCallback((idx: number, patch: Partial<EqBand>) => {
    setBands((prev) => {
      const next = prev.map((b, i) => (i === idx ? { ...b, ...patch } : b));
      const updated = next[idx];
      if (updated) audioEngine.updateBand(updated);
      return next;
    });
  }, []);

  const resetAllEq = useCallback(() => {
    const fresh = createInitialBands();
    setBands(fresh);
    setPreampDb(0);
    audioEngine.setPreampDb(0);
    fresh.forEach((b) => audioEngine.updateBand(b));
  }, []);

  const updateBass = useCallback((patch: Partial<ToneControl>) => {
    setBassTone((prev) => {
      const next = { ...prev, ...patch };
      audioEngine.setToneBass(next);
      return next;
    });
  }, []);

  const updateTreble = useCallback((patch: Partial<ToneControl>) => {
    setTrebleTone((prev) => {
      const next = { ...prev, ...patch };
      audioEngine.setToneTreble(next);
      return next;
    });
  }, []);

  const updateReverb = useCallback((patch: Partial<ReverbSettings>) => {
    setReverb((prev) => {
      const next = { ...prev, ...patch };
      audioEngine.setReverb(next);
      return next;
    });
  }, []);

  const selectedBand = bands[selectedBandIdx] ?? bands[0];

  return (
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      {/* Top Signal-Chain & Live Peak Header */}
      <Pressable
        onPress={() => setShowAudioInfo(true)}
        style={[styles.infoBar, { backgroundColor: palette.card, borderColor: palette.border }]}
      >
        <View style={styles.infoTopRow}>
          <Text style={[styles.infoBadge, { color: palette.accent }]}>
            {audioInfo
              ? `${audioInfo.sourceBitDepth}-bit ${(audioInfo.sourceSampleRateHz / 1000).toFixed(1)}kHz → ${(audioInfo.outputSampleRateHz / 1000).toFixed(1)}kHz`
              : '64-bit Oboe DSP'}
          </Text>
          <Text style={[styles.infoSub, { color: palette.textMuted }]}>
            {audioInfo ? `${audioInfo.deviceName} · ${audioInfo.audioApi}` : 'Tap for Audio Info'}
          </Text>
        </View>

        <View style={styles.meterRow}>
          <Text style={[styles.meterTag, { color: palette.textMuted }]}>L</Text>
          <View style={[styles.meterTrack, { backgroundColor: palette.surface }]}>
            <View
              style={[
                styles.meterFill,
                {
                  width: `${clamp(peaks.peakL * 100, 0, 100)}%`,
                  backgroundColor: peaks.overloaded ? palette.danger : palette.success,
                },
              ]}
            />
          </View>
          <Text style={[styles.meterTag, { color: palette.textMuted }]}>R</Text>
          <View style={[styles.meterTrack, { backgroundColor: palette.surface }]}>
            <View
              style={[
                styles.meterFill,
                {
                  width: `${clamp(peaks.peakR * 100, 0, 100)}%`,
                  backgroundColor: peaks.overloaded ? palette.danger : palette.success,
                },
              ]}
            />
          </View>
          {peaks.overloaded && (
            <Text style={[styles.clipPill, { color: palette.danger }]}>CLIP</Text>
          )}
        </View>
      </Pressable>

      {/* Dynamic Rack Tabs */}
      <View style={[styles.tabRow, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        {(['eq', 'tone', 'reverb'] as const).map((tab) => {
          const active = activeTab === tab;
          const label = tab === 'eq' ? 'Equalizer' : tab === 'tone' ? 'Tone & Space' : 'Reverb';
          return (
            <Pressable
              key={tab}
              onPress={() => setActiveTab(tab)}
              style={[
                styles.tabBtn,
                active && { backgroundColor: palette.accent },
              ]}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: active ? palette.accentText : palette.textMuted },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* ================= TAB 1: EQUALIZER ================= */}
        {activeTab === 'eq' && (
          <>
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.pillGroup}>
                  {(['graphic', 'parametric'] as const).map((m) => (
                    <Pressable
                      key={m}
                      onPress={() => setEqMode(m)}
                      style={[
                        styles.smallPill,
                        {
                          backgroundColor: eqMode === m ? palette.accent : palette.surface,
                          borderColor: palette.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: eqMode === m ? palette.accentText : palette.text,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {m === 'graphic' ? 'Graphic 10-Band' : 'Parametric'}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Pressable
                  onPress={resetAllEq}
                  style={[styles.smallPill, { backgroundColor: palette.surface, borderColor: palette.border }]}
                >
                  <Text style={{ color: palette.textMuted, fontSize: 12, fontWeight: '600' }}>Reset</Text>
                </Pressable>
              </View>

              {/* Band Selector Strip */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bandStrip}>
                {bands.map((b, idx) => {
                  const selected = idx === selectedBandIdx;
                  return (
                    <Pressable
                      key={b.index}
                      onPress={() => setSelectedBandIdx(idx)}
                      style={[
                        styles.bandChip,
                        {
                          backgroundColor: selected ? palette.accent : palette.surface,
                          borderColor: selected ? palette.accent : palette.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: selected ? palette.accentText : palette.text,
                          fontWeight: '700',
                          fontSize: 12,
                        }}
                      >
                        {formatFreq(b.freqHz)}
                      </Text>
                      <Text
                        style={{
                          color: selected ? palette.accentText : palette.textMuted,
                          fontSize: 11,
                        }}
                      >
                        {b.gainDb > 0 ? `+${b.gainDb.toFixed(1)}` : b.gainDb.toFixed(1)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Active Band Controls */}
              <TactileBar
                label={`Band ${selectedBand.index + 1} Gain (${formatFreq(selectedBand.freqHz)} Hz)`}
                valueLabel={`${selectedBand.gainDb > 0 ? '+' : ''}${selectedBand.gainDb.toFixed(1)} dB`}
                value={selectedBand.gainDb}
                min={-15}
                max={15}
                step={0.5}
                onChange={(gainDb) => updateBand(selectedBand.index, { gainDb })}
                palette={palette}
              />

              {eqMode === 'parametric' && (
                <>
                  <TactileBar
                    label="Center Frequency"
                    valueLabel={`${Math.round(selectedBand.freqHz)} Hz`}
                    value={selectedBand.freqHz}
                    min={20}
                    max={20000}
                    step={10}
                    onChange={(freqHz) => updateBand(selectedBand.index, { freqHz })}
                    palette={palette}
                  />
                  <TactileBar
                    label="Q Factor (Bandwidth)"
                    valueLabel={selectedBand.q.toFixed(2)}
                    value={selectedBand.q}
                    min={0.2}
                    max={12}
                    step={0.1}
                    onChange={(q) => updateBand(selectedBand.index, { q })}
                    palette={palette}
                  />

                  <Text style={[styles.subHeading, { color: palette.textMuted }]}>Filter Type</Text>
                  <View style={styles.wrapPills}>
                    {FILTER_TYPES.map((ft) => (
                      <Pressable
                        key={ft}
                        onPress={() => updateBand(selectedBand.index, { type: ft })}
                        style={[
                          styles.smallPill,
                          {
                            backgroundColor: selectedBand.type === ft ? palette.accent : palette.surface,
                            borderColor: palette.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: selectedBand.type === ft ? palette.accentText : palette.text,
                            fontSize: 11,
                            fontWeight: '600',
                          }}
                        >
                          {ft}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <Text style={[styles.subHeading, { color: palette.textMuted }]}>Channel Routing</Text>
                  <View style={styles.wrapPills}>
                    {CHANNELS.map((ch) => (
                      <Pressable
                        key={ch}
                        onPress={() => updateBand(selectedBand.index, { channel: ch })}
                        style={[
                          styles.smallPill,
                          {
                            backgroundColor: selectedBand.channel === ch ? palette.accent : palette.surface,
                            borderColor: palette.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: selectedBand.channel === ch ? palette.accentText : palette.text,
                            fontSize: 11,
                            fontWeight: '600',
                          }}
                        >
                          {ch.toUpperCase()}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}
            </View>

            {/* Gain Staging & Limiter Card */}
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <Text style={[styles.cardTitle, { color: palette.text }]}>Preamp, Headroom & Limiter</Text>
              <TactileBar
                label="Master Preamp"
                valueLabel={`${preampDb > 0 ? '+' : ''}${preampDb.toFixed(1)} dB`}
                value={preampDb}
                min={-18}
                max={18}
                step={0.5}
                onChange={(v) => {
                  setPreampDb(v);
                  audioEngine.setPreampDb(v);
                }}
                palette={palette}
              />
              <TactileBar
                label="ReplayGain Preamp"
                valueLabel={`${replayGainDb > 0 ? '+' : ''}${replayGainDb.toFixed(1)} dB`}
                value={replayGainDb}
                min={-12}
                max={12}
                step={0.5}
                onChange={(v) => {
                  setReplayGainDb(v);
                  audioEngine.setReplayGainDb(v);
                }}
                palette={palette}
              />
              <TactileBar
                label="No-DVC Headroom Gain"
                valueLabel={`${headroomDb.toFixed(1)} dB`}
                value={headroomDb}
                min={-12}
                max={0}
                step={0.5}
                onChange={(v) => {
                  setHeadroomDb(v);
                  audioEngine.setHeadroomDb(v);
                }}
                palette={palette}
              />
              <View style={styles.switchRow}>
                <View>
                  <Text style={[styles.controlLabel, { color: palette.text }]}>Soft Limiter</Text>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                    Prevents digital clipping when boosting EQ
                  </Text>
                </View>
                <Switch
                  value={limiterEnabled}
                  onValueChange={(v) => {
                    setLimiterEnabled(v);
                    audioEngine.setLimiterEnabled(v);
                  }}
                  trackColor={{ true: palette.accent, false: palette.border }}
                />
              </View>
            </View>
          </>
        )}

        {/* ================= TAB 2: TONE & SPACE ================= */}
        {activeTab === 'tone' && (
          <>
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <View style={styles.switchRow}>
                <Text style={[styles.cardTitle, { color: palette.text }]}>Bass Tone Shelf</Text>
                <Switch
                  value={bassTone.enabled}
                  onValueChange={(enabled) => updateBass({ enabled })}
                  trackColor={{ true: palette.accent, false: palette.border }}
                />
              </View>
              <TactileBar
                label="Bass Boost"
                valueLabel={`${bassTone.gainDb > 0 ? '+' : ''}${bassTone.gainDb.toFixed(1)} dB`}
                value={bassTone.gainDb}
                min={-12}
                max={15}
                step={0.5}
                onChange={(gainDb) => updateBass({ gainDb })}
                palette={palette}
              />
              <TactileBar
                label="Bass Cutoff"
                valueLabel={`${Math.round(bassTone.freqHz)} Hz`}
                value={bassTone.freqHz}
                min={40}
                max={250}
                step={5}
                onChange={(freqHz) => updateBass({ freqHz })}
                palette={palette}
              />
            </View>

            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <View style={styles.switchRow}>
                <Text style={[styles.cardTitle, { color: palette.text }]}>Treble Tone Shelf</Text>
                <Switch
                  value={trebleTone.enabled}
                  onValueChange={(enabled) => updateTreble({ enabled })}
                  trackColor={{ true: palette.accent, false: palette.border }}
                />
              </View>
              <TactileBar
                label="Treble Boost"
                valueLabel={`${trebleTone.gainDb > 0 ? '+' : ''}${trebleTone.gainDb.toFixed(1)} dB`}
                value={trebleTone.gainDb}
                min={-12}
                max={15}
                step={0.5}
                onChange={(gainDb) => updateTreble({ gainDb })}
                palette={palette}
              />
              <TactileBar
                label="Treble Cutoff"
                valueLabel={`${(trebleTone.freqHz / 1000).toFixed(1)} kHz`}
                value={trebleTone.freqHz}
                min={3000}
                max={16000}
                step={250}
                onChange={(freqHz) => updateTreble({ freqHz })}
                palette={palette}
              />
            </View>

            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <Text style={[styles.cardTitle, { color: palette.text }]}>StereoX, Mono & Balance</Text>
              <TactileBar
                label="StereoX Expansion"
                valueLabel={`${Math.round(stereoX * 100)}%`}
                value={stereoX}
                min={0}
                max={2}
                step={0.05}
                onChange={(v) => {
                  setStereoX(v);
                  audioEngine.setStereoX(v);
                }}
                palette={palette}
              />
              <TactileBar
                label="L / R Balance"
                valueLabel={
                  balance === 0 ? 'Center' : balance < 0 ? `L ${Math.round(-balance * 100)}%` : `R ${Math.round(balance * 100)}%`
                }
                value={balance}
                min={-1}
                max={1}
                step={0.05}
                onChange={(v) => {
                  setBalance(v);
                  audioEngine.setBalance(v);
                }}
                palette={palette}
              />
              <View style={styles.switchRow}>
                <View>
                  <Text style={[styles.controlLabel, { color: palette.text }]}>True Mono Downmix</Text>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                    Sums L+R cleanly for single-earbud listening
                  </Text>
                </View>
                <Switch
                  value={mono}
                  onValueChange={(v) => {
                    setMono(v);
                    audioEngine.setMono(v);
                  }}
                  trackColor={{ true: palette.accent, false: palette.border }}
                />
              </View>
            </View>
          </>
        )}

        {/* ================= TAB 3: REVERB ================= */}
        {activeTab === 'reverb' && (
          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <View style={styles.switchRow}>
              <Text style={[styles.cardTitle, { color: palette.text }]}>Room Simulation</Text>
              <Switch
                value={reverb.enabled}
                onValueChange={(enabled) => updateReverb({ enabled })}
                trackColor={{ true: palette.accent, false: palette.border }}
              />
            </View>

            <View style={styles.wrapPills}>
              {(Object.keys(REVERB_PRESETS) as Array<keyof typeof REVERB_PRESETS>).map((name) => {
                const active = reverb.presetName === name;
                return (
                  <Pressable
                    key={name}
                    onPress={() =>
                      updateReverb({
                        enabled: true,
                        presetName: name,
                        ...REVERB_PRESETS[name],
                      })
                    }
                    style={[
                      styles.smallPill,
                      {
                        backgroundColor: active ? palette.accent : palette.surface,
                        borderColor: palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? palette.accentText : palette.text,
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

            <TactileBar
              label="Room Size"
              valueLabel={`${Math.round(reverb.roomSize * 100)}%`}
              value={reverb.roomSize}
              min={0}
              max={1}
              step={0.05}
              onChange={(roomSize) => updateReverb({ roomSize, presetName: 'Custom' })}
              palette={palette}
            />
            <TactileBar
              label="Damping"
              valueLabel={`${Math.round(reverb.damping * 100)}%`}
              value={reverb.damping}
              min={0}
              max={0.95}
              step={0.05}
              onChange={(damping) => updateReverb({ damping, presetName: 'Custom' })}
              palette={palette}
            />
            <TactileBar
              label="Wet Mix"
              valueLabel={`${Math.round(reverb.wetMix * 100)}%`}
              value={reverb.wetMix}
              min={0}
              max={0.85}
              step={0.05}
              onChange={(wetMix) => updateReverb({ wetMix, presetName: 'Custom' })}
              palette={palette}
            />
            <TactileBar
              label="Stereo Width"
              valueLabel={`${Math.round(reverb.width * 100)}%`}
              value={reverb.width}
              min={0}
              max={1}
              step={0.05}
              onChange={(width) => updateReverb({ width, presetName: 'Custom' })}
              palette={palette}
            />
          </View>
        )}
      </ScrollView>

      {/* Honest Audio Info Signal-Chain Popup */}
      <Modal
        visible={showAudioInfo}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAudioInfo(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowAudioInfo(false)}>
          <View style={[styles.modalCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <Text style={[styles.cardTitle, { color: palette.text }]}>Audio Signal Chain</Text>
            <Text style={[styles.chainRow, { color: palette.textMuted }]}>
              1. Source: {audioInfo?.sourceBitDepth ?? 16}-bit / {audioInfo?.sourceSampleRateHz ?? 44100} Hz
            </Text>
            <Text style={[styles.chainRow, { color: palette.textMuted }]}>
              2. DSP Engine: 64-bit Float Internal (Biquad + Tone + StereoX + Reverb)
            </Text>
            <Text style={[styles.chainRow, { color: palette.textMuted }]}>
              3. Resampler: {audioInfo?.isResampled ? 'Active (Rate Mismatch)' : 'Bypassed (1:1 Rate)'}
            </Text>
            <Text style={[styles.chainRow, { color: palette.textMuted }]}>
              4. Output API: {audioInfo?.audioApi ?? 'Oboe Auto'} ({audioInfo?.outputBitDepth ?? 32}-bit /{' '}
              {audioInfo?.outputSampleRateHz ?? 48000} Hz)
            </Text>
            <Text style={[styles.chainRow, { color: palette.accent }]}>
              5. Hardware: {audioInfo?.deviceName ?? 'Phone Speaker'} ({audioInfo?.outputRoute ?? 'speaker'})
            </Text>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 12 },
  infoBar: { borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 12 },
  infoTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  infoBadge: { fontSize: 13, fontWeight: '800' },
  infoSub: { fontSize: 12 },
  meterRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meterTag: { fontSize: 10, fontWeight: '700' },
  meterTrack: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: 3 },
  clipPill: { fontSize: 10, fontWeight: '900', marginLeft: 4 },
  tabRow: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, padding: 4, marginBottom: 12 },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  tabText: { fontSize: 13, fontWeight: '700' },
  scrollContent: { paddingBottom: 40, gap: 12 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  subHeading: { fontSize: 12, fontWeight: '700', marginTop: 4 },
  pillGroup: { flexDirection: 'row', gap: 6 },
  wrapPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  smallPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  bandStrip: { marginVertical: 4 },
  bandChip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
    alignItems: 'center',
    minWidth: 58,
  },
  controlRow: { gap: 6 },
  controlHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  controlLabel: { fontSize: 13, fontWeight: '600' },
  controlValue: { fontSize: 13, fontWeight: '800', minWidth: 64, textAlign: 'center' },
  stepperGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barTrack: { height: 14, borderRadius: 7, borderWidth: 1, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 7 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: { borderWidth: 1, borderRadius: 18, padding: 18, gap: 10 },
  chainRow: { fontSize: 13, lineHeight: 20 },
});