// src/screens/LyricsAndToolsScreen.tsx
import { useRouter } from 'expo-router';
import {
  Bluetooth,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Disc3,
  Download,
  Gauge,
  HardDrive,
  Home,
  MessageSquareQuote,
  Moon,
  Palette,
  Radio,
  RefreshCw,
  Save,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Sun,
  TrendingUp,
  Waves,
} from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { audioEngine } from '../audio/engine';
import type {
  AudioApiMode,
  BluetoothCodecInfo,
  DetailedTrackInfo,
  FadeCurveType,
  OutputRoute,
} from '../audio/engineContract';
import { formatDurationMs, type LrcLine, parseLrc } from '../audio/libraryUtils';
import { formatListeningReceipt } from '../audio/lokdinIdentity';
import { HomeScreenCustomizerCard } from '../components/HomeScreenCustomizerCard';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { OnboardingModal } from '../components/OnboardingModal';
import { useLokdinApp } from '../context/LokdinAppContext';
import { useAppearance } from '../theme/appearanceStore';
import {
  getLokdinTheme,
  type GlassIntensityPreset,
  type ThemeId,
  THEMES,
} from '../theme/themes';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';
import {
  checkForAppUpdate,
  getCurrentAppVersion,
  openUpdateDownload,
  type UpdateCheckResult,
} from '../utils/updateChecker';
import type { DspThemeTokens } from './DspRackScreen';

interface LyricsAndToolsScreenProps {
  trackPath?: string;
  trackTitle?: string;
  theme?: Partial<DspThemeTokens>;
}

type CategoryId =
  | 'appearance'
  | 'home'
  | 'audio'
  | 'library'
  | 'speed'
  | 'lyrics'
  | 'overview'
  | 'updates';

const CATEGORIES: {
  id: CategoryId;
  title: string;
  subtitle: string;
  Icon: typeof Palette;
}[] = [
  {
    id: 'appearance',
    title: 'Appearance & Glass',
    subtitle: 'Color mode, themes, frost & rim glow',
    Icon: Palette,
  },
  {
    id: 'home',
    title: 'Home Screen',
    subtitle: 'Show, hide & reorder Home sections',
    Icon: Home,
  },
  {
    id: 'audio',
    title: 'Audio & Engine',
    subtitle: '64-bit EQ, output API, crossfade & playback',
    Icon: SlidersHorizontal,
  },
  {
    id: 'library',
    title: 'Library, Tags & Radio',
    subtitle: 'Edit song info, internet radio & backup',
    Icon: HardDrive,
  },
  {
    id: 'speed',
    title: 'Speed, Loop & BPM',
    subtitle: 'Playback speed, pitch, A-B repeat & beat counter',
    Icon: Gauge,
  },
  {
    id: 'lyrics',
    title: 'Synced Lyrics',
    subtitle: 'Offline .lrc viewer & online lyrics finder',
    Icon: MessageSquareQuote,
  },
  {
    id: 'overview',
    title: 'Listening Stats',
    subtitle: 'Library explored, auto-volume, skip heatmap & receipt',
    Icon: TrendingUp,
  },
  {
    id: 'updates',
    title: 'Updates & Setup',
    subtitle: 'GitHub APK releases, All Files Access & wizard',
    Icon: RefreshCw,
  },
];

const CATEGORY_TITLES: Record<CategoryId, string> = {
  appearance: 'Appearance & Glass',
  home: 'Home Screen',
  audio: 'Audio & Engine',
  library: 'Library & Radio',
  speed: 'Speed & Loop',
  lyrics: 'Synced Lyrics',
  overview: 'Listening Stats',
  updates: 'Updates & Setup',
};

const SPEED_STEPS = [0.5, 0.75, 0.85, 1.0, 1.15, 1.25, 1.5, 2.0];
const CROSSFADE_SECONDS = [0, 2, 4, 6, 8, 12];
const CROSSFADE_STYLES: { id: FadeCurveType; label: string }[] = [
  { id: 'equal_power', label: 'Smooth' },
  { id: 'linear', label: 'Steady' },
  { id: 'exponential', label: 'Quick' },
];
const BUFFER_BURSTS = [2, 4, 8];
const HEATMAP_LABELS = ['Start', 'Early', 'Mid', 'Late', 'End'];

const BentoProgressRing = memo(function BentoProgressRing({
  percent,
  accent,
  trackColor,
  textColor,
  mutedColor,
}: {
  percent: number;
  accent: string;
  trackColor: string;
  textColor: string;
  mutedColor: string;
}) {
  const size = 98;
  const strokeW = 9;
  const r = (size - strokeW) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(4, Math.min(100, percent));
  const offset = c - (clamped / 100) * c;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeW}
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={accent}
          strokeWidth={strokeW}
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={offset}
          strokeLinecap="round"
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      <View style={styles.ringCenter}>
        <Text style={{ color: textColor, fontSize: 18, fontWeight: '900' }}>{clamped}%</Text>
        <Text style={{ color: mutedColor, fontSize: 9, fontWeight: '700' }}>Library</Text>
      </View>
    </View>
  );
});

export default function LyricsAndToolsScreen({
  trackPath,
  trackTitle = 'Now Playing',
}: LyricsAndToolsScreenProps) {
  const router = useRouter();
  const {
    theme,
    themeId,
    setThemeId,
    dspThemeTokens,
    allTracks,
    currentTrack,
    trackMeta,
    addBookmark,
    trackTrims,
    setTrackTrim,
    lockInRules,
    toggleLockInRule,
    updateLockInRule,
    stats,
    resetListeningStats,
    exportBackupJson,
    importBackupJson,
  } = useLokdinApp();

  const { colorMode, setColorMode, glass, updateGlass } = useAppearance();

  const [activeCategory, setActiveCategory] = useState<CategoryId | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);

  // Update Checker
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  // Lyrics state
  const [lyrics, setLyrics] = useState<LrcLine[]>([]);
  const [rawLyricsText, setRawLyricsText] = useState('');
  const [lyricSource, setLyricSource] = useState<'local' | 'online' | null>(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);

  // Speed & Loop state
  const [speed, setSpeed] = useState(1.0);
  const [pitchSemitones, setPitchSemitones] = useState(0);
  const [varispeedLinked, setVarispeedLinked] = useState(false);
  const [pointA, setPointA] = useState<number | null>(null);
  const [pointB, setPointB] = useState<number | null>(null);
  const [bpm, setBpm] = useState<number | null>(null);
  const tapTimesRef = useRef<number[]>([]);

  // Audio & Output state
  const [crossfadeSec, setCrossfadeSec] = useState(0);
  const [crossfadeCurve, setCrossfadeCurve] = useState<FadeCurveType>('equal_power');
  const [playOverApps, setPlayOverApps] = useState(false);
  const [btInfo, setBtInfo] = useState<BluetoothCodecInfo | null>(null);
  const [audioApi, setAudioApi] = useState<AudioApiMode>('auto');
  const [exclusive, setExclusive] = useState(false);
  const [hiResMatch, setHiResMatch] = useState(true);
  const [burstMult, setBurstMult] = useState(4);
  const [resumeWired, setResumeWired] = useState(false);
  const [resumeBt, setResumeBt] = useState(false);
  const [resumeUsb, setResumeUsb] = useState(false);

  // Song Info Editor state
  const [detailedInfo, setDetailedInfo] = useState<DetailedTrackInfo | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editAlbum, setEditAlbum] = useState('');
  const [editGenre, setEditGenre] = useState('');
  const [editYear, setEditYear] = useState('');

  // Radio & Backup
  const [radioUrl, setRadioUrl] = useState('');
  const [backupText, setBackupText] = useState('');

  const flash = useCallback((msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg((cur) => (cur === msg ? null : cur)), 2400);
  }, []);

  const runUpdateCheck = useCallback(async () => {
    setCheckingUpdate(true);
    const res = await checkForAppUpdate();
    setUpdateInfo(res);
    setCheckingUpdate(false);
    if (!res.hasUpdate) flash(`Lokdin v${res.currentVersion} is up to date`);
  }, [flash]);

  useEffect(() => {
    checkForAppUpdate().then(setUpdateInfo).catch(() => {});
  }, []);

  const applyTempoAndPitch = useCallback(
    (nextSpeed: number, nextSemitones: number, linked: boolean) => {
      hapticSnap();
      setSpeed(nextSpeed);
      setPitchSemitones(nextSemitones);
      setVarispeedLinked(linked);
      const pitchRatio = linked ? nextSpeed : Math.pow(2, nextSemitones / 12);
      audioEngine.setPlaybackSpeed(nextSpeed, Math.max(0.5, Math.min(2.0, pitchRatio)));
    },
    []
  );

  const applyCrossfade = useCallback(
    (sec: number, curve: FadeCurveType) => {
      hapticSnap();
      setCrossfadeSec(sec);
      setCrossfadeCurve(curve);
      audioEngine.setCrossfade(sec * 1000, curve);
      flash(sec === 0 ? 'Crossfade off (Gapless)' : `Crossfade set to ${sec}s`);
    },
    [flash]
  );

  const fetchOnlineLyrics = useCallback(async () => {
    if (!currentTrack?.title) return;
    hapticTap();
    setLoadingLyrics(true);
    try {
      const q = new URLSearchParams({
        track_name: currentTrack.title,
        artist_name: currentTrack.artist || '',
      });
      const res = await fetch(`https://lrclib.net/api/get?${q.toString()}`);
      if (!res.ok) {
        setLyrics([]);
        setRawLyricsText('');
        setLyricSource(null);
        flash('No online lyrics found.');
        return;
      }
      const data = await res.json();
      const raw = data.syncedLyrics || data.plainLyrics || '';
      if (raw) {
        setRawLyricsText(raw);
        setLyrics(parseLrc(raw));
        if (currentTrack) {
          const sid = (currentTrack.id || currentTrack.title).replace(/[^a-zA-Z0-9_-]/g, '_');
          audioEngine.writeAppFile('lrc_' + sid + '.lrc', raw).catch(() => {});
        }
        setLyricSource('online');
      }
    } catch {
      flash('Could not connect to lyrics server.');
    } finally {
      setLoadingLyrics(false);
    }
  }, [currentTrack, flash]);

  const handleSaveLrcToDisk = useCallback(async () => {
    if (!currentTrack?.path || !rawLyricsText) return;
    hapticMedium();
    const sidecarOk = await audioEngine.saveSidecarLyrics(currentTrack.path, rawLyricsText);
    const appOk = await audioEngine.writeAppFile('lrc_' + currentTrack.id + '.lrc', rawLyricsText);
    const ok = sidecarOk || appOk;
    flash(ok ? 'Saved lyrics offline!' : 'Could not save file.');
    if (ok) setLyricSource('local');
  }, [currentTrack?.id, currentTrack?.path, rawLyricsText, flash]);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingLyrics(true);
      try {
        if (trackPath || currentTrack) {
          const raw =
            (trackPath ? await audioEngine.getSidecarLyrics(trackPath) : null) ||
            (currentTrack ? await audioEngine.readAppFile('lrc_' + currentTrack.id + '.lrc') : null);
          if (active && raw) {
            setRawLyricsText(raw);
            setLyrics(parseLrc(raw));
            setLyricSource('local');
            setLoadingLyrics(false);
            return;
          }
        }
        if (active) {
          setRawLyricsText('');
          setLyrics([]);
          setLyricSource(null);
        }
      } finally {
        if (active) setLoadingLyrics(false);
      }
    })();

    if (currentTrack) {
      setEditTitle(currentTrack.title);
      setEditArtist(currentTrack.artist);
      setEditAlbum(currentTrack.album);
      setEditGenre(currentTrack.genre ?? '');
      setEditYear(currentTrack.year ? String(currentTrack.year) : '');
      audioEngine
        .getDetailedTrackInfo(currentTrack.uri, currentTrack.path)
        .then((info) => {
          if (active) setDetailedInfo(info);
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [trackPath, currentTrack]);

  useEffect(() => {
    let active = true;
    const id = setInterval(async () => {
      const snap = await audioEngine.getPlaybackSnapshot();
      if (!active) return;
      setPositionMs(snap.positionMs);
      setDurationMs(snap.durationMs);
      if (pointA !== null && pointB !== null && pointB > pointA && snap.positionMs >= pointB) {
        await audioEngine.seekTo(pointA);
      }
    }, 220);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [pointA, pointB]);

  useEffect(() => {
    if (activeCategory !== 'audio') return;
    let active = true;
    const refreshBt = () => {
      audioEngine
        .getBluetoothCodecInfo()
        .then((info) => {
          if (active) setBtInfo(info);
        })
        .catch(() => {});
    };
    refreshBt();
    const id = setInterval(refreshBt, 3000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [activeCategory]);

  const activeLyricIdx = useMemo(() => {
    let idx = -1;
    for (let i = 0; i < lyrics.length; i++) {
      if (lyrics[i].timeMs >= 0 && lyrics[i].timeMs <= positionMs) idx = i;
    }
    return idx;
  }, [lyrics, positionMs]);

  const handleTapBpm = useCallback(() => {
    hapticTap();
    const now = Date.now();
    const taps = tapTimesRef.current;
    if (taps.length > 0 && now - taps[taps.length - 1] > 2500) {
      tapTimesRef.current = [now];
      setBpm(null);
      return;
    }
    taps.push(now);
    if (taps.length > 8) taps.shift();
    if (taps.length >= 2) {
      const spanMs = taps[taps.length - 1] - taps[0];
      const avgInterval = spanMs / (taps.length - 1);
      if (avgInterval > 0) setBpm(Math.round(60000 / avgInterval));
    }
  }, []);

  const currentTrim = currentTrack ? trackTrims[currentTrack.id] : undefined;
  const receiptText = useMemo(
    () => formatListeningReceipt(stats, allTracks, trackMeta),
    [stats, allTracks, trackMeta]
  );
  const maxSkipBucket = useMemo(
    () => Math.max(1, ...stats.skipHeatmapBuckets),
    [stats.skipHeatmapBuckets]
  );
  const playedSongsCount = useMemo(
    () => Object.values(trackMeta).filter((m) => (m.playCount ?? 0) > 0).length,
    [trackMeta]
  );
  const libraryExploredPct = useMemo(() => {
    if (allTracks.length === 0) return 0;
    return Math.round((playedSongsCount / allTracks.length) * 100);
  }, [playedSongsCount, allTracks.length]);
  const listenMins = Math.round(stats.totalListenSeconds / 60);

  const applyOutput = (nextApi: AudioApiMode, nextExcl: boolean, nextBurst: number) => {
    hapticSnap();
    setAudioApi(nextApi);
    setExclusive(nextExcl);
    setBurstMult(nextBurst);
    audioEngine.setOutputOptions(nextApi, nextExcl, nextBurst);
  };

  const applyResume = (w: boolean, b: boolean, u: boolean) => {
    hapticSnap();
    setResumeWired(w);
    setResumeBt(b);
    setResumeUsb(u);
    audioEngine.setResumeOnConnect(w, b, u);
  };

  const handlePlayRadio = useCallback(async () => {
    const raw = radioUrl.trim();
    if (!raw) return;
    hapticMedium();
    let targetUri = raw;
    let title = 'Live Radio';
    if (raw.includes('\n') || raw.toLowerCase().includes('[playlist]') || raw.includes('#EXTINF')) {
      const parsed = await audioEngine.parsePlaylistStreams(raw);
      if (parsed.length > 0) {
        targetUri = parsed[0].uri;
        title = parsed[0].title;
      }
    }
    await audioEngine.loadTrackWithMetadata({
      uri: targetUri,
      title,
      artist: 'Internet Radio',
      album: 'Live Stream',
      artworkUri: null,
    });
    await audioEngine.play();
    flash(`Playing: ${title}`);
  }, [radioUrl, flash]);

  const activePillBg = theme.isLight ? theme.text : '#FFFFFF';
  const activePillText = theme.isLight ? theme.bg : '#000000';
  const accentBtnText = theme.isLight ? '#FFFFFF' : '#090B0E';

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* CLEAN LIQUID GLASS HEADER */}
      <View style={styles.topHeader}>
        <Pressable
          onPress={() => {
            hapticTap();
            if (activeCategory !== null) {
              setActiveCategory(null);
            } else {
              router.push('/');
            }
          }}
          style={[
            styles.backCircle,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
          ]}
        >
          <ChevronLeft size={21} color={theme.text} strokeWidth={2.3} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={[styles.pageTitle, { color: theme.text, fontFamily: theme.fontFamily }]}>
            {activeCategory ? CATEGORY_TITLES[activeCategory] : 'Settings & Tools'}
          </Text>
        </View>

        <View
          style={[
            styles.versionBadge,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
          ]}
        >
          <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700' }}>
            v{getCurrentAppVersion()}
          </Text>
        </View>
      </View>

      {statusMsg && (
        <View
          style={[
            styles.banner,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.accent },
          ]}
        >
          <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '800' }}>{statusMsg}</Text>
        </View>
      )}

      {/* ================================================================== */}
      {/* CATEGORY HUB (ROOT)                                                */}
      {/* ================================================================== */}
      {activeCategory === null && (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {CATEGORIES.map(({ id, title, subtitle, Icon }) => (
            <Pressable
              key={id}
              onPress={() => {
                hapticTap();
                setActiveCategory(id);
              }}
            >
              <LiquidGlassSurface radius={20} contentStyle={styles.hubRow}>
                <View style={[styles.hubIconBadge, { backgroundColor: `${theme.accent}1E` }]}>
                  <Icon size={18} color={theme.accent} strokeWidth={2.2} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>{title}</Text>
                  <Text style={[styles.rowSub, { color: theme.textMuted }]}>{subtitle}</Text>
                </View>
                {id === 'updates' && updateInfo?.hasUpdate ? (
                  <View style={[styles.updateDot, { backgroundColor: theme.accent }]} />
                ) : null}
                <ChevronRight size={18} color={theme.textMuted} />
              </LiquidGlassSurface>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {/* ================================================================== */}
      {/* CATEGORY 1: APPEARANCE & GLASS                                     */}
      {/* ================================================================== */}
      {activeCategory === 'appearance' && (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <Text style={[styles.groupLabel, { color: theme.textMuted }]}>APPEARANCE & THEMES</Text>
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            {/* Dark / Light Mode Segmented Control */}
            <View style={styles.rowBetween}>
              <View style={styles.titleWithIcon}>
                {colorMode === 'dark' ? (
                  <Moon size={16} color={theme.accent} />
                ) : (
                  <Sun size={16} color={theme.accent} />
                )}
                <Text style={[styles.cardTitle, { color: theme.text }]}>Color Mode</Text>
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
                      style={[
                        styles.modeSwitchBtn,
                        active && { backgroundColor: activePillBg },
                      ]}
                    >
                      <Icon size={12} color={active ? activePillText : theme.textMuted} />
                      <Text
                        style={{
                          color: active ? activePillText : theme.textMuted,
                          fontSize: 11.5,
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

            {/* All 5 Themes with Live Dark/Light Preview Swatches */}
            <View style={styles.themeGrid}>
              {(Object.keys(THEMES) as ThemeId[]).map((id) => {
                const preview = getLokdinTheme(id, colorMode);
                const active = id === themeId;
                return (
                  <Pressable
                    key={id}
                    onPress={() => {
                      hapticSnap();
                      setThemeId(id);
                    }}
                    style={[
                      styles.themeSwatchCard,
                      {
                        backgroundColor: preview.bg,
                        borderColor: active ? preview.accent : theme.border,
                        borderWidth: active ? 2 : 1,
                      },
                    ]}
                  >
                    <View style={styles.swatchDotsRow}>
                      <View style={[styles.swatchDot, { backgroundColor: preview.accent }]} />
                      <View
                        style={[styles.swatchDot, { backgroundColor: preview.accentSecondary }]}
                      />
                      {active && (
                        <View style={[styles.swatchCheck, { backgroundColor: preview.accent }]}>
                          <Check
                            size={10}
                            color={preview.isLight ? '#FFF' : '#090B0E'}
                            strokeWidth={3}
                          />
                        </View>
                      )}
                    </View>
                    <Text
                      style={{
                        color: preview.text,
                        fontSize: 12.5,
                        fontWeight: '800',
                        fontFamily: preview.fontFamily,
                      }}
                      numberOfLines={1}
                    >
                      {preview.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </LiquidGlassSurface>

          <Text style={[styles.groupLabel, { color: theme.textMuted }]}>
            LIQUID GLASS & PERFORMANCE
          </Text>
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>Liquid Glass Effect</Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  Translucent frosted dock, menus & cards (turn off for max battery)
                </Text>
              </View>
              <Switch
                value={glass.enabled}
                onValueChange={(v) => {
                  hapticSnap();
                  updateGlass({ enabled: v });
                }}
                trackColor={{ true: theme.accent, false: theme.knobTrack }}
              />
            </View>

            {glass.enabled && (
              <>
                <View style={styles.rowBetween}>
                  <Text style={[styles.rowTitle, { color: theme.text }]}>Frost Intensity</Text>
                  <View style={styles.rowGap}>
                    {(['subtle', 'balanced', 'frosted'] as GlassIntensityPreset[]).map((lvl) => {
                      const active = glass.intensity === lvl;
                      return (
                        <Pressable
                          key={lvl}
                          onPress={() => {
                            hapticSnap();
                            updateGlass({ intensity: lvl });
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

                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      Specular Beveled Rim
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                      Top-edge glass light reflection on floating capsules
                    </Text>
                  </View>
                  <Switch
                    value={glass.specularRim}
                    onValueChange={(v) => {
                      hapticSnap();
                      updateGlass({ specularRim: v });
                    }}
                    trackColor={{ true: theme.accent, false: theme.knobTrack }}
                  />
                </View>

                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      Bass-Reactive Rim Glow
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                      Mini-player border pulses subtly with audio peaks
                    </Text>
                  </View>
                  <Switch
                    value={glass.bassGlow}
                    onValueChange={(v) => {
                      hapticSnap();
                      updateGlass({ bassGlow: v });
                    }}
                    trackColor={{ true: theme.accent, false: theme.knobTrack }}
                  />
                </View>
              </>
            )}
          </LiquidGlassSurface>
        </ScrollView>
      )}

      {/* ================================================================== */}
      {/* CATEGORY 2: HOME SCREEN CUSTOMIZER                                 */}
      {/* ================================================================== */}
      {activeCategory === 'home' && (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <HomeScreenCustomizerCard theme={theme} />
        </ScrollView>
      )}

      {/* ================================================================== */}
      {/* CATEGORY 3: AUDIO ENGINE & PLAYBACK                                */}
      {/* ================================================================== */}
      {activeCategory === 'audio' && (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <Text style={[styles.groupLabel, { color: theme.textMuted }]}>
            AUDIO ENGINE & OUTPUT
          </Text>
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <Pressable
              onPress={() => {
                hapticTap();
                router.push('/dsp');
              }}
              style={[
                styles.eqLinkRow,
                { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
              ]}
            >
              <SlidersHorizontal size={17} color={theme.accent} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  64-Bit Studio Equalizer & DSP Rack
                </Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  10-Band Graphic, Parametric M/S, Sub-Bass, Tube & AutoEq
                </Text>
              </View>
              <ChevronRight size={17} color={theme.textMuted} />
            </Pressable>

            <View style={styles.titleWithIcon}>
              <Bluetooth size={15} color={theme.accent} />
              <Text
                style={{
                  color: btInfo?.connected ? theme.accent : theme.textMuted,
                  fontWeight: '700',
                  fontSize: 12,
                }}
              >
                {btInfo?.connected
                  ? `${btInfo.deviceName} • ${btInfo.codecName} (${btInfo.sampleRateHz / 1000} kHz / ${btInfo.bitsPerSample}-bit)`
                  : 'No Bluetooth headphones connected'}
              </Text>
            </View>

            <View style={styles.rowBetween}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>Audio API</Text>
              <View style={styles.rowGap}>
                {(
                  [
                    ['auto', 'Auto'],
                    ['aaudio', 'AAudio'],
                    ['opensles', 'OpenSL'],
                  ] as [AudioApiMode, string][]
                ).map(([api, lbl]) => {
                  const active = audioApi === api;
                  return (
                    <Pressable
                      key={api}
                      onPress={() => applyOutput(api, exclusive, burstMult)}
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
                          fontWeight: '800',
                          fontSize: 11,
                        }}
                      >
                        {lbl}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.rowBetween}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>Buffer Size</Text>
              <View style={styles.rowGap}>
                {BUFFER_BURSTS.map((b) => {
                  const active = burstMult === b;
                  return (
                    <Pressable
                      key={b}
                      onPress={() => applyOutput(audioApi, exclusive, b)}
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
                          fontWeight: '800',
                          fontSize: 11,
                        }}
                      >
                        {b}x
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  Match Song Sample Rate (Hi-Res)
                </Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  Auto-switch DAC sample rate to match source track
                </Text>
              </View>
              <Switch
                value={hiResMatch}
                onValueChange={(v) => {
                  hapticSnap();
                  setHiResMatch(v);
                  audioEngine.setHiResRateMatch(v);
                }}
                trackColor={{ true: theme.accent, false: theme.knobTrack }}
              />
            </View>

            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  Exclusive Hardware Mode
                </Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  Lowest latency direct AAudio output
                </Text>
              </View>
              <Switch
                value={exclusive}
                onValueChange={(v) => applyOutput(audioApi, v, burstMult)}
                trackColor={{ true: theme.accent, false: theme.knobTrack }}
              />
            </View>
          </LiquidGlassSurface>

          <Text style={[styles.groupLabel, { color: theme.textMuted }]}>
            PLAYBACK & CROSSFADE
          </Text>
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.rowBetween}>
              <View style={styles.titleWithIcon}>
                <Waves size={16} color={theme.accent} />
                <Text style={[styles.cardTitle, { color: theme.text }]}>Song Crossfade</Text>
              </View>
              <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 12 }}>
                {crossfadeSec === 0 ? 'Gapless' : `${crossfadeSec}s Blend`}
              </Text>
            </View>

            <View style={styles.pillRow}>
              {CROSSFADE_SECONDS.map((s) => {
                const active = crossfadeSec === s;
                return (
                  <Pressable
                    key={s}
                    onPress={() => applyCrossfade(s, crossfadeCurve)}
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
                        fontWeight: '800',
                      }}
                    >
                      {s === 0 ? 'Off' : `${s}s`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {crossfadeSec > 0 && (
              <View style={styles.pillRow}>
                {CROSSFADE_STYLES.map((st) => {
                  const active = crossfadeCurve === st.id;
                  return (
                    <Pressable
                      key={st.id}
                      onPress={() => applyCrossfade(crossfadeSec, st.id)}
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
                        {st.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  Play Alongside Other Apps
                </Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  Keep music playing over games or short videos
                </Text>
              </View>
              <Switch
                value={playOverApps}
                onValueChange={(v) => {
                  hapticSnap();
                  setPlayOverApps(v);
                  audioEngine.setAudioFocusEnabled(!v);
                }}
                trackColor={{ true: theme.accent, false: theme.knobTrack }}
              />
            </View>

            <View style={styles.switchRow}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>Auto-Play on Connect</Text>
              <View style={styles.rowGap}>
                {(
                  [
                    ['Wired', resumeWired, () => applyResume(!resumeWired, resumeBt, resumeUsb)],
                    ['BT', resumeBt, () => applyResume(resumeWired, !resumeBt, resumeUsb)],
                    ['USB', resumeUsb, () => applyResume(resumeWired, resumeBt, !resumeUsb)],
                  ] as const
                ).map(([lbl, on, fn]) => (
                  <Pressable
                    key={lbl}
                    onPress={fn}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: on ? activePillBg : theme.surfaceAlt,
                        borderColor: on ? activePillBg : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: on ? activePillText : theme.text,
                        fontSize: 10.5,
                        fontWeight: '800',
                      }}
                    >
                      {lbl}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </LiquidGlassSurface>
        </ScrollView>
      )}

      {/* ================================================================== */}
      {/* CATEGORY 4: LIBRARY, TAGS, RADIO & BACKUP                          */}
      {/* ================================================================== */}
      {activeCategory === 'library' && (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {currentTrack ? (
            <LiquidGlassSurface radius={22} contentStyle={styles.card}>
              <View style={styles.titleWithIcon}>
                <Sliders size={15} color={theme.accent} />
                <Text style={[styles.cardTitle, { color: theme.text }]}>Edit Song Info</Text>
              </View>
              {detailedInfo && (
                <Text style={{ color: theme.textMuted, fontSize: 11, fontFamily: 'monospace' }}>
                  {detailedInfo.mimeType || 'audio'} •{' '}
                  {detailedInfo.sampleRateHz ? `${detailedInfo.sampleRateHz / 1000} kHz` : ''} •{' '}
                  {formatDurationMs(durationMs || currentTrack.durationMs)}
                </Text>
              )}
              <TextInput
                value={editTitle}
                onChangeText={setEditTitle}
                placeholder="Song Title"
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />
              <TextInput
                value={editArtist}
                onChangeText={setEditArtist}
                placeholder="Artist"
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />
              <View style={styles.rowGap}>
                <TextInput
                  value={editAlbum}
                  onChangeText={setEditAlbum}
                  placeholder="Album"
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
                <TextInput
                  value={editYear}
                  onChangeText={setEditYear}
                  placeholder="Year"
                  keyboardType="numeric"
                  placeholderTextColor={theme.textMuted}
                  style={[
                    styles.input,
                    {
                      width: 76,
                      backgroundColor: theme.surfaceAlt,
                      borderColor: theme.border,
                      color: theme.text,
                    },
                  ]}
                />
              </View>
              <Pressable
                onPress={async () => {
                  hapticMedium();
                  const ok = await audioEngine.updateTrackMetadata(
                    currentTrack.uri,
                    currentTrack.path,
                    {
                      title: editTitle,
                      artist: editArtist,
                      album: editAlbum,
                      genre: editGenre,
                      year: editYear ? parseInt(editYear, 10) : undefined,
                    }
                  );
                  flash(ok ? 'Saved song info!' : 'Android restricted editing this file.');
                }}
                style={[styles.actionBtn, { backgroundColor: theme.accent }]}
              >
                <Save size={13} color={accentBtnText} />
                <Text style={{ color: accentBtnText, fontWeight: '800', fontSize: 12 }}>
                  Save Changes
                </Text>
              </Pressable>
            </LiquidGlassSurface>
          ) : (
            <LiquidGlassSurface radius={22} contentStyle={styles.card}>
              <View style={styles.titleWithIcon}>
                <Sliders size={15} color={theme.accent} />
                <Text style={[styles.cardTitle, { color: theme.text }]}>Edit Song Info</Text>
              </View>
              <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                Play a track first to inspect or edit its embedded metadata tags.
              </Text>
            </LiquidGlassSurface>
          )}

          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.titleWithIcon}>
              <Radio size={15} color={theme.accent} />
              <Text style={[styles.cardTitle, { color: theme.text }]}>Internet Radio Stream</Text>
            </View>
            <View style={styles.rowGap}>
              <TextInput
                value={radioUrl}
                onChangeText={setRadioUrl}
                placeholder="Paste stream URL (.mp3, .m3u, .pls)..."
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
                onPress={handlePlayRadio}
                style={[styles.actionBtn, { backgroundColor: activePillBg }]}
              >
                <Text style={{ color: activePillText, fontWeight: '800', fontSize: 12 }}>Play</Text>
              </Pressable>
            </View>
          </LiquidGlassSurface>

          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Backup & Restore</Text>
            <View style={styles.pillRow}>
              <Pressable
                onPress={() => {
                  hapticTap();
                  setBackupText(exportBackupJson());
                  flash('Backup generated!');
                }}
                style={[
                  styles.pill,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 11 }}>
                  Export JSON
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticMedium();
                  const ok = importBackupJson(backupText);
                  flash(ok ? 'Settings restored!' : 'Invalid backup JSON.');
                }}
                style={[styles.pill, { backgroundColor: activePillBg, borderColor: activePillBg }]}
              >
                <Text style={{ color: activePillText, fontWeight: '800', fontSize: 11 }}>
                  Restore JSON
                </Text>
              </Pressable>
            </View>
            <TextInput
              value={backupText}
              onChangeText={setBackupText}
              multiline
              placeholder="Exported backup JSON appears here..."
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.border,
                  color: theme.text,
                  height: 78,
                  textAlignVertical: 'top',
                  fontFamily: 'monospace',
                  fontSize: 10,
                },
              ]}
            />
          </LiquidGlassSurface>
        </ScrollView>
      )}

      {/* ================================================================== */}
      {/* CATEGORY 5: UPDATES, PERMISSIONS & SETUP                           */}
      {/* ================================================================== */}
      {activeCategory === 'updates' && (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <Text style={[styles.groupLabel, { color: theme.textMuted }]}>
            UPDATES, SETUP & PERMISSIONS
          </Text>
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            {/* Update Checker */}
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  {updateInfo?.hasUpdate
                    ? `Update Available (v${updateInfo.latestVersion})`
                    : `Lokdin v${getCurrentAppVersion()}`}
                </Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  {updateInfo?.hasUpdate
                    ? updateInfo.releaseName
                    : 'Checks GitHub Releases for new APK builds'}
                </Text>
              </View>
              {updateInfo?.hasUpdate ? (
                <Pressable
                  onPress={() => {
                    hapticMedium();
                    openUpdateDownload(updateInfo.downloadUrl);
                  }}
                  style={[styles.actionBtn, { backgroundColor: theme.accent }]}
                >
                  <Download size={13} color={accentBtnText} />
                  <Text style={{ color: accentBtnText, fontWeight: '800', fontSize: 11.5 }}>
                    Download
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => {
                    hapticTap();
                    runUpdateCheck();
                  }}
                  style={[
                    styles.pill,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <RefreshCw
                      size={12}
                      color={theme.text}
                      style={{ opacity: checkingUpdate ? 0.4 : 1 }}
                    />
                    <Text style={{ color: theme.text, fontWeight: '700', fontSize: 11 }}>
                      Check
                    </Text>
                  </View>
                </Pressable>
              )}
            </View>

            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  All Files Access (.lrc Lyrics)
                </Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  Required on Android 11+ to auto-scan sidecar .lrc files
                </Text>
              </View>
              <Pressable
                onPress={async () => {
                  hapticMedium();
                  await audioEngine.requestAllFilesAccess?.();
                }}
                style={[styles.pill, { backgroundColor: theme.accent, borderColor: theme.accent }]}
              >
                <Text style={{ color: accentBtnText, fontWeight: '800', fontSize: 11 }}>
                  Grant
                </Text>
              </Pressable>
            </View>

            {/* Setup Wizard */}
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>Setup Wizard</Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  Re-run theme, folder scan & audio engine onboarding
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  hapticTap();
                  setShowOnboarding(true);
                }}
                style={[
                  styles.pill,
                  { backgroundColor: activePillBg, borderColor: activePillBg },
                ]}
              >
                <Text style={{ color: activePillText, fontWeight: '800', fontSize: 11 }}>
                  Open
                </Text>
              </Pressable>
            </View>
          </LiquidGlassSurface>
        </ScrollView>
      )}

      {/* ================================================================== */}
      {/* CATEGORY 6: LISTENING STATS & AUTO-VOLUME                          */}
      {/* ================================================================== */}
      {activeCategory === 'overview' && (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.bentoRow}>
            <LiquidGlassSurface radius={22} style={{ flex: 1 }} contentStyle={styles.bentoTile}>
              <View style={styles.rowBetween}>
                <Text style={[styles.bentoLabel, { color: theme.textMuted }]}>
                  Songs{'\n'}Played
                </Text>
                <Disc3 size={20} color={theme.accent} />
              </View>
              <Text style={[styles.bentoBigNum, { color: theme.text }]}>{playedSongsCount}</Text>
            </LiquidGlassSurface>

            <LiquidGlassSurface radius={22} style={{ flex: 1 }} contentStyle={styles.bentoTile}>
              <View style={styles.rowBetween}>
                <Text style={[styles.bentoLabel, { color: theme.textMuted }]}>
                  Minutes{'\n'}Listened
                </Text>
                <Clock size={20} color={theme.accentSecondary} />
              </View>
              <Text style={[styles.bentoBigNum, { color: theme.text }]}>{listenMins}</Text>
            </LiquidGlassSurface>
          </View>

          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.rowBetween}>
              <View style={styles.titleWithIcon}>
                <View style={[styles.darkBadgeCircle, { backgroundColor: `${theme.accent}22` }]}>
                  <Sparkles size={15} color={theme.accent} />
                </View>
                <View>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>Library Explored</Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    {allTracks.length} offline tracks indexed
                  </Text>
                </View>
              </View>

              <BentoProgressRing
                percent={libraryExploredPct}
                accent={theme.accent}
                trackColor={theme.knobTrack}
                textColor={theme.text}
                mutedColor={theme.textMuted}
              />
            </View>

            <View style={styles.pillRow}>
              {(['speaker', 'wired', 'bluetooth', 'usb'] as OutputRoute[]).map((rt) => (
                <View
                  key={rt}
                  style={[
                    styles.pill,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  <Text style={{ color: theme.text, fontSize: 10, fontWeight: '800' }}>
                    {rt.toUpperCase()}: {Math.round((stats.routeSeconds[rt] ?? 0) / 60)}m
                  </Text>
                </View>
              ))}
            </View>
          </LiquidGlassSurface>

          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Auto Volume & Focus Modes
            </Text>
            {lockInRules.map((rule) => (
              <View
                key={rule.id}
                style={[styles.ruleBox, { backgroundColor: theme.surfaceAlt }]}
              >
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13 }}>
                      {rule.name}
                    </Text>
                    <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                      {rule.routeMatch.toUpperCase()} • Max {Math.round(rule.volumeCeiling * 100)}%
                    </Text>
                  </View>
                  <Switch
                    value={rule.enabled}
                    onValueChange={() => {
                      hapticSnap();
                      toggleLockInRule(rule.id);
                    }}
                    trackColor={{ true: theme.accent, false: theme.knobTrack }}
                  />
                </View>
                <View style={styles.pillRow}>
                  {[0.5, 0.65, 0.8, 0.95].map((cap) => {
                    const active = Math.abs(rule.volumeCeiling - cap) < 0.02;
                    return (
                      <Pressable
                        key={cap}
                        onPress={() => {
                          hapticSnap();
                          updateLockInRule(rule.id, { volumeCeiling: cap });
                        }}
                        style={[
                          styles.pill,
                          {
                            backgroundColor: active ? activePillBg : theme.surface,
                            borderColor: active ? activePillBg : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: active ? activePillText : theme.text,
                            fontSize: 10,
                            fontWeight: '800',
                          }}
                        >
                          Max {Math.round(cap * 100)}%
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </LiquidGlassSurface>

          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Skip Heatmap</Text>
            <View style={styles.heatmapRow}>
              {stats.skipHeatmapBuckets.map((count, i) => {
                const heightPct = Math.max(12, Math.round((count / maxSkipBucket) * 100));
                return (
                  <View key={HEATMAP_LABELS[i]} style={styles.heatmapCol}>
                    <Text style={{ color: theme.textMuted, fontSize: 10, fontWeight: '700' }}>
                      {count}
                    </Text>
                    <View style={[styles.heatmapTrack, { backgroundColor: theme.knobTrack }]}>
                      <View
                        style={[
                          styles.heatmapBar,
                          {
                            height: `${heightPct}%`,
                            backgroundColor: count > 0 ? theme.accent : theme.border,
                          },
                        ]}
                      />
                    </View>
                    <Text style={{ color: theme.textMuted, fontSize: 9, fontWeight: '700' }}>
                      {HEATMAP_LABELS[i]}
                    </Text>
                  </View>
                );
              })}
            </View>
          </LiquidGlassSurface>

          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Listening Receipt</Text>
              <Pressable onPress={() => resetListeningStats()}>
                <Text style={{ color: theme.danger, fontSize: 11, fontWeight: '800' }}>Reset</Text>
              </Pressable>
            </View>
            <View style={[styles.receiptBox, { backgroundColor: theme.surfaceAlt }]}>
              <Text
                selectable
                style={{
                  color: theme.text,
                  fontFamily: 'monospace',
                  fontSize: 10.5,
                  lineHeight: 15,
                }}
              >
                {receiptText}
              </Text>
            </View>
          </LiquidGlassSurface>
        </ScrollView>
      )}

      {/* ================================================================== */}
      {/* CATEGORY 7: SYNCED LYRICS                                          */}
      {/* ================================================================== */}
      {activeCategory === 'lyrics' && (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={1}>
                  {trackTitle}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                  {lyricSource
                    ? lyricSource === 'local'
                      ? 'Saved Offline'
                      : 'Online Synced'
                    : 'No lyrics loaded'}
                </Text>
              </View>
              <View style={styles.rowGap}>
                {lyricSource === 'online' && currentTrack ? (
                  <Pressable
                    onPress={handleSaveLrcToDisk}
                    style={[styles.actionBtn, { backgroundColor: theme.accent }]}
                  >
                    <Download size={13} color={accentBtnText} />
                    <Text style={{ color: accentBtnText, fontWeight: '800', fontSize: 11 }}>
                      Save
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={fetchOnlineLyrics}
                  style={[
                    styles.pill,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 11 }}>
                    {loadingLyrics ? 'Searching...' : 'Find Lyrics'}
                  </Text>
                </Pressable>
              </View>
            </View>
          </LiquidGlassSurface>

          {loadingLyrics ? (
            <ActivityIndicator color={theme.accent} style={{ marginTop: 32 }} />
          ) : lyrics.length === 0 ? (
            <LiquidGlassSurface radius={22} contentStyle={styles.card}>
              <Text style={{ color: theme.textMuted, lineHeight: 20, fontSize: 13 }}>
                Tap "Find Lyrics" to fetch synced lyrics online, then save them offline so they show
                up right on the Player.
              </Text>
            </LiquidGlassSurface>
          ) : (
            lyrics.map((line, idx) => {
              const active = idx === activeLyricIdx;
              return (
                <Pressable
                  key={`${line.timeMs}-${idx}`}
                  onPress={() => {
                    hapticSnap();
                    if (line.timeMs >= 0) audioEngine.seekTo(line.timeMs);
                  }}
                  style={{ paddingVertical: 6 }}
                >
                  <Text
                    style={{
                      color: active ? theme.accent : theme.textMuted,
                      fontSize: active ? 20 : 15,
                      fontWeight: active ? '900' : '500',
                    }}
                  >
                    {line.text}
                  </Text>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      )}

      {/* ================================================================== */}
      {/* CATEGORY 8: SPEED, A-B LOOP & BPM                                  */}
      {/* ================================================================== */}
      {activeCategory === 'speed' && (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Speed & Pitch</Text>
              <Pressable onPress={() => applyTempoAndPitch(1.0, 0, false)}>
                <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 11 }}>Reset</Text>
              </Pressable>
            </View>

            <View style={styles.switchRow}>
              <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '600' }}>
                Vinyl Mode (Pitch linked to speed)
              </Text>
              <Switch
                value={varispeedLinked}
                onValueChange={(v) => applyTempoAndPitch(speed, pitchSemitones, v)}
                trackColor={{ true: theme.accent, false: theme.knobTrack }}
              />
            </View>

            <View style={styles.pillRow}>
              {SPEED_STEPS.map((s) => {
                const active = speed === s;
                return (
                  <Pressable
                    key={s}
                    onPress={() => applyTempoAndPitch(s, pitchSemitones, varispeedLinked)}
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
                        fontWeight: '800',
                        fontSize: 11,
                      }}
                    >
                      {s}x
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </LiquidGlassSurface>

          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Loop Section (A-B Repeat)</Text>
            <View style={styles.pillRow}>
              <Pressable
                onPress={() => {
                  hapticSnap();
                  setPointA(positionMs);
                }}
                style={[
                  styles.pill,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>
                  A ({pointA !== null ? formatDurationMs(pointA) : '--:--'})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticSnap();
                  setPointB(positionMs);
                }}
                style={[
                  styles.pill,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>
                  B ({pointB !== null ? formatDurationMs(pointB) : '--:--'})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticTap();
                  setPointA(null);
                  setPointB(null);
                }}
                style={[
                  styles.pill,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Text style={{ color: theme.danger, fontWeight: '700', fontSize: 12 }}>Clear</Text>
              </Pressable>
            </View>
          </LiquidGlassSurface>

          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Skip Intro/Outro & Bookmarks
            </Text>
            <View style={styles.pillRow}>
              <Pressable
                onPress={() => {
                  if (!currentTrack) return;
                  hapticSnap();
                  setTrackTrim(currentTrack.id, { ...currentTrim, introSkipMs: positionMs });
                  flash(`Start set to ${formatDurationMs(positionMs)}`);
                }}
                style={[
                  styles.pill,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 11 }}>
                  Start (
                  {currentTrim?.introSkipMs ? formatDurationMs(currentTrim.introSkipMs) : '0:00'})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (!currentTrack) return;
                  hapticSnap();
                  setTrackTrim(currentTrack.id, { ...currentTrim, outroStopMs: positionMs });
                  flash(`End set to ${formatDurationMs(positionMs)}`);
                }}
                style={[
                  styles.pill,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 11 }}>
                  End ({currentTrim?.outroStopMs ? formatDurationMs(currentTrim.outroStopMs) : 'End'})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (!currentTrack) return;
                  hapticMedium();
                  addBookmark(currentTrack, positionMs);
                  flash(`Bookmarked @ ${formatDurationMs(positionMs)}`);
                }}
                style={[styles.pill, { backgroundColor: theme.accent, borderColor: theme.accent }]}
              >
                <Text style={{ color: dspThemeTokens.accentText, fontWeight: '800', fontSize: 11 }}>
                  + Bookmark
                </Text>
              </Pressable>
            </View>
          </LiquidGlassSurface>

          <LiquidGlassSurface radius={22} contentStyle={styles.card}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={[styles.cardTitle, { color: theme.text }]}>Beat Counter (BPM)</Text>
                <Text style={{ color: theme.accent, fontWeight: '900', fontSize: 22 }}>
                  {bpm ? `${bpm} BPM` : '-- BPM'}
                </Text>
              </View>
              <Pressable
                onPress={handleTapBpm}
                style={[styles.tapBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={{ color: accentBtnText, fontWeight: '900', fontSize: 13 }}>
                  TAP BEAT
                </Text>
              </Pressable>
            </View>
          </LiquidGlassSurface>
        </ScrollView>
      )}

      <OnboardingModal visible={showOnboarding} onComplete={() => setShowOnboarding(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 16, paddingTop: 10 },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  backCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageTitle: { fontSize: 24, fontWeight: '900', letterSpacing: -0.4 },
  versionBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  hubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  hubIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  banner: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
  },
  scrollContent: { paddingBottom: 165, gap: 12 },
  groupLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginTop: 6,
    marginLeft: 4,
  },
  card: { padding: 15, gap: 13 },
  cardTitle: { fontSize: 14.5, fontWeight: '800' },
  rowTitle: { fontSize: 13.5, fontWeight: '700' },
  rowSub: { fontSize: 11.5, marginTop: 2 },
  titleWithIcon: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  rowGap: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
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
    paddingVertical: 6,
  },
  themeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  themeSwatchCard: {
    width: '48.6%',
    borderRadius: 16,
    padding: 12,
    gap: 8,
  },
  swatchDotsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatchDot: { width: 14, height: 14, borderRadius: 7 },
  swatchCheck: {
    marginLeft: 'auto',
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eqLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignSelf: 'flex-start',
  },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 12.5,
  },
  bentoRow: { flexDirection: 'row', gap: 12 },
  bentoTile: { padding: 14, gap: 10 },
  bentoLabel: { fontSize: 12, fontWeight: '700', lineHeight: 16 },
  bentoBigNum: { fontSize: 28, fontWeight: '900', letterSpacing: -0.5 },
  ringCenter: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  darkBadgeCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ruleBox: { borderRadius: 16, padding: 12, gap: 8 },
  heatmapRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: 96,
    gap: 8,
  },
  heatmapCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    height: '100%',
    justifyContent: 'flex-end',
  },
  heatmapTrack: { width: '100%', flex: 1, borderRadius: 8, justifyContent: 'flex-end', overflow: 'hidden' },
  heatmapBar: { width: '100%', borderRadius: 8 },
  receiptBox: { borderRadius: 14, padding: 12 },
  tapBtn: { borderRadius: 16, paddingHorizontal: 20, paddingVertical: 14 },
});