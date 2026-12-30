// src/app/index.tsx
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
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
import {
  ReactiveVisualizer,
  StudioSeekbar,
} from '../components/StudioControls';
import { TrackActionSheet } from '../components/TrackActionSheet';
import { TrackArtwork } from '../components/TrackArtwork';
import { useLokdinApp } from '../context/LokdinAppContext';
import { THEMES, type ThemeId } from '../theme/themes';

function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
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

export default function NowPlayingScreen() {
  const router = useRouter();
  const {
    themeId,
    setThemeId,
    theme,
    currentTrack,
    setCurrentTrack,
    queue,
    playlists,
    toggleFavorite,
    addBookmark,
    trackTrims,
    activeLockInRule,
    recordSkipEvent,
  } = useLokdinApp();

  const [isProUnlocked, setIsProUnlocked] = useState(true);
  const [showSkinsModal, setShowSkinsModal] = useState(false);
  const [showAudioInfoModal, setShowAudioInfoModal] = useState(false);
  const [showTrackMenu, setShowTrackMenu] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [showVisualizer, setShowVisualizer] = useState(true);
  const [showInlineLyrics, setShowInlineLyrics] = useState(false);
  const [inlineLyrics, setInlineLyrics] = useState<LrcLine[]>([]);
  const [seekbarStyle, setSeekbarStyle] = useState<'waveform' | 'classic'>('waveform');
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

      // Automatic end-of-song overlapping crossfade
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
        .then(syncState);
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
  }, [repeatMode]);

  const handleSelectTheme = useCallback(
    (id: ThemeId) => {
      const target = THEMES[id];
      if (target.isPro && !isProUnlocked) return;
      setThemeId(id);
      if (id === 'zen') setShowVisualizer(false);
    },
    [isProUnlocked, setThemeId]
  );

  const playTextColor = useMemo(
    () => (theme.id === 'obsidian' || theme.id === 'zen' ? '#090B0E' : '#FFFFFF'),
    [theme.id]
  );

  const metaLine = useMemo(() => {
    if (!currentTrack) return '';
    const fmt = (currentTrack.mimeType || '').replace(/^audio\//i, '').toUpperCase();
    const kbps = currentTrack.bitrate ? `${Math.round(currentTrack.bitrate / 1000)} kbps` : '';
    const yr = currentTrack.year ? String(currentTrack.year) : '';
    return [fmt, kbps, yr].filter(Boolean).join(' • ');
  }, [currentTrack]);

  return (
    <View style={[styles.safe, { backgroundColor: theme.bg }]}>
      <View style={styles.screen}>
        {/* Top Bar */}
        <View style={styles.topBar}>
          <Pressable
            onPress={() => setShowAudioInfoModal(true)}
            style={[
              styles.badgePill,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                borderStyle: theme.borderStyle,
              },
            ]}
          >
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor: audioInfo?.isResampled
                    ? theme.accentSecondary
                    : theme.accent,
                },
              ]}
            />
            <Text style={[styles.badgeText, { color: theme.text, fontFamily: theme.fontFamily }]}>
              {audioInfo
                ? `${(audioInfo.outputSampleRateHz / 1000).toFixed(1)} kHz • ${audioInfo.deviceName}`
                : 'HI-RES AUDIO'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setShowSkinsModal(true)}
            style={[
              styles.badgePill,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                borderStyle: theme.borderStyle,
              },
            ]}
          >
            <Text style={[styles.badgeText, { color: theme.text, fontFamily: theme.fontFamily }]}>
              {theme.name} ▾
            </Text>
          </Pressable>
        </View>

        {activeLockInRule ? (
          <Text style={{ color: theme.accentSecondary, textAlign: 'center', fontSize: 10, fontWeight: '800' }}>
            AUTO-VOLUME: {activeLockInRule.name} (Max {Math.round(activeLockInRule.volumeCeiling * 100)}%)
          </Text>
        ) : toast ? (
          <Text style={{ color: theme.accent, textAlign: 'center', fontSize: 11, fontWeight: '800' }}>
            {toast}
          </Text>
        ) : null}

        {/* Hero Artwork / Inline Synced Lyrics Stage */}
        <Pressable onPress={() => setShowInlineLyrics((v) => !v)} style={styles.artStage}>
          {showInlineLyrics ? (
            <View
              style={[
                styles.lyricsBox,
                { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
              ]}
            >
              {inlineLyrics.length === 0 ? (
                <View style={styles.emptyLyrics}>
                  <Text style={{ color: theme.textMuted, textAlign: 'center', fontSize: 13 }}>
                    No offline lyrics saved for this song.
                  </Text>
                  <Pressable
                    onPress={() => router.push('/lyrics')}
                    style={[styles.badgePill, { backgroundColor: theme.accent, borderColor: theme.accent }]}
                  >
                    <Text style={{ color: playTextColor, fontWeight: '800', fontSize: 12 }}>
                      Find Lyrics
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <ScrollView contentContainerStyle={{ gap: 8, padding: 14 }}>
                  {inlineLyrics.map((line, i) => (
                    <Text
                      key={`${line.timeMs}-${i}`}
                      style={{
                        color: i === activeLyricIdx ? theme.accent : theme.textMuted,
                        fontSize: i === activeLyricIdx ? 17 : 13,
                        fontWeight: i === activeLyricIdx ? '900' : '500',
                        textAlign: 'center',
                      }}
                    >
                      {line.text}
                    </Text>
                  ))}
                </ScrollView>
              )}
            </View>
          ) : (
            <View
              style={[
                styles.artFrame,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  borderStyle: theme.borderStyle,
                  borderWidth: theme.borderWidth,
                  borderRadius: theme.id === 'vinyl' ? 140 : theme.radius * 1.4,
                },
              ]}
            >
              <TrackArtwork
                uri={currentTrack?.uri}
                artworkUri={currentTrack?.artworkUri}
                size={224}
                borderRadius={theme.id === 'vinyl' ? 112 : theme.radius}
                theme={theme}
                fallbackLabel={playback.isPlaying ? '♫' : '♪'}
              />
            </View>
          )}
        </Pressable>

        {/* Live Visualizer */}
        {showVisualizer && (
          <View style={styles.vizContainer}>
            <ReactiveVisualizer isPlaying={playback.isPlaying} theme={theme} height={36} />
          </View>
        )}

        {/* Track Title + Quick Heart / Menu */}
        <View style={styles.metaRow}>
          <Pressable
            onPress={() => {
              if (!currentTrack) return;
              toggleFavorite(currentTrack.id);
              flashToast(isFav ? 'Removed from Favorites' : 'Added to Favorites ♥');
            }}
            style={styles.metaIconBtn}
          >
            <Text style={{ color: isFav ? theme.accent : theme.textMuted, fontSize: 21 }}>
              {isFav ? '♥' : '♡'}
            </Text>
          </Pressable>

          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text
              style={[styles.trackTitle, { color: theme.text, fontFamily: theme.fontFamily }]}
              numberOfLines={1}
            >
              {currentTrack?.title ?? 'No Song Playing'}
            </Text>
            <Text
              style={[styles.trackSub, { color: theme.textMuted, fontFamily: theme.fontFamily }]}
              numberOfLines={1}
            >
              {currentTrack
                ? `${currentTrack.artist} — ${currentTrack.album}`
                : 'Pick a song from Library'}
            </Text>
            {metaLine ? (
              <Text style={[styles.metaCodec, { color: theme.accent }]}>{metaLine}</Text>
            ) : null}
          </View>

          <Pressable
            onPress={() => {
              if (currentTrack) setShowTrackMenu(true);
            }}
            style={styles.metaIconBtn}
          >
            <Text style={{ color: theme.textMuted, fontSize: 20, fontWeight: '900' }}>⋯</Text>
          </Pressable>
        </View>

        {/* Interactive Scrubber */}
        <View style={styles.seekBlock}>
          <StudioSeekbar
            positionMs={playback.positionMs}
            durationMs={activeDurationMs}
            styleMode={seekbarStyle}
            theme={theme}
            onSeek={handleSeek}
          />
          <View style={styles.timeRow}>
            <Text style={[styles.timeText, { color: theme.textMuted }]}>
              {formatTime(playback.positionMs)}
            </Text>
            <Text style={[styles.timeText, { color: theme.textMuted }]}>
              {formatTime(activeDurationMs)}
            </Text>
          </View>
        </View>

        {/* Primary Transport Dock */}
        <View style={styles.transportRow}>
          <Pressable onPress={() => setShuffleOn((s) => !s)} style={styles.sideControl}>
            <Text style={[styles.sideIcon, { color: shuffleOn ? theme.accent : theme.textMuted }]}>
              ⇄
            </Text>
          </Pressable>

          <Pressable
            onPress={() => audioEngine.skipPrevious().then(syncState)}
            style={[styles.skipBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Text style={[styles.skipIcon, { color: theme.text }]}>⏮</Text>
          </Pressable>

          <Pressable
            onPress={handleTogglePlay}
            style={[styles.playFab, { backgroundColor: theme.accent }]}
          >
            <Text style={[styles.playFabIcon, { color: playTextColor }]}>
              {playback.isPlaying ? '❚❚' : '▶'}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleSkipNext}
            style={[styles.skipBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Text style={[styles.skipIcon, { color: theme.text }]}>⏭</Text>
          </Pressable>

          <Pressable onPress={handleCycleRepeat} style={styles.sideControl}>
            <Text style={[styles.sideIcon, { color: repeatMode > 0 ? theme.accent : theme.textMuted }]}>
              {repeatMode === 1 ? '↻1' : '↻'}
            </Text>
          </Pressable>
        </View>

        {/* Bottom Quick-Action Strip */}
        <View
          style={[
            styles.quickBar,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderStyle: theme.borderStyle,
              borderRadius: theme.radius,
            },
          ]}
        >
          <Pressable onPress={() => router.push('/dsp')} style={styles.quickItem}>
            <Text style={[styles.quickLabel, { color: theme.text, fontFamily: theme.fontFamily }]}>
              EQ
            </Text>
          </Pressable>
          <View style={[styles.quickDivider, { backgroundColor: theme.border }]} />
          <Pressable
            onPress={() => {
              if (!currentTrack) return;
              addBookmark(currentTrack, playback.positionMs);
              flashToast(`Bookmarked at ${formatTime(playback.positionMs)}`);
            }}
            style={styles.quickItem}
          >
            <Text style={[styles.quickLabel, { color: theme.text, fontFamily: theme.fontFamily }]}>
              Bookmark
            </Text>
          </Pressable>
          <View style={[styles.quickDivider, { backgroundColor: theme.border }]} />
          <Pressable
            onPress={() => setShowInlineLyrics((v) => !v)}
            onLongPress={() => router.push('/lyrics')}
            style={styles.quickItem}
          >
            <Text
              style={[
                styles.quickLabel,
                { color: showInlineLyrics ? theme.accent : theme.text, fontFamily: theme.fontFamily },
              ]}
            >
              {showInlineLyrics ? 'Artwork' : 'Lyrics'}
            </Text>
          </Pressable>
          <View style={[styles.quickDivider, { backgroundColor: theme.border }]} />
          <Pressable onPress={() => router.push('/library')} style={styles.quickItem}>
            <Text style={[styles.quickLabel, { color: theme.text, fontFamily: theme.fontFamily }]}>
              Library
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Song ⋯ Action Sheet */}
      <TrackActionSheet
        track={showTrackMenu ? currentTrack : null}
        onClose={() => setShowTrackMenu(false)}
      />

      {/* Audio Quality Modal */}
      <Modal
        visible={showAudioInfoModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAudioInfoModal(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowAudioInfoModal(false)}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.text }]}>Audio Quality & Output</Text>
            <View style={[styles.chainNode, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
              <Text style={[styles.chainLabel, { color: theme.textMuted }]}>1. SONG FILE</Text>
              <Text style={[styles.chainVal, { color: theme.text }]}>
                {audioInfo
                  ? `${audioInfo.sourceSampleRateHz / 1000} kHz • ${audioInfo.sourceBitDepth}-bit`
                  : 'Waiting for song...'}
              </Text>
              {metaLine ? <Text style={{ color: theme.textMuted, fontSize: 11 }}>{metaLine}</Text> : null}
            </View>
            <View style={[styles.chainNode, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
              <Text style={[styles.chainLabel, { color: theme.textMuted }]}>2. SOUND ENGINE</Text>
              <Text style={[styles.chainVal, { color: theme.accent }]}>
                64-bit High-Precision Audio Processing
              </Text>
            </View>
            <View style={[styles.chainNode, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
              <Text style={[styles.chainLabel, { color: theme.textMuted }]}>3. OUTPUT DEVICE</Text>
              <Text style={[styles.chainVal, { color: theme.text }]}>
                {audioInfo
                  ? `${audioInfo.deviceName} • ${audioInfo.outputSampleRateHz / 1000} kHz / ${audioInfo.outputBitDepth}-bit`
                  : 'Phone Speaker'}
              </Text>
              {btCodec?.connected && (
                <Text style={{ color: theme.accent, fontSize: 11, fontWeight: '700' }}>
                  Bluetooth: {btCodec.codecName} ({btCodec.sampleRateHz / 1000} kHz / {btCodec.bitsPerSample}-bit)
                </Text>
              )}
            </View>
          </View>
        </Pressable>
      </Modal>

      {/* Themes & Layout Sheet */}
      <Modal
        visible={showSkinsModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowSkinsModal(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowSkinsModal(false)}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
            ]}
          >
            <View style={styles.timeRow}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Themes & Style</Text>
              <Pressable onPress={() => setIsProUnlocked((v) => !v)}>
                <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 12 }}>
                  {isProUnlocked ? 'PRO ACTIVE' : 'UNLOCK PRO'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.chipGrid}>
              {(Object.keys(THEMES) as ThemeId[]).map((id) => {
                const t = THEMES[id];
                const active = id === themeId;
                return (
                  <Pressable
                    key={id}
                    onPress={() => handleSelectTheme(id)}
                    style={[
                      styles.skinChip,
                      {
                        backgroundColor: active ? theme.accent : theme.surfaceAlt,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? playTextColor : theme.text,
                        fontWeight: '700',
                        fontSize: 12,
                      }}
                    >
                      {t.name} {t.isPro ? '★' : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.chipGrid}>
              <Pressable
                onPress={() => setShowVisualizer((v) => !v)}
                style={[
                  styles.skinChip,
                  {
                    backgroundColor: showVisualizer ? theme.accentSecondary : theme.surfaceAlt,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ color: showVisualizer ? '#FFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                  Visualizer: {showVisualizer ? 'ON' : 'OFF'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() =>
                  setSeekbarStyle((s) => (s === 'waveform' ? 'classic' : 'waveform'))
                }
                style={[
                  styles.skinChip,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>
                  Progress Bar: {seekbarStyle === 'waveform' ? 'Waveform' : 'Classic'}
                </Text>
              </Pressable>
            </View>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  screen: {
    flex: 1,
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 14,
    justifyContent: 'space-between',
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: '64%',
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  badgeText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },
  artStage: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    maxHeight: 268,
    marginVertical: 4,
  },
  artFrame: {
    width: 244,
    height: 244,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lyricsBox: {
    width: '100%',
    height: 244,
    borderWidth: 1,
    overflow: 'hidden',
  },
  emptyLyrics: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 20,
  },
  vizContainer: { marginBottom: 2 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackTitle: { fontSize: 20, fontWeight: '900', textAlign: 'center' },
  trackSub: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  metaCodec: { fontSize: 10, fontWeight: '800', letterSpacing: 1, marginTop: 2 },
  seekBlock: { gap: 2 },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  timeText: { fontSize: 11, fontFamily: 'monospace', fontWeight: '700' },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginVertical: 4,
  },
  sideControl: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  sideIcon: { fontSize: 18, fontWeight: '800' },
  skipBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipIcon: { fontSize: 18, fontWeight: '800' },
  playFab: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playFabIcon: { fontSize: 26, fontWeight: '900' },
  quickBar: {
    flexDirection: 'row',
    borderWidth: 1,
    height: 44,
    alignItems: 'center',
  },
  quickItem: { flex: 1, alignItems: 'center', justifyContent: 'center', height: '100%' },
  quickLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },
  quickDivider: { width: 1, height: 20 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  modalCard: { borderWidth: 1, padding: 18, gap: 12 },
  modalTitle: { fontSize: 17, fontWeight: '900' },
  chainNode: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 3 },
  chainLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  chainVal: { fontSize: 13, fontWeight: '700' },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  skinChip: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
});