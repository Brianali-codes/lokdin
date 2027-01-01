// src/screens/DspRackScreen.tsx
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  Activity,
  ChevronLeft,
  Cpu,
  Download,
  Flame,
  Headphones,
  Plus,
  Power,
  RotateCcw,
  Save,
  Settings,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Waves,
} from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Line, Path } from 'react-native-svg';
import {
  type AutoEqPreset,
  BUILTIN_AUTOEQ_PRESETS,
  exportAutoEqTxt,
  parseAutoEqTxt,
} from '../audio/autoEq';
import { audioEngine } from '../audio/engine';
import type {
  AudioInfoSnapshot,
  EqBand,
  EqChannelMode,
  EqFilterType,
  FullDspState,
  PeakTelemetry,
} from '../audio/engineContract';
import { createDefaultDspState, DEFAULT_GRAPHIC_FREQS } from '../audio/persistence';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { StudioEqFader } from "../components/StudioEqFader";
import { TactileRotaryKnob } from "../components/TactileRotaryKnob";
import { HardwareKnobRack } from "../components/HardwareKnobRack";
import { useLokdinApp } from '../context/LokdinAppContext';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';

export interface DspThemeTokens {
  background?: string;
  bg?: string;
  surface: string;
  surfaceAlt?: string;
  card?: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  accentText: string;
  danger: string;
  success?: string;
  warning?: string;
}

interface DspRackScreenProps {
  theme?: Partial<DspThemeTokens>;
}

type RackTab = 'eq' | 'parametric' | 'tone' | 'spatial' | 'autoeq';

const DSP_STORAGE_FILE = 'lokdin_dsp_rack_v2.json';
const CURVE_W = Math.min(360, Dimensions.get('window').width - 64);
const CURVE_H = 74;

const GRAPHIC_LABELS = ['31', '62', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'];

const QUICK_EQ_PRESETS: { name: string; preamp: number; gains: number[] }[] = [
  { name: 'Flat', preamp: 0, gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { name: 'Bass Boost', preamp: -3.5, gains: [5.5, 4.5, 2.5, 0.5, 0, 0, 0.5, 1, 1.5, 1] },
  { name: 'Vocal', preamp: -2, gains: [-1.5, -1, 0, 1.5, 3, 3.5, 2.5, 1, 0, -0.5] },
  { name: 'Electronic', preamp: -3, gains: [4.5, 3.5, 1, -1, -1.5, 0.5, 2, 3, 3.5, 2.5] },
  { name: 'Rock', preamp: -2.5, gains: [3.5, 2.5, 1, -1, -1.5, 0, 1.5, 3, 3.5, 2] },
  { name: 'Acoustic', preamp: -1.5, gains: [1.5, 1, 0.5, 0, 1, 1.5, 2, 2, 1.5, 1] },
  { name: 'Late Night', preamp: -2, gains: [2.5, 2, 0.5, 0, -0.5, -0.5, 0, 1, 2, 2] },
];

const REVERB_PRESETS: {
  name: string;
  roomSize: number;
  damping: number;
  wetMix: number;
  width: number;
}[] = [
  { name: 'Studio', roomSize: 0.34, damping: 0.62, wetMix: 0.16, width: 0.78 },
  { name: 'Club', roomSize: 0.52, damping: 0.48, wetMix: 0.24, width: 0.86 },
  { name: 'Hall', roomSize: 0.76, damping: 0.42, wetMix: 0.32, width: 0.94 },
  { name: 'Cathedral', roomSize: 0.92, damping: 0.30, wetMix: 0.42, width: 1.0 },
];

const FILTER_TYPES: { id: EqFilterType; label: string }[] = [
  { id: 'peaking', label: 'Peak' },
  { id: 'low_shelf', label: 'Low Shelf' },
  { id: 'high_shelf', label: 'High Shelf' },
  { id: 'low_pass', label: 'LPF' },
  { id: 'high_pass', label: 'HPF' },
  { id: 'band_pass', label: 'BPF' },
];

const CHANNEL_MODES: { id: EqChannelMode; label: string }[] = [
  { id: 'lr', label: 'L+R' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'mid', label: 'Mid' },
  { id: 'side', label: 'Side' },
];

const dspArtCache = new Map<string, string | null>();

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatFreq(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(hz % 1000 === 0 ? 0 : 1)}k` : `${Math.round(hz)}`;
}

/** Smooth touch-draggable horizontal slider */
const GlassSlider = memo(function GlassSlider({
  label,
  valueLabel,
  value,
  min,
  max,
  step = 0.1,
  accent,
  trackColor,
  textColor,
  mutedColor,
  onChange,
}: {
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  accent: string;
  trackColor: string;
  textColor: string;
  mutedColor: string;
  onChange: (next: number) => void;
}) {
  const [barW, setBarW] = useState(1);
  const ratio = clamp((value - min) / Math.max(0.0001, max - min), 0, 1);

  const commitX = useCallback(
    (x: number) => {
      const r = clamp(x / barW, 0, 1);
      const raw = min + r * (max - min);
      const snapped = Math.round(raw / step) * step;
      onChange(clamp(Number(snapped.toFixed(3)), min, max));
    },
    [barW, min, max, step, onChange]
  );

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .activeOffsetX([-6, 6])
      .runOnJS(true)
      .onBegin((e) => {
        hapticSnap();
        commitX(e.x);
      })
      .onUpdate((e) => commitX(e.x));

    const tap = Gesture.Tap()
      .runOnJS(true)
      .onEnd((e) => {
        hapticSnap();
        commitX(e.x);
      });

    return Gesture.Race(pan, tap);
  }, [commitX]);

  return (
    <View style={styles.sliderWrap}>
      <View style={styles.rowBetween}>
        <Text style={[styles.sliderLabel, { color: textColor }]}>{label}</Text>
        <Text style={[styles.sliderVal, { color: accent }]}>{valueLabel}</Text>
      </View>
      <GestureDetector gesture={gesture}>
        <View
          onLayout={(e) => setBarW(Math.max(1, e.nativeEvent.layout.width))}
          style={styles.sliderHit}
        >
          <View style={[styles.sliderTrack, { backgroundColor: trackColor }]}>
            <View
              style={[
                styles.sliderFill,
                { width: `${Math.round(ratio * 100)}%`, backgroundColor: accent },
              ]}
            />
          </View>
          <View
            style={[
              styles.sliderThumb,
              {
                left: `${Math.round(ratio * 100)}%`,
                backgroundColor: accent,
                borderColor: mutedColor,
              },
            ]}
          />
        </View>
      </GestureDetector>
    </View>
  );
});

/** Smooth touch-draggable vertical EQ band fader */
const VerticalEqBand = memo(function VerticalEqBand({ label, gainDb, accent, textColor, mutedColor, disabled, onChange }: { label: string; gainDb: number; accent: string; trackColor: string; textColor: string; mutedColor: string; disabled: boolean; onChange: (db: number) => void; }) { return (<View style={{ opacity: disabled ? 0.45 : 1 }} pointerEvents={disabled ? "none" : "auto"}><StudioEqFader freqLabel={label} gainDb={gainDb} accent={accent} textColor={textColor} mutedColor={mutedColor} isLight={textColor !== "#FFFFFF" && textColor !== "#F8FAFC"} onChange={onChange} /></View>); });

/** Live SVG Frequency Response Curve across 20Hz - 20kHz */
const EqCurveDisplay = memo(function EqCurveDisplay({
  bands,
  eqEnabled,
  bassGain,
  trebleGain,
  accent,
  gridColor,
}: {
  bands: EqBand[];
  eqEnabled: boolean;
  bassGain: number;
  trebleGain: number;
  accent: string;
  gridColor: string;
}) {
  const pathD = useMemo(() => {
    const pts = 44;
    const minLog = Math.log10(20);
    const maxLog = Math.log10(20000);
    const coords: string[] = [];

    for (let i = 0; i < pts; i++) {
      const t = i / (pts - 1);
      const freq = Math.pow(10, minLog + t * (maxLog - minLog));
      let db = 0;

      if (eqEnabled) {
        for (const b of bands) {
          if (!b.enabled || Math.abs(b.gainDb) < 0.05) continue;
          const octDist = Math.log2(freq / Math.max(20, b.freqHz));
          if (b.type === 'low_shelf') {
            db += b.gainDb / (1 + Math.exp(octDist * 2.4));
          } else if (b.type === 'high_shelf') {
            db += b.gainDb / (1 + Math.exp(-octDist * 2.4));
          } else {
            const width = Math.max(0.25, 1.4 / Math.max(0.3, b.q));
            db += b.gainDb * Math.exp(-(octDist * octDist) / (2 * width * width));
          }
        }
      }

      if (Math.abs(bassGain) > 0.05) {
        const octB = Math.log2(freq / 100);
        db += bassGain / (1 + Math.exp(octB * 2.2));
      }
      if (Math.abs(trebleGain) > 0.05) {
        const octT = Math.log2(freq / 8500);
        db += trebleGain / (1 + Math.exp(-octT * 2.2));
      }

      const clamped = clamp(db, -15, 15);
      const x = (t * CURVE_W).toFixed(1);
      const y = (CURVE_H / 2 - (clamped / 15) * (CURVE_H * 0.42)).toFixed(1);
      coords.push(`${i === 0 ? 'M' : 'L'} ${x} ${y}`);
    }

    return coords.join(' ');
  }, [bands, eqEnabled, bassGain, trebleGain]);

  return (
    <View style={styles.curveBox}>
      <Svg width="100%" height={CURVE_H} viewBox={`0 0 ${CURVE_W} ${CURVE_H}`}>
        <Line x1={0} y1={CURVE_H * 0.25} x2={CURVE_W} y2={CURVE_H * 0.25} stroke={gridColor} strokeWidth={1} strokeDasharray="3 4" />
        <Line x1={0} y1={CURVE_H * 0.5} x2={CURVE_W} y2={CURVE_H * 0.5} stroke={gridColor} strokeWidth={1.2} />
        <Line x1={0} y1={CURVE_H * 0.75} x2={CURVE_W} y2={CURVE_H * 0.75} stroke={gridColor} strokeWidth={1} strokeDasharray="3 4" />
        <Path
          d={pathD}
          fill="none"
          stroke={accent}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
});

export default function DspRackScreen(_props: DspRackScreenProps) {
  const router = useRouter();
  const { theme, currentTrack } = useLokdinApp();

  const [tab, setTab] = useState<RackTab>('eq');
  const [dsp, setDsp] = useState<FullDspState>(() => createDefaultDspState());
  const [bypass, setBypass] = useState(false);
  const [loudnessMatchedBypass, setLoudnessMatchedBypass] = useState(true);
  const [replayGainDb, setReplayGainDb] = useState(0);
  const [testToneOn, setTestToneOn] = useState(false);

  const [selectedParamIdx, setSelectedParamIdx] = useState(10);
  const [savedProfiles, setSavedProfiles] = useState<FullDspState[]>([]);
  const [profileName, setProfileName] = useState('');
  const [autoEqText, setAutoEqText] = useState('');
  const [autoEqName, setAutoEqName] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [audioInfo, setAudioInfo] = useState<AudioInfoSnapshot | null>(null);
  const [peak, setPeak] = useState<PeakTelemetry>({ peakL: 0, peakR: 0, overloaded: false });
  const [ambientUri, setAmbientUri] = useState<string | null>(currentTrack?.artworkUri ?? null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flash = useCallback((msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg((cur) => (cur === msg ? null : cur)), 2000);
  }, []);

  // Load saved DSP rack state & profiles on mount
  useEffect(() => {
    let active = true;
    audioEngine
      .readAppFile(DSP_STORAGE_FILE)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw) as {
          active?: FullDspState;
          profiles?: FullDspState[];
        };
        if (parsed.active) {
          setDsp(parsed.active);
          audioEngine.applyFullDspState(parsed.active).catch(() => {});
        }
        if (Array.isArray(parsed.profiles)) {
          setSavedProfiles(parsed.profiles);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const persistRack = useCallback((nextDsp: FullDspState, nextProfiles: FullDspState[]) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      audioEngine
        .writeAppFile(
          DSP_STORAGE_FILE,
          JSON.stringify({ active: nextDsp, profiles: nextProfiles })
        )
        .catch(() => {});
    }, 350);
  }, []);

  const updateDsp = useCallback(
    (updater: (prev: FullDspState) => FullDspState) => {
      setDsp((prev) => {
        const next = updater(prev);
        persistRack(next, savedProfiles);
        return next;
      });
    },
    [persistRack, savedProfiles]
  );

  // Resolve ambient artwork wash
  useEffect(() => {
    if (currentTrack?.artworkUri) {
      setAmbientUri(currentTrack.artworkUri);
      return;
    }
    const uri = currentTrack?.uri;
    if (!uri) {
      setAmbientUri(null);
      return;
    }
    if (dspArtCache.has(uri)) {
      setAmbientUri(dspArtCache.get(uri) ?? null);
      return;
    }
    let active = true;
    audioEngine
      .getEmbeddedArtworkBase64(uri)
      .then((b64) => {
        const dataUri = b64 ? `data:image/jpeg;base64,${b64}` : null;
        dspArtCache.set(uri, dataUri);
        if (active) setAmbientUri(dataUri);
      })
      .catch(() => {
        if (active) setAmbientUri(null);
      });
    return () => {
      active = false;
    };
  }, [currentTrack?.uri, currentTrack?.artworkUri]);

  // Lightweight telemetry poll (peaks + hardware route)
  useEffect(() => {
    let active = true;
    audioEngine.getAudioInfo().then((info) => {
      if (active) setAudioInfo(info);
    }).catch(() => {});

    const id = setInterval(async () => {
      try {
        const p = await audioEngine.getPeakAndOverload();
        if (active) setPeak(p);
      } catch {
        // ignore
      }
    }, 120);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  // Graphic EQ handlers
  const handleGraphicBand = useCallback(
    (bandIdx: number, gainDb: number) => {
      updateDsp((prev) => {
        const bands = prev.bands.map((b) =>
          b.index === bandIdx ? { ...b, gainDb } : b
        );
        const target = bands.find((b) => b.index === bandIdx);
        if (target) {
          audioEngine.updateBand({ ...target, enabled: prev.eqEnabled && target.enabled });
        }
        return { ...prev, bands };
      });
    },
    [updateDsp]
  );

  const handleToggleEq = useCallback(
    (enabled: boolean) => {
      hapticSnap();
      updateDsp((prev) => {
        const next = { ...prev, eqEnabled: enabled };
        next.bands.forEach((b) =>
          audioEngine.updateBand({ ...b, enabled: enabled && b.enabled })
        );
        return next;
      });
    },
    [updateDsp]
  );

  const applyQuickPreset = useCallback(
    (preset: (typeof QUICK_EQ_PRESETS)[number]) => {
      hapticMedium();
      updateDsp((prev) => {
        const bands = prev.bands.map((b) =>
          b.index < 10 ? { ...b, gainDb: preset.gains[b.index] ?? 0, enabled: true } : b
        );
        const next: FullDspState = {
          ...prev,
          name: preset.name,
          eqEnabled: true,
          preampDb: preset.preamp,
          bands,
        };
        audioEngine.applyFullDspState(next);
        return next;
      });
      flash(`Preset: ${preset.name}`);
    },
    [updateDsp, flash]
  );

  // Parametric band handlers
  const parametricBands = useMemo(() => dsp.bands.filter((b) => b.index >= 10), [dsp.bands]);
  const activeParamBand =
    parametricBands.find((b) => b.index === selectedParamIdx) ?? parametricBands[0];

  const patchParamBand = useCallback(
    (index: number, patch: Partial<EqBand>) => {
      updateDsp((prev) => {
        const bands = prev.bands.map((b) => (b.index === index ? { ...b, ...patch } : b));
        const target = bands.find((b) => b.index === index);
        if (target) {
          audioEngine.updateBand({ ...target, enabled: prev.eqEnabled && target.enabled });
        }
        return { ...prev, bands };
      });
    },
    [updateDsp]
  );

  const handleAddParamBand = useCallback(() => {
    hapticMedium();
    updateDsp((prev) => {
      const nextIdx = Math.max(10, ...prev.bands.map((b) => b.index + 1));
      if (nextIdx >= 64) return prev;
      const newBand: EqBand = {
        index: nextIdx,
        type: 'peaking',
        freqHz: 1000,
        gainDb: 0,
        q: 1.4,
        enabled: true,
        channel: 'lr',
      };
      setSelectedParamIdx(nextIdx);
      audioEngine.updateBand({ ...newBand, enabled: prev.eqEnabled });
      return { ...prev, bands: [...prev.bands, newBand] };
    });
    flash('Added parametric band');
  }, [updateDsp, flash]);

  const handleDeleteParamBand = useCallback(
    (index: number) => {
      if (parametricBands.length <= 1) return;
      hapticMedium();
      updateDsp((prev) => {
        const target = prev.bands.find((b) => b.index === index);
        if (target) audioEngine.updateBand({ ...target, enabled: false, gainDb: 0 });
        const nextBands = prev.bands.filter((b) => b.index !== index);
        const fallback = nextBands.find((b) => b.index >= 10);
        if (fallback) setSelectedParamIdx(fallback.index);
        return { ...prev, bands: nextBands };
      });
    },
    [parametricBands.length, updateDsp]
  );

  // Apply AutoEq Preset
  const applyAutoEq = useCallback(
    (preset: AutoEqPreset) => {
      hapticMedium();
      updateDsp((prev) => {
        const graphicZero = DEFAULT_GRAPHIC_FREQS.map((freqHz, index): EqBand => ({
          index,
          type: 'peaking',
          freqHz,
          gainDb: 0,
          q: 1.4,
          enabled: false,
          channel: 'lr',
        }));
        const mappedParam: EqBand[] = preset.bands.map((b, i) => ({
          ...b,
          index: 10 + i,
        }));
        const next: FullDspState = {
          ...prev,
          name: preset.name,
          eqEnabled: true,
          preampDb: preset.preampDb,
          bands: [...graphicZero, ...mappedParam],
        };
        if (mappedParam[0]) setSelectedParamIdx(mappedParam[0].index);
        audioEngine.applyFullDspState(next);
        return next;
      });
      flash(`Applied ${preset.name}`);
    },
    [updateDsp, flash]
  );

  const handleResetAll = useCallback(() => {
    hapticMedium();
    const fresh = createDefaultDspState();
    setDsp(fresh);
    setBypass(false);
    setReplayGainDb(0);
    setTestToneOn(false);
    audioEngine.applyFullDspState(fresh);
    audioEngine.setDspBypass(false, loudnessMatchedBypass);
    audioEngine.setReplayGainDb(0);
    audioEngine.setTestToneEnabled(false);
    persistRack(fresh, savedProfiles);
    flash('DSP rack reset to Flat');
  }, [loudnessMatchedBypass, persistRack, savedProfiles, flash]);

  const handleSaveCustomProfile = useCallback(() => {
    const label = profileName.trim() || `Profile ${savedProfiles.length + 1}`;
    hapticMedium();
    const snapshot: FullDspState = {
      ...dsp,
      id: `prof_${Date.now()}`,
      name: label,
      scope: 'custom',
      scopeKey: label.toLowerCase(),
    };
    const nextList = [snapshot, ...savedProfiles].slice(0, 20);
    setSavedProfiles(nextList);
    setProfileName('');
    persistRack(dsp, nextList);
    flash(`Saved "${label}"`);
  }, [dsp, profileName, savedProfiles, persistRack, flash]);

  const activePillBg = theme.isLight ? theme.text : '#FFFFFF';
  const activePillText = theme.isLight ? theme.bg : '#000000';
  const accentBtnText = theme.isLight ? '#FFFFFF' : '#090B0E';
  const gridCol = theme.isLight ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.10)';

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* Ambient Artwork Wash */}
      <View pointerEvents="none" style={styles.ambientWrap}>
        {ambientUri ? (
          <Image
            source={{ uri: ambientUri }}
            style={[StyleSheet.absoluteFill, { opacity: theme.isLight ? 0.18 : 0.28 }]}
            contentFit="cover"
            blurRadius={65}
            transition={500}
          />
        ) : (
          <LinearGradient
            colors={[`${theme.accent}2C`, 'transparent']}
            style={StyleSheet.absoluteFill}
          />
        )}
        <LinearGradient
          colors={['transparent', theme.bg]}
          locations={[0.15, 1]}
          style={StyleSheet.absoluteFill}
        />
      </View>

      {/* HEADER */}
      <View style={styles.topHeader}>
        <Pressable
          onPress={() => {
            hapticTap();
            router.push('/');
          }}
          style={[
            styles.circleBtn,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
          ]}
        >
          <ChevronLeft size={21} color={theme.text} strokeWidth={2.3} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={[styles.subEyebrow, { color: theme.textMuted }]}>
            {audioInfo
              ? `${audioInfo.deviceName} · ${audioInfo.outputSampleRateHz / 1000}kHz`
              : '64-Bit Studio Engine'}
          </Text>
          <Text style={[styles.pageTitle, { color: theme.text, fontFamily: theme.fontFamily }]}>
            Equalizer
          </Text>
        </View>

        <Pressable
          onPress={() => {
            hapticMedium();
            const next = !bypass;
            setBypass(next);
            audioEngine.setDspBypass(next, loudnessMatchedBypass);
            flash(next ? 'DSP Bypassed (Flat A/B)' : '64-Bit DSP Active');
          }}
          style={[
            styles.bypassBtn,
            {
              backgroundColor: bypass ? 'rgba(239,68,68,0.18)' : `${theme.accent}22`,
              borderColor: bypass ? theme.danger : theme.accent,
            },
          ]}
        >
          <Power size={13} color={bypass ? theme.danger : theme.accent} strokeWidth={2.4} />
          <Text
            style={{
              color: bypass ? theme.danger : theme.accent,
              fontSize: 11,
              fontWeight: '800',
            }}
          >
            {bypass ? 'BYPASS' : 'ACTIVE'}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            hapticTap();
            router.push('/lyrics');
          }}
          style={[
            styles.circleBtn,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
          ]}
        >
          <Settings size={18} color={theme.text} strokeWidth={2.1} />
        </Pressable>
      </View>

      {/* LIVE CURVE + PEAK METER CARD */}
      <View style={styles.telemetryWrap}>
        <LiquidGlassSurface radius={22} contentStyle={styles.telemetryCard}>
          <EqCurveDisplay
            bands={dsp.bands}
            eqEnabled={dsp.eqEnabled && !bypass}
            bassGain={dsp.bassTone.enabled && !bypass ? dsp.bassTone.gainDb : 0}
            trebleGain={dsp.trebleTone.enabled && !bypass ? dsp.trebleTone.gainDb : 0}
            accent={bypass ? theme.textMuted : theme.accent}
            gridColor={gridCol}
          />

          <View style={styles.meterRow}>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={styles.meterLine}>
                <Text style={[styles.meterCh, { color: theme.textMuted }]}>L</Text>
                <View style={[styles.meterTrack, { backgroundColor: theme.knobTrack }]}>
                  <View
                    style={[
                      styles.meterFill,
                      {
                        width: `${Math.round(clamp(peak.peakL, 0, 1) * 100)}%`,
                        backgroundColor: peak.overloaded ? theme.danger : theme.accent,
                      },
                    ]}
                  />
                </View>
              </View>
              <View style={styles.meterLine}>
                <Text style={[styles.meterCh, { color: theme.textMuted }]}>R</Text>
                <View style={[styles.meterTrack, { backgroundColor: theme.knobTrack }]}>
                  <View
                    style={[
                      styles.meterFill,
                      {
                        width: `${Math.round(clamp(peak.peakR, 0, 1) * 100)}%`,
                        backgroundColor: peak.overloaded ? theme.danger : theme.accent,
                      },
                    ]}
                  />
                </View>
              </View>
            </View>

            <View
              style={[
                styles.clipBadge,
                {
                  backgroundColor: peak.overloaded
                    ? 'rgba(239,68,68,0.22)'
                    : theme.surfaceAlt,
                  borderColor: peak.overloaded ? theme.danger : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: peak.overloaded ? theme.danger : theme.textMuted,
                  fontSize: 9.5,
                  fontWeight: '900',
                  fontFamily: 'monospace',
                }}
              >
                {peak.overloaded ? 'LIMIT' : 'CLEAN'}
              </Text>
            </View>
          </View>
        </LiquidGlassSurface>
      </View>

      {/* 5 SEGMENTED RACK TABS */}
      <View style={styles.tabWrap}>
        <LiquidGlassSurface radius={20} contentStyle={styles.tabRow}>
          {(
            [
              { id: 'eq', label: 'EQ', Icon: SlidersHorizontal },
              { id: 'parametric', label: 'Param', Icon: Sliders },
              { id: 'tone', label: 'Tone', Icon: Flame },
              { id: 'spatial', label: 'Spatial', Icon: Waves },
              { id: 'autoeq', label: 'AutoEq', Icon: Headphones },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <Pressable
                key={id}
                onPress={() => {
                  hapticSnap();
                  setTab(id);
                }}
                style={[styles.tabBtn, active && { backgroundColor: theme.pillActiveBg }]}
              >
                <Icon
                  size={13}
                  color={active ? theme.pillActiveText : theme.textMuted}
                  strokeWidth={2.2}
                />
                <Text
                  style={{
                    color: active ? theme.pillActiveText : theme.textMuted,
                    fontSize: 10.5,
                    fontWeight: active ? '800' : '600',
                  }}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </LiquidGlassSurface>
      </View>

      {statusMsg && (
        <View style={[styles.banner, { backgroundColor: theme.surfaceAlt, borderColor: theme.accent }]}>
          <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '800' }}>{statusMsg}</Text>
        </View>
      )}

      {/* ================================================================== */}
      {/* TAB 1: 10-BAND GRAPHIC EQ + GAIN STAGE                             */}
      {/* ================================================================== */}
      {tab === 'eq' && (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Quick Presets Strip */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presetScroll}>
            {QUICK_EQ_PRESETS.map((p) => {
              const active = dsp.name === p.name;
              return (
                <Pressable
                  key={p.name}
                  onPress={() => applyQuickPreset(p)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: active ? activePillBg : theme.surfaceAlt,
                      borderColor: active ? activePillBg : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? activePillText : theme.text,
                      fontSize: 12,
                      fontWeight: '700',
                    }}
                  >
                    {p.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* 10-Band Vertical Faders */}
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>10-Band Graphic EQ</Text>
              <View style={styles.rowGap}>
                <Pressable
                  onPress={handleResetAll}
                  style={[styles.iconPill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                >
                  <RotateCcw size={13} color={theme.textMuted} />
                </Pressable>
                <Switch
                  value={dsp.eqEnabled}
                  onValueChange={handleToggleEq}
                  trackColor={{ true: theme.accent, false: theme.knobTrack }}
                />
              </View>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.vBandScroll}>
              {DEFAULT_GRAPHIC_FREQS.map((freq, idx) => {
                const band = dsp.bands.find((b) => b.index === idx);
                return (
                  <VerticalEqBand
                    key={freq}
                    label={GRAPHIC_LABELS[idx]}
                    gainDb={band?.gainDb ?? 0}
                    accent={theme.accent}
                    trackColor={theme.knobTrack}
                    textColor={theme.text}
                    mutedColor={theme.textMuted}
                    disabled={!dsp.eqEnabled}
                    onChange={(db) => handleGraphicBand(idx, db)}
                  />
                );
              })}
            </ScrollView>
          </LiquidGlassSurface>

          {/* Preamp, Headroom, ReplayGain & Limiter */}
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Gain Stage & Limiter</Text>

            <HardwareKnobRack isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} accent={theme.accent} textColor={theme.text} mutedColor={theme.textMuted}>
<TactileRotaryKnob
              label="Preamp"
              valueLabel={`${dsp.preampDb > 0 ? '+' : ''}${dsp.preampDb.toFixed(1)} dB`}
              value={dsp.preampDb}
              min={-15}
              max={15}
              step={0.5}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(v) => {
                audioEngine.setPreampDb(v);
                updateDsp((p) => ({ ...p, preampDb: v }));
              }}
             bipolar isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="Digital Headroom"
              valueLabel={`${dsp.headroomDb.toFixed(1)} dB`}
              value={dsp.headroomDb}
              min={-12}
              max={0}
              step={0.5}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(v) => {
                audioEngine.setHeadroomDb(v);
                updateDsp((p) => ({ ...p, headroomDb: v }));
              }}
             bipolar isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="ReplayGain Offset"
              valueLabel={`${replayGainDb > 0 ? '+' : ''}${replayGainDb.toFixed(1)} dB`}
              value={replayGainDb}
              min={-12}
              max={12}
              step={0.5}
              accent={theme.accentSecondary}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(v) => {
                setReplayGainDb(v);
                audioEngine.setReplayGainDb(v);
              }}
             bipolar isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
</HardwareKnobRack>

            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>Soft-Knee Limiter</Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  Prevents digital clipping when boosting bass or preamp
                </Text>
              </View>
              <Switch
                value={dsp.limiterEnabled}
                onValueChange={(v) => {
                  hapticSnap();
                  audioEngine.setLimiterEnabled(v);
                  updateDsp((p) => ({ ...p, limiterEnabled: v }));
                }}
                trackColor={{ true: theme.accent, false: theme.knobTrack }}
              />
            </View>
          </LiquidGlassSurface>
        </ScrollView>
      )}

      {/* ================================================================== */}
      {/* TAB 2: PARAMETRIC EQ (64-BAND / M-S / 6 FILTER TYPES)              */}
      {/* ================================================================== */}
      {tab === 'parametric' && (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                Parametric Bands ({parametricBands.length})
              </Text>
              <Pressable
                onPress={handleAddParamBand}
                style={[styles.actionBtn, { backgroundColor: activePillBg }]}
              >
                <Plus size={14} color={activePillText} strokeWidth={2.6} />
                <Text style={{ color: activePillText, fontSize: 11.5, fontWeight: '800' }}>
                  Add Band
                </Text>
              </Pressable>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowGap}>
              {parametricBands.map((b, i) => {
                const active = activeParamBand?.index === b.index;
                return (
                  <Pressable
                    key={b.index}
                    onPress={() => {
                      hapticSnap();
                      setSelectedParamIdx(b.index);
                    }}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: active ? activePillBg : theme.surfaceAlt,
                        borderColor: active ? activePillBg : b.enabled ? theme.accent : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? activePillText : theme.text,
                        fontSize: 11.5,
                        fontWeight: '800',
                      }}
                    >
                      B{i + 1} · {formatFreq(b.freqHz)}Hz
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {activeParamBand && (
              <>
                <View style={styles.switchRow}>
                  <Text style={[styles.rowTitle, { color: theme.text }]}>Band Enabled</Text>
                  <View style={styles.rowGap}>
                    {parametricBands.length > 1 && (
                      <Pressable
                        onPress={() => handleDeleteParamBand(activeParamBand.index)}
                        style={[styles.iconPill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                      >
                        <Trash2 size={14} color={theme.danger} />
                      </Pressable>
                    )}
                    <Switch
                      value={activeParamBand.enabled}
                      onValueChange={(v) => {
                        hapticSnap();
                        patchParamBand(activeParamBand.index, { enabled: v });
                      }}
                      trackColor={{ true: theme.accent, false: theme.knobTrack }}
                    />
                  </View>
                </View>

                <Text style={[styles.miniLabel, { color: theme.textMuted }]}>FILTER TYPE</Text>
                <View style={styles.pillWrap}>
                  {FILTER_TYPES.map((ft) => {
                    const active = activeParamBand.type === ft.id;
                    return (
                      <Pressable
                        key={ft.id}
                        onPress={() => {
                          hapticSnap();
                          patchParamBand(activeParamBand.index, { type: ft.id });
                        }}
                        style={[
                          styles.pill,
                          {
                            backgroundColor: active ? activePillBg : theme.surfaceAlt,
                            borderColor: active ? activePillBg : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: active ? activePillText : theme.text,
                            fontSize: 11,
                            fontWeight: '700',
                          }}
                        >
                          {ft.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.miniLabel, { color: theme.textMuted }]}>CHANNEL ROUTING</Text>
                <View style={styles.pillWrap}>
                  {CHANNEL_MODES.map((cm) => {
                    const active = activeParamBand.channel === cm.id;
                    return (
                      <Pressable
                        key={cm.id}
                        onPress={() => {
                          hapticSnap();
                          patchParamBand(activeParamBand.index, { channel: cm.id });
                        }}
                        style={[
                          styles.pill,
                          {
                            backgroundColor: active ? theme.accent : theme.surfaceAlt,
                            borderColor: active ? theme.accent : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: active ? accentBtnText : theme.text,
                            fontSize: 11,
                            fontWeight: '800',
                          }}
                        >
                          {cm.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <HardwareKnobRack isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} accent={theme.accent} textColor={theme.text} mutedColor={theme.textMuted}>
<TactileRotaryKnob
                  label="Frequency"
                  valueLabel={`${Math.round(activeParamBand.freqHz)} Hz`}
                  value={Math.log10(clamp(activeParamBand.freqHz, 20, 20000))}
                  min={Math.log10(20)}
                  max={Math.log10(20000)}
                  step={0.01}
                  accent={theme.accent}
                  textColor={theme.text}
                  mutedColor={theme.textMuted}
                  onChange={(logF) =>
                    patchParamBand(activeParamBand.index, {
                      freqHz: Math.round(Math.pow(10, logF)),
                    })
                  }
                 isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
                  label="Gain"
                  valueLabel={`${activeParamBand.gainDb > 0 ? '+' : ''}${activeParamBand.gainDb.toFixed(1)} dB`}
                  value={activeParamBand.gainDb}
                  min={-15}
                  max={15}
                  step={0.5}
                  accent={theme.accent}
                  textColor={theme.text}
                  mutedColor={theme.textMuted}
                  onChange={(g) => patchParamBand(activeParamBand.index, { gainDb: g })}
                 bipolar isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
                  label="Q Factor (Bandwidth)"
                  valueLabel={activeParamBand.q.toFixed(2)}
                  value={activeParamBand.q}
                  min={0.3}
                  max={10}
                  step={0.05}
                  accent={theme.accent}
                  textColor={theme.text}
                  mutedColor={theme.textMuted}
                  onChange={(q) => patchParamBand(activeParamBand.index, { q })}
                 isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
</HardwareKnobRack>
              </>
            )}
          </LiquidGlassSurface>
        </ScrollView>
      )}

      {/* ================================================================== */}
      {/* TAB 3: TONE, SUB-BASS, ANALOG COLOR & MULTIBAND COMPRESSOR         */}
      {/* ================================================================== */}
      {tab === 'tone' && (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Bass & Treble Shelves + Fletcher-Munson Loudness */}
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Tone & Loudness</Text>

            <HardwareKnobRack isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} accent={theme.accent} textColor={theme.text} mutedColor={theme.textMuted}>
<TactileRotaryKnob
              label={`Bass Shelf (${Math.round(dsp.bassTone.freqHz)} Hz)`}
              valueLabel={`${dsp.bassTone.gainDb > 0 ? '+' : ''}${dsp.bassTone.gainDb.toFixed(1)} dB`}
              value={dsp.bassTone.gainDb}
              min={-12}
              max={12}
              step={0.5}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(g) => {
                const next = { ...dsp.bassTone, gainDb: g, enabled: true };
                audioEngine.setToneBass(next);
                updateDsp((p) => ({ ...p, bassTone: next }));
              }}
             bipolar isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label={`Treble Shelf (${formatFreq(dsp.trebleTone.freqHz)}Hz)`}
              valueLabel={`${dsp.trebleTone.gainDb > 0 ? '+' : ''}${dsp.trebleTone.gainDb.toFixed(1)} dB`}
              value={dsp.trebleTone.gainDb}
              min={-12}
              max={12}
              step={0.5}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(g) => {
                const next = { ...dsp.trebleTone, gainDb: g, enabled: true };
                audioEngine.setToneTreble(next);
                updateDsp((p) => ({ ...p, trebleTone: next }));
              }}
             bipolar isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="Fletcher-Munson Loudness"
              valueLabel={`${Math.round(dsp.loudness * 100)}%`}
              value={dsp.loudness}
              min={0}
              max={1}
              step={0.02}
              accent={theme.accentSecondary}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(v) => {
                audioEngine.setLoudness(v);
                updateDsp((p) => ({ ...p, loudness: v }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
</HardwareKnobRack>
          </LiquidGlassSurface>

          {/* Sub-Bass Harmonic Synthesizer */}
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.titleWithIcon}>
              <Waves size={16} color={theme.accent} />
              <Text style={[styles.cardTitle, { color: theme.text }]}>Sub-Bass Synthesizer</Text>
            </View>

            <HardwareKnobRack isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} accent={theme.accent} textColor={theme.text} mutedColor={theme.textMuted}>
<TactileRotaryKnob
              label="Harmonic Drive"
              valueLabel={`${Math.round(dsp.subBass.drive * 100)}%`}
              value={dsp.subBass.drive}
              min={0}
              max={1}
              step={0.02}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(drive) => {
                const next = { ...dsp.subBass, drive };
                audioEngine.setSubBassSynth(next);
                updateDsp((p) => ({ ...p, subBass: next }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="Sub Mix"
              valueLabel={`${Math.round(dsp.subBass.subMix * 100)}%`}
              value={dsp.subBass.subMix}
              min={0}
              max={1}
              step={0.02}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(subMix) => {
                const next = { ...dsp.subBass, subMix };
                audioEngine.setSubBassSynth(next);
                updateDsp((p) => ({ ...p, subBass: next }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="Cutoff Frequency"
              valueLabel={`${Math.round(dsp.subBass.cutoffHz)} Hz`}
              value={dsp.subBass.cutoffHz}
              min={35}
              max={140}
              step={1}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(cutoffHz) => {
                const next = { ...dsp.subBass, cutoffHz };
                audioEngine.setSubBassSynth(next);
                updateDsp((p) => ({ ...p, subBass: next }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
</HardwareKnobRack>
          </LiquidGlassSurface>

          {/* Analog Colorizer */}
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.titleWithIcon}>
              <Flame size={16} color={theme.accentSecondary} />
              <Text style={[styles.cardTitle, { color: theme.text }]}>Analog Colorizer</Text>
            </View>

            <HardwareKnobRack isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} accent={theme.accent} textColor={theme.text} mutedColor={theme.textMuted}>
<TactileRotaryKnob
              label="Tube Warmth"
              valueLabel={`${Math.round(dsp.analogColor.tubeDrive * 100)}%`}
              value={dsp.analogColor.tubeDrive}
              min={0}
              max={1}
              step={0.02}
              accent={theme.accentSecondary}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(tubeDrive) => {
                const next = { ...dsp.analogColor, tubeDrive };
                audioEngine.setAnalogColor(next);
                updateDsp((p) => ({ ...p, analogColor: next }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="Tape Saturation"
              valueLabel={`${Math.round(dsp.analogColor.tapeDrive * 100)}%`}
              value={dsp.analogColor.tapeDrive}
              min={0}
              max={1}
              step={0.02}
              accent={theme.accentSecondary}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(tapeDrive) => {
                const next = { ...dsp.analogColor, tapeDrive };
                audioEngine.setAnalogColor(next);
                updateDsp((p) => ({ ...p, analogColor: next }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="Air Exciter"
              valueLabel={`${Math.round(dsp.analogColor.exciterMix * 100)}%`}
              value={dsp.analogColor.exciterMix}
              min={0}
              max={1}
              step={0.02}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(exciterMix) => {
                const next = { ...dsp.analogColor, exciterMix };
                audioEngine.setAnalogColor(next);
                updateDsp((p) => ({ ...p, analogColor: next }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
</HardwareKnobRack>
          </LiquidGlassSurface>

          {/* 3-Band Multiband Compressor */}
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.titleWithIcon}>
              <Activity size={16} color={theme.accent} />
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                3-Band Multiband Compressor
              </Text>
            </View>

            <HardwareKnobRack isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} accent={theme.accent} textColor={theme.text} mutedColor={theme.textMuted}>
<TactileRotaryKnob
              label="Parallel Mix"
              valueLabel={`${Math.round(dsp.multibandComp.mix * 100)}%`}
              value={dsp.multibandComp.mix}
              min={0}
              max={1}
              step={0.02}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(mix) => {
                const next = { ...dsp.multibandComp, mix };
                audioEngine.setMultibandComp(next);
                updateDsp((p) => ({ ...p, multibandComp: next }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="Ratio"
              valueLabel={`${dsp.multibandComp.ratio.toFixed(1)}:1`}
              value={dsp.multibandComp.ratio}
              min={1}
              max={12}
              step={0.2}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(ratio) => {
                const next = { ...dsp.multibandComp, ratio };
                audioEngine.setMultibandComp(next);
                updateDsp((p) => ({ ...p, multibandComp: next }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="Makeup Gain"
              valueLabel={`${dsp.multibandComp.makeupDb > 0 ? '+' : ''}${dsp.multibandComp.makeupDb.toFixed(1)} dB`}
              value={dsp.multibandComp.makeupDb}
              min={-6}
              max={12}
              step={0.5}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(makeupDb) => {
                const next = { ...dsp.multibandComp, makeupDb };
                audioEngine.setMultibandComp(next);
                updateDsp((p) => ({ ...p, multibandComp: next }));
              }}
             bipolar isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="Low Threshold"
              valueLabel={`${Math.round(dsp.multibandComp.lowThreshDb)} dB`}
              value={dsp.multibandComp.lowThreshDb}
              min={-40}
              max={0}
              step={1}
              accent={theme.accentSecondary}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(lowThreshDb) => {
                const next = { ...dsp.multibandComp, lowThreshDb };
                audioEngine.setMultibandComp(next);
                updateDsp((p) => ({ ...p, multibandComp: next }));
              }}
             bipolar isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="Mid Threshold"
              valueLabel={`${Math.round(dsp.multibandComp.midThreshDb)} dB`}
              value={dsp.multibandComp.midThreshDb}
              min={-40}
              max={0}
              step={1}
              accent={theme.accentSecondary}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(midThreshDb) => {
                const next = { ...dsp.multibandComp, midThreshDb };
                audioEngine.setMultibandComp(next);
                updateDsp((p) => ({ ...p, multibandComp: next }));
              }}
             bipolar isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="High Threshold"
              valueLabel={`${Math.round(dsp.multibandComp.highThreshDb)} dB`}
              value={dsp.multibandComp.highThreshDb}
              min={-40}
              max={0}
              step={1}
              accent={theme.accentSecondary}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(highThreshDb) => {
                const next = { ...dsp.multibandComp, highThreshDb };
                audioEngine.setMultibandComp(next);
                updateDsp((p) => ({ ...p, multibandComp: next }));
              }}
             bipolar isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
</HardwareKnobRack>
          </LiquidGlassSurface>
        </ScrollView>
      )}

      {/* ================================================================== */}
      {/* TAB 4: SPATIAL, STEREOX, CROSSFEED, HAAS & REVERB                  */}
      {/* ================================================================== */}
      {tab === 'spatial' && (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Stereo Field & Spatial FX</Text>

            <HardwareKnobRack isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} accent={theme.accent} textColor={theme.text} mutedColor={theme.textMuted}>
<TactileRotaryKnob
              label="StereoX Width"
              valueLabel={`${Math.round(dsp.stereoX * 100)}%`}
              value={dsp.stereoX}
              min={0}
              max={2.5}
              step={0.05}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(stereoX) => {
                audioEngine.setStereoX(stereoX);
                updateDsp((p) => ({ ...p, stereoX }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="L / R Balance"
              valueLabel={
                Math.abs(dsp.balance) < 0.03
                  ? 'Center'
                  : dsp.balance < 0
                  ? `L ${Math.round(Math.abs(dsp.balance) * 100)}%`
                  : `R ${Math.round(dsp.balance * 100)}%`
              }
              value={dsp.balance}
              min={-1}
              max={1}
              step={0.02}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(balance) => {
                audioEngine.setBalance(balance);
                updateDsp((p) => ({ ...p, balance }));
              }}
             bipolar isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="BS2B Headphone Crossfeed"
              valueLabel={`${Math.round(dsp.spatialFx.crossfeedAmount * 100)}%`}
              value={dsp.spatialFx.crossfeedAmount}
              min={0}
              max={1}
              step={0.02}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(crossfeedAmount) => {
                const next = { ...dsp.spatialFx, crossfeedAmount };
                audioEngine.setSpatialFx(next);
                updateDsp((p) => ({ ...p, spatialFx: next }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="Haas Delay"
              valueLabel={`${dsp.spatialFx.haasMs > 0 ? '+' : ''}${dsp.spatialFx.haasMs.toFixed(1)} ms`}
              value={dsp.spatialFx.haasMs}
              min={-30}
              max={30}
              step={0.5}
              accent={theme.accentSecondary}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(haasMs) => {
                const next = { ...dsp.spatialFx, haasMs };
                audioEngine.setSpatialFx(next);
                updateDsp((p) => ({ ...p, spatialFx: next }));
              }}
             bipolar isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
</HardwareKnobRack>

            <View style={styles.switchRow}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>Mono Downmix</Text>
              <Switch
                value={dsp.mono}
                onValueChange={(mono) => {
                  hapticSnap();
                  audioEngine.setMono(mono);
                  updateDsp((p) => ({ ...p, mono }));
                }}
                trackColor={{ true: theme.accent, false: theme.knobTrack }}
              />
            </View>

            <View style={styles.rowBetween}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>Phase Invert</Text>
              <View style={styles.rowGap}>
                <Pressable
                  onPress={() => {
                    hapticSnap();
                    const next = { ...dsp.spatialFx, invertL: !dsp.spatialFx.invertL };
                    audioEngine.setSpatialFx(next);
                    updateDsp((p) => ({ ...p, spatialFx: next }));
                  }}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: dsp.spatialFx.invertL ? activePillBg : theme.surfaceAlt,
                      borderColor: dsp.spatialFx.invertL ? activePillBg : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: dsp.spatialFx.invertL ? activePillText : theme.text,
                      fontSize: 11,
                      fontWeight: '800',
                    }}
                  >
                    Ø Left
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    hapticSnap();
                    const next = { ...dsp.spatialFx, invertR: !dsp.spatialFx.invertR };
                    audioEngine.setSpatialFx(next);
                    updateDsp((p) => ({ ...p, spatialFx: next }));
                  }}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: dsp.spatialFx.invertR ? activePillBg : theme.surfaceAlt,
                      borderColor: dsp.spatialFx.invertR ? activePillBg : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: dsp.spatialFx.invertR ? activePillText : theme.text,
                      fontSize: 11,
                      fontWeight: '800',
                    }}
                  >
                    Ø Right
                  </Text>
                </Pressable>
              </View>
            </View>
          </LiquidGlassSurface>

          {/* Studio Reverb */}
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Studio Reverb</Text>
              <Switch
                value={dsp.reverb.enabled}
                onValueChange={(enabled) => {
                  hapticSnap();
                  const next = { ...dsp.reverb, enabled };
                  audioEngine.setReverb(next);
                  updateDsp((p) => ({ ...p, reverb: next }));
                }}
                trackColor={{ true: theme.accent, false: theme.knobTrack }}
              />
            </View>

            <View style={styles.pillWrap}>
              {REVERB_PRESETS.map((rp) => (
                <Pressable
                  key={rp.name}
                  onPress={() => {
                    hapticSnap();
                    const next = { ...rp, enabled: true };
                    audioEngine.setReverb(next);
                    updateDsp((p) => ({ ...p, reverb: next }));
                    flash(`Reverb: ${rp.name}`);
                  }}
                  style={[
                    styles.pill,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  <Text style={{ color: theme.text, fontSize: 11.5, fontWeight: '700' }}>
                    {rp.name}
                  </Text>
                </Pressable>
              ))}
            </View>

            <HardwareKnobRack isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} accent={theme.accent} textColor={theme.text} mutedColor={theme.textMuted}>
<TactileRotaryKnob
              label="Room Size"
              valueLabel={`${Math.round(dsp.reverb.roomSize * 100)}%`}
              value={dsp.reverb.roomSize}
              min={0}
              max={1}
              step={0.02}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(roomSize) => {
                const next = { ...dsp.reverb, roomSize };
                audioEngine.setReverb(next);
                updateDsp((p) => ({ ...p, reverb: next }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="Wet Mix"
              valueLabel={`${Math.round(dsp.reverb.wetMix * 100)}%`}
              value={dsp.reverb.wetMix}
              min={0}
              max={1}
              step={0.02}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(wetMix) => {
                const next = { ...dsp.reverb, wetMix };
                audioEngine.setReverb(next);
                updateDsp((p) => ({ ...p, reverb: next }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="Damping"
              valueLabel={`${Math.round(dsp.reverb.damping * 100)}%`}
              value={dsp.reverb.damping}
              min={0}
              max={1}
              step={0.02}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(damping) => {
                const next = { ...dsp.reverb, damping };
                audioEngine.setReverb(next);
                updateDsp((p) => ({ ...p, reverb: next }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
<TactileRotaryKnob
              label="Stereo Width"
              valueLabel={`${Math.round(dsp.reverb.width * 100)}%`}
              value={dsp.reverb.width}
              min={0}
              max={1}
              step={0.02}
              accent={theme.accent}
              textColor={theme.text}
              mutedColor={theme.textMuted}
              onChange={(width) => {
                const next = { ...dsp.reverb, width };
                audioEngine.setReverb(next);
                updateDsp((p) => ({ ...p, reverb: next }));
              }}
             isLight={theme.text !== "#FFFFFF" && theme.text !== "#F8FAFC"} />
</HardwareKnobRack>
          </LiquidGlassSurface>
        </ScrollView>
      )}

      {/* ================================================================== */}
      {/* TAB 5: AUTOEQ, CUSTOM PROFILES & OUTPUT HYGIENE                    */}
      {/* ================================================================== */}
      {tab === 'autoeq' && (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Built-In AutoEq Headphone Targets */}
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.titleWithIcon}>
              <Headphones size={16} color={theme.accent} />
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                AutoEq Headphone Targets
              </Text>
            </View>
            <View style={styles.pillWrap}>
              {BUILTIN_AUTOEQ_PRESETS.map((p) => {
                const active = dsp.name === p.name;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => applyAutoEq(p)}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: active ? activePillBg : theme.surfaceAlt,
                        borderColor: active ? activePillBg : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? activePillText : theme.text,
                        fontSize: 11.5,
                        fontWeight: '700',
                      }}
                    >
                      {p.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </LiquidGlassSurface>

          {/* Import / Export AutoEq .txt */}
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Import / Export AutoEq (.txt)
            </Text>
            <TextInput
              value={autoEqName}
              onChangeText={setAutoEqName}
              placeholder="Headphone name (optional)..."
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                { backgroundColor: theme.surfaceAlt, borderColor: theme.border, color: theme.text },
              ]}
            />
            <TextInput
              value={autoEqText}
              onChangeText={setAutoEqText}
              multiline
              placeholder="Paste Squiglink / Oratory1990 ParametricEQ .txt here..."
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.border,
                  color: theme.text,
                  height: 82,
                  textAlignVertical: 'top',
                  fontFamily: 'monospace',
                  fontSize: 10.5,
                },
              ]}
            />
            <View style={styles.rowGap}>
              <Pressable
                onPress={() => {
                  if (!autoEqText.trim()) return;
                  const parsed = parseAutoEqTxt(autoEqText, autoEqName.trim() || 'Custom AutoEq');
                  if (parsed.bands.length === 0) {
                    flash('No valid Filter lines found.');
                    return;
                  }
                  applyAutoEq(parsed);
                }}
                style={[styles.actionBtn, { backgroundColor: theme.accent }]}
              >
                <Download size={13} color={accentBtnText} />
                <Text style={{ color: accentBtnText, fontSize: 11.5, fontWeight: '800' }}>
                  Apply .txt
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  hapticTap();
                  setAutoEqText(exportAutoEqTxt(dsp.name, dsp.preampDb, dsp.bands));
                  flash('Exported current EQ to box');
                }}
                style={[
                  styles.pill,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Text style={{ color: theme.text, fontSize: 11.5, fontWeight: '700' }}>
                  Export Current
                </Text>
              </Pressable>
            </View>
          </LiquidGlassSurface>

          {/* Save & Load Custom DSP Profiles */}
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.titleWithIcon}>
              <Sparkles size={15} color={theme.accent} />
              <Text style={[styles.cardTitle, { color: theme.text }]}>Saved Custom Profiles</Text>
            </View>
            <View style={styles.rowGap}>
              <TextInput
                value={profileName}
                onChangeText={setProfileName}
                placeholder="Profile name..."
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.input,
                  {
                    flex: 1,
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />
              <Pressable
                onPress={handleSaveCustomProfile}
                style={[styles.actionBtn, { backgroundColor: activePillBg }]}
              >
                <Save size={13} color={activePillText} />
                <Text style={{ color: activePillText, fontSize: 12, fontWeight: '800' }}>Save</Text>
              </Pressable>
            </View>

            {savedProfiles.map((prof) => (
              <View
                key={prof.id}
                style={[
                  styles.savedProfRow,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Pressable
                  onPress={() => {
                    hapticMedium();
                    setDsp(prof);
                    audioEngine.applyFullDspState(prof);
                    persistRack(prof, savedProfiles);
                    flash(`Loaded "${prof.name}"`);
                  }}
                  style={{ flex: 1 }}
                >
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700' }}>
                    {prof.name}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    Preamp {prof.preampDb.toFixed(1)} dB · {prof.bands.filter((b) => b.enabled).length} bands
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    hapticTap();
                    const next = savedProfiles.filter((p) => p.id !== prof.id);
                    setSavedProfiles(next);
                    persistRack(dsp, next);
                  }}
                  style={{ padding: 6 }}
                >
                  <Trash2 size={15} color={theme.danger} />
                </Pressable>
              </View>
            ))}
          </LiquidGlassSurface>

          {/* Output Hygiene & Calibration */}
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.titleWithIcon}>
              <Cpu size={15} color={theme.accent} />
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                Output Hygiene & Calibration
              </Text>
            </View>

            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  Loudness-Matched Bypass
                </Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  Matches dry/wet volume when toggling A/B Bypass
                </Text>
              </View>
              <Switch
                value={loudnessMatchedBypass}
                onValueChange={(v) => {
                  hapticSnap();
                  setLoudnessMatchedBypass(v);
                  audioEngine.setDspBypass(bypass, v);
                }}
                trackColor={{ true: theme.accent, false: theme.knobTrack }}
              />
            </View>

            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>DC Blocker</Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  Removes sub-sonic DC offset before amplification
                </Text>
              </View>
              <Switch
                value={dsp.dcBlocker}
                onValueChange={(dcBlocker) => {
                  hapticSnap();
                  audioEngine.setOutputHygiene(dcBlocker, dsp.dither);
                  updateDsp((p) => ({ ...p, dcBlocker }));
                }}
                trackColor={{ true: theme.accent, false: theme.knobTrack }}
              />
            </View>

            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>TPDF Dither</Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  Triangular dither when quantizing 64-bit audio to DAC
                </Text>
              </View>
              <Switch
                value={dsp.dither}
                onValueChange={(dither) => {
                  hapticSnap();
                  audioEngine.setOutputHygiene(dsp.dcBlocker, dither);
                  updateDsp((p) => ({ ...p, dither }));
                }}
                trackColor={{ true: theme.accent, false: theme.knobTrack }}
              />
            </View>

            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>1 kHz Test Tone</Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  Pure calibration sine wave for headphone/balance checks
                </Text>
              </View>
              <Switch
                value={testToneOn}
                onValueChange={(v) => {
                  hapticSnap();
                  setTestToneOn(v);
                  audioEngine.setTestToneEnabled(v);
                }}
                trackColor={{ true: theme.danger, false: theme.knobTrack }}
              />
            </View>
          </LiquidGlassSurface>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  ambientWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 260,
    overflow: 'hidden',
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    marginBottom: 12,
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subEyebrow: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.3 },
  pageTitle: { fontSize: 23, fontWeight: '900', letterSpacing: -0.4, marginTop: -2 },
  bypassBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  telemetryWrap: { paddingHorizontal: 16, marginBottom: 10 },
  telemetryCard: { padding: 12, gap: 10 },
  curveBox: { width: '100%', height: CURVE_H },
  meterRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  meterLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meterCh: { fontSize: 9.5, fontWeight: '900', width: 10, fontFamily: 'monospace' },
  meterTrack: { flex: 1, height: 5, borderRadius: 3, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: 3 },
  clipBadge: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  tabWrap: { paddingHorizontal: 16, marginBottom: 10 },
  tabRow: { flexDirection: 'row', padding: 4, gap: 3 },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: 16,
  },
  banner: {
    marginHorizontal: 16,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginBottom: 8,
  },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 165, gap: 12 },
  presetScroll: { gap: 8, paddingVertical: 2 },
  card: { padding: 15, gap: 13 },
  cardTitle: { fontSize: 14.5, fontWeight: '800' },
  rowTitle: { fontSize: 13.5, fontWeight: '700' },
  rowSub: { fontSize: 11.5, marginTop: 2 },
  miniLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  titleWithIcon: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  iconPill: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9, fontSize: 12.5 },
  savedProfRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },

  /* Horizontal Glass Slider */
  sliderWrap: { gap: 4 },
  sliderLabel: { fontSize: 12.5, fontWeight: '700' },
  sliderVal: { fontSize: 12, fontWeight: '800', fontFamily: 'monospace' },
  sliderHit: { height: 28, justifyContent: 'center', position: 'relative' },
  sliderTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  sliderFill: { height: '100%', borderRadius: 3 },
  sliderThumb: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    marginLeft: -7,
    borderWidth: 1.5,
  },

  /* Vertical EQ Faders */
  vBandScroll: { gap: 10, paddingVertical: 4, paddingHorizontal: 2 },
  vBandCol: { width: 34, alignItems: 'center', gap: 6 },
  vBandDb: { fontSize: 9.5, fontWeight: '800', fontFamily: 'monospace' },
  vBandHit: { width: 30, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  vBandTrack: { width: 6, height: '100%', borderRadius: 3, overflow: 'hidden', position: 'relative' },
  vBandZeroLine: {
    position: 'absolute',
    top: '50%',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  vBandFill: { position: 'absolute', left: 0, right: 0, borderRadius: 3 },
  vBandThumb: {
    position: 'absolute',
    width: 16,
    height: 14,
    borderRadius: 5,
  },
  vBandFreq: { fontSize: 10, fontWeight: '800' },
});