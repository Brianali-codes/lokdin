// src/app/index.tsx
import { useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  type GestureResponderEvent,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { audioEngine } from '../audio/engine';
import type {
  AudioInfoSnapshot,
  BluetoothCodecInfo,
  PlaybackSnapshot,
  ScannedTrack,
} from '../audio/engineContract';
import { type LrcLine, parseLrc } from '../audio/libraryUtils';
import { MOCK_TRACKS } from '../audio/mockLibrary';
import { TrackActionSheet } from '../components/TrackActionSheet';
import { TrackArtwork } from '../components/TrackArtwork';
import { useLokdinApp } from '../context/LokdinAppContext';
import { THEMES, type ThemeId } from '../theme/themes';

const SCREEN_W = Dimensions.get('window').width;
const ART_SIZE = Math.min(SCREEN_W - 56, 336);
const QUEUE_CARD_W = Math.min(SCREEN_W - 36, 420);
const GLOW_RED = '#F22E46';

function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatTimePadded(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

function mockToScannedTrack(m: (typeof MOCK_TRACKS)[number]): ScannedTrack {
  return {
    id: m.uri,
    uri: m.uri,
    path: m.uri.replace(/^file:\/\//, ''),
    folderPath: '',
    title: m.title,
    artist: m.artist,
    album: m.album,
    albumArtist: m.artist,
    trackNumber: 1,
    durationMs: m.durationMs,
    mimeType: m.format,
    isCueTrack: false,
  };
}

/** Memoized Glowing Tactile Scrubber (Image 2 Phones 2, 3, 4) */
const GlowScrubber = memo(function GlowScrubber({
  positionMs,
  durationMs,
  isPlaying,
  accent,
  showTimes = true,
  dark = false,
  onSeek,
}: {
  positionMs: number;
  durationMs: number;
  isPlaying: boolean;
  accent: string;
  showTimes?: boolean;
  dark?: boolean;
  onSeek: (ms: number) => void;
}) {
  const [w, setW] = useState(1);
  const pct = durationMs > 0 ? Math.max(0, Math.min(1, positionMs / durationMs)) : 0;
  const fillColor = isPlaying ? accent : dark ? '#5A5A64' : '#7B8291';

  const onTouch = useCallback(
    (e: GestureResponderEvent) => {
      if (durationMs <= 0 || w <= 0) return;
      const ratio = Math.max(0, Math.min(1, e.nativeEvent.locationX / w));
      onSeek(Math.round(ratio * durationMs));
    },
    [durationMs, w, onSeek]
  );

  return (
    <View style={{ gap: 6 }}>
      <Pressable
        onLayout={(e) => setW(Math.max(1, e.nativeEvent.layout.width))}
        onPress={onTouch}
        style={styles.scrubHit}
      >
        <View
          style={[
            styles.scrubTrack,
            { backgroundColor: dark ? '#242429' : '#DFE3EC' },
          ]}
        >
          <View
            style={[
              styles.scrubFill,
              {
                width: `${pct * 100}%`,
                backgroundColor: fillColor,
              },
              isPlaying && {
                shadowColor: accent,
                shadowOpacity: 0.7,
                shadowRadius: 8,
                elevation: 4,
              },
            ]}
          />
          <View
            style={[
              styles.scrubThumb,
              {
                left: `${Math.max(0, Math.min(95, pct * 100 - 2.2))}%`,
                borderColor: fillColor,
                backgroundColor: '#FFFFFF',
              },
              isPlaying && {
                shadowColor: accent,
                shadowOpacity: 0.85,
                shadowRadius: 8,
                elevation: 6,
              },
            ]}
          />
        </View>
      </Pressable>
      {showTimes && (
        <View style={styles.timeRow}>
          <Text style={[styles.timeText, { color: dark ? '#8E8E95' : '#8A909E' }]}>
            {formatTime(positionMs)}
          </Text>
          <Text style={[styles.timeText, { color: dark ? '#8E8E95' : '#8A909E' }]}>
            {formatTime(durationMs)}
          </Text>
        </View>
      )}
    </View>
  );
});

/** Memoized Up Next Row (Image 1 Phone 3 dark pill cards) */
const ExpandedQueueRow = memo(function ExpandedQueueRow({
  track,
  rating,
  isCurrent,
  accent,
  theme,
  onPress,
  onMore,
}: {
  track: ScannedTrack;
  rating: number;
  isCurrent: boolean;
  accent: string;
  theme: ReturnType<typeof useLokdinApp>['theme'];
  onPress: () => void;
  onMore: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.queuePill,
        isCurrent && { borderColor: accent, backgroundColor: '#1B1516' },
      ]}
    >
      <TrackArtwork
        uri={track.uri}
        artworkUri={track.artworkUri}
        size={42}
        borderRadius={21}
        theme={theme}
        fallbackLabel="♪"
      />
      <View style={{ flex: 1 }}>
        <Text style={styles.queueTitle} numberOfLines={1}>
          {track.title}
        </Text>
        <Text style={styles.queueSub} numberOfLines={1}>
          {rating > 0 ? `★ ${rating}.0  •  ` : ''}
          {track.artist}
        </Text>
      </View>
      <Pressable onPress={onMore} style={styles.queueActionCircle}>
        <Text style={{ color: isCurrent ? accent : '#9A9AA0', fontSize: 13, fontWeight: '900' }}>
          {isCurrent ? '❚❚' : '▶'}
        </Text>
      </Pressable>
    </Pressable>
  );
});

export default function NowPlayingScreen() {
  const router = useRouter();
  const {
    themeId,
    setThemeId,
    theme,
    allTracks,
    currentTrack,
    setCurrentTrack,
    queue,
    playTrackFromList,
    playlists,
    trackMeta,
    toggleFavorite,
    addBookmark,
    trackTrims,
    activeLockInRule,
    recordSkipEvent,
  } = useLokdinApp();

  // 3 distinct views: 'player' (Image 2), 'lyrics' (Image 2 Phone 4), 'queue' (Image 1 Phone 3)
  const [viewMode, setViewMode] = useState<'player' | 'lyrics' | 'queue'>('player');
  const [showSkinsModal, setShowSkinsModal] = useState(false);
  const [showAudioInfoModal, setShowAudioInfoModal] = useState(false);
  const [menuTrack, setMenuTrack] = useState<ScannedTrack | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [inlineLyrics, setInlineLyrics] = useState<LrcLine[]>([]);
  const [repeatMode, setRepeatMode] = useState<0 | 1 | 2>(0);
  const [shuffleOn, setShuffleOn] = useState(false);

  const [playback, setPlayback] = useState<PlaybackSnapshot>({
    isPlaying: false,
    positionMs: 0,
    durationMs: 0,
    currentIndex: 0,
  });
  const [audioInfo, setAudioInfo] = useState<AudioInfoSnapshot | null>(null);
  const [btCodec, setBtCodec] = useState<BluetoothCodecInfo | null>(null);
  const autoXfTriggeredForRef = useRef<string | null>(null);

  const isDarkTheme = theme.id === 'obsidian' || theme.id === 'zen';
  const stageBg = isDarkTheme ? '#0E1014' : '#F2F4F8';
  const cardSurface = isDarkTheme ? '#181B22' : '#FFFFFF';
  const cardBorder = isDarkTheme ? '#262B36' : '#E6E9F0';
  const primaryText = isDarkTheme ? '#F5F7FA' : '#14171F';
  const mutedText = isDarkTheme ? '#8E95A5' : '#7E8594';
  const glowAccent = isDarkTheme ? theme.accent : GLOW_RED;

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
    if (!currentTrack && MOCK_TRACKS[0]) {
      const initial = mockToScannedTrack(MOCK_TRACKS[0]);
      setCurrentTrack(initial);
      audioEngine
        .loadTrackWithMetadata({
          uri: initial.uri,
          title: initial.title,
          artist: initial.artist,
          album: initial.album,
          artworkUri: null,
        })
        .then(syncState)
        .catch(() => {});
    } else {
      syncState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const id = setInterval(syncState, 250);
    return () => clearInterval(id);
  }, [syncState]);

  useEffect(() => {
    if (!showAudioInfoModal) return;
    audioEngine.getBluetoothCodecInfo().then(setBtCodec).catch(() => {});
  }, [showAudioInfoModal]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!currentTrack?.path) {
        setInlineLyrics([]);
        return;
      }
      const raw = await audioEngine.getSidecarLyrics(currentTrack.path);
      if (active) setInlineLyrics(raw ? parseLrc(raw) : []);
    })();
    return () => {
      active = false;
    };
  }, [currentTrack?.path]);

  const activeLyricIdx = useMemo(() => {
    let idx = -1;
    for (let i = 0; i < inlineLyrics.length; i++) {
      if (inlineLyrics[i].timeMs >= 0 && inlineLyrics[i].timeMs <= playback.positionMs) {
        idx = i;
      }
    }
    return idx;
  }, [inlineLyrics, playback.positionMs]);

  const isFav = useMemo(() => {
    if (!currentTrack) return false;
    return playlists.find((p) => p.id === 'pl_favorites')?.trackIds.includes(currentTrack.id) ?? false;
  }, [playlists, currentTrack]);

  const activeDurationMs = playback.durationMs || currentTrack?.durationMs || 0;

  const trackIndexLabel = useMemo(() => {
    const total = Math.max(1, queue.length || allTracks.length || 1);
    const idx = Math.min(total, Math.max(1, playback.currentIndex + 1));
    return { idx, total, text: `Track ${idx} of ${total}`, short: `${idx}/${total}` };
  }, [queue.length, allTracks.length, playback.currentIndex]);

  const upNextList = useMemo(() => {
    const src = queue.length > 0 ? queue : allTracks;
    if (src.length === 0) return [];
    const curIdx = currentTrack ? src.findIndex((t) => t.id === currentTrack.id) : -1;
    const start = curIdx >= 0 ? curIdx + 1 : 0;
    const slice = src.slice(start, start + 12);
    return slice.length > 0 ? slice : src.slice(0, 12);
  }, [queue, allTracks, currentTrack]);

  const handleTogglePlay = useCallback(async () => {
    if (playback.isPlaying) await audioEngine.pause();
    else await audioEngine.play();
    await syncState();
  }, [playback.isPlaying, syncState]);

  const handleSkipNext = useCallback(async () => {
    if (currentTrack && activeDurationMs > 0) {
      recordSkipEvent(currentTrack, playback.positionMs, activeDurationMs);
    }
    await audioEngine.skipNext();
    await syncState();
  }, [currentTrack, activeDurationMs, playback.positionMs, recordSkipEvent, syncState]);

  const handleSkipPrev = useCallback(async () => {
    await audioEngine.skipPrevious();
    await syncState();
  }, [syncState]);

  const handleSeek = useCallback(
    async (ms: number) => {
      await audioEngine.seekTo(ms);
      await syncState();
    },
    [syncState]
  );

  const handleCycleRepeat = useCallback(async () => {
    const next = ((repeatMode + 1) % 3) as 0 | 1 | 2;
    setRepeatMode(next);
    await audioEngine.setRepeatMode(next);
    flashToast(next === 0 ? 'Repeat Off' : next === 1 ? 'Repeat One' : 'Repeat All');
  }, [repeatMode, flashToast]);

  const metaCodec = useMemo(() => {
    if (!currentTrack) return 'LOSSLESS';
    return (currentTrack.mimeType || '').replace(/^audio\//i, '').toUpperCase() || 'AUDIO';
  }, [currentTrack]);

  /* ======================================================================== */
  /* MODE 3: EXPANDED QUEUE VIEW (1-to-1 Image 1 — 3rd Phone Obsidian Stage)  */
  /* ======================================================================== */
  if (viewMode === 'queue') {
    return (
      <View style={styles.darkQueueRoot}>
        <ScrollView contentContainerStyle={styles.darkQueueScroll} showsVerticalScrollIndicator={false}>
          {/* Top Row: Close back to Player + Theme + HI-RES LIVE pill */}
          <View style={styles.topRow}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable onPress={() => setViewMode('player')} style={styles.darkCircleBtn}>
                <Text style={styles.darkCircleGlyph}>✕</Text>
              </Pressable>
              <Pressable onPress={() => setShowSkinsModal(true)} style={styles.darkCircleBtn}>
                <Text style={styles.darkCircleGlyph}>◐</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => setShowAudioInfoModal(true)}
              style={[styles.livePill, { borderColor: theme.accent }]}
            >
              <View style={[styles.liveDot, { backgroundColor: theme.accent }]} />
              <Text style={styles.liveText}>
                {audioInfo ? `${(audioInfo.outputSampleRateHz / 1000).toFixed(0)}kHz LIVE` : 'HI-RES'}
              </Text>
            </Pressable>
          </View>

          {/* Rounded Hero Card with Floating Badges (Exact Pic 1 Phone 3) */}
          <View style={[styles.heroCard, { width: QUEUE_CARD_W, height: QUEUE_CARD_W * 0.78 }]}>
            <TrackArtwork
              uri={currentTrack?.uri}
              artworkUri={currentTrack?.artworkUri}
              size={QUEUE_CARD_W}
              borderRadius={28}
              theme={theme}
              fallbackLabel="♪"
            />
            <View pointerEvents="none" style={styles.heroScrim} />

            <View style={styles.heroTopOverlay}>
              <View style={styles.heroBadgePill}>
                <View style={styles.heroBadgeCircle}>
                  <Text style={{ fontSize: 12 }}>🎧</Text>
                </View>
                <Text style={styles.heroBadgeText}>{metaCodec}</Text>
              </View>
              <Pressable onPress={() => setViewMode('player')} style={styles.heroExpandCircle}>
                <Text style={{ color: '#141414', fontSize: 14, fontWeight: '900' }}>⤢</Text>
              </Pressable>
            </View>

            <View style={styles.heroBottomOverlay}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.heroTitle} numberOfLines={2}>
                  {currentTrack?.title ?? 'No Song Playing'}
                </Text>
                <Text style={styles.heroMeta} numberOfLines={1}>
                  ⏱ {formatTime(activeDurationMs)}   •   {currentTrack?.artist ?? 'Unknown Artist'}
                </Text>
              </View>
              <Pressable
                onPress={() => currentTrack && toggleFavorite(currentTrack.id)}
                style={styles.heroFloatBtn}
              >
                <Text style={{ color: isFav ? theme.accent : '#FFF', fontSize: 19 }}>
                  {isFav ? '♥' : '♡'}
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Coral Control Bar: 00:23 • Coral Play Pill • 3/12 Vinyl */}
          <View style={styles.darkControlRow}>
            <Pressable onPress={handleSkipPrev} style={styles.darkTimePill}>
              <Text style={styles.darkTimeText}>{formatTimePadded(playback.positionMs)}</Text>
            </Pressable>

            <Pressable
              onPress={handleTogglePlay}
              style={[styles.coralPlayPill, { backgroundColor: theme.accent }]}
            >
              <Text style={{ color: '#FFF', fontSize: 17, fontWeight: '900' }}>
                {playback.isPlaying ? '❚❚' : '▶'}
              </Text>
            </Pressable>

            <Pressable onPress={handleSkipNext} style={styles.darkCircleBtn}>
              <Text style={{ color: '#FFF', fontSize: 14, fontWeight: '800' }}>⏭</Text>
            </Pressable>

            <View style={styles.vinylCounterWrap}>
              <Text style={styles.vinylCounterText}>{trackIndexLabel.short}</Text>
              <View style={styles.miniVinylDisc}>
                <View style={[styles.miniVinylCore, { backgroundColor: theme.accent }]} />
              </View>
            </View>
          </View>

          {/* Up Next Queue List */}
          <View style={{ gap: 8 }}>
            {upNextList.length === 0 ? (
              <Pressable onPress={() => router.push('/library')} style={styles.queuePill}>
                <Text style={{ color: '#9A9AA0', fontSize: 13 }}>
                  Queue is empty — tap to pick songs from Library →
                </Text>
              </Pressable>
            ) : (
              upNextList.map((item) => {
                const src = queue.length > 0 ? queue : allTracks;
                const idx = src.findIndex((t) => t.id === item.id);
                return (
                  <ExpandedQueueRow
                    key={item.id}
                    track={item}
                    rating={trackMeta[item.id]?.rating ?? 0}
                    isCurrent={currentTrack?.id === item.id}
                    accent={theme.accent}
                    theme={theme}
                    onPress={() => playTrackFromList(item, src, Math.max(0, idx))}
                    onMore={() => setMenuTrack(item)}
                  />
                );
              })
            )}
          </View>
        </ScrollView>

        <TrackActionSheet track={menuTrack} onClose={() => setMenuTrack(null)} />
      </View>
    );
  }

  /* ======================================================================== */
  /* MODE 1 & 2: PLAYER + LYRICS (1-to-1 Image 2 — "From home to lyrics")     */
  /* ======================================================================== */
  return (
    <View style={[styles.root, { backgroundColor: stageBg }]}>
      <View style={styles.playerContainer}>
        {/* Top Bar: Soft Circle ⌄ • Centered Album & Track X of Y • Soft Circle ⋯ */}
        <View style={styles.topRow}>
          <Pressable
            onPress={() => (viewMode === 'lyrics' ? setViewMode('player') : router.push('/library'))}
            style={[styles.softCircleBtn, { backgroundColor: cardSurface, borderColor: cardBorder }]}
          >
            <Text style={[styles.softCircleGlyph, { color: primaryText }]}>
              {viewMode === 'lyrics' ? '‹' : '⌄'}
            </Text>
          </Pressable>

          <Pressable onPress={() => setShowSkinsModal(true)} style={{ flex: 1, alignItems: 'center' }}>
            <Text style={[styles.topAlbumTitle, { color: primaryText }]} numberOfLines={1}>
              {viewMode === 'lyrics'
                ? (currentTrack?.title ?? 'LYRICS').toUpperCase()
                : (currentTrack?.album || 'NOW PLAYING').toUpperCase()}
            </Text>
            <Text style={[styles.topTrackSub, { color: mutedText }]} numberOfLines={1}>
              {viewMode === 'lyrics' ? currentTrack?.artist ?? '' : trackIndexLabel.text}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/lyrics')}
            style={[styles.softCircleBtn, { backgroundColor: cardSurface, borderColor: cardBorder }]}
          >
            <Text style={[styles.softCircleGlyph, { color: primaryText }]}>⋯</Text>
          </Pressable>
        </View>

        {activeLockInRule ? (
          <Text style={[styles.statusLine, { color: glowAccent }]}>
            AUTO-VOLUME: {activeLockInRule.name} ({Math.round(activeLockInRule.volumeCeiling * 100)}%)
          </Text>
        ) : toast ? (
          <Text style={[styles.statusLine, { color: glowAccent }]}>{toast}</Text>
        ) : null}

        {viewMode === 'lyrics' ? (
          /* ============================================================== */
          /* MODE 2: EDITORIAL LYRICS STAGE (Exact Image 2 — Phone 4)       */
          /* ============================================================== */
          <View style={styles.lyricsStage}>
            {inlineLyrics.length === 0 ? (
              <View style={styles.emptyLyricsCenter}>
                <Text style={[styles.lyricLineIdle, { color: mutedText, textAlign: 'center' }]}>
                  No offline lyrics saved for this song yet.
                </Text>
                <Pressable
                  onPress={() => router.push('/lyrics')}
                  style={[styles.fetchLyricsBtn, { backgroundColor: glowAccent }]}
                >
                  <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>
                    Find Synced Lyrics
                  </Text>
                </Pressable>
              </View>
            ) : (
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ gap: 16, paddingVertical: 14 }}
              >
                {inlineLyrics.map((line, idx) => {
                  const active = idx === activeLyricIdx;
                  const past = activeLyricIdx >= 0 && idx < activeLyricIdx;
                  return (
                    <Pressable
                      key={`${line.timeMs}-${idx}`}
                      onPress={() => line.timeMs >= 0 && handleSeek(line.timeMs)}
                    >
                      <Text
                        style={[
                          styles.lyricLine,
                          {
                            color: active
                              ? glowAccent
                              : past
                              ? mutedText
                              : primaryText,
                            opacity: active ? 1 : past ? 0.52 : 0.84,
                          },
                          active && styles.lyricLineActive,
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
        ) : (
          /* ============================================================== */
          /* MODE 1: REACTIVE GLOWING ARTWORK STAGE (Exact Image 2 P2 & P3) */
          /* ============================================================== */
          <View style={styles.artStage}>
            {/* Ambient multi-layer coral/crimson aura that lights up when Playing */}
            {playback.isPlaying && (
              <>
                <View
                  pointerEvents="none"
                  style={[
                    styles.artAuraOuter,
                    {
                      width: ART_SIZE + 26,
                      height: ART_SIZE + 26,
                      backgroundColor: 'rgba(242, 46, 70, 0.14)',
                    },
                  ]}
                />
                <View
                  pointerEvents="none"
                  style={[
                    styles.artAuraInner,
                    {
                      width: ART_SIZE + 12,
                      height: ART_SIZE + 12,
                      backgroundColor: 'rgba(242, 46, 70, 0.22)',
                    },
                  ]}
                />
              </>
            )}

            <Pressable
              onPress={handleTogglePlay}
              style={[
                styles.artFrame,
                {
                  width: ART_SIZE,
                  height: ART_SIZE,
                  shadowColor: playback.isPlaying ? glowAccent : '#000000',
                  shadowOpacity: playback.isPlaying ? 0.55 : 0.18,
                  shadowRadius: playback.isPlaying ? 26 : 16,
                  elevation: playback.isPlaying ? 18 : 8,
                },
              ]}
            >
              <TrackArtwork
                uri={currentTrack?.uri}
                artworkUri={currentTrack?.artworkUri}
                size={ART_SIZE}
                borderRadius={26}
                theme={theme}
                fallbackLabel={playback.isPlaying ? '♫' : '♪'}
              />
            </Pressable>
          </View>
        )}

        {/* Title Row (Only on Main Player mode — Image 2 Phones 2 & 3) */}
        {viewMode === 'player' && (
          <View style={styles.titleRow}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.songTitle, { color: primaryText }]} numberOfLines={1}>
                {(currentTrack?.title ?? 'NO SONG PLAYING').toUpperCase()}
              </Text>
              <Text style={[styles.songArtist, { color: mutedText }]} numberOfLines={1}>
                {currentTrack?.artist ?? 'Pick a song from Library'}
              </Text>
            </View>

            <Pressable
              onPress={() => {
                if (!currentTrack) return;
                addBookmark(currentTrack, playback.positionMs);
                flashToast(`Bookmarked @ ${formatTime(playback.positionMs)}`);
              }}
              style={styles.inlineIconBtn}
            >
              <Text style={{ color: mutedText, fontSize: 22, fontWeight: '600' }}>＋</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                if (!currentTrack) return;
                toggleFavorite(currentTrack.id);
                flashToast(isFav ? 'Removed from Favorites' : 'Added to Favorites ♥');
              }}
              style={styles.inlineIconBtn}
            >
              <Text style={{ color: isFav ? glowAccent : mutedText, fontSize: 22 }}>
                {isFav ? '♥' : '♡'}
              </Text>
            </Pressable>
          </View>
        )}

        {/* Glowing Scrubber */}
        <GlowScrubber
          positionMs={playback.positionMs}
          durationMs={activeDurationMs}
          isPlaying={playback.isPlaying}
          accent={glowAccent}
          showTimes={viewMode === 'player'}
          dark={isDarkTheme}
          onSeek={handleSeek}
        />

        {/* Tactile Neumorphic Transport Row (Exact Image 2 Phones 2, 3 & 4) */}
        <View style={styles.transportRow}>
          {viewMode === 'player' && (
            <Pressable
              onPress={() => {
                setShuffleOn((s) => !s);
                flashToast(!shuffleOn ? 'Shuffle On' : 'Shuffle Off');
              }}
              style={styles.sideActionBtn}
            >
              <Text style={{ color: shuffleOn ? glowAccent : mutedText, fontSize: 17, fontWeight: '700' }}>
                ⇄
              </Text>
            </Pressable>
          )}

          <Pressable
            onPress={handleSkipPrev}
            style={[
              styles.tactileSkipBtn,
              { backgroundColor: cardSurface, borderColor: cardBorder },
            ]}
          >
            <Text style={[styles.tactileSkipGlyph, { color: primaryText }]}>⏮</Text>
          </Pressable>

          {/* Hero Glowing Play/Pause Orb */}
          <View style={styles.playOrbWrap}>
            {playback.isPlaying && (
              <View
                pointerEvents="none"
                style={[styles.playOrbAura, { backgroundColor: 'rgba(242, 46, 70, 0.24)' }]}
              />
            )}
            <Pressable
              onPress={handleTogglePlay}
              style={[
                styles.playOrb,
                playback.isPlaying
                  ? {
                      backgroundColor: glowAccent,
                      borderColor: '#FF5B71',
                      shadowColor: glowAccent,
                      shadowOpacity: 0.65,
                      shadowRadius: 18,
                      elevation: 14,
                    }
                  : {
                      backgroundColor: cardSurface,
                      borderColor: cardBorder,
                      shadowColor: '#000000',
                      shadowOpacity: 0.14,
                      shadowRadius: 12,
                      elevation: 6,
                    },
              ]}
            >
              <Text
                style={[
                  styles.playOrbGlyph,
                  { color: playback.isPlaying ? '#FFFFFF' : glowAccent },
                ]}
              >
                {playback.isPlaying ? '❚❚' : '▶'}
              </Text>
            </Pressable>
          </View>

          <Pressable
            onPress={handleSkipNext}
            style={[
              styles.tactileSkipBtn,
              { backgroundColor: cardSurface, borderColor: cardBorder },
            ]}
          >
            <Text style={[styles.tactileSkipGlyph, { color: primaryText }]}>⏭</Text>
          </Pressable>

          {viewMode === 'player' && (
            <Pressable onPress={() => router.push('/dsp')} style={styles.sideActionBtn}>
              <Text style={{ color: repeatMode > 0 ? glowAccent : mutedText, fontSize: 17, fontWeight: '700' }}>
                ⫼
              </Text>
            </Pressable>
          )}
        </View>

        {/* Bottom 3-Part Utility Dock (Image 2: Lyrics • Output Device • Expand Queue) */}
        {viewMode === 'player' && (
          <View style={styles.bottomUtilityRow}>
            <Pressable
              onPress={() => setViewMode('lyrics')}
              style={[styles.softCircleBtn, { backgroundColor: cardSurface, borderColor: cardBorder }]}
            >
              <Text style={{ color: primaryText, fontSize: 15, fontWeight: '800' }}>❝</Text>
            </Pressable>

            <Pressable
              onPress={() => setShowAudioInfoModal(true)}
              style={styles.outputDeviceBtn}
            >
              <Text style={{ color: mutedText, fontSize: 13, fontWeight: '700' }} numberOfLines={1}>
                🔊  {audioInfo?.deviceName ?? 'Phone Speaker'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setViewMode('queue')}
              style={[styles.softCircleBtn, { backgroundColor: cardSurface, borderColor: cardBorder }]}
            >
              <Text style={{ color: primaryText, fontSize: 15, fontWeight: '800' }}>☰</Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Song ⋯ Action Sheet */}
      <TrackActionSheet track={menuTrack} onClose={() => setMenuTrack(null)} />

      {/* Audio Quality Modal */}
      <Modal
        visible={showAudioInfoModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAudioInfoModal(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowAudioInfoModal(false)}>
          <View style={[styles.modalCard, { backgroundColor: cardSurface, borderColor: cardBorder }]}>
            <Text style={[styles.modalTitle, { color: primaryText }]}>Audio Quality & Output</Text>
            <View style={[styles.chainNode, { backgroundColor: stageBg }]}>
              <Text style={[styles.chainLabel, { color: mutedText }]}>1. SONG FILE</Text>
              <Text style={[styles.chainVal, { color: primaryText }]}>
                {audioInfo
                  ? `${audioInfo.sourceSampleRateHz / 1000} kHz • ${audioInfo.sourceBitDepth}-bit`
                  : 'Waiting for song...'}
              </Text>
            </View>
            <View style={[styles.chainNode, { backgroundColor: stageBg }]}>
              <Text style={[styles.chainLabel, { color: mutedText }]}>2. SOUND ENGINE</Text>
              <Text style={[styles.chainVal, { color: glowAccent }]}>
                64-bit High-Precision Audio Processing
              </Text>
            </View>
            <View style={[styles.chainNode, { backgroundColor: stageBg }]}>
              <Text style={[styles.chainLabel, { color: mutedText }]}>3. OUTPUT DEVICE</Text>
              <Text style={[styles.chainVal, { color: primaryText }]}>
                {audioInfo
                  ? `${audioInfo.deviceName} • ${audioInfo.outputSampleRateHz / 1000} kHz / ${audioInfo.outputBitDepth}-bit`
                  : 'Phone Speaker'}
              </Text>
              {btCodec?.connected && (
                <Text style={{ color: glowAccent, fontSize: 11, fontWeight: '700' }}>
                  Bluetooth: {btCodec.codecName} ({btCodec.sampleRateHz / 1000} kHz)
                </Text>
              )}
            </View>
          </View>
        </Pressable>
      </Modal>

      {/* Theme Picker Modal */}
      <Modal
        visible={showSkinsModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowSkinsModal(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowSkinsModal(false)}>
          <View style={[styles.modalCard, { backgroundColor: cardSurface, borderColor: cardBorder }]}>
            <Text style={[styles.modalTitle, { color: primaryText }]}>App Theme</Text>
            <View style={styles.chipGrid}>
              {(Object.keys(THEMES) as ThemeId[]).map((id) => {
                const t = THEMES[id];
                const active = id === themeId;
                return (
                  <Pressable
                    key={id}
                    onPress={() => {
                      setThemeId(id);
                      setShowSkinsModal(false);
                    }}
                    style={[
                      styles.skinChip,
                      {
                        backgroundColor: active ? glowAccent : stageBg,
                        borderColor: active ? glowAccent : cardBorder,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? '#FFFFFF' : primaryText,
                        fontWeight: '700',
                        fontSize: 12,
                      }}
                    >
                      {t.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  /* --- MODE 1 & 2 (Image 2 Light Tactile / Adaptive) --- */
  root: { flex: 1 },
  playerContainer: {
    flex: 1,
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 14,
    justifyContent: 'space-between',
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  softCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  softCircleGlyph: { fontSize: 17, fontWeight: '800' },
  topAlbumTitle: { fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
  topTrackSub: { fontSize: 11, fontWeight: '600', marginTop: 1 },
  statusLine: { fontSize: 11, fontWeight: '800', textAlign: 'center' },
  artStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginVertical: 4,
  },
  artAuraOuter: { position: 'absolute', borderRadius: 36 },
  artAuraInner: { position: 'absolute', borderRadius: 32 },
  artFrame: { borderRadius: 26, overflow: 'hidden' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  songTitle: { fontSize: 21, fontWeight: '900', letterSpacing: -0.3 },
  songArtist: { fontSize: 14, fontWeight: '600', marginTop: 2 },
  inlineIconBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  scrubHit: { paddingVertical: 8 },
  scrubTrack: { height: 5, borderRadius: 3, justifyContent: 'center' },
  scrubFill: { height: '100%', borderRadius: 3 },
  scrubThumb: {
    position: 'absolute',
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 3.5,
  },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  timeText: { fontSize: 11, fontWeight: '700', fontFamily: 'monospace' },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 4,
  },
  sideActionBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  tactileSkipBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  tactileSkipGlyph: { fontSize: 17, fontWeight: '900' },
  playOrbWrap: { width: 86, height: 86, alignItems: 'center', justifyContent: 'center' },
  playOrbAura: { position: 'absolute', width: 86, height: 86, borderRadius: 43 },
  playOrb: {
    width: 70,
    height: 70,
    borderRadius: 35,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playOrbGlyph: { fontSize: 24, fontWeight: '900' },
  bottomUtilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  outputDeviceBtn: { paddingHorizontal: 14, paddingVertical: 8, maxWidth: '58%' },
  lyricsStage: { flex: 1, paddingVertical: 6 },
  emptyLyricsCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 20 },
  lyricLine: { fontSize: 22, fontWeight: '700', lineHeight: 30, letterSpacing: -0.3 },
  lyricLineActive: { fontSize: 25, fontWeight: '900', lineHeight: 33 },
  lyricLineIdle: { fontSize: 15, fontWeight: '600' },
  fetchLyricsBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999 },

  /* --- MODE 3 (Image 1 Phone 3 Obsidian Expanded Queue) --- */
  darkQueueRoot: { flex: 1, backgroundColor: '#0A0A0C' },
  darkQueueScroll: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 20, gap: 14 },
  darkCircleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#17171B',
    borderWidth: 1,
    borderColor: '#26262C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  darkCircleGlyph: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#151211',
    borderWidth: 1,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  liveText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  heroCard: {
    alignSelf: 'center',
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#18181C',
    position: 'relative',
  },
  heroScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '56%',
    backgroundColor: 'rgba(10,10,12,0.7)',
  },
  heroTopOverlay: {
    position: 'absolute',
    top: 14,
    left: 14,
    right: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(12,12,14,0.52)',
    paddingLeft: 4,
    paddingRight: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroBadgeCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  heroExpandCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBottomOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  heroTitle: { color: '#FFFFFF', fontSize: 21, fontWeight: '900', lineHeight: 25 },
  heroMeta: { color: 'rgba(255,255,255,0.78)', fontSize: 12, fontWeight: '600', marginTop: 4 },
  heroFloatBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(20,20,24,0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  darkControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  darkTimePill: {
    backgroundColor: '#17171B',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  darkTimeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', fontFamily: 'monospace' },
  coralPlayPill: {
    width: 56,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vinylCounterWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 'auto' },
  vinylCounterText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  miniVinylDisc: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#143040',
    borderWidth: 3,
    borderColor: '#22495E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniVinylCore: { width: 14, height: 14, borderRadius: 7 },
  queuePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#141417',
    borderWidth: 1,
    borderColor: '#202025',
    borderRadius: 22,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  queueTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  queueSub: { color: '#8E8E95', fontSize: 12, marginTop: 2 },
  queueActionCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#1F1F24',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* --- MODALS --- */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  modalCard: { borderWidth: 1, borderRadius: 24, padding: 18, gap: 12 },
  modalTitle: { fontSize: 17, fontWeight: '900' },
  chainNode: { borderRadius: 14, padding: 12, gap: 3 },
  chainLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  chainVal: { fontSize: 13, fontWeight: '700' },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  skinChip: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9 },
});