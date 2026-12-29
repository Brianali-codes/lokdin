// src/screens/LyricsAndToolsScreen.tsx
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { audioEngine } from '../audio/engine';
import type { AudioApiMode } from '../audio/engineContract';
import { formatDurationMs, type LrcLine, parseLrc } from '../audio/libraryUtils';
import { useLokdinApp } from '../context/LokdinAppContext';
import type { DspThemeTokens } from './DspRackScreen';

interface LyricsAndToolsScreenProps {
  trackPath?: string;
  trackTitle?: string;
  theme?: Partial<DspThemeTokens>;
}

const SPEED_STEPS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
const SLEEP_MINUTES = [0, 15, 30, 45, 60];

export default function LyricsAndToolsScreen({
  trackPath,
  trackTitle = 'Now Playing',
}: LyricsAndToolsScreenProps) {
  const { theme, dspThemeTokens, currentTrack } = useLokdinApp();

  const [tab, setTab] = useState<'lyrics' | 'tools'>('lyrics');
  const [lyrics, setLyrics] = useState<LrcLine[]>([]);
  const [lyricSource, setLyricSource] = useState<'local' | 'online' | null>(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const [positionMs, setPositionMs] = useState(0);

  // Playback tools
  const [speed, setSpeed] = useState(1.0);
  const [pointA, setPointA] = useState<number | null>(null);
  const [pointB, setPointB] = useState<number | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  // Output engine controls
  const [audioApi, setAudioApi] = useState<AudioApiMode>('auto');
  const [exclusive, setExclusive] = useState(false);
  const [burstMult, setBurstMult] = useState(2);
  const [audioFocus, setAudioFocus] = useState(true);
  const [resumeWired, setResumeWired] = useState(false);
  const [resumeBt, setResumeBt] = useState(false);
  const [resumeUsb, setResumeUsb] = useState(false);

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
        setLyricSource(null);
        return;
      }
      const data = await res.json();
      const raw = data.syncedLyrics || data.plainLyrics || '';
      if (raw) {
        setLyrics(parseLrc(raw));
        setLyricSource('online');
      } else {
        setLyrics([]);
        setLyricSource(null);
      }
    } catch {
      setLyrics([]);
      setLyricSource(null);
    } finally {
      setLoadingLyrics(false);
    }
  }, [currentTrack?.title, currentTrack?.artist]);

  // Load sidecar .lrc first; auto-fallback to online synced lyrics if none found
  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingLyrics(true);
      try {
        if (trackPath) {
          const raw = await audioEngine.getSidecarLyrics(trackPath);
          if (active && raw) {
            setLyrics(parseLrc(raw));
            setLyricSource('local');
            setLoadingLyrics(false);
            return;
          }
        }
        if (active) {
          setLyrics([]);
          setLyricSource(null);
        }
      } finally {
        if (active) setLoadingLyrics(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [trackPath]);

  // Poll playback position for synced lyrics + A-B repeat loop
  useEffect(() => {
    let active = true;
    const id = setInterval(async () => {
      const snap = await audioEngine.getPlaybackSnapshot();
      if (!active) return;
      setPositionMs(snap.positionMs);

      if (pointA !== null && pointB !== null && pointB > pointA && snap.positionMs >= pointB) {
        await audioEngine.seekTo(pointA);
      }
    }, 250);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [pointA, pointB]);

  useEffect(() => {
    if (sleepRemainingSec === null) return;
    if (sleepRemainingSec <= 0) {
      audioEngine.pause();
      setSleepRemainingSec(null);
      return;
    }
    const t = setTimeout(() => setSleepRemainingSec((s) => (s !== null ? s - 1 : null)), 1000);
    return () => clearTimeout(t);
  }, [sleepRemainingSec]);

  const activeLyricIdx = useMemo(() => {
    let idx = -1;
    for (let i = 0; i < lyrics.length; i++) {
      if (lyrics[i].timeMs >= 0 && lyrics[i].timeMs <= positionMs) idx = i;
    }
    return idx;
  }, [lyrics, positionMs]);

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

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      <View style={[styles.tabRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        {(['lyrics', 'tools'] as const).map((t) => {
          const active = tab === t;
          return (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={[styles.tabBtn, active && { backgroundColor: theme.accent }]}
            >
              <Text style={{ color: active ? dspThemeTokens.accentText : theme.textMuted, fontWeight: '800' }}>
                {t === 'lyrics' ? 'Synced Lyrics' : 'Playback & Output'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'lyrics' ? (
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
            <Pressable
              onPress={fetchOnlineLyrics}
              style={[styles.pill, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 12 }}>
                {loadingLyrics ? 'Loading...' : 'Fetch Lyrics'}
              </Text>
            </Pressable>
          </View>

          {loadingLyrics ? (
            <ActivityIndicator color={theme.accent} style={{ marginTop: 32 }} />
          ) : lyrics.length === 0 ? (
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={{ color: theme.textMuted, lineHeight: 20 }}>
                No local .lrc file found next to this song. Tap "Fetch Lyrics" above to pull synced lyrics automatically, or place a matching .lrc file in the song folder.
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
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Tempo / Playback Speed</Text>
            <View style={styles.pillRow}>
              {SPEED_STEPS.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => {
                    setSpeed(s);
                    audioEngine.setPlaybackSpeed(s, 1.0);
                  }}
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
                      fontSize: 12,
                    }}
                  >
                    {s}x
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>A-B Repeat Loop</Text>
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
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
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

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Output Engine (Oboe)</Text>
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
                      fontSize: 12,
                    }}
                  >
                    {api.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.switchRow}>
              <Text style={{ color: theme.text, fontWeight: '600' }}>Exclusive Low-Latency Mode</Text>
              <Switch
                value={exclusive}
                onValueChange={(v) => applyOutput(audioApi, v, burstMult)}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            </View>

            <View style={styles.switchRow}>
              <Text style={{ color: theme.text, fontWeight: '600' }}>Audio Focus & Ducking</Text>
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
              <Text style={{ color: theme.text, fontWeight: '600' }}>Resume on Wired Connect</Text>
              <Switch
                value={resumeWired}
                onValueChange={(v) => applyResume(v, resumeBt, resumeUsb)}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            </View>

            <View style={styles.switchRow}>
              <Text style={{ color: theme.text, fontWeight: '600' }}>Resume on Bluetooth Connect</Text>
              <Switch
                value={resumeBt}
                onValueChange={(v) => applyResume(resumeWired, v, resumeUsb)}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            </View>

            <View style={styles.switchRow}>
              <Text style={{ color: theme.text, fontWeight: '600' }}>Resume on USB DAC Connect</Text>
              <Switch
                value={resumeUsb}
                onValueChange={(v) => applyResume(resumeWired, resumeBt, v)}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 10 },
  tabRow: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, padding: 4, marginBottom: 12 },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  scrollContent: { paddingBottom: 40, gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  headerTitle: { fontSize: 18, fontWeight: '900' },
  lyricRow: { paddingVertical: 8 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});