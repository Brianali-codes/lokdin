// src/app/player.tsx
import type BottomSheet from '@gorhom/bottom-sheet';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, usePathname, useRouter } from 'expo-router';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Cpu,
  Disc3,
  Equal,
  FastForward,
  Flame,
  Headphones,
  Infinity as InfinityIcon,
  Info,
  ListMusic,
  ListPlus,
  ListStart,
  MessageSquareQuote,
  Moon,
  MoreHorizontal,
  Palette,
  Pause,
  Play,
  Power,
  Radio,
  Repeat,
  Repeat1,
  Rewind,
  Share2,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Volume1,
  Volume2,
  Wand2,
  Waves
} from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeOut,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { audioEngine } from '../audio/engine';
import { fetchAndCacheLyrics, loadOfflineLyrics } from "../audio/lyricsHelper";
import type {
  AudioInfoSnapshot,
  BluetoothCodecInfo,
  FadeCurveType,
  PlaybackSnapshot,
} from '../audio/engineContract';
import { type LrcLine, parseLrc } from '../audio/libraryUtils';
import { useSyncedAudioLevels } from '../audio/visualizerEngine';
import { BitChordContextMenu } from '../components/BitChordContextMenu';
import { FocusLyricsView } from '../components/FocusLyricsView';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { MOTION, SpringPressable } from '../components/MotionPrimitives';
import { PlayEffectsSheet } from '../components/PlayEffectsSheet';
import { PlayerArtworkStage } from '../components/PlayerArtworkStage';
import { PlayerStyleSheetModal } from '../components/PlayerStyleSheetModal';
import { SyncedVisualizer } from '../components/SyncedVisualizer';
import { PlayingEqBadge } from '../components/PlayingEqBadge';
import { SwipeableTrackRow } from '../components/SwipeableTrackRow';
import { TrackArtwork } from '../components/TrackArtwork';
import { useLokdinApp } from '../context/LokdinAppContext';
import { useAppearance } from '../theme/appearanceStore';
import { getAdaptiveTrackAccent } from '../theme/adaptiveAccent';
import { type ArtworkStyle, usePlayerStyle } from '../theme/playerStyleStore';
import { getLokdinTheme, type ThemeId, THEMES } from '../theme/themes';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';

const SCREEN_H = Dimensions.get('window').height;
const HERO_ART_H = Math.round(SCREEN_H * 0.43);
const WAVE_BARS = 38;

const STAGE_CYCLE: ArtworkStyle[] = ['dissolve', 'framed', 'vinyl', 'cd', 'orb'];
const STAGE_NAMES: Record<ArtworkStyle, string> = {
  dissolve: 'Full-Bleed Artwork',
  framed: 'Framed Studio Card',
  vinyl: 'Vinyl Turntable',
  cd: 'Spinning CD',
  orb: 'Pulse Orb',
  cassette: 'Cassette',
  jewel: 'Jewel Case',
};

const backdropArtCache = new Map<string, string | null>();

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatRemaining(posMs: number, durMs: number): string {
  const remSec = Math.max(0, Math.floor((durMs - posMs) / 1000));
  const mins = Math.floor(remSec / 60);
  const secs = remSec % 60;
  return `-${mins}:${secs.toString().padStart(2, '0')}`;
}

function buildTrackWaveform(seedStr: string, count: number): number[] {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    const raw = (Math.abs(h) % 100) / 100;
    const envelope = Math.sin((i / (count - 1)) * Math.PI);
    const val = 0.22 + raw * 0.65 * (0.45 + 0.55 * envelope);
    bars.push(Math.max(0.18, Math.min(1, val)));
  }
  return bars;
}

const MinimalThickBar = memo(function MinimalThickBar({
  ratio,
  height = 6,
  fillColor,
  trackColor,
  onChangeRatio,
  onCommitRatio,
}: {
  ratio: number;
  height?: number;
  fillColor: string;
  trackColor: string;
  onChangeRatio?: (r: number) => void;
  onCommitRatio: (r: number) => void;
}) {
  const [barW, setBarW] = useState(1);
  const [dragR, setDragR] = useState<number | null>(null);
  const displayR = dragR !== null ? dragR : Math.max(0, Math.min(1, ratio));

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .onBegin((e) => {
        hapticSnap();
        const r = Math.max(0, Math.min(1, e.x / barW));
        setDragR(r);
        onChangeRatio?.(r);
      })
      .onUpdate((e) => {
        const r = Math.max(0, Math.min(1, e.x / barW));
        setDragR(r);
        onChangeRatio?.(r);
      })
      .onEnd((e) => {
        const r = Math.max(0, Math.min(1, e.x / barW));
        onCommitRatio(r);
        setDragR(null);
      })
      .onFinalize(() => setDragR(null));

    const tap = Gesture.Tap()
      .runOnJS(true)
      .onEnd((e) => {
        hapticSnap();
        const r = Math.max(0, Math.min(1, e.x / barW));
        onCommitRatio(r);
      });

    return Gesture.Race(pan, tap);
  }, [barW, onChangeRatio, onCommitRatio]);

  return (
    <GestureDetector gesture={gesture}>
      <View
        onLayout={(e) => setBarW(Math.max(1, e.nativeEvent.layout.width))}
        style={styles.barHitArea}
      >
        <View
          style={[
            styles.barTrack,
            {
              height: dragR !== null ? height + 2 : height,
              borderRadius: height,
              backgroundColor: trackColor,
            },
          ]}
        >
          <View
            style={[
              styles.barFill,
              {
                width: `${Math.round(displayR * 100)}%`,
                backgroundColor: fillColor,
                borderRadius: height,
              },
            ]}
          />
        </View>
      </View>
    </GestureDetector>
  );
});

const WaveformScrubber = memo(function WaveformScrubber({
  trackKey,
  ratio,
  accent,
  unplayedColor,
  onCommitRatio,
}: {
  trackKey: string;
  ratio: number;
  accent: string;
  unplayedColor: string;
  onCommitRatio: (r: number) => void;
}) {
  const [barW, setBarW] = useState(1);
  const [dragR, setDragR] = useState<number | null>(null);
  const displayR = dragR !== null ? dragR : Math.max(0, Math.min(1, ratio));
  const bars = useMemo(() => buildTrackWaveform(trackKey, WAVE_BARS), [trackKey]);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .onBegin((e) => {
        hapticSnap();
        setDragR(Math.max(0, Math.min(1, e.x / barW)));
      })
      .onUpdate((e) => {
        setDragR(Math.max(0, Math.min(1, e.x / barW)));
      })
      .onEnd((e) => {
        onCommitRatio(Math.max(0, Math.min(1, e.x / barW)));
        setDragR(null);
      })
      .onFinalize(() => setDragR(null));

    const tap = Gesture.Tap()
      .runOnJS(true)
      .onEnd((e) => {
        hapticSnap();
        onCommitRatio(Math.max(0, Math.min(1, e.x / barW)));
      });

    return Gesture.Race(pan, tap);
  }, [barW, onCommitRatio]);

  const activeIdx = Math.floor(displayR * WAVE_BARS);

  return (
    <GestureDetector gesture={gesture}>
      <View
        onLayout={(e) => setBarW(Math.max(1, e.nativeEvent.layout.width))}
        style={styles.waveHitArea}
      >
        {bars.map((amp, i) => {
          const played = i <= activeIdx;
          return (
            <View
              key={i}
              style={[
                styles.waveBar,
                {
                  height: Math.max(5, Math.round(amp * 30)),
                  backgroundColor: played ? accent : unplayedColor,
                  opacity: played ? 0.96 : 0.72,
                },
              ]}
            />
          );
        })}
      </View>
    </GestureDetector>
  );
});

export default function LokdinPlayerScreen() {
  const router = useRouter();
  const isFocused = usePathname() === '/player';
  const syncInFlightRef = useRef(false);
  const insets = useSafeAreaInsets();
  const {
    theme: baseTheme,
    themeId,
    setThemeId,
    allTracks,
    currentTrack,
    setCurrentTrack,
    queue,
    setQueue,
    removeFromQueue,
    playTrackFromList,
    playNext,
    addToQueue,
    playlists,
    toggleFavorite,
    trackTrims,
    recordSkipEvent,
  } = useLokdinApp();

  const { colorMode, setColorMode, glass } = useAppearance();
  const { playerStyle, updatePlayerStyle } = usePlayerStyle();
  const theme = useMemo(() => {
    if (!playerStyle.adaptiveAccent) return baseTheme;
    const adaptive = getAdaptiveTrackAccent(currentTrack, baseTheme.isLight);
    return adaptive ? { ...baseTheme, accent: adaptive.accent, accentSecondary: adaptive.accentSecondary } : baseTheme;
  }, [baseTheme, currentTrack, playerStyle.adaptiveAccent]);

  const effectsSheetRef = useRef<BottomSheet>(null);
  const [viewMode, setViewMode] = useState<'player' | 'lyrics' | 'queue'>('player');
  const [showPlayerStudio, setShowPlayerStudio] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const zenOpacity = useSharedValue(1);
  useEffect(() => { zenOpacity.value = withTiming(zenMode ? 0 : 1, { duration: 240 }); }, [zenMode, zenOpacity]);
  const zenChromeStyle = useAnimatedStyle(() => ({ opacity: zenOpacity.value }));

  const [showContextMenu, setShowContextMenu] = useState(false);
  const [showQuickDsp, setShowQuickDsp] = useState(false);
  const [showAudioInfoModal, setShowAudioInfoModal] = useState(false);
  const [showThemesModal, setShowThemesModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [dspBypass, setDspBypass] = useState(false);
  const [subBassOn, setSubBassOn] = useState(false);
  const [tubeWarmthOn, setTubeWarmthOn] = useState(false);
  const [reverbOn, setReverbOn] = useState(false);
  const [crossfeedOn, setCrossfeedOn] = useState(false);

  const [shuffleOn, setShuffleOn] = useState(false);
  const [repeatMode, setRepeatMode] = useState<0 | 1 | 2>(0);
  const [autoplayOn, setAutoplayOn] = useState(true);
  const [speed, setSpeed] = useState(1.0);
  const [pitchSemitones, setPitchSemitones] = useState(0);
  const [vinylMode, setVinylMode] = useState(false);
  const [crossfadeSec, setCrossfadeSec] = useState(0);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [volume, setVolume] = useState(0.85);

  const [playback, setPlayback] = useState<PlaybackSnapshot>({
    isPlaying: false,
    positionMs: 0,
    durationMs: 0,
    currentIndex: 0,
  });
  const [audioInfo, setAudioInfo] = useState<AudioInfoSnapshot | null>(null);
  const [btCodec, setBtCodec] = useState<BluetoothCodecInfo | null>(null);
  const [inlineLyrics, setInlineLyrics] = useState<LrcLine[]>([]);
  const [backdropUri, setBackdropUri] = useState<string | null>(currentTrack?.artworkUri ?? null);
  const autoXfTriggeredForRef = useRef<string | null>(null);
  const isMinimizingRef = useRef(false);

  // Live audio-synced spectrum & bass energy (runs only when needed on Player screen)
  const needsAudioSync =
    isFocused && viewMode === 'player' &&
    (playerStyle.visualizerMode !== 'off' || playerStyle.bassPulse);
  const audioFrame = useSyncedAudioLevels(
    needsAudioSync,
    playback.isPlaying,
    playerStyle.visualizerSensitivity
  );

  // Maximize / Minimize Choreography
  const dismissY = useSharedValue(0);
  const stageScale = useSharedValue(0.94);
  const stageOpacity = useSharedValue(0);

  useFocusEffect(
    useCallback(() => {
      isMinimizingRef.current = false;
      dismissY.value = 44;
      stageScale.value = 0.94;
      stageOpacity.value = 0;

      dismissY.value = withSpring(0, MOTION.sheet);
      stageScale.value = withSpring(1, MOTION.sheet);
      stageOpacity.value = withTiming(1, { duration: 220 });
    }, [dismissY, stageScale, stageOpacity])
  );

  const minimizePlayer = useCallback(() => {
    if (isMinimizingRef.current) return;
    isMinimizingRef.current = true;
    hapticTap();
    dismissY.value = withTiming(160, { duration: 170, easing: Easing.out(Easing.quad) });
    stageScale.value = withTiming(0.92, { duration: 170 });
    stageOpacity.value = withTiming(0, { duration: 150 });
    setTimeout(() => {
      router.push('/');
    }, 155);
  }, [dismissY, stageScale, stageOpacity, router]);

  const dragDismissGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([10, 10])
        .failOffsetX([-20, 20])
        .runOnJS(true)
        .onUpdate((e) => {
          dismissY.value = Math.max(0, Math.min(280, e.translationY));
        })
        .onEnd((e) => {
          if (e.translationY > 95 || e.velocityY > 750) {
            minimizePlayer();
          } else {
            dismissY.value = withSpring(0, MOTION.sheet);
          }
        })
        .onFinalize(() => {
          if (!isMinimizingRef.current) {
            dismissY.value = withSpring(0, MOTION.sheet);
          }
        }),
    [dismissY, minimizePlayer]
  );

  const stageAnimStyle = useAnimatedStyle(() => {
    const dragScale = interpolate(dismissY.value, [0, 260], [1, 0.9], Extrapolation.CLAMP);
    const dragRadius = interpolate(dismissY.value, [0, 24], [0, 32], Extrapolation.CLAMP);
    const dragOpacity = interpolate(dismissY.value, [0, 260], [1, 0.72], Extrapolation.CLAMP);
    return {
      opacity: stageOpacity.value * dragOpacity,
      borderRadius: dragRadius,
      transform: [
        { translateY: dismissY.value },
        { scale: stageScale.value * dragScale },
      ],
    };
  });

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 1800);
  }, []);

  const cycleArtworkStage = useCallback(() => {
    const idx = STAGE_CYCLE.indexOf(playerStyle.artworkStyle);
    const next = STAGE_CYCLE[(idx + 1) % STAGE_CYCLE.length];
    updatePlayerStyle({ artworkStyle: next });
    flashToast(STAGE_NAMES[next]);
  }, [playerStyle.artworkStyle, updatePlayerStyle, flashToast]);

  useEffect(() => {
    if (currentTrack?.artworkUri) {
      setBackdropUri(currentTrack.artworkUri);
      return;
    }
    const uri = currentTrack?.uri;
    if (!uri) {
      setBackdropUri(null);
      return;
    }
    if (backdropArtCache.has(uri)) {
      setBackdropUri(backdropArtCache.get(uri) ?? null);
      return;
    }
    let active = true;
    audioEngine
      .getEmbeddedArtworkBase64(uri)
      .then((b64) => {
        const dataUri = b64 ? `data:image/jpeg;base64,${b64}` : null;
        backdropArtCache.set(uri, dataUri);
        if (active) setBackdropUri(dataUri);
      })
      .catch(() => {
        if (active) setBackdropUri(null);
      });
    return () => {
      active = false;
    };
  }, [currentTrack?.uri, currentTrack?.artworkUri]);

  const syncState = useCallback(async () => {
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    try {
    const pb = await audioEngine.getPlaybackSnapshot();
    setPlayback(pb);

    if (queue.length > 0 && pb.currentIndex >= 0 && pb.currentIndex < queue.length) {
      const active = queue[pb.currentIndex];
      if (active && active.id !== currentTrack?.id) {
        autoXfTriggeredForRef.current = null;
        setCurrentTrack(active);
      }
    }

    if (currentTrack && pb.isPlaying) {
      const outro = trackTrims[currentTrack.id]?.outroStopMs;
      if (outro && outro > 0 && pb.positionMs >= outro) {
        await audioEngine.skipNext();
        return;
      }
      const xfMs = audioEngine.getCrossfadeMs();
      const dur = pb.durationMs || currentTrack.durationMs || 0;
      const hasNext = queue.length > 0 && pb.currentIndex < queue.length - 1;
      if (
        xfMs > 100 &&
        hasNext &&
        repeatMode !== 1 &&
        dur > xfMs + 2000 &&
        dur - pb.positionMs <= xfMs &&
        autoXfTriggeredForRef.current !== currentTrack.id
      ) {
        autoXfTriggeredForRef.current = currentTrack.id;
        await audioEngine.skipNext();
      }
    }
    } finally { syncInFlightRef.current = false; }
  }, [queue, currentTrack, setCurrentTrack, trackTrims, repeatMode]);

  useEffect(() => {
    syncState();
    const id = setInterval(syncState, isFocused ? 350 : 1800);
    return () => clearInterval(id);
  }, [syncState, isFocused]);
  useEffect(() => { if (!isFocused) return; audioEngine.getAudioInfo().then(setAudioInfo).catch(() => {}); const id = setInterval(() => { audioEngine.getAudioInfo().then(setAudioInfo).catch(() => {}); }, 4000); return () => clearInterval(id); }, [isFocused, currentTrack?.id]);

  useEffect(() => {
    if (sleepRemainingSec === null) return;
    if (sleepRemainingSec <= 0) {
      audioEngine.setFadeRamp(0, 1500, 'equal_power');
      setTimeout(() => audioEngine.pause(), 1500);
      setSleepRemainingSec(null);
      flashToast('Sleep timer finished');
      return;
    }
    const t = setTimeout(() => setSleepRemainingSec((s) => (s !== null ? s - 1 : null)), 1000);
    return () => clearTimeout(t);
  }, [sleepRemainingSec, flashToast]);

  useEffect(() => {
    if (!showAudioInfoModal && !showQuickDsp) return;
    audioEngine.getBluetoothCodecInfo().then(setBtCodec).catch(() => {});
  }, [showAudioInfoModal, showQuickDsp]);

  useEffect(() => { let active = true; if (!currentTrack) { setInlineLyrics([]); return; } loadOfflineLyrics(currentTrack).then((res) => { if (active) setInlineLyrics(res ? res.lines : []); }); return () => { active = false; }; }, [currentTrack?.id, viewMode, isFocused]);

  const activeLyricIdx = useMemo(() => {
    let idx = -1;
    for (let i = 0; i < inlineLyrics.length; i++) {
      if (inlineLyrics[i].timeMs >= 0 && inlineLyrics[i].timeMs <= playback.positionMs) {
        idx = i;
      }
    }
    return idx;
  }, [inlineLyrics, playback.positionMs]);

  const currentLyricText =
    activeLyricIdx >= 0 ? inlineLyrics[activeLyricIdx]?.text : 'Lyrics';

  const isFav = useMemo(() => {
    if (!currentTrack) return false;
    return playlists.find((p) => p.id === 'pl_favorites')?.trackIds.includes(currentTrack.id) ?? false;
  }, [playlists, currentTrack]);

  // Sync Favorite & Shuffle with Android Notification
  useEffect(() => {
    audioEngine.setFavoriteState?.(isFav);
  }, [isFav, currentTrack?.id]);
  useEffect(() => {
    audioEngine.setShuffleEnabled?.(shuffleOn);
  }, [shuffleOn]);
  useEffect(() => {
    if (!isFocused) return;
    const id = setInterval(async () => {
      const uri = await audioEngine.consumeFavoriteToggle?.();
      if (uri && currentTrack) toggleFavorite(currentTrack.id);
    }, 600);
    return () => clearInterval(id);
  }, [isFocused, currentTrack, toggleFavorite]);

  const activeDurationMs = playback.durationMs || currentTrack?.durationMs || 0;
  const progressRatio = activeDurationMs > 0 ? playback.positionMs / activeDurationMs : 0;

  const signalChainLabel = useMemo(() => {
    const rate = audioInfo
      ? `${(audioInfo.outputSampleRateHz / 1000).toFixed(
          audioInfo.outputSampleRateHz % 1000 === 0 ? 0 : 1
        )}kHz`
      : '48kHz';
    const btTag = btCodec?.connected ? ` · ${btCodec.codecName}` : '';
    const dspTag = dspBypass ? 'BYPASS' : '64-BIT DSP';
    return `${rate}${btTag} · ${dspTag}`;
  }, [audioInfo, btCodec, dspBypass]);

  const upNextList = useMemo(() => {
    const src = queue.length > 0 ? queue : allTracks;
    if (src.length === 0) return [];
    const curIdx = currentTrack ? src.findIndex((t) => t.id === currentTrack.id) : -1;
    const start = curIdx >= 0 ? curIdx + 1 : 0;
    const slice = src.slice(start, start + 14);
    return slice.length > 0 ? slice : src.slice(0, 14);
  }, [queue, allTracks, currentTrack]);

  const moveQueueItem = useCallback((fromIdx: number, delta: number) => {
    const src = queue.length > 0 ? [...queue] : [...allTracks];
    const toIdx = fromIdx + delta;
    if (fromIdx < 0 || toIdx < 0 || toIdx >= src.length) return;
    hapticSnap();
    const [item] = src.splice(fromIdx, 1);
    src.splice(toIdx, 0, item);
    setQueue(src);
  }, [queue, allTracks, setQueue]);

  const handleTogglePlay = useCallback(async () => {
    hapticMedium();
    if (playback.isPlaying) await audioEngine.pause();
    else await audioEngine.play();
    await syncState();
  }, [playback.isPlaying, syncState]);

  const handleSkipNext = useCallback(async () => {
    hapticTap();
    if (currentTrack && activeDurationMs > 0) {
      recordSkipEvent(currentTrack, playback.positionMs, activeDurationMs);
    }
    await audioEngine.skipNext();
    await syncState();
  }, [currentTrack, activeDurationMs, playback.positionMs, recordSkipEvent, syncState]);

  const handleSkipPrev = useCallback(async () => {
    hapticTap();
    await audioEngine.skipPrevious();
    await syncState();
  }, [syncState, isFocused]);
  useEffect(() => { if (!isFocused) return; audioEngine.getAudioInfo().then(setAudioInfo).catch(() => {}); const id = setInterval(() => { audioEngine.getAudioInfo().then(setAudioInfo).catch(() => {}); }, 4000); return () => clearInterval(id); }, [isFocused, currentTrack?.id]);

  const handleSeekRatio = useCallback(
    async (r: number) => {
      if (activeDurationMs <= 0) return;
      await audioEngine.seekTo(Math.round(r * activeDurationMs));
      await syncState();
    },
    [activeDurationMs, syncState]
  );

  const handleVolumeChange = useCallback((r: number) => {
    setVolume(r);
    audioEngine.setSoftwareVolume(r);
  }, []);

  const handleSetRepeatMode = useCallback(
    (mode: 0 | 1 | 2) => {
      setRepeatMode(mode);
      audioEngine.setRepeatMode(mode);
      flashToast(mode === 0 ? 'Repeat Off' : mode === 1 ? 'Repeat One' : 'Repeat All');
    },
    [flashToast]
  );

  const handleChangeSpeedPitch = useCallback(
    (nextSpeed: number, nextPitch: number, nextVinyl: boolean) => {
      setSpeed(nextSpeed);
      setPitchSemitones(nextPitch);
      setVinylMode(nextVinyl);
      const pitchRatio = nextVinyl ? nextSpeed : Math.pow(2, nextPitch / 12);
      audioEngine.setPlaybackSpeed(nextSpeed, Math.max(0.5, Math.min(2.0, pitchRatio)));
    },
    []
  );

  const handleChangeCrossfade = useCallback(
    (sec: number, curve: FadeCurveType) => {
      setCrossfadeSec(sec);
      audioEngine.setCrossfade(sec * 1000, curve);
      flashToast(sec === 0 ? 'Gapless playback' : `Crossfade: ${sec}s overlap`);
    },
    [flashToast]
  );

  const toggleDspBypass = useCallback(async () => {
    hapticSnap();
    const next = !dspBypass;
    setDspBypass(next);
    await audioEngine.setDspBypass(next, true);
    flashToast(next ? 'DSP Bypassed (Flat)' : '64-Bit DSP Active');
  }, [dspBypass, flashToast]);

  const toggleSubBass = useCallback(async () => {
    hapticSnap();
    const next = !subBassOn;
    setSubBassOn(next);
    await audioEngine.setSubBassSynth({
      drive: next ? 0.55 : 0,
      subMix: next ? 0.42 : 0,
      cutoffHz: 75,
    });
    flashToast(next ? 'Sub-Bass Synth ON' : 'Sub-Bass Synth OFF');
  }, [subBassOn, flashToast]);

  const toggleTubeWarmth = useCallback(async () => {
    hapticSnap();
    const next = !tubeWarmthOn;
    setTubeWarmthOn(next);
    await audioEngine.setAnalogColor({
      tubeDrive: next ? 0.45 : 0,
      tapeDrive: next ? 0.25 : 0,
      exciterMix: next ? 0.18 : 0,
    });
    flashToast(next ? 'Tube Warmth ON' : 'Analog Color OFF');
  }, [tubeWarmthOn, flashToast]);

  const toggleReverb = useCallback(async () => {
    hapticSnap();
    const next = !reverbOn;
    setReverbOn(next);
    await audioEngine.setReverb({
      enabled: next,
      roomSize: 0.62,
      damping: 0.48,
      wetMix: 0.26,
      width: 0.85,
    });
    flashToast(next ? 'Studio Room Reverb ON' : 'Reverb OFF');
  }, [reverbOn, flashToast]);

  const toggleCrossfeed = useCallback(async () => {
    hapticSnap();
    const next = !crossfeedOn;
    setCrossfeedOn(next);
    await audioEngine.setSpatialFx({
      crossfeedAmount: next ? 0.55 : 0,
      haasMs: 0,
      invertL: false,
      invertR: false,
    });
    flashToast(next ? 'Headphone Crossfeed ON' : 'Crossfeed OFF');
  }, [crossfeedOn, flashToast]);

  const bottomPad = Math.max(18, insets.bottom + 10);

  const isLight = theme.isLight;
  const subtleTrack = isLight ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.22)';
  const subtlePillBg = isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.10)';
  const activeCapsuleBg = isLight ? theme.text : 'rgba(255,255,255,0.88)';
  const activeCapsuleIcon = isLight ? theme.bg : '#111111';
  const accentBtnText = isLight ? '#FFFFFF' : '#090B0E';

  const dissolveOverlay: [string, string, string] = isLight
    ? [`${theme.bg}33`, `${theme.bg}CC`, `${theme.bg}FA`]
    : playerStyle.backdropStyle === 'vignette'
    ? ['rgba(0,0,0,0.58)', `${theme.bg}DC`, theme.bg]
    : ['rgba(10,12,11,0.34)', `${theme.bg}C4`, `${theme.bg}F5`];

  const heroBottomOverlay: [string, string, string] = isLight
    ? ['transparent', `${theme.bg}BF`, theme.bg]
    : ['transparent', `${theme.bg}BA`, theme.bg];

  const isFullBleed = isFocused && viewMode === 'player' && playerStyle.artworkStyle === 'dissolve';
  const handleBarColor = isFullBleed
    ? 'rgba(255,255,255,0.58)'
    : isLight
    ? 'rgba(0,0,0,0.26)'
    : 'rgba(255,255,255,0.42)';
  const playingFromColor = isFullBleed ? '#FFFFFF' : theme.textMuted;

  const showLinearVisualizer =
    isFocused && viewMode === 'player' &&
    !playerStyle.visualizerFullscreen && playerStyle.visualizerMode !== 'off' &&
    playerStyle.visualizerMode !== 'ring';

  return (
    <Animated.View style={[styles.root, { backgroundColor: theme.bg }, stageAnimStyle]}>
      {/* CUSTOMIZABLE BACKDROP (Blur / Vignette / Aura / Minimal) */}
      {playerStyle.backdropStyle === 'aura' ? (
        <LinearGradient
          colors={[`${theme.accent}44`, `${theme.accentSecondary}22`, theme.bg]}
          locations={[0, 0.45, 1]}
          style={StyleSheet.absoluteFill}
        />
      ) : playerStyle.backdropStyle !== 'minimal' && backdropUri ? (
        <Image
          source={{ uri: backdropUri }}
          style={[StyleSheet.absoluteFill, { opacity: isLight ? 0.42 : 0.85 }]}
          contentFit="cover"
          blurRadius={playerStyle.backdropStyle === 'vignette' ? 38 : 60}
          transition={380}
        />
      ) : (
        <LinearGradient
          colors={[`${theme.accent}20`, theme.bg, theme.bg]}
          style={StyleSheet.absoluteFill}
        />
      )}

      {playerStyle.backdropStyle !== 'minimal' && glass.enabled && Platform.OS !== 'android' && (
        <BlurView
          intensity={isLight ? 45 : 60}
          tint={isLight ? 'light' : 'dark'}
          style={StyleSheet.absoluteFill}
        />
      )}

      {playerStyle.backdropStyle !== 'minimal' && (
        <LinearGradient
          pointerEvents="none"
          colors={dissolveOverlay}
          locations={[0, 0.48, 1]}
          style={StyleSheet.absoluteFill}
        />
      )}

      {/* FULL-BLEED ARTWORK AT TOP WHEN IN DISSOLVE STAGE */}
      {isFullBleed && (
        <Animated.View
          entering={FadeIn.duration(240)}
          exiting={FadeOut.duration(160)}
          style={[styles.heroArtworkWrap, { height: HERO_ART_H + insets.top }]}
        >
          {backdropUri ? (
            <Image
              source={{ uri: backdropUri }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={280}
            />
          ) : (
            <LinearGradient
              colors={[`${theme.accent}55`, theme.surfaceAlt, theme.bg]}
              style={[StyleSheet.absoluteFill, styles.fallbackArtCenter]}
            >
              <Disc3 size={96} color={theme.textMuted} strokeWidth={1.3} />
            </LinearGradient>
          )}
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(0,0,0,0.48)', 'transparent']}
            style={styles.heroTopFade}
          />
          <LinearGradient
            pointerEvents="none"
            colors={heroBottomOverlay}
            locations={[0, 0.65, 1]}
            style={styles.heroBottomFade}
          />
        </Animated.View>
      )}

      {/* FOREGROUND CONTENT */}
      <View
        style={[
          styles.foreground,
          { paddingTop: insets.top + 8, paddingBottom: bottomPad },
        ]}
      >
        {/* DRAG-TO-MINIMIZE HANDLE */}
        <GestureDetector gesture={dragDismissGesture}>
          <Pressable onPress={minimizePlayer} style={styles.handleHit}>
            <View style={[styles.dragHandle, { backgroundColor: handleBarColor }]} />
            {isFocused && viewMode === 'player' && (
              <Text style={[styles.playingFromText, { color: playingFromColor }]}>
                Playing from Library
              </Text>
            )}
          </Pressable>
        </GestureDetector>

        {viewMode !== 'player' && (
          <Animated.View entering={FadeIn.duration(180)} style={styles.compactHeader}>
            <TrackArtwork
              uri={currentTrack?.uri}
              artworkUri={currentTrack?.artworkUri}
              size={46}
              borderRadius={10}
              theme={theme}
            />
            <View style={{ flex: 1 }}>
              <Text
                style={[styles.compactTitle, { color: theme.text, fontFamily: theme.fontFamily }]}
                numberOfLines={1}
              >
                {currentTrack?.title ?? 'No Song Playing'}
              </Text>
              <Text style={[styles.compactArtist, { color: theme.textMuted }]} numberOfLines={1}>
                {currentTrack?.artist ?? 'Library'}
              </Text>
            </View>
            <SpringPressable
              scaleTo={0.86}
              onPress={() => {
                if (!currentTrack) return;
                hapticMedium();
                toggleFavorite(currentTrack.id);
              }}
              style={styles.headerIconBtn}
            >
              <Star
                size={21}
                color={isFav ? theme.accent : theme.text}
                fill={isFav ? theme.accent : 'transparent'}
                strokeWidth={1.9}
              />
            </SpringPressable>
            <SpringPressable
              scaleTo={0.86}
              onPress={() => {
                hapticTap();
                if (viewMode === 'lyrics') router.push('/lyrics');
                else setShowContextMenu(true);
              }}
              style={styles.headerIconBtn}
            >
              {viewMode === 'lyrics' ? (
                <Share2 size={20} color={theme.text} strokeWidth={1.9} />
              ) : (
                <MoreHorizontal size={22} color={theme.text} strokeWidth={2.2} />
              )}
            </SpringPressable>
          </Animated.View>
        )}

        {toast && <Text style={[styles.toastText, { color: theme.accent }]}>{toast}</Text>}

        {isFocused && viewMode === 'player' && (
          <View style={{ flex: 1, justifyContent: 'flex-end', gap: 10 }}>
            {/* 5 CUSTOMIZABLE ARTWORK STAGES */}
            <PlayerArtworkStage
              styleSettings={playerStyle}
              audioFrame={audioFrame}
              isPlaying={playback.isPlaying}
              uri={currentTrack?.uri}
              artworkUri={currentTrack?.artworkUri}
              resolvedBackdropUri={backdropUri}
              theme={theme}
              onDoubleTap={cycleArtworkStage}
              onSingleTap={() => setZenMode((z) => !z)}
              onSwipeNext={handleSkipNext}
              onSwipePrev={handleSkipPrev}
            />

            {/* LIVE AUDIO-SYNCED VISUALIZER STRIP (Bars / Mirror / Wave / Dots) */}
            {showLinearVisualizer && (
              <SyncedVisualizer
                mode={playerStyle.visualizerMode}
                colorMode={playerStyle.visualizerColorMode}
                frame={audioFrame}
                accent={theme.accent}
                accentSecondary={theme.accentSecondary}
                neutralColor={theme.textMuted}
                height={36}
              />
            )}

            {/* Track Title + Studio Customize + Star + ⋯ */}
            <Animated.View pointerEvents={zenMode ? 'none' : 'auto'} style={[styles.titleRow, zenChromeStyle]}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text
                  style={[styles.songTitle, { color: theme.text, fontFamily: theme.fontFamily }]}
                  numberOfLines={1}
                >
                  {currentTrack?.title ?? 'No Song Playing'}
                </Text>
                <Text style={[styles.songArtist, { color: theme.textMuted }]} numberOfLines={1}>
                  {currentTrack?.artist ?? 'Pick a song from Library'}
                </Text>
              </View>

              <SpringPressable
                scaleTo={0.86}
                onPress={() => {
                  hapticTap();
                  setShowPlayerStudio(true);
                }}
                style={styles.headerIconBtn}
              >
                <Wand2 size={19} color={theme.accent} strokeWidth={2} />
              </SpringPressable>

              <SpringPressable
                scaleTo={0.86}
                onPress={() => {
                  if (!currentTrack) return;
                  hapticMedium();
                  toggleFavorite(currentTrack.id);
                  flashToast(isFav ? 'Removed from Favorites' : 'Added to Favorites');
                }}
                style={styles.headerIconBtn}
              >
                <Star
                  size={21}
                  color={isFav ? theme.accent : theme.text}
                  fill={isFav ? theme.accent : 'transparent'}
                  strokeWidth={1.9}
                />
              </SpringPressable>

              <SpringPressable
                scaleTo={0.86}
                onPress={() => {
                  hapticTap();
                  setShowContextMenu(true);
                }}
                style={styles.headerIconBtn}
              >
                <MoreHorizontal size={22} color={theme.text} strokeWidth={2.2} />
              </SpringPressable>
            </Animated.View>

            {/* Signal-Chain Pill + Quick Stage Cycle */}
            <View style={styles.signalRow}>
              <SpringPressable
                scaleTo={0.95}
                onPress={() => {
                  hapticTap();
                  setShowQuickDsp(true);
                }}
                style={[
                  styles.signalPill,
                  { backgroundColor: subtlePillBg, borderColor: theme.border },
                ]}
              >
                <View
                  style={[
                    styles.signalDot,
                    { backgroundColor: dspBypass ? theme.textMuted : theme.accent },
                  ]}
                />
                <Text style={[styles.signalText, { color: theme.text }]} numberOfLines={1}>
                  {signalChainLabel}
                </Text>
                <ChevronRight size={13} color={theme.textMuted} />
              </SpringPressable>

              <SpringPressable
                scaleTo={0.88}
                onPress={() => {
                  hapticSnap();
                  cycleArtworkStage();
                }}
                style={[
                  styles.vinylMiniToggle,
                  {
                    backgroundColor: subtlePillBg,
                    borderColor:
                      playerStyle.artworkStyle !== 'dissolve' ? theme.accent : theme.border,
                  },
                ]}
              >
                <Disc3
                  size={14}
                  color={
                    playerStyle.artworkStyle !== 'dissolve' ? theme.accent : theme.textMuted
                  }
                />
              </SpringPressable>
            </View>
          </View>
        )}

        {viewMode === 'lyrics' && (
          <FocusLyricsView
            lines={inlineLyrics}
            activeIndex={activeLyricIdx}
            lyricsGlow={playerStyle.lyricsGlow}
            track={currentTrack}
            onSeekTo={(ms) => audioEngine.seekTo(ms)}
            onFindLyrics={async () => { const res = await fetchAndCacheLyrics(currentTrack); if (res) setInlineLyrics(res.lines); }}
          />
        )}

        {viewMode === 'queue' && (
          <Animated.View entering={FadeIn.duration(200)} style={styles.queueWrap}>
            <View style={styles.capsuleRow}>
              <SpringPressable
                scaleTo={0.92}
                onPress={() => {
                  hapticSnap();
                  setShuffleOn((s) => !s);
                }}
                style={[
                  styles.modeCapsule,
                  { backgroundColor: shuffleOn ? activeCapsuleBg : subtlePillBg },
                ]}
              >
                <Shuffle
                  size={20}
                  color={shuffleOn ? activeCapsuleIcon : theme.text}
                  strokeWidth={2.2}
                />
              </SpringPressable>

              <SpringPressable
                scaleTo={0.92}
                onPress={() => {
                  hapticSnap();
                  const next = ((repeatMode + 1) % 3) as 0 | 1 | 2;
                  handleSetRepeatMode(next);
                }}
                style={[
                  styles.modeCapsule,
                  { backgroundColor: repeatMode > 0 ? activeCapsuleBg : subtlePillBg },
                ]}
              >
                {repeatMode === 1 ? (
                  <Repeat1 size={20} color={activeCapsuleIcon} strokeWidth={2.2} />
                ) : (
                  <Repeat
                    size={20}
                    color={repeatMode > 0 ? activeCapsuleIcon : theme.text}
                    strokeWidth={2.2}
                  />
                )}
              </SpringPressable>

              <SpringPressable
                scaleTo={0.92}
                onPress={() => {
                  hapticSnap();
                  setAutoplayOn((a) => !a);
                }}
                style={[
                  styles.modeCapsule,
                  { backgroundColor: autoplayOn ? activeCapsuleBg : subtlePillBg },
                ]}
              >
                <InfinityIcon
                  size={22}
                  color={autoplayOn ? activeCapsuleIcon : theme.text}
                  strokeWidth={2.2}
                />
              </SpringPressable>

              <SpringPressable
                scaleTo={0.92}
                onPress={() => {
                  hapticSnap();
                  const nextSec = crossfadeSec > 0 ? 0 : 4;
                  handleChangeCrossfade(nextSec, 'equal_power');
                }}
                style={[
                  styles.modeCapsule,
                  { backgroundColor: crossfadeSec > 0 ? activeCapsuleBg : subtlePillBg },
                ]}
              >
                <Disc3
                  size={20}
                  color={crossfadeSec > 0 ? activeCapsuleIcon : theme.text}
                  strokeWidth={2.2}
                />
              </SpringPressable>
            </View>

            <View style={styles.queueHeaderRow}>
              <View>
                <Text style={[styles.queueHeading, { color: theme.text }]}>Continue Playing</Text>
                <Text style={[styles.queueSubHeading, { color: theme.textMuted }]}>Up Next</Text>
              </View>
              <SpringPressable
                scaleTo={0.94}
                onPress={() => {
                  hapticTap();
                  effectsSheetRef.current?.snapToIndex(0);
                }}
                style={[styles.queueFxBtn, { backgroundColor: subtlePillBg }]}
              >
                <Sparkles size={15} color={theme.text} />
                <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>Effects</Text>
              </SpringPressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 12, paddingBottom: 10 }}
            >
              {upNextList.map((item) => {
                const src = queue.length > 0 ? queue : allTracks;
                const idx = src.findIndex((t) => t.id === item.id);
                return (
                  <SwipeableTrackRow
                    key={`${item.id}-${idx}`}
                    leftMode="remove"
                    onSwipeLeft={() => {
                      if (idx >= 0) {
                        removeFromQueue(idx);
                        flashToast("Removed from queue");
                      }
                    }}
                  >
                  <SpringPressable
                    scaleTo={0.98}
                    onPress={() => {
                      hapticTap();
                      playTrackFromList(item, src, Math.max(0, idx));
                    }}
                    style={styles.queueRow}
                  >
                    <View style={{ position: 'relative' }}>
                      <TrackArtwork
                        uri={item.uri}
                        artworkUri={item.artworkUri}
                        size={46}
                        borderRadius={8}
                        theme={theme}
                      />
                      {currentTrack?.id === item.id && (
                        <PlayingEqBadge active={playback.isPlaying} color={theme.accent} borderRadius={8} />
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.queueTrackTitle, { color: theme.text }]} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text
                        style={[styles.queueTrackArtist, { color: theme.textMuted }]}
                        numberOfLines={1}
                      >
                        {item.artist}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                      <Pressable onPress={(e) => { e.stopPropagation(); moveQueueItem(idx, -1); }} style={{ padding: 6 }}>
                        <ChevronUp size={16} color={theme.textMuted} />
                      </Pressable>
                      <Pressable onPress={(e) => { e.stopPropagation(); moveQueueItem(idx, 1); }} style={{ padding: 6 }}>
                        <ChevronDown size={16} color={theme.textMuted} />
                      </Pressable>
                    </View>
                  </SpringPressable>
                  </SwipeableTrackRow>
                );
              })}
            </ScrollView>
          </Animated.View>
        )}

        {/* BOTTOM CONTROLS */}
        {viewMode !== 'lyrics' && (
          <Animated.View pointerEvents={zenMode ? 'none' : 'auto'} style={[styles.controlsBlock, zenChromeStyle]}>
            <Pressable
              onPress={() => {
                hapticTap();
                setViewMode('lyrics');
              }}
              style={styles.lyricPreviewRow}
            >
              <Text style={[styles.lyricPreviewText, { color: theme.textMuted }]} numberOfLines={1}>
                {currentLyricText}
              </Text>
              <ChevronRight size={15} color={theme.textMuted} />
            </Pressable>

            <View style={{ gap: 4 }}>
              {playerStyle.scrubberStyle === 'waveform' && viewMode === 'player' ? (
                <WaveformScrubber
                  trackKey={currentTrack?.id ?? 'lokdin_default'}
                  ratio={progressRatio}
                  accent={theme.accent}
                  unplayedColor={subtleTrack}
                  onCommitRatio={handleSeekRatio}
                />
              ) : (
                <MinimalThickBar
                  ratio={progressRatio}
                  height={playerStyle.scrubberStyle === 'minimal' ? 3 : 6}
                  fillColor={theme.accent}
                  trackColor={subtleTrack}
                  onCommitRatio={handleSeekRatio}
                />
              )}
              <View style={styles.timeRow}>
                <Text style={[styles.timeLabel, { color: theme.textMuted }]}>
                  {formatElapsed(playback.positionMs)}
                </Text>
                <Text style={[styles.timeLabel, { color: theme.textMuted }]}>
                  {formatRemaining(playback.positionMs, activeDurationMs)}
                </Text>
              </View>
            </View>

            <View style={styles.transportRow}>
              <SpringPressable scaleTo={0.84} onPress={handleSkipPrev} style={styles.transportBtn}>
                <Rewind size={34} color={theme.text} fill={theme.text} />
              </SpringPressable>

              <SpringPressable scaleTo={0.86} onPress={handleTogglePlay} style={styles.transportBtn}>
                {playback.isPlaying ? (
                  <Pause size={42} color={theme.text} fill={theme.text} />
                ) : (
                  <Play size={42} color={theme.text} fill={theme.text} style={{ marginLeft: 4 }} />
                )}
              </SpringPressable>

              <SpringPressable scaleTo={0.84} onPress={handleSkipNext} style={styles.transportBtn}>
                <FastForward size={34} color={theme.text} fill={theme.text} />
              </SpringPressable>
            </View>

            <View style={styles.volumeRow}>
              <Volume1 size={16} color={theme.textMuted} />
              <View style={{ flex: 1 }}>
                <MinimalThickBar
                  ratio={volume}
                  height={5}
                  fillColor={theme.text}
                  trackColor={subtleTrack}
                  onChangeRatio={handleVolumeChange}
                  onCommitRatio={handleVolumeChange}
                />
              </View>
              <Volume2 size={18} color={theme.textMuted} />
            </View>

            <View style={styles.footerIconsRow}>
              <SpringPressable
                scaleTo={0.88}
                onPress={() => {
                  hapticTap();
                  setViewMode('lyrics');
                }}
                style={styles.footerIconBtn}
              >
                <MessageSquareQuote size={21} color={theme.textMuted} strokeWidth={1.9} />
              </SpringPressable>

              <SpringPressable
                scaleTo={0.94}
                onPress={() => {
                  hapticTap();
                  setShowAudioInfoModal(true);
                }}
                style={styles.outputCenterBtn}
              >
                <Radio size={21} color={theme.text} strokeWidth={1.9} />
                <Text style={[styles.outputDeviceName, { color: theme.textMuted }]} numberOfLines={1}>
                  {audioInfo?.deviceName ?? 'Phone Speaker'}
                </Text>
              </SpringPressable>

              <SpringPressable
                scaleTo={0.88}
                onPress={() => {
                  hapticTap();
                  setViewMode(viewMode === 'queue' ? 'player' : 'queue');
                }}
                style={[
                  styles.footerIconBtn,
                  viewMode === 'queue' && { backgroundColor: activeCapsuleBg },
                ]}
              >
                <ListMusic
                  size={21}
                  color={viewMode === 'queue' ? activeCapsuleIcon : theme.textMuted}
                  strokeWidth={2}
                />
              </SpringPressable>
            </View>
          </Animated.View>
        )}

        {viewMode === 'lyrics' && (
          <View style={styles.footerIconsRow}>
            <SpringPressable
              scaleTo={0.88}
              onPress={() => {
                hapticTap();
                setViewMode('player');
              }}
              style={[styles.footerIconBtn, { backgroundColor: activeCapsuleBg }]}
            >
              <MessageSquareQuote size={21} color={activeCapsuleIcon} strokeWidth={2} />
            </SpringPressable>

            <SpringPressable scaleTo={0.86} onPress={handleTogglePlay} style={styles.footerIconBtn}>
              {playback.isPlaying ? (
                <Pause size={24} color={theme.text} fill={theme.text} />
              ) : (
                <Play size={24} color={theme.text} fill={theme.text} />
              )}
            </SpringPressable>

            <SpringPressable
              scaleTo={0.88}
              onPress={() => {
                hapticTap();
                setViewMode('queue');
              }}
              style={styles.footerIconBtn}
            >
              <ListMusic size={21} color={theme.textMuted} strokeWidth={1.9} />
            </SpringPressable>
          </View>
        )}
      </View>

      {/* LIVE PLAYER STUDIO CUSTOMIZER */}
      <PlayerStyleSheetModal
        visible={showPlayerStudio}
        onClose={() => setShowPlayerStudio(false)}
      />

      {/* QUICK DSP LIQUID GLASS POPOVER */}
      <Modal
        visible={showQuickDsp}
        transparent
        animationType="fade"
        onRequestClose={() => setShowQuickDsp(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowQuickDsp(false)}>
          <Pressable onPress={(e) => e.stopPropagation()}>
            <LiquidGlassSurface radius={26} contentStyle={styles.quickDspCard}>
              <View style={styles.quickDspHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Cpu size={17} color={theme.accent} />
                  <Text style={[styles.quickDspTitle, { color: theme.text }]}>
                    Quick Audio Engine
                  </Text>
                </View>
                <SpringPressable
                  scaleTo={0.92}
                  onPress={toggleDspBypass}
                  style={[
                    styles.bypassPill,
                    {
                      backgroundColor: dspBypass ? 'rgba(239,68,68,0.2)' : `${theme.accent}24`,
                      borderColor: dspBypass ? theme.danger : theme.accent,
                    },
                  ]}
                >
                  <Power size={12} color={dspBypass ? theme.danger : theme.accent} />
                  <Text
                    style={{
                      color: dspBypass ? theme.danger : theme.accent,
                      fontSize: 11,
                      fontWeight: '800',
                    }}
                  >
                    {dspBypass ? 'BYPASSED' : 'DSP ON'}
                  </Text>
                </SpringPressable>
              </View>

              <Text style={[styles.quickDspSub, { color: theme.textMuted }]}>
                {signalChainLabel}
              </Text>

              <View style={styles.quickDspGrid}>
                {(
                  [
                    { label: 'Sub-Bass', active: subBassOn, Icon: Waves, fn: toggleSubBass },
                    { label: 'Tube Warmth', active: tubeWarmthOn, Icon: Flame, fn: toggleTubeWarmth },
                    { label: 'Studio Room', active: reverbOn, Icon: Activity, fn: toggleReverb },
                    { label: 'Crossfeed', active: crossfeedOn, Icon: Headphones, fn: toggleCrossfeed },
                  ] as const
                ).map(({ label, active, Icon, fn }) => (
                  <SpringPressable
                    key={label}
                    scaleTo={0.95}
                    onPress={fn}
                    style={[
                      styles.dspToggleTile,
                      {
                        backgroundColor: active ? `${theme.accent}22` : theme.surfaceAlt,
                        borderColor: active ? theme.accent : theme.border,
                      },
                    ]}
                  >
                    <Icon size={18} color={active ? theme.accent : theme.textMuted} />
                    <Text
                      style={{
                        color: active ? theme.text : theme.textMuted,
                        fontSize: 12,
                        fontWeight: '700',
                      }}
                    >
                      {label}
                    </Text>
                  </SpringPressable>
                ))}
              </View>

              <SpringPressable
                scaleTo={0.97}
                onPress={() => {
                  hapticTap();
                  setShowQuickDsp(false);
                  router.push('/dsp');
                }}
                style={[styles.openRackBtn, { backgroundColor: theme.accent }]}
              >
                <SlidersHorizontal size={15} color={accentBtnText} strokeWidth={2.4} />
                <Text style={{ color: accentBtnText, fontWeight: '900', fontSize: 13 }}>
                  Open Full Studio Equalizer
                </Text>
              </SpringPressable>
            </LiquidGlassSurface>
          </Pressable>
        </Pressable>
      </Modal>

      <BitChordContextMenu
        visible={showContextMenu}
        onClose={() => setShowContextMenu(false)}
        topActions={[
          {
            label: isFav ? 'Liked' : 'Like',
            Icon: Star,
            active: isFav,
            onPress: () => currentTrack && toggleFavorite(currentTrack.id),
          },
        ]}
        items={[
          {
            label: 'Player Studio',
            sublabel: `${STAGE_NAMES[playerStyle.artworkStyle]} · ${playerStyle.visualizerMode.toUpperCase()}`,
            Icon: Wand2,
            onPress: () => setShowPlayerStudio(true),
          },
          {
            label: 'Equalizer & DSP',
            Icon: SlidersHorizontal,
            onPress: () => router.push('/dsp'),
          },
          {
            label: 'Play Effects',
            Icon: Sparkles,
            onPress: () => effectsSheetRef.current?.snapToIndex(0),
          },
          {
            label: 'Cycle Artwork Stage',
            Icon: Disc3,
            onPress: cycleArtworkStage,
          },
          {
            label: 'Play next',
            Icon: ListStart,
            dividerAbove: true,
            onPress: () => {
              if (currentTrack) {
                playNext(currentTrack);
                flashToast('Queued to play next');
              }
            },
          },
          {
            label: 'Add to queue',
            Icon: ListPlus,
            onPress: () => {
              if (currentTrack) {
                addToQueue(currentTrack);
                flashToast('Added to queue');
              }
            },
          },
          {
            label: 'Song Info & Output',
            Icon: Info,
            dividerAbove: true,
            onPress: () => setShowAudioInfoModal(true),
          },
          {
            label: 'Sleep timer',
            Icon: Moon,
            onPress: () => effectsSheetRef.current?.snapToIndex(0),
          },
          {
            label: 'Theme & Appearance',
            sublabel: `${theme.name} · ${colorMode === 'dark' ? 'Dark' : 'Light'}`,
            Icon: Palette,
            onPress: () => setShowThemesModal(true),
          },
        ]}
      />

      <PlayEffectsSheet
        ref={effectsSheetRef}
        shuffleOn={shuffleOn}
        onToggleShuffle={() => setShuffleOn((s) => !s)}
        repeatMode={repeatMode}
        onSetRepeatMode={handleSetRepeatMode}
        speed={speed}
        pitchSemitones={pitchSemitones}
        vinylMode={vinylMode}
        onChangeSpeedPitch={handleChangeSpeedPitch}
        crossfadeSec={crossfadeSec}
        onChangeCrossfade={handleChangeCrossfade}
        sleepRemainingSec={sleepRemainingSec}
        onSetSleepMinutes={(mins) => {
          setSleepRemainingSec(mins === 0 ? null : mins * 60);
          flashToast(mins === 0 ? 'Sleep timer off' : `Sleep timer: ${mins}m`);
        }}
        onToast={flashToast}
      />

      <Modal
        visible={showAudioInfoModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAudioInfoModal(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowAudioInfoModal(false)}>
          <Pressable onPress={(e) => e.stopPropagation()}>
            <LiquidGlassSurface radius={26} contentStyle={styles.modalCard}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>
                Song Info & Audio Output
              </Text>
              <View style={[styles.infoBox, { backgroundColor: theme.surfaceAlt }]}>
                <Text style={[styles.infoLabel, { color: theme.textMuted }]}>SOURCE</Text>
                <Text style={[styles.infoVal, { color: theme.text }]}>
                  {audioInfo
                    ? `${audioInfo.sourceSampleRateHz / 1000} kHz • ${audioInfo.sourceBitDepth}-bit`
                    : 'Local audio'}
                </Text>
              </View>
              <View style={[styles.infoBox, { backgroundColor: theme.surfaceAlt }]}>
                <Text style={[styles.infoLabel, { color: theme.textMuted }]}>OUTPUT</Text>
                <Text style={[styles.infoVal, { color: theme.text }]}>
                  {audioInfo
                    ? `${audioInfo.deviceName} • ${audioInfo.outputSampleRateHz / 1000} kHz / ${audioInfo.outputBitDepth}-bit`
                    : 'Phone Speaker'}
                </Text>
                {btCodec?.connected && (
                  <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>
                    Bluetooth: {btCodec.codecName} ({btCodec.sampleRateHz / 1000} kHz)
                  </Text>
                )}
              </View>
            </LiquidGlassSurface>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={showThemesModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowThemesModal(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowThemesModal(false)}>
          <Pressable onPress={(e) => e.stopPropagation()}>
            <LiquidGlassSurface radius={26} contentStyle={styles.modalCard}>
              <View style={styles.quickDspHeader}>
                <Text style={[styles.modalTitle, { color: theme.text }]}>
                  Theme & Color Mode
                </Text>
                <View
                  style={[
                    styles.modeToggleRow,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  {(
                    [
                      { id: 'dark', Icon: Moon },
                      { id: 'light', Icon: Sun },
                    ] as const
                  ).map(({ id, Icon }) => {
                    const active = colorMode === id;
                    return (
                      <Pressable
                        key={id}
                        onPress={() => {
                          hapticSnap();
                          setColorMode(id);
                        }}
                        style={[
                          styles.modeToggleBtn,
                          active && { backgroundColor: activeCapsuleBg },
                        ]}
                      >
                        <Icon
                          size={14}
                          color={active ? activeCapsuleIcon : theme.textMuted}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.themeChipWrap}>
                {(Object.keys(THEMES) as ThemeId[]).map((id) => {
                  const preview = getLokdinTheme(id, colorMode);
                  const active = id === themeId;
                  return (
                    <SpringPressable
                      key={id}
                      scaleTo={0.94}
                      onPress={() => {
                        hapticSnap();
                        setThemeId(id);
                      }}
                      style={[
                        styles.themeChip,
                        {
                          backgroundColor: preview.bg,
                          borderColor: active ? preview.accent : theme.border,
                          borderWidth: active ? 2 : 1,
                        },
                      ]}
                    >
                      <View style={[styles.themeDot, { backgroundColor: preview.accent }]} />
                      <Text
                        style={{
                          color: preview.text,
                          fontWeight: '700',
                          fontSize: 12,
                          fontFamily: preview.fontFamily,
                        }}
                      >
                        {preview.name}
                      </Text>
                    </SpringPressable>
                  );
                })}
              </View>
            </LiquidGlassSurface>
          </Pressable>
        </Pressable>
      </Modal>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  heroArtworkWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  fallbackArtCenter: { alignItems: 'center', justifyContent: 'center' },
  heroTopFade: { position: 'absolute', top: 0, left: 0, right: 0, height: 100 },
  heroBottomFade: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 150 },
  foreground: {
    flex: 1,
    paddingHorizontal: 22,
    justifyContent: 'space-between',
  },
  handleHit: { alignItems: 'center', gap: 8, paddingBottom: 8 },
  dragHandle: { width: 38, height: 4.5, borderRadius: 3 },
  playingFromText: { fontSize: 12, fontWeight: '600' },
  compactHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  compactTitle: { fontSize: 15, fontWeight: '700' },
  compactArtist: { fontSize: 13, marginTop: 1 },
  headerIconBtn: { width: 34, height: 36, alignItems: 'center', justifyContent: 'center' },
  toastText: { fontSize: 12, fontWeight: '800', textAlign: 'center', marginBottom: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  songTitle: { fontSize: 21, fontWeight: '800', letterSpacing: -0.3 },
  songArtist: { fontSize: 15.5, fontWeight: '500', marginTop: 2 },
  signalRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  signalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    maxWidth: '84%',
  },
  signalDot: { width: 7, height: 7, borderRadius: 4 },
  signalText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    fontFamily: 'monospace',
  },
  vinylMiniToggle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlsBlock: { gap: 14 },
  lyricPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  lyricPreviewText: { fontSize: 14, fontWeight: '500', maxWidth: '88%' },
  barHitArea: { paddingVertical: 8 },
  barTrack: { width: '100%', overflow: 'hidden' },
  barFill: { height: '100%' },
  waveHitArea: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 36,
    gap: 2.5,
  },
  waveBar: { flex: 1, borderRadius: 3 },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  timeLabel: { fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingVertical: 2,
  },
  transportBtn: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  volumeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footerIconsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 2,
  },
  footerIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outputCenterBtn: { alignItems: 'center', gap: 4, maxWidth: 160 },
  outputDeviceName: { fontSize: 11, fontWeight: '600' },
  lyricsWrap: { flex: 1 },
  emptyLyrics: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  emptyLyricsText: { fontSize: 15, fontWeight: '500' },
  findLyricsPill: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10 },
  lyricText: { fontSize: 25, fontWeight: '800', lineHeight: 33, letterSpacing: -0.4 },
  lyricTextActive: { fontSize: 28, lineHeight: 36 },
  queueWrap: { flex: 1, gap: 14 },
  capsuleRow: { flexDirection: 'row', gap: 10 },
  modeCapsule: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  queueHeading: { fontSize: 15, fontWeight: '800' },
  queueSubHeading: { fontSize: 12, marginTop: 1 },
  queueFxBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  queueRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  queueTrackTitle: { fontSize: 14, fontWeight: '600' },
  queueTrackArtist: { fontSize: 12, marginTop: 2 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.58)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  quickDspCard: { padding: 18, gap: 12 },
  quickDspHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  quickDspTitle: { fontSize: 16, fontWeight: '900' },
  quickDspSub: { fontSize: 11, fontFamily: 'monospace', marginTop: -4 },
  bypassPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  quickDspGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  dspToggleTile: {
    width: '48.2%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  openRackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 999,
    paddingVertical: 13,
    marginTop: 2,
  },
  modalCard: { padding: 18, gap: 12 },
  modalTitle: { fontSize: 17, fontWeight: '800' },
  infoBox: { borderRadius: 14, padding: 12, gap: 3 },
  infoLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  infoVal: { fontSize: 13, fontWeight: '600' },
  modeToggleRow: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 999,
    padding: 3,
    gap: 3,
  },
  modeToggleBtn: {
    width: 34,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeChipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  themeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  themeDot: { width: 10, height: 10, borderRadius: 5 },
});