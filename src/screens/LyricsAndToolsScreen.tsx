import { useEffect, useMemo, useState } from 'react';
import {
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
    Text,
    useColorScheme,
    View,
} from 'react-native';
import { audioEngine } from '../audio/engine';
import type { AudioApiMode } from '../audio/engineContract';
import { formatDurationMs, type LrcLine, parseLrc } from '../audio/libraryUtils';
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
  theme,
}: LyricsAndToolsScreenProps) {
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

  const [tab, setTab] = useState<'lyrics' | 'tools'>('lyrics');
  const [lyrics, setLyrics] = useState<LrcLine[]>([]);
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

  // Load sidecar .lrc lyrics when track changes
  useEffect(() => {
    let active = true;
    (async () => {
      if (!trackPath) {
        setLyrics([]);
        return;
      }
      const raw = await audioEngine.getSidecarLyrics(trackPath);
      if (!active) return;
      setLyrics(raw ? parseLrc(raw) : []);
    })();
    return () => {
      active = false;
    };
  }, [trackPath]);

  // Poll playback position for synced lyrics + A-B repeat loop enforcement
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

  // Sleep timer countdown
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
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={[styles.tabRow, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        {(['lyrics', 'tools'] as const).map((t) => {
          const active = tab === t;
          return (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={[styles.tabBtn, active && { backgroundColor: palette.accent }]}
            >
              <Text style={{ color: active ? palette.accentText : palette.textMuted, fontWeight: '700' }}>
                {t === 'lyrics' ? 'Synced Lyrics' : 'Playback & Output'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'lyrics' ? (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <Text style={[styles.headerTitle, { color: palette.text }]}>{trackTitle}</Text>
          {lyrics.length === 0 ? (
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <Text style={{ color: palette.textMuted, lineHeight: 20 }}>
                No sidecar .lrc or .txt lyrics found next to this track. Place a matching .lrc file in the same folder to enable live line-by-line sync and tap-to-seek.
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
                      color: active ? palette.accent : palette.textMuted,
                      fontSize: active ? 19 : 15,
                      fontWeight: active ? '800' : '500',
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
          {/* Tempo & A-B Repeat */}
          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <Text style={[styles.cardTitle, { color: palette.text }]}>Tempo / Playback Speed</Text>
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
                      backgroundColor: speed === s ? palette.accent : palette.surface,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <Text style={{ color: speed === s ? palette.accentText : palette.text, fontWeight: '700', fontSize: 12 }}>
                    {s}x
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <Text style={[styles.cardTitle, { color: palette.text }]}>A-B Repeat Loop</Text>
            <View style={styles.pillRow}>
              <Pressable
                onPress={() => setPointA(positionMs)}
                style={[styles.pill, { backgroundColor: palette.surface, borderColor: palette.border }]}
              >
                <Text style={{ color: palette.text, fontWeight: '700', fontSize: 12 }}>
                  Set A ({pointA !== null ? formatDurationMs(pointA) : '--:--'})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setPointB(positionMs)}
                style={[styles.pill, { backgroundColor: palette.surface, borderColor: palette.border }]}
              >
                <Text style={{ color: palette.text, fontWeight: '700', fontSize: 12 }}>
                  Set B ({pointB !== null ? formatDurationMs(pointB) : '--:--'})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setPointA(null);
                  setPointB(null);
                }}
                style={[styles.pill, { backgroundColor: palette.surface, borderColor: palette.border }]}
              >
                <Text style={{ color: palette.danger, fontWeight: '700', fontSize: 12 }}>Clear</Text>
              </Pressable>
            </View>
          </View>

          {/* Sleep Timer */}
          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <Text style={[styles.cardTitle, { color: palette.text }]}>
              Sleep Timer {sleepRemainingSec !== null ? `(${formatDurationMs(sleepRemainingSec * 1000)})` : ''}
            </Text>
            <View style={styles.pillRow}>
              {SLEEP_MINUTES.map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setSleepRemainingSec(m === 0 ? null : m * 60)}
                  style={[styles.pill, { backgroundColor: palette.surface, borderColor: palette.border }]}
                >
                  <Text style={{ color: palette.text, fontWeight: '700', fontSize: 12 }}>
                    {m === 0 ? 'Off' : `${m}m`}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {/* Output Engine & Hardware Controls */}
          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <Text style={[styles.cardTitle, { color: palette.text }]}>Output Engine (Oboe)</Text>
            <View style={styles.pillRow}>
              {(['auto', 'aaudio', 'opensles'] as AudioApiMode[]).map((api) => (
                <Pressable
                  key={api}
                  onPress={() => applyOutput(api, exclusive, burstMult)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: audioApi === api ? palette.accent : palette.surface,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <Text style={{ color: audioApi === api ? palette.accentText : palette.text, fontWeight: '700', fontSize: 12 }}>
                    {api.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.switchRow}>
              <Text style={{ color: palette.text, fontWeight: '600' }}>Exclusive Low-Latency Mode</Text>
              <Switch
                value={exclusive}
                onValueChange={(v) => applyOutput(audioApi, v, burstMult)}
                trackColor={{ true: palette.accent, false: palette.border }}
              />
            </View>

            <View style={styles.switchRow}>
              <Text style={{ color: palette.text, fontWeight: '600' }}>Audio Focus & Ducking</Text>
              <Switch
                value={audioFocus}
                onValueChange={(v) => {
                  setAudioFocus(v);
                  audioEngine.setAudioFocusEnabled(v);
                }}
                trackColor={{ true: palette.accent, false: palette.border }}
              />
            </View>

            <View style={styles.switchRow}>
              <Text style={{ color: palette.text, fontWeight: '600' }}>Resume on Wired Connect</Text>
              <Switch
                value={resumeWired}
                onValueChange={(v) => applyResume(v, resumeBt, resumeUsb)}
                trackColor={{ true: palette.accent, false: palette.border }}
              />
            </View>

            <View style={styles.switchRow}>
              <Text style={{ color: palette.text, fontWeight: '600' }}>Resume on Bluetooth Connect</Text>
              <Switch
                value={resumeBt}
                onValueChange={(v) => applyResume(resumeWired, v, resumeUsb)}
                trackColor={{ true: palette.accent, false: palette.border }}
              />
            </View>

            <View style={styles.switchRow}>
              <Text style={{ color: palette.text, fontWeight: '600' }}>Resume on USB DAC Connect</Text>
              <Switch
                value={resumeUsb}
                onValueChange={(v) => applyResume(resumeWired, resumeBt, v)}
                trackColor={{ true: palette.accent, false: palette.border }}
              />
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 12 },
  tabRow: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, padding: 4, marginBottom: 12 },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  scrollContent: { paddingBottom: 40, gap: 12 },
  headerTitle: { fontSize: 18, fontWeight: '800', marginBottom: 4 },
  lyricRow: { paddingVertical: 8 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});