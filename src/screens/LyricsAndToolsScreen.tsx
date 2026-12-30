// src/screens/LyricsAndToolsScreen.tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { MiniPlayerBar } from '../components/MiniPlayerBar';
import { useLokdinApp } from '../context/LokdinAppContext';
import type { DspThemeTokens } from './DspRackScreen';

interface LyricsAndToolsScreenProps {
  trackPath?: string;
  trackTitle?: string;
  theme?: Partial<DspThemeTokens>;
}

const SPEED_STEPS = [0.5, 0.75, 0.85, 1.0, 1.15, 1.25, 1.5, 2.0];
const SLEEP_MINUTES = [0, 15, 30, 45, 60];
const FADE_CURVES: FadeCurveType[] = ['linear', 'equal_power', 'exponential'];
const HEATMAP_LABELS = ['0-20%', '20-40%', '40-60%', '60-80%', '80-100%'];

export default function LyricsAndToolsScreen({
  trackPath,
  trackTitle = 'Now Playing',
}: LyricsAndToolsScreenProps) {
  const {
    theme,
    dspThemeTokens,
    allTracks,
    currentTrack,
    trackMeta,
    activeDsp,
    updateActiveDsp,
    addBookmark,
    trackTrims,
    setTrackTrim,
    lockInRules,
    activeLockInRule,
    toggleLockInRule,
    updateLockInRule,
    stats,
    resetListeningStats,
    exportBackupJson,
    importBackupJson,
  } = useLokdinApp();

  const [tab, setTab] = useState<'lyrics' | 'dj' | 'lokdin' | 'engine'>('lyrics');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Lyrics state
  const [lyrics, setLyrics] = useState<LrcLine[]>([]);
  const [rawLyricsText, setRawLyricsText] = useState('');
  const [lyricSource, setLyricSource] = useState<'local' | 'online' | null>(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);

  // DJ & Practice state
  const [speed, setSpeed] = useState(1.0);
  const [pitchSemitones, setPitchSemitones] = useState(0);
  const [varispeedLinked, setVarispeedLinked] = useState(false);
  const [pointA, setPointA] = useState<number | null>(null);
  const [pointB, setPointB] = useState<number | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [bpm, setBpm] = useState<number | null>(null);
  const tapTimesRef = useRef<number[]>([]);

  // Engine, Bluetooth, Crossfade & Output state
  const [btInfo, setBtInfo] = useState<BluetoothCodecInfo | null>(null);
  const [audioApi, setAudioApi] = useState<AudioApiMode>('auto');
  const [exclusive, setExclusive] = useState(false);
  const [hiResMatch, setHiResMatch] = useState(true);
  const [burstMult, setBurstMult] = useState(2);
  const [fadeCurve, setFadeCurve] = useState<FadeCurveType>('equal_power');
  const [fadeMs, setFadeMs] = useState(800);
  const [audioFocus, setAudioFocus] = useState(true);
  const [resumeWired, setResumeWired] = useState(false);
  const [resumeBt, setResumeBt] = useState(false);
  const [resumeUsb, setResumeUsb] = useState(false);

  // Native Tag Editor state
  const [detailedInfo, setDetailedInfo] = useState<DetailedTrackInfo | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editAlbum, setEditAlbum] = useState('');
  const [editGenre, setEditGenre] = useState('');
  const [editYear, setEditYear] = useState('');

  // Radio Stream & Backup state
  const [radioUrl, setRadioUrl] = useState('');
  const [backupText, setBackupText] = useState('');

  const flash = useCallback((msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  const applyTempoAndPitch = useCallback(
    (nextSpeed: number, nextSemitones: number, linked: boolean) => {
      setSpeed(nextSpeed);
      setPitchSemitones(nextSemitones);
      setVarispeedLinked(linked);
      const pitchRatio = linked ? nextSpeed : Math.pow(2, nextSemitones / 12);
      audioEngine.setPlaybackSpeed(nextSpeed, Math.max(0.5, Math.min(2.0, pitchRatio)));
    },
    []
  );

  const fetchOnlineLyrics = useCallback(async () => {
    if (!currentTrack?.title) return;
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
        flash('No online lyrics found for this track.');
        return;
      }
      const data = await res.json();
      const raw = data.syncedLyrics || data.plainLyrics || '';
      if (raw) {
        setRawLyricsText(raw);
        setLyrics(parseLrc(raw));
        setLyricSource('online');
      } else {
        setLyrics([]);
        setRawLyricsText('');
        setLyricSource(null);
      }
    } catch {
      flash('Could not reach lrclib.net.');
    } finally {
      setLoadingLyrics(false);
    }
  }, [currentTrack?.title, currentTrack?.artist, flash]);

  const handleSaveLrcToDisk = useCallback(async () => {
    if (!currentTrack?.path || !rawLyricsText) return;
    const ok = await audioEngine.saveSidecarLyrics(currentTrack.path, rawLyricsText);
    flash(ok ? 'Saved .lrc file next to song!' : 'Could not write .lrc (check storage permission).');
    if (ok) setLyricSource('local');
  }, [currentTrack?.path, rawLyricsText, flash]);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingLyrics(true);
      try {
        if (trackPath) {
          const raw = await audioEngine.getSidecarLyrics(trackPath);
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
    }, 200);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [pointA, pointB]);

  useEffect(() => {
    if (tab !== 'engine') return;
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
  }, [tab]);

  useEffect(() => {
    if (sleepRemainingSec === null) return;
    if (sleepRemainingSec <= 0) {
      audioEngine.setFadeRamp(0, 1500, fadeCurve);
      setTimeout(() => audioEngine.pause(), 1500);
      setSleepRemainingSec(null);
      return;
    }
    const t = setTimeout(() => setSleepRemainingSec((s) => (s !== null ? s - 1 : null)), 1000);
    return () => clearTimeout(t);
  }, [sleepRemainingSec, fadeCurve]);

  const activeLyricIdx = useMemo(() => {
    let idx = -1;
    for (let i = 0; i < lyrics.length; i++) {
      if (lyrics[i].timeMs >= 0 && lyrics[i].timeMs <= positionMs) idx = i;
    }
    return idx;
  }, [lyrics, positionMs]);

  const handleTapBpm = useCallback(() => {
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

  const applyOutput = (nextApi: AudioApiMode, nextExcl: boolean, nextBurst: number) => {
    setAudioApi(nextApi);
    setExclusive(nextExcl);
    setBurstMult(nextBurst);
    audioEngine.setOutputOptions(nextApi, nextExcl, nextBurst);
  };

  const applyResume = (w: boolean, b: boolean, u: boolean) => {
    setResumeWired(w);
    setResumeBt(b);
    setResumeUsb(u);
    audioEngine.setResumeOnConnect(w, b, u);
  };

  const handlePlayRadio = useCallback(async () => {
    const raw = radioUrl.trim();
    if (!raw) return;
    let targetUri = raw;
    let title = 'Live Radio Stream';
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
      album: 'HTTP Stream',
      artworkUri: null,
    });
    await audioEngine.play();
    flash(`Streaming: ${title}`);
  }, [radioUrl, flash]);

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* 4-Section Sub-Tabs */}
      <View style={[styles.tabRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        {(
          [
            ['lyrics', 'Lyrics'],
            ['dj', 'DJ'],
            ['lokdin', 'Lokdin'],
            ['engine', 'Engine'],
          ] as const
        ).map(([t, label]) => {
          const active = tab === t;
          return (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={[styles.tabBtn, active && { backgroundColor: theme.accent }]}
            >
              <Text
                style={{
                  color: active ? dspThemeTokens.accentText : theme.textMuted,
                  fontWeight: '800',
                  fontSize: 11,
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {statusMsg && (
        <View style={[styles.banner, { backgroundColor: theme.surfaceAlt, borderColor: theme.accent }]}>
          <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>{statusMsg}</Text>
        </View>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 1: SYNCED LYRICS + SAVE .LRC TO DISK                      */}
      {/* ================================================================= */}
      {tab === 'lyrics' && (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
                {trackTitle}
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                {currentTrack?.artist ?? ''}{' '}
                {lyricSource ? `• ${lyricSource === 'local' ? 'Local .lrc' : 'LRCLIB Synced'}` : ''}
              </Text>
            </View>
            <View style={styles.rowGap}>
              {lyricSource === 'online' && currentTrack?.path ? (
                <Pressable
                  onPress={handleSaveLrcToDisk}
                  style={[styles.pill, { backgroundColor: theme.accent, borderColor: theme.accent }]}
                >
                  <Text style={{ color: dspThemeTokens.accentText, fontWeight: '800', fontSize: 11 }}>
                    Save .lrc
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={fetchOnlineLyrics}
                style={[styles.pill, { backgroundColor: theme.surface, borderColor: theme.border }]}
              >
                <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 11 }}>
                  {loadingLyrics ? 'Loading...' : 'Fetch'}
                </Text>
              </Pressable>
            </View>
          </View>

          {loadingLyrics ? (
            <ActivityIndicator color={theme.accent} style={{ marginTop: 32 }} />
          ) : lyrics.length === 0 ? (
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={{ color: theme.textMuted, lineHeight: 20 }}>
                No local .lrc file found next to this song. Tap "Fetch" to pull synced lyrics from LRCLIB, then tap "Save .lrc" to store them offline permanently.
              </Text>
            </View>
          ) : (
            lyrics.map((line, idx) => {
              const active = idx === activeLyricIdx;
              return (
                <Pressable
                  key={`${line.timeMs}-${idx}`}
                  onPress={() => {
                    if (line.timeMs >= 0) audioEngine.seekTo(line.timeMs);
                  }}
                  style={styles.lyricRow}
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

      {/* ================================================================= */}
      {/* SUB-TAB 2: DJ & PRACTICE TOOLKIT                                  */}
      {/* ================================================================= */}
      {tab === 'dj' && (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Varispeed, Tempo & Pitch</Text>
              <Pressable
                onPress={() => {
                  applyTempoAndPitch(1.0, 0, false);
                  flash('Reset speed & pitch to 1.0x');
                }}
              >
                <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 11 }}>Reset</Text>
              </Pressable>
            </View>

            <View style={styles.pillRow}>
              <Pressable
                onPress={() => {
                  applyTempoAndPitch(0.84, 0, true);
                  const rev = { enabled: true, roomSize: 0.78, damping: 0.35, wetMix: 0.36, width: 0.95 };
                  updateActiveDsp({ reverb: rev });
                  audioEngine.setReverb(rev);
                  flash('Slowed + Reverb engaged');
                }}
                style={[styles.pill, { backgroundColor: theme.accentSecondary, borderColor: theme.border }]}
              >
                <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 11 }}>Slowed + Reverb</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  applyTempoAndPitch(1.22, 0, true);
                  flash('Nightcore varispeed engaged');
                }}
                style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 11 }}>Nightcore</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  applyTempoAndPitch(1.0, 0, false);
                  const rev = { ...activeDsp.reverb, enabled: false };
                  updateActiveDsp({ reverb: rev });
                  audioEngine.setReverb(rev);
                  flash('Normal playback restored');
                }}
                style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 11 }}>Normal</Text>
              </Pressable>
            </View>

            <View style={styles.switchRow}>
              <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '600' }}>
                Link Pitch to Speed (Analog Tape Varispeed)
              </Text>
              <Switch
                value={varispeedLinked}
                onValueChange={(v) => applyTempoAndPitch(speed, pitchSemitones, v)}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            </View>

            <View style={styles.pillRow}>
              {SPEED_STEPS.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => applyTempoAndPitch(s, pitchSemitones, varispeedLinked)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: speed === s ? theme.accent : theme.surfaceAlt,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: speed === s ? dspThemeTokens.accentText : theme.text,
                      fontWeight: '700',
                      fontSize: 11,
                    }}
                  >
                    {s}x
                  </Text>
                </Pressable>
              ))}
            </View>

            {!varispeedLinked && (
              <View style={styles.rowBetween}>
                <Text style={{ color: theme.text, fontSize: 12, fontWeight: '700' }}>
                  Pitch Shift: {pitchSemitones > 0 ? `+${pitchSemitones}` : pitchSemitones} semitones
                </Text>
                <View style={styles.rowGap}>
                  <Pressable
                    onPress={() => applyTempoAndPitch(speed, Math.max(-12, pitchSemitones - 1), false)}
                    style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                  >
                    <Text style={{ color: theme.text, fontWeight: '900' }}>-1</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => applyTempoAndPitch(speed, Math.min(12, pitchSemitones + 1), false)}
                    style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                  >
                    <Text style={{ color: theme.text, fontWeight: '900' }}>+1</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Precision A-B Loop (±100ms)</Text>
            <View style={styles.pillRow}>
              <Pressable
                onPress={() => setPointA(positionMs)}
                style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>
                  Set A ({pointA !== null ? formatDurationMs(pointA) : '--:--'})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setPointB(positionMs)}
                style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>
                  Set B ({pointB !== null ? formatDurationMs(pointB) : '--:--'})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setPointA(null);
                  setPointB(null);
                }}
                style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={{ color: theme.danger, fontWeight: '700', fontSize: 12 }}>Clear</Text>
              </Pressable>
            </View>

            {(pointA !== null || pointB !== null) && (
              <View style={styles.pillRow}>
                {pointA !== null && (
                  <>
                    <Pressable
                      onPress={() => setPointA(Math.max(0, pointA - 100))}
                      style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                    >
                      <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700' }}>A -100ms</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setPointA(pointA + 100)}
                      style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                    >
                      <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700' }}>A +100ms</Text>
                    </Pressable>
                  </>
                )}
                {pointB !== null && (
                  <>
                    <Pressable
                      onPress={() => setPointB(Math.max(0, pointB - 100))}
                      style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                    >
                      <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700' }}>B -100ms</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setPointB(pointB + 100)}
                      style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                    >
                      <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700' }}>B +100ms</Text>
                    </Pressable>
                  </>
                )}
              </View>
            )}
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Per-Track Intro/Outro Auto-Skip & Bookmark
            </Text>
            <View style={styles.pillRow}>
              <Pressable
                onPress={() => {
                  if (!currentTrack) return;
                  setTrackTrim(currentTrack.id, { ...currentTrim, introSkipMs: positionMs });
                  flash(`Intro skip set to ${formatDurationMs(positionMs)}`);
                }}
                style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 11 }}>
                  Start At ({currentTrim?.introSkipMs ? formatDurationMs(currentTrim.introSkipMs) : '0:00'})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (!currentTrack) return;
                  setTrackTrim(currentTrack.id, { ...currentTrim, outroStopMs: positionMs });
                  flash(`Outro auto-skip set to ${formatDurationMs(positionMs)}`);
                }}
                style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 11 }}>
                  End At ({currentTrim?.outroStopMs ? formatDurationMs(currentTrim.outroStopMs) : 'End'})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (!currentTrack) return;
                  setTrackTrim(currentTrack.id, {});
                  flash('Cleared track intro/outro skips');
                }}
                style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={{ color: theme.danger, fontWeight: '700', fontSize: 11 }}>Clear</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (!currentTrack) return;
                  addBookmark(currentTrack, positionMs);
                  flash(`Bookmarked @ ${formatDurationMs(positionMs)}`);
                }}
                style={[styles.pill, { backgroundColor: theme.accent, borderColor: theme.accent }]}
              >
                <Text style={{ color: dspThemeTokens.accentText, fontWeight: '800', fontSize: 11 }}>
                  + Bookmark Now
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={[styles.cardTitle, { color: theme.text }]}>BPM Tapper</Text>
                <Text style={{ color: theme.accent, fontWeight: '900', fontSize: 22 }}>
                  {bpm ? `${bpm} BPM` : '-- BPM'}
                </Text>
              </View>
              <Pressable onPress={handleTapBpm} style={[styles.tapBtn, { backgroundColor: theme.accent }]}>
                <Text style={{ color: dspThemeTokens.accentText, fontWeight: '900', fontSize: 14 }}>
                  TAP BEAT
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.cardTitle, { color: theme.text, marginTop: 4 }]}>
              Sleep Timer {sleepRemainingSec !== null ? `(${formatDurationMs(sleepRemainingSec * 1000)})` : ''}
            </Text>
            <View style={styles.pillRow}>
              {SLEEP_MINUTES.map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setSleepRemainingSec(m === 0 ? null : m * 60)}
                  style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                >
                  <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>
                    {m === 0 ? 'Off' : `${m}m`}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </ScrollView>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 3: LOKDIN HUB (LOCK-IN RULES, RECEIPT & SKIP HEATMAP)     */}
      {/* ================================================================= */}
      {tab === 'lokdin' && (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Lock-In Context Profiles */}
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Lock-In Context Rules</Text>
              <Text style={{ color: activeLockInRule ? theme.accent : theme.textMuted, fontSize: 11, fontWeight: '800' }}>
                {activeLockInRule ? `ACTIVE: ${activeLockInRule.name}` : 'STANDBY'}
              </Text>
            </View>
            <Text style={{ color: theme.textMuted, fontSize: 11 }}>
              Automatically caps software volume and applies Fletcher-Munson loudness based on time of day and active audio route.
            </Text>

            {lockInRules.map((rule) => (
              <View
                key={rule.id}
                style={[styles.ruleBox, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13 }}>{rule.name}</Text>
                    <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                      Route: {rule.routeMatch.toUpperCase()} • Max Vol: {Math.round(rule.volumeCeiling * 100)}%
                      {rule.loudnessOverride ? ` • Loudness ${Math.round(rule.loudnessOverride * 100)}%` : ''}
                    </Text>
                  </View>
                  <Switch
                    value={rule.enabled}
                    onValueChange={() => toggleLockInRule(rule.id)}
                    trackColor={{ true: theme.accent, false: theme.border }}
                  />
                </View>

                <View style={styles.pillRow}>
                  {[0.5, 0.65, 0.8, 0.95].map((cap) => (
                    <Pressable
                      key={cap}
                      onPress={() => updateLockInRule(rule.id, { volumeCeiling: cap })}
                      style={[
                        styles.pill,
                        {
                          backgroundColor:
                            Math.abs(rule.volumeCeiling - cap) < 0.02 ? theme.accent : theme.surface,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color:
                            Math.abs(rule.volumeCeiling - cap) < 0.02
                              ? dspThemeTokens.accentText
                              : theme.text,
                          fontSize: 10,
                          fontWeight: '800',
                        }}
                      >
                        Cap {Math.round(cap * 100)}%
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
          </View>

          {/* Skip-Point Heatmap */}
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Skip-Point Heatmap</Text>
            <Text style={{ color: theme.textMuted, fontSize: 11 }}>
              Shows where in a song you usually bail and hit Next.
            </Text>
            <View style={styles.heatmapRow}>
              {stats.skipHeatmapBuckets.map((count, i) => {
                const heightPct = Math.max(10, Math.round((count / maxSkipBucket) * 100));
                return (
                  <View key={HEATMAP_LABELS[i]} style={styles.heatmapCol}>
                    <Text style={{ color: theme.textMuted, fontSize: 10, fontWeight: '700' }}>{count}</Text>
                    <View style={[styles.heatmapTrack, { backgroundColor: theme.knobTrack }]}>
                      <View
                        style={[
                          styles.heatmapBar,
                          {
                            height: `${heightPct}%`,
                            backgroundColor: count > 0 ? theme.accentSecondary : theme.border,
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
          </View>

          {/* Hardware Route Usage */}
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Hardware Output Time</Text>
            <View style={styles.pillRow}>
              {(['speaker', 'wired', 'bluetooth', 'usb'] as OutputRoute[]).map((rt) => (
                <View
                  key={rt}
                  style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                >
                  <Text style={{ color: theme.text, fontSize: 11, fontWeight: '700' }}>
                    {rt.toUpperCase()}: {Math.round((stats.routeSeconds[rt] ?? 0) / 60)}m
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* Listening Receipt */}
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Listening Receipt (Offline)</Text>
              <Pressable
                onPress={() => {
                  resetListeningStats();
                  flash('Reset listening stats');
                }}
              >
                <Text style={{ color: theme.danger, fontSize: 11, fontWeight: '800' }}>Reset Stats</Text>
              </Pressable>
            </View>
            <View style={[styles.receiptBox, { backgroundColor: theme.bg, borderColor: theme.border }]}>
              <Text selectable style={{ color: theme.text, fontFamily: 'monospace', fontSize: 11, lineHeight: 16 }}>
                {receiptText}
              </Text>
            </View>
          </View>
        </ScrollView>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 4: HARDWARE, BT CODEC, TAG EDITOR, RADIO & BACKUP         */}
      {/* ================================================================= */}
      {tab === 'engine' && (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Bluetooth Codec Inspector</Text>
            <Text style={{ color: btInfo?.connected ? theme.accent : theme.textMuted, fontWeight: '800', fontSize: 13 }}>
              {btInfo?.connected
                ? `${btInfo.deviceName} • ${btInfo.codecName} (${btInfo.sampleRateHz / 1000} kHz / ${btInfo.bitsPerSample}-bit ${btInfo.channelMode})`
                : 'No Bluetooth A2DP audio device connected'}
            </Text>
            {btInfo && btInfo.supportedEncodings.length > 0 && (
              <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                Hardware Encodings: {btInfo.supportedEncodings.join(', ')}
              </Text>
            )}
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Oboe Output & Crossfade Curves</Text>
            <View style={styles.pillRow}>
              {(['auto', 'aaudio', 'opensles'] as AudioApiMode[]).map((api) => (
                <Pressable
                  key={api}
                  onPress={() => applyOutput(api, exclusive, burstMult)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: audioApi === api ? theme.accent : theme.surfaceAlt,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: audioApi === api ? dspThemeTokens.accentText : theme.text,
                      fontWeight: '700',
                      fontSize: 11,
                    }}
                  >
                    {api.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.pillRow}>
              {FADE_CURVES.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => {
                    setFadeCurve(c);
                    audioEngine.setFadeRamp(1.0, fadeMs, c);
                  }}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: fadeCurve === c ? theme.accentSecondary : theme.surfaceAlt,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text style={{ color: fadeCurve === c ? '#FFF' : theme.text, fontSize: 11, fontWeight: '700' }}>
                    {c.replace('_', ' ').toUpperCase()}
                  </Text>
                </Pressable>
              ))}
              {[250, 800, 2000, 4000].map((ms) => (
                <Pressable
                  key={ms}
                  onPress={() => {
                    setFadeMs(ms);
                    audioEngine.setFadeRamp(1.0, ms, fadeCurve);
                  }}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: fadeMs === ms ? theme.accent : theme.surfaceAlt,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: fadeMs === ms ? dspThemeTokens.accentText : theme.text,
                      fontSize: 11,
                      fontWeight: '700',
                    }}
                  >
                    {ms}ms
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.switchRow}>
              <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>Hi-Res Hardware Rate Match</Text>
              <Switch
                value={hiResMatch}
                onValueChange={(v) => {
                  setHiResMatch(v);
                  audioEngine.setHiResRateMatch(v);
                }}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>Exclusive Low-Latency Mode</Text>
              <Switch
                value={exclusive}
                onValueChange={(v) => applyOutput(audioApi, v, burstMult)}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>Audio Focus & Ducking</Text>
              <Switch
                value={audioFocus}
                onValueChange={(v) => {
                  setAudioFocus(v);
                  audioEngine.setAudioFocusEnabled(v);
                }}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>Resume: Wired / BT / USB</Text>
              <View style={styles.rowGap}>
                {(
                  [
                    ['W', resumeWired, () => applyResume(!resumeWired, resumeBt, resumeUsb)],
                    ['BT', resumeBt, () => applyResume(resumeWired, !resumeBt, resumeUsb)],
                    ['USB', resumeUsb, () => applyResume(resumeWired, resumeBt, !resumeUsb)],
                  ] as const
                ).map(([lbl, on, fn]) => (
                  <Pressable
                    key={lbl}
                    onPress={fn}
                    style={[
                      styles.pill,
                      { backgroundColor: on ? theme.accent : theme.surfaceAlt, borderColor: theme.border },
                    ]}
                  >
                    <Text style={{ color: on ? dspThemeTokens.accentText : theme.text, fontSize: 10, fontWeight: '800' }}>
                      {lbl}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>

          {currentTrack && (
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Track Tag Editor & File Info</Text>
              {detailedInfo && (
                <Text style={{ color: theme.textMuted, fontSize: 11, fontFamily: 'monospace' }}>
                  {detailedInfo.mimeType || 'audio'} • {detailedInfo.sampleRateHz ? `${detailedInfo.sampleRateHz / 1000} kHz` : ''}{' '}
                  {detailedInfo.bitsPerSample ? `/ ${detailedInfo.bitsPerSample}-bit` : ''} •{' '}
                  {detailedInfo.bitrate ? `${Math.round(detailedInfo.bitrate / 1000)} kbps` : ''} •{' '}
                  {formatDurationMs(durationMs || currentTrack.durationMs)}
                </Text>
              )}
              <TextInput
                value={editTitle}
                onChangeText={setEditTitle}
                placeholder="Title"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, borderColor: theme.border, color: theme.text }]}
              />
              <TextInput
                value={editArtist}
                onChangeText={setEditArtist}
                placeholder="Artist"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, borderColor: theme.border, color: theme.text }]}
              />
              <View style={styles.rowGap}>
                <TextInput
                  value={editAlbum}
                  onChangeText={setEditAlbum}
                  placeholder="Album"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, borderColor: theme.border, color: theme.text }]}
                />
                <TextInput
                  value={editYear}
                  onChangeText={setEditYear}
                  placeholder="Year"
                  keyboardType="numeric"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { width: 76, backgroundColor: theme.surfaceAlt, borderColor: theme.border, color: theme.text }]}
                />
              </View>
              <Pressable
                onPress={async () => {
                  const ok = await audioEngine.updateTrackMetadata(currentTrack.uri, currentTrack.path, {
                    title: editTitle,
                    artist: editArtist,
                    album: editAlbum,
                    genre: editGenre,
                    year: editYear ? parseInt(editYear, 10) : undefined,
                  });
                  flash(ok ? 'Updated MediaStore tags!' : 'Android restricted writing this file.');
                }}
                style={[styles.pill, { backgroundColor: theme.accent, borderColor: theme.accent, alignSelf: 'flex-start' }]}
              >
                <Text style={{ color: dspThemeTokens.accentText, fontWeight: '800', fontSize: 12 }}>
                  Save Tags
                </Text>
              </Pressable>
            </View>
          )}

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>HTTP Internet Radio (.m3u / .pls / URL)</Text>
            <View style={styles.rowGap}>
              <TextInput
                value={radioUrl}
                onChangeText={setRadioUrl}
                placeholder="https://stream.example.com/live.mp3"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, borderColor: theme.border, color: theme.text }]}
              />
              <Pressable
                onPress={handlePlayRadio}
                style={[styles.pill, { backgroundColor: theme.accent, borderColor: theme.accent }]}
              >
                <Text style={{ color: dspThemeTokens.accentText, fontWeight: '800', fontSize: 12 }}>
                  Stream
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Portable Backup (.lokdin-settings JSON)
            </Text>
            <View style={styles.pillRow}>
              <Pressable
                onPress={() => {
                  setBackupText(exportBackupJson());
                  flash('Exported full settings, playlists & DSP profiles!');
                }}
                style={[styles.pill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 11 }}>Generate Backup</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  const ok = importBackupJson(backupText);
                  flash(ok ? 'Restored backup successfully!' : 'Invalid backup JSON.');
                }}
                style={[styles.pill, { backgroundColor: theme.accent, borderColor: theme.accent }]}
              >
                <Text style={{ color: dspThemeTokens.accentText, fontWeight: '800', fontSize: 11 }}>
                  Restore From Text
                </Text>
              </Pressable>
            </View>
            <TextInput
              value={backupText}
              onChangeText={setBackupText}
              multiline
              placeholder="Tap 'Generate Backup' to copy, or paste a .lokdin-settings JSON to restore..."
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.border,
                  color: theme.text,
                  height: 92,
                  textAlignVertical: 'top',
                  fontFamily: 'monospace',
                  fontSize: 10,
                },
              ]}
            />
          </View>
        </ScrollView>
      )}

      {/* Persistent Mini-Player */}
      <MiniPlayerBar />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 10 },
  tabRow: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, padding: 4, marginBottom: 10 },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  banner: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 8 },
  scrollContent: { paddingBottom: 16, gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  rowGap: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '900' },
  lyricRow: { paddingVertical: 8 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  cardTitle: { fontSize: 14, fontWeight: '800' },
  ruleBox: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 8 },
  heatmapRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', height: 110, gap: 8 },
  heatmapCol: { flex: 1, alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' },
  heatmapTrack: { width: '100%', flex: 1, borderRadius: 8, justifyContent: 'flex-end', overflow: 'hidden' },
  heatmapBar: { width: '100%', borderRadius: 8 },
  receiptBox: { borderWidth: 1, borderRadius: 10, padding: 12 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tapBtn: { borderRadius: 14, paddingHorizontal: 20, paddingVertical: 14 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 12 },
});