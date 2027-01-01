// src/components/OnboardingModal.tsx
import { LinearGradient } from 'expo-linear-gradient';

import {
  ArrowRight,
  Check,
  ChevronLeft,
  Disc3,
  FolderSearch,
  Gauge,
  Headphones,
  Moon,
  Palette,
  Sliders,
  Sparkles,
  Sun,
  Waves,
} from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { audioEngine } from '../audio/engine';
import type { MusicFolder } from '../audio/engineContract';
import { useLokdinApp } from '../context/LokdinAppContext';
import { useAppearance } from '../theme/appearanceStore';
import {
  getLokdinTheme,
  type GlassIntensityPreset,
  type ThemeId,
  THEMES,
} from '../theme/themes';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';
import { LiquidGlassSurface } from './LiquidGlassSurface';

export const ONBOARDING_FLAG_FILE = 'lokdin_onboarded_v1.txt';

interface OnboardingModalProps {
  visible: boolean;
  onComplete: () => void;
}

type VibeId = 'purist' | 'chill' | 'club' | 'commuter';

interface VibePreset {
  id: VibeId;
  title: string;
  tag: string;
  desc: string;
  Icon: typeof Headphones;
  hiResMatch: boolean;
  crossfadeSec: number;
  resumeBt: boolean;
  resumeWired: boolean;
  playOverApps: boolean;
  bassGlow: boolean;
}

const VIBE_PRESETS: VibePreset[] = [
  {
    id: 'purist',
    title: 'Audiophile Purist',
    tag: 'BIT-PERFECT',
    desc: 'Gapless playback, Hi-Res DAC rate matching, zero coloration.',
    Icon: Headphones,
    hiResMatch: true,
    crossfadeSec: 0,
    resumeBt: false,
    resumeWired: true,
    playOverApps: false,
    bassGlow: false,
  },
  {
    id: 'chill',
    title: 'Late-Night Chill',
    tag: 'SMOOTH BLEND',
    desc: '4s silky crossfade, balanced glass, relaxed flow between tracks.',
    Icon: Moon,
    hiResMatch: true,
    crossfadeSec: 4,
    resumeBt: true,
    resumeWired: true,
    playOverApps: false,
    bassGlow: true,
  },
  {
    id: 'club',
    title: 'Bass & Club',
    tag: 'REACTIVE GLOW',
    desc: '2s tight transitions with bass-reactive glass rim lighting.',
    Icon: Sparkles,
    hiResMatch: true,
    crossfadeSec: 2,
    resumeBt: true,
    resumeWired: true,
    playOverApps: false,
    bassGlow: true,
  },
  {
    id: 'commuter',
    title: 'Daily Commuter',
    tag: 'HANDS-FREE',
    desc: 'Auto-resumes on Bluetooth & wired, plays smoothly over other apps.',
    Icon: Gauge,
    hiResMatch: false,
    crossfadeSec: 2,
    resumeBt: true,
    resumeWired: true,
    playOverApps: true,
    bassGlow: true,
  },
];

const STEPS = [
  {
    key: 'welcome',
    eyebrow: 'STEP 01 • WELCOME',
    title: 'Drop the Needle.',
    sub: 'Studio-grade local audio, Liquid Glass craft, zero cloud lock-in.',
  },
  {
    key: 'vibe',
    eyebrow: 'STEP 02 • PERSONALIZE',
    title: 'How Do You Listen?',
    sub: 'Pick your starting vibe — we will pre-tune the audio engine for you.',
  },
  {
    key: 'look',
    eyebrow: 'STEP 03 • STUDIO GLASS',
    title: 'Craft Your Aesthetic',
    sub: 'Switch Dark/Light mode, themes & frost live — watch the preview react.',
  },
  {
    key: 'library',
    eyebrow: 'STEP 04 • CRATE DIGGING',
    title: 'Connect Your Music',
    sub: 'Scan local FLAC, WAV, Opus & MP3 folders straight from storage.',
  },
  {
    key: 'preflight',
    eyebrow: 'STEP 05 • PREFLIGHT',
    title: 'Fine-Tune & Launch',
    sub: 'Review your studio rig and tweak any engine switch before takeoff.',
  },
] as const;

const CROSSFADE_OPTS = [0, 2, 4, 6];

function getContrastOnHex(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? '#090B0E' : '#FFFFFF';
}

export const OnboardingModal = memo(function OnboardingModal({
  visible,
  onComplete,
}: OnboardingModalProps) {
  const { theme, themeId, setThemeId, setAllTracks, allTracks } = useLokdinApp();
  const { colorMode, setColorMode, glass, updateGlass } = useAppearance();

  const [step, setStep] = useState(0);
  const [selectedVibe, setSelectedVibe] = useState<VibeId>('purist');
  const [vinylBoostMsg, setVinylBoostMsg] = useState<string | null>(null);

  // Library scan state
  const [scanning, setScanning] = useState(false);
  const [folders, setFolders] = useState<MusicFolder[]>([]);
  const [selectedFolders, setSelectedFolders] = useState<string[]>([]);
  const [scanDoneCount, setScanDoneCount] = useState<number | null>(null);

  // Audio setup toggles
  const [hiResMatch, setHiResMatch] = useState(true);
  const [crossfadeSec, setCrossfadeSec] = useState(0);
  const [resumeBt, setResumeBt] = useState(true);
  const [resumeWired, setResumeWired] = useState(true);
  const [playOverApps, setPlayOverApps] = useState(false);

  // Continuous vinyl rotation + interactive tap bounce
  const spinDeg = useSharedValue(0);
  const discScale = useSharedValue(1);
  const auraPulse = useSharedValue(0.85);

  useEffect(() => {
    if (!visible) return;
    spinDeg.value = 0;
    spinDeg.value = withRepeat(
      withTiming(360, { duration: 9500, easing: Easing.linear }),
      -1,
      false
    );
    auraPulse.value = withRepeat(
      withSequence(
        withTiming(1.08, { duration: 2200, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.88, { duration: 2200, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
  }, [visible, spinDeg, auraPulse]);

  const vinylSpinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spinDeg.value}deg` }, { scale: discScale.value }],
  }));

  const auraStyle = useAnimatedStyle(() => ({
    transform: [{ scale: auraPulse.value }],
  }));

  const handleTapVinyl = useCallback(() => {
    hapticMedium();
    discScale.value = withSequence(
      withSpring(0.92, { damping: 10, stiffness: 320 }),
      withSpring(1.05, { damping: 10, stiffness: 260 }),
      withSpring(1, { damping: 14, stiffness: 220 })
    );
    const quips = [
      '64-bit C++ Oboe DSP warmed up',
      'Analog tonearm calibrated',
      'Zero cloud lock-in engaged',
      'Bit-perfect pipeline primed',
    ];
    const msg = quips[Math.floor(Math.random() * quips.length)];
    setVinylBoostMsg(msg);
    setTimeout(() => setVinylBoostMsg((cur) => (cur === msg ? null : cur)), 1800);
  }, [discScale]);

  const handleSelectVibe = useCallback(
    (vibe: VibePreset) => {
      hapticSnap();
      setSelectedVibe(vibe.id);
      setHiResMatch(vibe.hiResMatch);
      setCrossfadeSec(vibe.crossfadeSec);
      setResumeBt(vibe.resumeBt);
      setResumeWired(vibe.resumeWired);
      setPlayOverApps(vibe.playOverApps);
      updateGlass({ bassGlow: vibe.bassGlow });
    },
    [updateGlass]
  );

  const handleScanNow = useCallback(async () => {
    hapticMedium();
    setScanning(true);
    try {
      if (Platform.OS === 'android') {
        const perm =
          Number(Platform.Version) >= 33
            ? PermissionsAndroid.PERMISSIONS.READ_MEDIA_AUDIO
            : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;
        const granted = await PermissionsAndroid.request(perm);
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          setScanning(false);
          return;
        }
      }
      const [foundFolders, foundTracks] = await Promise.all([
        audioEngine.getMusicFolders(),
        audioEngine.scanLibrary(selectedFolders, 5000),
      ]);
      setFolders(foundFolders);
      setAllTracks(foundTracks);
      setScanDoneCount(foundTracks.length);
    } catch {
      setScanDoneCount(allTracks.length);
    } finally {
      setScanning(false);
    }
  }, [selectedFolders, setAllTracks, allTracks.length]);

  const handleFinish = useCallback(async () => {
    hapticMedium();
    try {
      await Promise.all([
        audioEngine.setHiResRateMatch(hiResMatch),
        audioEngine.setCrossfade?.(crossfadeSec * 1000, 'equal_power'),
        audioEngine.setResumeOnConnect(resumeWired, resumeBt, true),
        audioEngine.setAudioFocusEnabled(!playOverApps),
        audioEngine.writeAppFile(ONBOARDING_FLAG_FILE, '1'),
      ]);
    } catch {
      // ignore on web mock
    }
    setStep(0);
    onComplete();
  }, [hiResMatch, crossfadeSec, resumeWired, resumeBt, playOverApps, onComplete]);

  const currentMeta = STEPS[step];
  const isLast = step === STEPS.length - 1;
  const accentText = useMemo(() => getContrastOnHex(theme.accent), [theme.accent]);
  const activeVibeObj = useMemo(
    () => VIBE_PRESETS.find((v) => v.id === selectedVibe) ?? VIBE_PRESETS[0],
    [selectedVibe]
  );

  const activePillBg = theme.isLight ? theme.text : '#FFFFFF';
  const activePillText = theme.isLight ? theme.bg : '#090B0E';

  return (
    <Modal visible={visible} animationType="fade" presentationStyle="fullScreen">
      <View style={[styles.root, { backgroundColor: theme.bg }]}>
        {/* Ambient Liquid Glass Aura Blobs */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.auraBlobTop,
            { backgroundColor: theme.accent, opacity: theme.isLight ? 0.14 : 0.16 },
            auraStyle,
          ]}
        />
        <View
          pointerEvents="none"
          style={[
            styles.auraBlobBottom,
            { backgroundColor: theme.accentSecondary, opacity: theme.isLight ? 0.12 : 0.14 },
          ]}
        />

        {/* Top Bar: Back + Segmented Progress Rail + Skip */}
        <View style={styles.topRow}>
          {step > 0 ? (
            <Pressable
              onPress={() => {
                hapticTap();
                setStep((s) => Math.max(0, s - 1));
              }}
              style={[
                styles.circleBtn,
                { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
              ]}
            >
              <ChevronLeft size={19} color={theme.text} strokeWidth={2.4} />
            </Pressable>
          ) : (
            <View
              style={[
                styles.brandChip,
                { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
              ]}
            >
              <Disc3 size={14} color={theme.accent} strokeWidth={2.4} />
              <Text style={{ color: theme.text, fontSize: 11, fontWeight: '900', letterSpacing: 1 }}>
                LOKDIN
              </Text>
            </View>
          )}

          <View style={styles.dotsRow}>
            {STEPS.map((s, idx) => (
              <Pressable
                key={s.key}
                onPress={() => {
                  hapticTap();
                  setStep(idx);
                }}
                hitSlop={8}
              >
                <View
                  style={[
                    styles.dot,
                    {
                      width: idx === step ? 28 : 8,
                      backgroundColor: idx <= step ? theme.accent : theme.knobTrack,
                      opacity: idx === step ? 1 : idx < step ? 0.65 : 0.45,
                    },
                  ]}
                />
              </Pressable>
            ))}
          </View>

          <Pressable
            onPress={handleFinish}
            style={[
              styles.skipPill,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          >
            <Text style={{ color: theme.textMuted, fontSize: 11.5, fontWeight: '800' }}>Skip</Text>
          </Pressable>
        </View>

        {/* Step Heading */}
        <Animated.View key={`head-${step}`} entering={FadeInDown.duration(240)} style={styles.headerBlock}>
          <Text style={[styles.eyebrow, { color: theme.accent }]}>{currentMeta.eyebrow}</Text>
          <Text style={[styles.title, { color: theme.text, fontFamily: theme.fontFamily }]}>
            {currentMeta.title}
          </Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>{currentMeta.sub}</Text>
        </Animated.View>

        {/* Step Body */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.bodyContent}
          showsVerticalScrollIndicator={false}
        >
          {/* ============================================================== */}
          {/* STEP 0: INTERACTIVE VINYL & LIQUID GLASS WELCOME STAGE         */}
          {/* ============================================================== */}
          {step === 0 && (
            <Animated.View entering={FadeInDown.duration(280)} style={{ gap: 14 }}>
              <LiquidGlassSurface radius={28} contentStyle={styles.heroGlassCard}>
                <Pressable onPress={handleTapVinyl} style={styles.vinylStage}>
                  <Animated.View
                    style={[
                      styles.vinylOuter,
                      {
                        borderColor: theme.isLight
                          ? 'rgba(15,23,42,0.14)'
                          : 'rgba(255,255,255,0.16)',
                      },
                      vinylSpinStyle,
                    ]}
                  >
                    <LinearGradient
                      colors={['#1F222A', '#0A0B0F', '#181B22', '#090A0D']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.vinylDisc}
                    >
                      <View style={styles.vinylGroove1} />
                      <View style={styles.vinylGroove2} />
                      <LinearGradient
                        colors={[theme.accent, theme.accentSecondary]}
                        style={styles.vinylLabel}
                      >
                        <View style={styles.vinylSpindle} />
                      </LinearGradient>
                    </LinearGradient>
                  </Animated.View>
                </Pressable>

                <Text
                  style={{
                    color: vinylBoostMsg ? theme.accent : theme.textMuted,
                    fontSize: 11.5,
                    fontWeight: '800',
                    textAlign: 'center',
                    letterSpacing: 0.4,
                  }}
                >
                  {vinylBoostMsg ?? 'Tap the vinyl to spin-test the studio'}
                </Text>

                <View style={styles.specRow}>
                  {['64-Bit Oboe DSP', 'Offline First', 'Liquid Glass'].map((badge) => (
                    <View
                      key={badge}
                      style={[
                        styles.specPill,
                        { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                      ]}
                    >
                      <Text style={{ color: theme.text, fontSize: 10.5, fontWeight: '800' }}>
                        {badge}
                      </Text>
                    </View>
                  ))}
                </View>
              </LiquidGlassSurface>

              {[
                {
                  Icon: Sliders,
                  title: 'Tactile Hardware EQ & Rotary Knobs',
                  desc: '10-band studio faders, Parametric M/S, Sub-Bass Synth, Tube & Reverb.',
                },
                {
                  Icon: Headphones,
                  title: 'Zero-Friction Local Library',
                  desc: 'One-time smart caching, synced offline .lrc lyrics & Hi-Res DAC matching.',
                },
                {
                  Icon: Sparkles,
                  title: 'Built Around Your Taste',
                  desc: 'Customizable Home rows, listening receipts, skip heatmaps & A-B loops.',
                },
              ].map(({ Icon, title, desc }) => (
                <LiquidGlassSurface key={title} radius={20} contentStyle={styles.featureRow}>
                  <View style={[styles.featureIcon, { backgroundColor: `${theme.accent}20` }]}>
                    <Icon size={18} color={theme.accent} strokeWidth={2.2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.featureTitle, { color: theme.text }]}>{title}</Text>
                    <Text style={{ color: theme.textMuted, fontSize: 11.5, marginTop: 2 }}>
                      {desc}
                    </Text>
                  </View>
                </LiquidGlassSurface>
              ))}
            </Animated.View>
          )}

          {/* ============================================================== */}
          {/* STEP 1: PERSONALIZED LISTENING VIBE                            */}
          {/* ============================================================== */}
          {step === 1 && (
            <Animated.View entering={FadeInDown.duration(260)} style={styles.vibeGrid}>
              {VIBE_PRESETS.map((vibe) => {
                const active = selectedVibe === vibe.id;
                const Icon = vibe.Icon;
                return (
                  <Pressable key={vibe.id} onPress={() => handleSelectVibe(vibe)}>
                    <LiquidGlassSurface
                      radius={22}
                      style={active ? { borderColor: theme.accent, borderWidth: 1.8 } : undefined}
                      contentStyle={styles.vibeCard}
                    >
                      <View style={styles.rowBetween}>
                        <View
                          style={[
                            styles.vibeIconBadge,
                            {
                              backgroundColor: active ? theme.accent : `${theme.accent}1E`,
                            },
                          ]}
                        >
                          <Icon
                            size={18}
                            color={active ? accentText : theme.accent}
                            strokeWidth={2.2}
                          />
                        </View>
                        <View
                          style={[
                            styles.tagPill,
                            {
                              backgroundColor: active ? `${theme.accent}22` : theme.surfaceAlt,
                              borderColor: active ? theme.accent : theme.border,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              color: active ? theme.accent : theme.textMuted,
                              fontSize: 9.5,
                              fontWeight: '900',
                              letterSpacing: 0.7,
                            }}
                          >
                            {vibe.tag}
                          </Text>
                        </View>
                      </View>

                      <Text style={[styles.vibeTitle, { color: theme.text }]}>{vibe.title}</Text>
                      <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 17 }}>
                        {vibe.desc}
                      </Text>

                      <View style={styles.vibeSpecs}>
                        <Text style={{ color: theme.accent, fontSize: 10.5, fontWeight: '800' }}>
                          {vibe.crossfadeSec === 0 ? 'Gapless' : `${vibe.crossfadeSec}s Crossfade`} •{' '}
                          {vibe.hiResMatch ? 'Hi-Res Match' : 'Battery Friendly'}
                        </Text>
                      </View>
                    </LiquidGlassSurface>
                  </Pressable>
                );
              })}
            </Animated.View>
          )}

          {/* ============================================================== */}
          {/* STEP 2: LIVE THEME + DARK/LIGHT + LIQUID GLASS PLAYGROUND      */}
          {/* ============================================================== */}
          {step === 2 && (
            <Animated.View entering={FadeInDown.duration(260)} style={{ gap: 12 }}>
              {/* Live Mini-Player Preview Capsule */}
              <LiquidGlassSurface radius={22} contentStyle={styles.previewCapsule}>
                <LinearGradient
                  colors={[theme.accent, theme.accentSecondary]}
                  style={styles.previewArt}
                >
                  <Disc3 size={22} color={accentText} strokeWidth={2} />
                </LinearGradient>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      color: theme.text,
                      fontSize: 13.5,
                      fontWeight: '900',
                      fontFamily: theme.fontFamily,
                    }}
                    numberOfLines={1}
                  >
                    Midnight Session (FLAC)
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '600' }}>
                    {theme.name} • {colorMode === 'dark' ? 'Dark' : 'Light'} •{' '}
                    {glass.enabled ? `${glass.intensity} glass` : 'Solid'}
                  </Text>
                </View>
                <View style={[styles.previewPlayDot, { backgroundColor: theme.accent }]}>
                  <Sparkles size={13} color={accentText} />
                </View>
              </LiquidGlassSurface>

              {/* Color Mode + Glass Frost Controls */}
              <LiquidGlassSurface radius={22} contentStyle={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={styles.titleWithIcon}>
                    {colorMode === 'dark' ? (
                      <Moon size={15} color={theme.accent} />
                    ) : (
                      <Sun size={15} color={theme.accent} />
                    )}
                    <Text style={[styles.featureTitle, { color: theme.text }]}>Color Mode</Text>
                  </View>

                  <View
                    style={[
                      styles.modeSwitchTrack,
                      { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                    ]}
                  >
                    {(
                      [
                        { id: 'dark', label: 'Dark', Icon: Moon },
                        { id: 'light', label: 'Light', Icon: Sun },
                      ] as const
                    ).map(({ id, label, Icon }) => {
                      const active = colorMode === id;
                      return (
                        <Pressable
                          key={id}
                          onPress={() => {
                            hapticSnap();
                            setColorMode(id);
                          }}
                          style={[styles.modeSwitchBtn, active && { backgroundColor: activePillBg }]}
                        >
                          <Icon size={12} color={active ? activePillText : theme.textMuted} />
                          <Text
                            style={{
                              color: active ? activePillText : theme.textMuted,
                              fontSize: 11,
                              fontWeight: '800',
                            }}
                          >
                            {label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.rowBetween}>
                  <Text style={[styles.featureTitle, { color: theme.text }]}>Glass Frost</Text>
                  <View style={styles.rowGap}>
                    {(['subtle', 'balanced', 'frosted'] as GlassIntensityPreset[]).map((lvl) => {
                      const active = glass.enabled && glass.intensity === lvl;
                      return (
                        <Pressable
                          key={lvl}
                          onPress={() => {
                            hapticSnap();
                            updateGlass({ enabled: true, intensity: lvl });
                          }}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: active ? activePillBg : theme.surfaceAlt,
                              borderColor: active ? activePillBg : theme.border,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              color: active ? activePillText : theme.text,
                              fontSize: 10.5,
                              fontWeight: '800',
                            }}
                          >
                            {lvl[0].toUpperCase() + lvl.slice(1)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </LiquidGlassSurface>

              {/* Live Theme Swatch Grid */}
              <View style={styles.themeGrid}>
                {(Object.keys(THEMES) as ThemeId[]).map((id) => {
                  const preview = getLokdinTheme(id, colorMode);
                  const active = id === themeId;
                  const checkIconColor = getContrastOnHex(preview.accent);
                  return (
                    <Pressable
                      key={id}
                      onPress={() => {
                        hapticSnap();
                        setThemeId(id);
                      }}
                      style={[
                        styles.themeCard,
                        {
                          backgroundColor: preview.bg,
                          borderColor: active ? preview.accent : theme.border,
                          borderWidth: active ? 2 : 1,
                        },
                      ]}
                    >
                      <View style={styles.swatchRow}>
                        <View style={[styles.swatchDot, { backgroundColor: preview.accent }]} />
                        <View
                          style={[styles.swatchDot, { backgroundColor: preview.accentSecondary }]}
                        />
                        {active && (
                          <View style={[styles.checkBadge, { backgroundColor: preview.accent }]}>
                            <Check size={11} color={checkIconColor} strokeWidth={3} />
                          </View>
                        )}
                      </View>
                      <Text
                        style={{
                          color: preview.text,
                          fontSize: 13.5,
                          fontWeight: '900',
                          fontFamily: preview.fontFamily,
                        }}
                        numberOfLines={1}
                      >
                        {preview.name}
                      </Text>
                      <Text
                        style={{ color: preview.textMuted, fontSize: 10.5, fontWeight: '600' }}
                        numberOfLines={1}
                      >
                        {id === 'zen'
                          ? 'Clean monochrome studio'
                          : id === 'obsidian'
                          ? 'Liquid dark hardware'
                          : id === 'vinyl'
                          ? 'Warm editorial vinyl'
                          : id === 'neumorphic'
                          ? 'Soft frosted sage'
                          : 'Monospace paper ink'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Animated.View>
          )}

          {/* ============================================================== */}
          {/* STEP 3: CRATE DIGGING / MUSIC SCANNER                          */}
          {/* ============================================================== */}
          {step === 3 && (
            <Animated.View entering={FadeInDown.duration(260)} style={{ gap: 14 }}>
              <LiquidGlassSurface radius={26} contentStyle={styles.scanCard}>
                <Animated.View
                  style={[
                    styles.scanIconCircle,
                    { backgroundColor: `${theme.accent}20`, borderColor: `${theme.accent}44` },
                    scanning ? vinylSpinStyle : undefined,
                  ]}
                >
                  {scanning ? (
                    <Disc3 size={30} color={theme.accent} strokeWidth={2} />
                  ) : (
                    <FolderSearch size={28} color={theme.accent} strokeWidth={2} />
                  )}
                </Animated.View>

                <Text style={[styles.scanHeading, { color: theme.text }]}>
                  {scanDoneCount !== null
                    ? `${scanDoneCount} Local Tracks Ready`
                    : 'Scan Your Device Music'}
                </Text>
                <Text
                  style={{
                    color: theme.textMuted,
                    fontSize: 12,
                    textAlign: 'center',
                    lineHeight: 18,
                  }}
                >
                  Lokdin caches your library once on-device so future startups are instant—no cloud
                  uploads, ever.
                </Text>

                <Pressable
                  onPress={handleScanNow}
                  disabled={scanning}
                  style={[styles.scanBtn, { backgroundColor: theme.accent }]}
                >
                  {scanning ? (
                    <ActivityIndicator color={accentText} size="small" />
                  ) : (
                    <Text style={{ color: accentText, fontWeight: '900', fontSize: 13 }}>
                      {scanDoneCount !== null ? 'Rescan Folders' : 'Grant Access & Scan'}
                    </Text>
                  )}
                </Pressable>
              </LiquidGlassSurface>

              {folders.length > 0 && (
                <View style={{ gap: 8 }}>
                  <Text
                    style={{
                      color: theme.textMuted,
                      fontSize: 10.5,
                      fontWeight: '800',
                      letterSpacing: 0.9,
                      marginLeft: 4,
                    }}
                  >
                    DETECTED FOLDERS (TAP TO FILTER)
                  </Text>
                  {folders.slice(0, 6).map((f) => {
                    const checked = selectedFolders.includes(f.path);
                    return (
                      <Pressable
                        key={f.path}
                        onPress={() => {
                          hapticSnap();
                          setSelectedFolders((prev) =>
                            prev.includes(f.path)
                              ? prev.filter((x) => x !== f.path)
                              : [...prev, f.path]
                          );
                        }}
                      >
                        <LiquidGlassSurface
                          radius={16}
                          style={checked ? { borderColor: theme.accent, borderWidth: 1.5 } : undefined}
                          contentStyle={styles.folderPill}
                        >
                          <Text
                            style={{ color: theme.text, fontWeight: '700', flex: 1 }}
                            numberOfLines={1}
                          >
                            {f.name}
                          </Text>
                          <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 12 }}>
                            {f.trackCount} songs
                          </Text>
                        </LiquidGlassSurface>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </Animated.View>
          )}

          {/* ============================================================== */}
          {/* STEP 4: STUDIO PREFLIGHT & ENGINE FINE-TUNE                    */}
          {/* ============================================================== */}
          {step === 4 && (
            <Animated.View entering={FadeInDown.duration(260)} style={{ gap: 12 }}>
              {/* Studio Summary Ticket */}
              <LiquidGlassSurface radius={22} contentStyle={styles.ticketCard}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: theme.accent, fontSize: 10.5, fontWeight: '900', letterSpacing: 1 }}>
                    YOUR STUDIO RIG
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700' }}>
                    {scanDoneCount !== null ? `${scanDoneCount} tracks` : `${allTracks.length} tracks`}
                  </Text>
                </View>
                <View style={styles.pillRow}>
                  {[
                    activeVibeObj.title,
                    theme.name,
                    colorMode === 'dark' ? 'Dark Mode' : 'Light Mode',
                    crossfadeSec === 0 ? 'Gapless' : `${crossfadeSec}s Crossfade`,
                  ].map((item) => (
                    <View
                      key={item}
                      style={[
                        styles.specPill,
                        { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                      ]}
                    >
                      <Text style={{ color: theme.text, fontSize: 11, fontWeight: '800' }}>
                        {item}
                      </Text>
                    </View>
                  ))}
                </View>
              </LiquidGlassSurface>

              <LiquidGlassSurface radius={22} contentStyle={styles.card}>
                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={[styles.featureTitle, { color: theme.text }]}>
                      Hi-Res Sample Rate Matching
                    </Text>
                    <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 2 }}>
                      Auto-match DAC output to 44.1 / 48 / 96 / 192 kHz tracks
                    </Text>
                  </View>
                  <Switch
                    value={hiResMatch}
                    onValueChange={(v) => {
                      hapticSnap();
                      setHiResMatch(v);
                    }}
                    trackColor={{ true: theme.accent, false: theme.knobTrack }}
                  />
                </View>

                <View style={{ gap: 10 }}>
                  <View style={styles.titleWithIcon}>
                    <Waves size={15} color={theme.accent} strokeWidth={2.2} />
                    <Text style={[styles.featureTitle, { color: theme.text }]}>
                      Default Song Crossfade
                    </Text>
                  </View>
                  <View style={styles.pillRow}>
                    {CROSSFADE_OPTS.map((s) => {
                      const active = crossfadeSec === s;
                      return (
                        <Pressable
                          key={s}
                          onPress={() => {
                            hapticSnap();
                            setCrossfadeSec(s);
                          }}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: active ? theme.accent : theme.surfaceAlt,
                              borderColor: active ? theme.accent : theme.border,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              color: active ? accentText : theme.text,
                              fontSize: 11.5,
                              fontWeight: '800',
                            }}
                          >
                            {s === 0 ? 'Gapless' : `${s}s`}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </LiquidGlassSurface>

              <LiquidGlassSurface radius={22} contentStyle={styles.card}>
                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={[styles.featureTitle, { color: theme.text }]}>
                      Auto-Resume on Bluetooth
                    </Text>
                    <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 2 }}>
                      Continue playback when headphones or car audio connect
                    </Text>
                  </View>
                  <Switch
                    value={resumeBt}
                    onValueChange={(v) => {
                      hapticSnap();
                      setResumeBt(v);
                    }}
                    trackColor={{ true: theme.accent, false: theme.knobTrack }}
                  />
                </View>

                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={[styles.featureTitle, { color: theme.text }]}>
                      Auto-Resume on Wired / USB DAC
                    </Text>
                  </View>
                  <Switch
                    value={resumeWired}
                    onValueChange={(v) => {
                      hapticSnap();
                      setResumeWired(v);
                    }}
                    trackColor={{ true: theme.accent, false: theme.knobTrack }}
                  />
                </View>

                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={[styles.featureTitle, { color: theme.text }]}>
                      Play Alongside Other Apps
                    </Text>
                  </View>
                  <Switch
                    value={playOverApps}
                    onValueChange={(v) => {
                      hapticSnap();
                      setPlayOverApps(v);
                    }}
                    trackColor={{ true: theme.accent, false: theme.knobTrack }}
                  />
                </View>
              </LiquidGlassSurface>
            </Animated.View>
          )}
        </ScrollView>

        {/* Bottom Primary CTA */}
        <View style={styles.footer}>
          <Pressable
            onPress={() => {
              if (isLast) {
                handleFinish();
              } else {
                hapticTap();
                setStep((s) => s + 1);
              }
            }}
            style={[styles.ctaBtn, { backgroundColor: theme.accent }]}
          >
            <Text style={[styles.ctaText, { color: accentText }]}>
              {step === 0
                ? 'Start Studio Setup'
                : isLast
                ? 'Launch Lokdin Studio'
                : 'Continue'}
            </Text>
            {isLast ? (
              <Palette size={17} color={accentText} strokeWidth={2.4} />
            ) : (
              <ArrowRight size={17} color={accentText} strokeWidth={2.5} />
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 22, overflow: 'hidden' },
  auraBlobTop: {
    position: 'absolute',
    top: -90,
    right: -70,
    width: 260,
    height: 260,
    borderRadius: 130,
  },
  auraBlobBottom: {
    position: 'absolute',
    bottom: -110,
    left: -80,
    width: 240,
    height: 240,
    borderRadius: 120,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  dotsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { height: 7, borderRadius: 4 },
  skipPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  headerBlock: { gap: 4, marginBottom: 16 },
  eyebrow: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1.3 },
  title: { fontSize: 28, fontWeight: '900', letterSpacing: -0.6 },
  subtitle: { fontSize: 13, fontWeight: '600', lineHeight: 18 },
  bodyContent: { paddingBottom: 18 },

  // Step 0: Vinyl Hero
  heroGlassCard: { padding: 20, alignItems: 'center', gap: 14 },
  vinylStage: { alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  vinylOuter: {
    width: 152,
    height: 152,
    borderRadius: 76,
    borderWidth: 2,
    padding: 4,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  vinylDisc: {
    flex: 1,
    borderRadius: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vinylGroove1: {
    position: 'absolute',
    width: 118,
    height: 118,
    borderRadius: 59,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  vinylGroove2: {
    position: 'absolute',
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  vinylLabel: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vinylSpindle: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#090B0E',
  },
  specRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  specPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  featureIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTitle: { fontSize: 13.5, fontWeight: '800' },

  // Step 1: Vibe Grid
  vibeGrid: { gap: 10 },
  vibeCard: { padding: 15, gap: 8 },
  vibeIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  vibeTitle: { fontSize: 15.5, fontWeight: '900', marginTop: 2 },
  vibeSpecs: { marginTop: 2 },

  // Step 2: Live Glass & Theme Lab
  previewCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
  },
  previewArt: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewPlayDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { padding: 15, gap: 14 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  titleWithIcon: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  modeSwitchTrack: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 999,
    padding: 3,
    gap: 3,
  },
  modeSwitchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  themeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  themeCard: {
    width: '48.5%',
    borderRadius: 18,
    padding: 13,
    gap: 5,
  },
  swatchRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 4 },
  swatchDot: { width: 15, height: 15, borderRadius: 7.5 },
  checkBadge: {
    marginLeft: 'auto',
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Step 3: Scanner
  scanCard: { padding: 22, alignItems: 'center', gap: 10 },
  scanIconCircle: {
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanHeading: { fontSize: 18, fontWeight: '900' },
  scanBtn: { marginTop: 6, borderRadius: 999, paddingHorizontal: 22, paddingVertical: 12 },
  folderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },

  // Step 4: Preflight
  ticketCard: { padding: 15, gap: 10 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 7 },

  // Footer CTA
  footer: { paddingTop: 10 },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 22,
    paddingVertical: 15,
  },
  ctaText: { fontSize: 15, fontWeight: '900' },
});