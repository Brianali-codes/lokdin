// src/app/player.tsx
import type BottomSheet from '@gorhom/bottom-sheet';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  Activity,
  AudioWaveform,
  ChevronRight,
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
  Waves,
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
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { audioEngine } from '../audio/engine';
import type {
  AudioInfoSnapshot,
  BluetoothCodecInfo,
  FadeCurveType,
  PlaybackSnapshot,
} from '../audio/engineContract';
import { parseLrc, type LrcLine } from '../audio/libraryUtils';
import { BitChordContextMenu } from '../components/BitChordContextMenu';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { PlayEffectsSheet } from '../components/PlayEffectsSheet';
import { TrackArtwork } from '../components/TrackArtwork';
import { useLokdinApp } from '../context/LokdinAppContext';
import { useAppearance } from '../theme/appearanceStore';
import { getLokdinTheme, THEMES, type ThemeId } from '../theme/themes';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';

const SCREEN_W = Dimensions.get('window').width;
const SCREEN_H = Dimensions.get('window').height;
const HERO_ART_H = Math.round(SCREEN_H * 0.43);
const VINYL_SIZE = Math.min(252, SCREEN_W - 92);
const VIZ_BARS = 26;
const WAVE_BARS = 38;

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

const SpinningVinylStage = memo(function SpinningVinylStage({
  isPlaying,
  uri,
  artworkUri,
  theme,
  onDoubleTap,
}: {
  isPlaying: boolean;
  uri?: string;
  artworkUri?: string | null;
  theme: ReturnType<typeof useLokdinApp>['theme'];
  onDoubleTap: () => void;
}) {
  const rotation = useSharedValue(0);
  const armAngle = useSharedValue(isPlaying ? 24 : -4);

  useEffect(() => {
    armAngle.value = withSpring(isPlaying ? 24 : -4, {
      damping: 15,
      stiffness: 110,
      mass: 0.9,
    });

    if (isPlaying) {
      rotation.value = withRepeat(
        withTiming(rotation.value + 360, {
          duration: 7500,
          easing: Easing.linear,
        }),
        -1,
        false
      );
    } else {
      cancelAnimation(rotation);
    }
  }, [isPlaying, rotation, armAngle]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value % 360}deg` }],
  }));

  // Rotates cleanly around the top-right bearing (x=18, y=18 in a 90x156 arm box)
  const armStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -27 },
      { translateY: -60 },
      { rotate: `${armAngle.value}deg` },
      { translateX: 27 },
      { translateY: 60 },
    ],
  }));

  const doubleTap = useMemo(
    () =>
      Gesture.Tap()
        .numberOfTaps(2)
        .runOnJS(true)
        .onEnd(() => {
          hapticMedium();
          onDoubleTap();
        }),
    [onDoubleTap]
  );

  const half = VINYL_SIZE / 2;
  const labelSize = Math.round(VINYL_SIZE * 0.44);

  return (
    <GestureDetector gesture={doubleTap}>
      <View style={styles.vinylStageCenter}>
        <View style={{ position: 'relative', alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={[
              styles.vinylGlowRing,
              {
                borderColor: `${theme.accent}55`,
                backgroundColor: theme.isLight ? 'rgba(0,0,0,0.06)' : 'rgba(0,0,0,0.3)',
              },
            ]}
          >
            <Animated.View style={[styles.vinylDiscWrap, spinStyle]}>
              <Svg width={VINYL_SIZE} height={VINYL_SIZE} viewBox={`0 0 ${VINYL_SIZE} ${VINYL_SIZE}`}>
                <Circle cx={half} cy={half} r={half - 2} fill="#111316" />
                <Circle cx={half} cy={half} r={half * 0.90} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth={1.2} />
                <Circle cx={half} cy={half} r={half * 0.80} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={1} />
                <Circle cx={half} cy={half} r={half * 0.70} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth={1.2} />
                <Circle cx={half} cy={half} r={half * 0.60} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={1} />
                <Circle cx={half} cy={half} r={half * 0.49} fill="none" stroke={theme.accent} strokeWidth={1.6} opacity={0.75} />
              </Svg>

              <View
                style={[
                  styles.vinylLabelCenter,
                  { width: labelSize, height: labelSize, borderRadius: labelSize / 2 },
                ]}
              >
                <TrackArtwork
                  uri={uri}
                  artworkUri={artworkUri}
                  size={labelSize}
                  borderRadius={labelSize / 2}
                  theme={theme}
                />
                <View style={styles.vinylSpindle} />
              </View>
            </Animated.View>
          </View>

          {/* Animated Metallic Turntable Tonearm ("Vinyl Hand") */}
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                top: -8,
                right: -18,
                width: 90,
                height: 156,
              },
              armStyle,
            ]}
          >
            <Svg width={90} height={156} viewBox="0 0 90 156">
              {/* Pivot Base Bearing */}
              <Circle cx={64} cy={22} r={14} fill="#252830" stroke="rgba(255,255,255,0.28)" strokeWidth={1.5} />
              <Circle cx={64} cy={22} r={6} fill={theme.accent} />
              {/* S-Curved Tonearm Wand */}
              <Path
                d="M64 26 L62 94 Q60 114 44 128"
                stroke="#D4D8E0"
                strokeWidth={4.2}
                strokeLinecap="round"
                fill="none"
              />
              {/* Cartridge Headshell & Stylus Tip */}
              <Path
                d="M46 125 L35 138 L42 144 L53 131 Z"
                fill="#1C1F26"
                stroke="rgba(255,255,255,0.38)"
                strokeWidth={1.2}
              />
              <Circle cx={37} cy={141} r={2.2} fill={theme.accent} />
            </Svg>
          </Animated.View>
        </View>

        <Text style={[styles.vinylHint, { color: theme.textMuted }]}>
          Double-tap for full-bleed art
        </Text>
      </View>
    </GestureDetector>
  );
});

const LiveVisualizerStrip = memo(function LiveVisualizerStrip({
  isPlaying,
  accent,
  barNeutral,
}: {
  isPlaying: boolean;
  accent: string;
  barNeutral: string;
}) {
  const [bars, setBars] = useState<number[]>(() => new Array(VIZ_BARS).fill(0.14));

  useEffect(() => {
    if (!isPlaying) {
      setBars(new Array(VIZ_BARS).fill(0.12));
      return;
    }
    let active = true;
    const id = setInterval(async () => {
      try {
        const raw = await audioEngine.getVisualizerSamples();
        if (!active || !raw || raw.length === 0) return;
        const step = Math.max(1, Math.floor(raw.length / VIZ_BARS));
        const next: number[] = [];
        for (let i = 0; i < VIZ_BARS; i++) {
          const v = Math.abs(raw[i * step] ?? 0);
          next.push(Math.min(1, Math.max(0.12, Math.pow(v * 2.5, 0.72))));
        }
        setBars(next);
      } catch {
        // ignore
      }
    }, 95);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [isPlaying]);

  return (
    <View style={styles.vizRow}>
      {bars.map((v, i) => (
        <View
          key={i}
          style={[
            styles.vizBar,
            {
              height: Math.max(4, Math.round(v * 26)),
              backgroundColor: i % 4 === 0 ? accent : barNeutral,
              opacity: isPlaying ? 0.9 : 0.35,
            },
          ]}
        />
      ))}
    </View>
  );
});

export default function LokdinPlayerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    theme,
    themeId,
    setThemeId,
    allTracks,
    currentTrack,
    setCurrentTrack,
    queue,
    playTrackFromList,
    playNext,
    addToQueue,
    playlists,
    toggleFavorite,
    trackTrims,
    recordSkipEvent,
  } = useLokdinApp();

  const { colorMode, setColorMode, glass } = useAppearance();

  const effectsSheetRef = useRef<BottomSheet>(null);
  const [viewMode, setViewMode] = useState<'player' | 'lyrics' | 'queue'>('player');
  const [artStyle, setArtStyle] = useState<'dissolve' | 'vinyl'>('dissolve');
  const [useWaveform, setUseWaveform] = useState(true);
  const [showVisualizer, setShowVisualizer] = useState(false);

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

  const dismissY = useSharedValue(0);

  const dismissPlayer = useCallback(() => {
    hapticTap();
    router.push('/');
  }, [router]);

  const dragDismissGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([12, 12])
        .failOffsetX([-20, 20])
        .runOnJS(true)
        .onUpdate((e) => {
          dismissY.value = Math.max(0, Math.min(220, e.translationY));
        })
        .onEnd((e) => {
          if (e.translationY > 105 || e.velocityY > 850) {
            dismissY.value = withTiming(0, { duration: 150 });
            dismissPlayer();
          } else {
            dismissY.value = withSpring(0, { damping: 18, stiffness: 260 });
          }
        })
        .onFinalize(() => {
          dismissY.value = withSpring(0, { damping: 18, stiffness: 260 });
        }),
    [dismissY, dismissPlayer]
  );

  const dismissAnimStyle = useAnimatedStyle(() => {
    const scale = 1 - Math.min(0.08, dismissY.value / 2400);
    return {
      transform: [{ translateY: dismissY.value }, { scale }],
      borderRadius: dismissY.value > 4 ? 28 : 0,
    };
  });

  const doubleTapHeroArt = useMemo(
    () =>
      Gesture.Tap()
        .numberOfTaps(2)
        .runOnJS(true)
        .onEnd(() => {
          hapticMedium();
          setArtStyle((cur) => (cur === 'dissolve' ? 'vinyl' : 'dissolve'));
        }),
    []
  );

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

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 1800);
  }, []);

  const syncState = useCallback(async () => {
    const [pb, info] = await Promise.all([
      audioEngine.getPlaybackSnapshot(),
      audioEngine.getAudioInfo(),
    ]);
    setPlayback(pb);
    setAudioInfo(info);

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
  }, [queue, currentTrack, setCurrentTrack, trackTrims, repeatMode]);

  useEffect(() => {
    syncState();
    const id = setInterval(syncState, 250);
    return () => clearInterval(id);
  }, [syncState]);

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

  useEffect(() => {
    let active = true;
    (async () => {
      if (!currentTrack?.path) {
        setInlineLyrics([]);
        return;
      }
      const raw =
        (await audioEngine.getSidecarLyrics(currentTrack.path)) ||
        (await audioEngine.readAppFile('lrc_' + currentTrack.id + '.lrc'));
      if (active) setInlineLyrics(raw ? parseLrc(raw) : []);
    })();
    return () => {
      active = false;
    };
  }, [currentTrack?.id, currentTrack?.path]);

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

    useEffect(() => { audioEngine.setFavoriteState?.(isFav); }, [isFav, currentTrack?.id]);
  useEffect(() => { audioEngine.setShuffleEnabled?.(shuffleOn); }, [shuffleOn]);
  useEffect(() => { const id = setInterval(async () => { const uri = await audioEngine.consumeFavoriteToggle?.(); if (uri && currentTrack) toggleFavorite(currentTrack.id); }, 600); return () => clearInterval(id); }, [currentTrack, toggleFavorite]);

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
  }, [syncState]);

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

  // Theme-derived contrast tokens for the Player
  const isLight = theme.isLight;
  const subtleTrack = isLight ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.22)';
  const subtlePillBg = isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.10)';
  const activeCapsuleBg = isLight ? theme.text : 'rgba(255,255,255,0.88)';
  const activeCapsuleIcon = isLight ? theme.bg : '#111111';
  const accentBtnText = isLight ? '#FFFFFF' : '#090B0E';
  const dissolveOverlay: [string, string, string] = isLight
    ? [`${theme.bg}33`, `${theme.bg}CC`, `${theme.bg}FA`]
    : ['rgba(10,12,11,0.34)', `${theme.bg}C4`, `${theme.bg}F5`];
  const heroBottomOverlay: [string, string, string] = isLight
    ? ['transparent', `${theme.bg}BF`, theme.bg]
    : ['transparent', `${theme.bg}BA`, theme.bg];
  const handleBarColor =
    viewMode === 'player' && artStyle === 'dissolve'
      ? 'rgba(255,255,255,0.58)'
      : isLight
      ? 'rgba(0,0,0,0.26)'
      : 'rgba(255,255,255,0.42)';
  const playingFromColor =
    viewMode === 'player' && artStyle === 'dissolve' ? '#FFFFFF' : theme.textMuted;

  return (
    <Animated.View style={[styles.root, { backgroundColor: theme.bg }, dismissAnimStyle]}>
      {/* THEME-AWARE BLURRED ARTWORK BACKDROP */}
      {backdropUri ? (
        <Image
          source={{ uri: backdropUri }}
          style={[StyleSheet.absoluteFill, { opacity: isLight ? 0.42 : 0.85 }]}
          contentFit="cover"
          blurRadius={55}
          transition={380}
        />
      ) : (
        <LinearGradient
          colors={[`${theme.accent}38`, theme.bg, theme.bg]}
          style={StyleSheet.absoluteFill}
        />
      )}
      {glass.enabled && Platform.OS !== 'android' && (
        <BlurView
          intensity={isLight ? 45 : 60}
          tint={isLight ? 'light' : 'dark'}
          style={StyleSheet.absoluteFill}
        />
      )}
      <LinearGradient
        pointerEvents="none"
        colors={dissolveOverlay}
        locations={[0, 0.48, 1]}
        style={StyleSheet.absoluteFill}
      />

      {/* MODE 1 (DISSOLVE): FULL-BLEED ARTWORK AT TOP */}
      {viewMode === 'player' && artStyle === 'dissolve' && (
        <View style={[styles.heroArtworkWrap, { height: HERO_ART_H + insets.top }]}>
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
        </View>
      )}

      {/* FOREGROUND CONTENT */}
      <View
        style={[
          styles.foreground,
          { paddingTop: insets.top + 8, paddingBottom: bottomPad },
        ]}
      >
        <GestureDetector gesture={dragDismissGesture}>
          <Pressable onPress={dismissPlayer} style={styles.handleHit}>
            <View style={[styles.dragHandle, { backgroundColor: handleBarColor }]} />
            {viewMode === 'player' && (
              <Text style={[styles.playingFromText, { color: playingFromColor }]}>
                Playing from Library
              </Text>
            )}
          </Pressable>
        </GestureDetector>

        {viewMode !== 'player' && (
          <View style={styles.compactHeader}>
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
            <Pressable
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
            </Pressable>
            <Pressable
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
            </Pressable>
          </View>
        )}

        {toast && <Text style={[styles.toastText, { color: theme.accent }]}>{toast}</Text>}

        {viewMode === 'player' && (
          <View style={{ flex: 1, justifyContent: 'flex-end', gap: 10 }}>
            {artStyle === 'vinyl' ? (
              <SpinningVinylStage
                isPlaying={playback.isPlaying}
                uri={currentTrack?.uri}
                artworkUri={currentTrack?.artworkUri}
                theme={theme}
                onDoubleTap={() => setArtStyle('dissolve')}
              />
            ) : (
              <GestureDetector gesture={doubleTapHeroArt}>
                <View style={styles.heroTapZone} />
              </GestureDetector>
            )}

            {showVisualizer && (
              <LiveVisualizerStrip
                isPlaying={playback.isPlaying}
                accent={theme.accent}
                barNeutral={theme.textMuted}
              />
            )}

            {/* Track Title + Waveform Toggle + Star + ⋯ */}
            <View style={styles.titleRow}>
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

              <Pressable
                onPress={() => {
                  hapticSnap();
                  setUseWaveform((w) => !w);
                }}
                style={styles.headerIconBtn}
              >
                <AudioWaveform
                  size={20}
                  color={useWaveform ? theme.accent : theme.textMuted}
                  strokeWidth={2}
                />
              </Pressable>

              <Pressable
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
              </Pressable>

              <Pressable
                onPress={() => {
                  hapticTap();
                  setShowContextMenu(true);
                }}
                style={styles.headerIconBtn}
              >
                <MoreHorizontal size={22} color={theme.text} strokeWidth={2.2} />
              </Pressable>
            </View>

            {/* Live Signal-Chain Pill + Vinyl Toggle */}
            <View style={styles.signalRow}>
              <Pressable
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
              </Pressable>

              <Pressable
                onPress={() => {
                  hapticSnap();
                  setArtStyle((s) => (s === 'dissolve' ? 'vinyl' : 'dissolve'));
                }}
                style={[
                  styles.vinylMiniToggle,
                  {
                    backgroundColor: subtlePillBg,
                    borderColor: artStyle === 'vinyl' ? theme.accent : theme.border,
                  },
                ]}
              >
                <Disc3
                  size={14}
                  color={artStyle === 'vinyl' ? theme.accent : theme.textMuted}
                />
              </Pressable>
            </View>
          </View>
        )}

        {viewMode === 'lyrics' && (
          <View style={styles.lyricsWrap}>
            {inlineLyrics.length === 0 ? (
              <View style={styles.emptyLyrics}>
                <Text style={[styles.emptyLyricsText, { color: theme.textMuted }]}>
                  No offline lyrics saved for this track.
                </Text>
                <Pressable
                  onPress={() => router.push('/lyrics')}
                  style={[styles.findLyricsPill, { backgroundColor: activeCapsuleBg }]}
                >
                  <Text style={{ color: activeCapsuleIcon, fontWeight: '800', fontSize: 13 }}>
                    Find Synced Lyrics
                  </Text>
                </Pressable>
              </View>
            ) : (
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ gap: 20, paddingVertical: 18 }}
              >
                {inlineLyrics.map((line, idx) => {
                  const active = idx === activeLyricIdx;
                  const past = activeLyricIdx >= 0 && idx < activeLyricIdx;
                  return (
                    <Pressable
                      key={`${line.timeMs}-${idx}`}
                      onPress={() => {
                        hapticSnap();
                        if (line.timeMs >= 0) audioEngine.seekTo(line.timeMs);
                      }}
                    >
                      <Text
                        style={[
                          styles.lyricText,
                          { color: active ? theme.text : theme.textMuted },
                          active && styles.lyricTextActive,
                          past && { opacity: 0.4 },
                        ]}
                      >
                        {line.text}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>
        )}

        {viewMode === 'queue' && (
          <View style={styles.queueWrap}>
            <View style={styles.capsuleRow}>
              <Pressable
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
              </Pressable>

              <Pressable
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
              </Pressable>

              <Pressable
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
              </Pressable>

              <Pressable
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
              </Pressable>
            </View>

            <View style={styles.queueHeaderRow}>
              <View>
                <Text style={[styles.queueHeading, { color: theme.text }]}>Continue Playing</Text>
                <Text style={[styles.queueSubHeading, { color: theme.textMuted }]}>Up Next</Text>
              </View>
              <Pressable
                onPress={() => {
                  hapticTap();
                  effectsSheetRef.current?.snapToIndex(0);
                }}
                style={[styles.queueFxBtn, { backgroundColor: subtlePillBg }]}
              >
                <Sparkles size={15} color={theme.text} />
                <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>Effects</Text>
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 12, paddingBottom: 10 }}
            >
              {upNextList.map((item) => {
                const src = queue.length > 0 ? queue : allTracks;
                const idx = src.findIndex((t) => t.id === item.id);
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      hapticTap();
                      playTrackFromList(item, src, Math.max(0, idx));
                    }}
                    style={styles.queueRow}
                  >
                    <TrackArtwork
                      uri={item.uri}
                      artworkUri={item.artworkUri}
                      size={46}
                      borderRadius={8}
                      theme={theme}
                    />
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
                    <Equal size={18} color={theme.textMuted} />
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* BOTTOM CONTROLS */}
        {viewMode !== 'lyrics' && (
          <View style={styles.controlsBlock}>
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
              {useWaveform && viewMode === 'player' ? (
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
                  height={6}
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
              <Pressable onPress={handleSkipPrev} style={styles.transportBtn}>
                <Rewind size={34} color={theme.text} fill={theme.text} />
              </Pressable>

              <Pressable onPress={handleTogglePlay} style={styles.transportBtn}>
                {playback.isPlaying ? (
                  <Pause size={42} color={theme.text} fill={theme.text} />
                ) : (
                  <Play size={42} color={theme.text} fill={theme.text} style={{ marginLeft: 4 }} />
                )}
              </Pressable>

              <Pressable onPress={handleSkipNext} style={styles.transportBtn}>
                <FastForward size={34} color={theme.text} fill={theme.text} />
              </Pressable>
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
              <Pressable
                onPress={() => {
                  hapticTap();
                  setViewMode('lyrics');
                }}
                style={styles.footerIconBtn}
              >
                <MessageSquareQuote size={21} color={theme.textMuted} strokeWidth={1.9} />
              </Pressable>

              <Pressable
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
              </Pressable>

              <Pressable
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
              </Pressable>
            </View>
          </View>
        )}

        {viewMode === 'lyrics' && (
          <View style={styles.footerIconsRow}>
            <Pressable
              onPress={() => {
                hapticTap();
                setViewMode('player');
              }}
              style={[styles.footerIconBtn, { backgroundColor: activeCapsuleBg }]}
            >
              <MessageSquareQuote size={21} color={activeCapsuleIcon} strokeWidth={2} />
            </Pressable>

            <Pressable onPress={handleTogglePlay} style={styles.footerIconBtn}>
              {playback.isPlaying ? (
                <Pause size={24} color={theme.text} fill={theme.text} />
              ) : (
                <Play size={24} color={theme.text} fill={theme.text} />
              )}
            </Pressable>

            <Pressable
              onPress={() => {
                hapticTap();
                setViewMode('queue');
              }}
              style={styles.footerIconBtn}
            >
              <ListMusic size={21} color={theme.textMuted} strokeWidth={1.9} />
            </Pressable>
          </View>
        )}
      </View>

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
                <Pressable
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
                </Pressable>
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
                  <Pressable
                    key={label}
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
                  </Pressable>
                ))}
              </View>

              <Pressable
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
              </Pressable>
            </LiquidGlassSurface>
          </Pressable>
        </Pressable>
      </Modal>

      {/* FLOATING RIGHT-ALIGNED GLASS CONTEXT MENU */}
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
            label: showVisualizer ? 'Hide Live Spectrum' : 'Show Live Spectrum',
            Icon: AudioWaveform,
            onPress: () => setShowVisualizer((v) => !v),
          },
          {
            label: artStyle === 'vinyl' ? 'Full-Bleed Artwork' : 'Spinning Vinyl Mode',
            Icon: Disc3,
            onPress: () => setArtStyle((s) => (s === 'vinyl' ? 'dissolve' : 'vinyl')),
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

      {/* Audio Info Modal */}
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

      {/* Theme & Dark/Light Picker Modal */}
      <Modal
        visible={showThemesModal}
        transparent
        animationType="slide"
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
                    <Pressable
                      key={id}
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
                    </Pressable>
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
  heroTapZone: { flex: 1, minHeight: 160 },
  vinylStageCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  vinylGlowRing: { padding: 8, borderRadius: 999, borderWidth: 1 },
  vinylDiscWrap: {
    width: VINYL_SIZE,
    height: VINYL_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vinylLabelCenter: {
    position: 'absolute',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  vinylSpindle: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#0A0B0A',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.45)',
  },
  vinylHint: { fontSize: 11, fontWeight: '600' },
  compactHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  compactTitle: { fontSize: 15, fontWeight: '700' },
  compactArtist: { fontSize: 13, marginTop: 1 },
  headerIconBtn: { width: 34, height: 36, alignItems: 'center', justifyContent: 'center' },
  toastText: { fontSize: 12, fontWeight: '800', textAlign: 'center', marginBottom: 4 },
  vizRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 28,
    gap: 3,
  },
  vizBar: { flex: 1, borderRadius: 4 },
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