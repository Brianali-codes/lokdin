// src/app/index.tsx
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { audioEngine } from '../audio/engine';
import type {
  AudioInfoSnapshot,
  PlaybackSnapshot,
  ScannedTrack,
} from '../audio/engineContract';
import { MOCK_TRACKS } from '../audio/mockLibrary';
import {
  RotaryKnob,
  SpectrumVisualizer,
  VerticalFader,
} from '../components/DspControls';
import { useLokdinApp } from '../context/LokdinAppContext';
import {
  DEFAULT_UI_MODULES,
  THEMES,
  ThemeId,
  UiModuleConfig,
  ZEN_UI_MODULES,
} from '../theme/themes';

const GRAPHIC_LABELS = ['31', '62', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'];
const GRAPHIC_FREQS_HZ = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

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

export default function LokdinMainScreen() {
  const { themeId, setThemeId, theme, currentTrack, setCurrentTrack } = useLokdinApp();

  const [isProUnlocked, setIsProUnlocked] = useState(false);
  const [showCustomizer, setShowCustomizer] = useState(false);
  const [uiModules, setUiModules] = useState<UiModuleConfig>(DEFAULT_UI_MODULES);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Playback & Telemetry
  const [playback, setPlayback] = useState<PlaybackSnapshot>({
    isPlaying: false,
    positionMs: 0,
    durationMs: 0,
    currentIndex: 0,
  });
  const [audioInfo, setAudioInfo] = useState<AudioInfoSnapshot | null>(null);

  // DSP Rack State
  const [eqMode, setEqMode] = useState<'graphic' | 'parametric'>('graphic');
  const [eqEnabled, setEqEnabled] = useState(true);
  const [toneEnabled, setToneEnabled] = useState(true);
  const [limiterEnabled, setLimiterEnabled] = useState(true);
  const [preampDb, setPreampDb] = useState(0.0);
  const [bassPct, setBassPct] = useState(50);
  const [treblePct, setTreblePct] = useState(50);
  const [graphicBands, setGraphicBands] = useState<number[]>([
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]);
  const [paramBands, setParamBands] = useState([
    { id: '1', label: 'Band 1', channel: 'L+R', gain: 3.0, freq: 100, q: 1.05, color: '#5A1E1E' },
    { id: '2', label: 'Band 2', channel: 'L+R', gain: 2.0, freq: 3200, q: 1.8, color: '#1C4426' },
  ]);

  const syncState = useCallback(async () => {
    const [pb, info] = await Promise.all([
      audioEngine.getPlaybackSnapshot(),
      audioEngine.getAudioInfo(),
    ]);
    setPlayback(pb);
    setAudioInfo(info);
  }, []);

  // Load initial track if none selected from Library yet
  useEffect(() => {
    if (!currentTrack && MOCK_TRACKS[0]) {
      const initial = mockToScannedTrack(MOCK_TRACKS[0]);
      setCurrentTrack(initial);
      audioEngine.loadTrack(initial.uri).then(syncState);
    } else {
      syncState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const id = setInterval(syncState, 250);
    return () => clearInterval(id);
  }, [syncState]);

  const handleSelectTheme = useCallback(
    (nextId: ThemeId) => {
      const target = THEMES[nextId];
      if (target.isPro && !isProUnlocked) {
        setStatusBanner(
          `"${target.name}" is a Lock-In Pro skin (one-time unlock). Tap FREE above to preview!`
        );
        return;
      }
      setThemeId(nextId);
      setStatusBanner(null);
      setUiModules(nextId === 'zen' ? ZEN_UI_MODULES : DEFAULT_UI_MODULES);
    },
    [isProUnlocked, setThemeId]
  );

  const handleToggleModule = useCallback((key: keyof UiModuleConfig) => {
    setUiModules((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handlePreampChange = useCallback((nextDb: number) => {
    setPreampDb(nextDb);
    audioEngine.setPreampDb(nextDb);
  }, []);

  const handleBandChange = useCallback(
    (index: number, nextDb: number) => {
      setGraphicBands((prev) => {
        const copy = [...prev];
        copy[index] = nextDb;
        return copy;
      });
      audioEngine.updateBand({
        index,
        type: 'peaking',
        freqHz: GRAPHIC_FREQS_HZ[index],
        gainDb: nextDb,
        q: 1.4,
        enabled: eqEnabled,
        channel: 'lr',
      });
    },
    [eqEnabled]
  );

  const handleBassChange = useCallback(
    (pct: number) => {
      setBassPct(pct);
      const gainDb = ((pct - 50) / 50) * 12;
      audioEngine.setToneBass({ freqHz: 90, gainDb, q: 0.7, enabled: toneEnabled });
    },
    [toneEnabled]
  );

  const handleTrebleChange = useCallback(
    (pct: number) => {
      setTreblePct(pct);
      const gainDb = ((pct - 50) / 50) * 12;
      audioEngine.setToneTreble({ freqHz: 8500, gainDb, q: 0.7, enabled: toneEnabled });
    },
    [toneEnabled]
  );

  const handleSelectMockTrack = useCallback(
    async (mock: (typeof MOCK_TRACKS)[number]) => {
      const track = mockToScannedTrack(mock);
      setCurrentTrack(track);
      await audioEngine.loadTrack(track.uri);
      await audioEngine.play();
      await syncState();
    },
    [setCurrentTrack, syncState]
  );

  const handleTogglePlay = useCallback(async () => {
    if (playback.isPlaying) await audioEngine.pause();
    else await audioEngine.play();
    await syncState();
  }, [playback.isPlaying, syncState]);

  const activeDurationMs = playback.durationMs || currentTrack?.durationMs || 0;
  const progressPct =
    activeDurationMs > 0 ? Math.min(100, (playback.positionMs / activeDurationMs) * 100) : 0;

  const cardStyle = useMemo(
    () => ({
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderStyle: theme.borderStyle,
      borderWidth: theme.borderWidth,
      borderRadius: theme.radius,
    }),
    [theme]
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Top Bar */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.brand, { color: theme.text, fontFamily: theme.fontFamily }]}>
              LOKDIN
            </Text>
            <Text style={[styles.subBrand, { color: theme.textMuted, fontFamily: theme.fontFamily }]}>
              {theme.name.toUpperCase()}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => setShowCustomizer((v) => !v)}
              style={[styles.pillBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
            >
              <Text style={[styles.pillText, { color: theme.text }]}>
                {showCustomizer ? 'CLOSE SKINS' : 'SKINS & UI'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setIsProUnlocked((v) => !v);
                setStatusBanner(null);
              }}
              style={[
                styles.pillBtn,
                {
                  backgroundColor: isProUnlocked ? theme.accent : theme.surfaceAlt,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.pillText,
                  { color: isProUnlocked ? '#051B11' : theme.text },
                ]}
              >
                {isProUnlocked ? 'PRO UNLOCKED' : 'FREE'}
              </Text>
            </Pressable>
          </View>
        </View>

        {statusBanner && (
          <View style={[styles.banner, { backgroundColor: theme.surfaceAlt, borderColor: theme.accentSecondary }]}>
            <Text style={[styles.bannerText, { color: theme.accentSecondary }]}>{statusBanner}</Text>
          </View>
        )}

        {/* Modular Theme & UI Customizer Drawer */}
        {showCustomizer && (
          <View style={[styles.card, cardStyle]}>
            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
              PLAYER SKINS (ONE-TIME PRO UNLOCK)
            </Text>
            <View style={styles.chipRow}>
              {(Object.keys(THEMES) as ThemeId[]).map((id) => {
                const t = THEMES[id];
                const active = id === themeId;
                return (
                  <Pressable
                    key={id}
                    onPress={() => handleSelectTheme(id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.accent : theme.surfaceAlt,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: active ? '#051B11' : theme.text }]}>
                      {t.name} {t.isPro ? '★' : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.sectionLabel, { color: theme.textMuted, marginTop: 6 }]}>
              MODULAR UI BLOCKS (TOGGLE ANYTHING ON/OFF)
            </Text>
            <View style={styles.chipRow}>
              {(
                [
                  ['showVisualizer', 'Visualizer'],
                  ['showAudioInfo', 'Audio Info'],
                  ['showEqRack', 'EQ Rack'],
                  ['showToneKnobs', 'Bass/Treble Knobs'],
                  ['showLibrary', 'Quick Tracks'],
                ] as [keyof UiModuleConfig, string][]
              ).map(([key, label]) => (
                <Pressable
                  key={key}
                  onPress={() => handleToggleModule(key)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: uiModules[key] ? theme.accentSecondary : theme.surfaceAlt,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text style={[styles.chipText, { color: uiModules[key] ? '#FFFFFF' : theme.text }]}>
                    {uiModules[key] ? '✓ ' : '+ '}
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {/* Core Now Playing Card */}
        <View style={[styles.card, cardStyle]}>
          <View style={styles.nowPlayingRow}>
            <View
              style={[
                styles.albumDisc,
                {
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.accent,
                  borderStyle: theme.borderStyle,
                },
              ]}
            >
              <View style={[styles.albumHole, { backgroundColor: theme.bg, borderColor: theme.border }]} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.trackTitle, { color: theme.text, fontFamily: theme.fontFamily }]} numberOfLines={1}>
                {currentTrack?.title ?? 'No Track'}
              </Text>
              <Text style={[styles.trackMeta, { color: theme.textMuted, fontFamily: theme.fontFamily }]} numberOfLines={1}>
                {currentTrack
                  ? `${currentTrack.artist} • ${currentTrack.album}`
                  : 'Select a track from Library'}
              </Text>
            </View>
          </View>

          {uiModules.showVisualizer && (
            <SpectrumVisualizer isPlaying={playback.isPlaying} theme={theme} />
          )}

          {/* Scrubber */}
          <View style={[styles.progressTrack, { backgroundColor: theme.knobTrack }]}>
            <View style={[styles.progressFill, { width: `${progressPct}%`, backgroundColor: theme.accent }]} />
          </View>
          <View style={styles.rowBetween}>
            <Text style={[styles.mono, { color: theme.textMuted }]}>{formatTime(playback.positionMs)}</Text>
            <Text style={[styles.mono, { color: theme.textMuted }]}>{formatTime(activeDurationMs)}</Text>
          </View>

          {/* Transport */}
          <View style={styles.controlsRow}>
            <Pressable
              onPress={() => audioEngine.seekTo(Math.max(0, playback.positionMs - 10000))}
              style={[styles.ctrlBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
            >
              <Text style={[styles.ctrlText, { color: theme.text }]}>-10s</Text>
            </Pressable>
            <Pressable
              onPress={handleTogglePlay}
              style={[styles.playBtn, { backgroundColor: theme.accent }]}
            >
              <Text style={styles.playBtnText}>{playback.isPlaying ? 'PAUSE' : 'PLAY'}</Text>
            </Pressable>
            <Pressable
              onPress={() => audioEngine.seekTo(Math.min(activeDurationMs, playback.positionMs + 10000))}
              style={[styles.ctrlBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
            >
              <Text style={[styles.ctrlText, { color: theme.text }]}>+10s</Text>
            </Pressable>
          </View>
        </View>

        {/* Honest Audio Info Signal Chain */}
        {uiModules.showAudioInfo && audioInfo && (
          <View style={[styles.card, cardStyle]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                {audioInfo.audioApi.toUpperCase()} • {eqEnabled ? 'EQ' : 'FLAT'} • {limiterEnabled ? 'LMT' : 'NO-LMT'}
              </Text>
              <Text style={[styles.mono, { color: audioInfo.isResampled ? theme.accentSecondary : theme.accent }]}>
                {audioInfo.isResampled ? 'RESAMPLED' : 'BIT-PERFECT'} ({audioInfo.outputSampleRateHz / 1000} kHz)
              </Text>
            </View>
            <Text style={[styles.mono, { color: theme.textMuted, fontSize: 12 }]}>
              {audioInfo.deviceName} • {audioInfo.sourceSampleRateHz / 1000}kHz/{audioInfo.sourceBitDepth}b →{' '}
              {audioInfo.outputSampleRateHz / 1000}kHz/{audioInfo.outputBitDepth}b
            </Text>
          </View>
        )}

        {/* Poweramp-Style EQ Rack */}
        {uiModules.showEqRack && (
          <View style={[styles.card, cardStyle]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>64-BIT DSP RACK</Text>
              <View style={styles.chipRow}>
                <Pressable
                  onPress={() => setEqMode('graphic')}
                  style={[
                    styles.miniChip,
                    { backgroundColor: eqMode === 'graphic' ? theme.accent : theme.surfaceAlt },
                  ]}
                >
                  <Text style={[styles.miniChipText, { color: eqMode === 'graphic' ? '#051B11' : theme.text }]}>
                    GRAPHIC
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    if (!isProUnlocked) {
                      setStatusBanner('Parametric 64-band EQ requires Lock-In Pro. Tap FREE above to preview!');
                      return;
                    }
                    setEqMode('parametric');
                  }}
                  style={[
                    styles.miniChip,
                    { backgroundColor: eqMode === 'parametric' ? theme.accent : theme.surfaceAlt },
                  ]}
                >
                  <Text style={[styles.miniChipText, { color: eqMode === 'parametric' ? '#051B11' : theme.text }]}>
                    PARAMETRIC ★
                  </Text>
                </Pressable>
              </View>
            </View>

            {eqMode === 'graphic' ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.faderRow}>
                <VerticalFader
                  label="Pre"
                  valueDb={preampDb}
                  minDb={-24}
                  maxDb={24}
                  accentColor={theme.accentSecondary}
                  theme={theme}
                  onChange={handlePreampChange}
                />
                {GRAPHIC_LABELS.map((freq, idx) => (
                  <VerticalFader
                    key={freq}
                    label={freq}
                    valueDb={graphicBands[idx]}
                    accentColor={theme.accent}
                    theme={theme}
                    onChange={(v) => handleBandChange(idx, v)}
                  />
                ))}
              </ScrollView>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.paramRow}>
                {paramBands.map((band, i) => (
                  <View
                    key={band.id}
                    style={[
                      styles.paramCard,
                      { backgroundColor: band.color, borderRadius: theme.radius },
                    ]}
                  >
                    <Text style={styles.paramHeader}>
                      {band.label} • {band.channel}
                    </Text>
                    <Text style={styles.paramMeta}>
                      Freq: {band.freq} Hz | Q: {band.q}
                    </Text>
                    <VerticalFader
                      label="Gain"
                      valueDb={band.gain}
                      accentColor="#FBBF24"
                      theme={THEMES.obsidian}
                      onChange={(nextGain) => {
                        setParamBands((prev) =>
                          prev.map((b, idx) => (idx === i ? { ...b, gain: nextGain } : b))
                        );
                        audioEngine.updateBand({
                          index: i,
                          type: 'peaking',
                          freqHz: band.freq,
                          gainDb: nextGain,
                          q: band.q,
                          enabled: eqEnabled,
                          channel: 'lr',
                        });
                      }}
                    />
                  </View>
                ))}
              </ScrollView>
            )}

            {/* Equ / Tone / Limit Strip */}
            <View style={styles.dspToggleRow}>
              <Pressable
                onPress={() => {
                  const next = !eqEnabled;
                  setEqEnabled(next);
                  graphicBands.forEach((gainDb, idx) =>
                    audioEngine.updateBand({
                      index: idx,
                      type: 'peaking',
                      freqHz: GRAPHIC_FREQS_HZ[idx],
                      gainDb,
                      q: 1.4,
                      enabled: next,
                      channel: 'lr',
                    })
                  );
                }}
                style={[
                  styles.dspToggleBtn,
                  { backgroundColor: eqEnabled ? theme.accent : theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.dspToggleText, { color: eqEnabled ? '#051B11' : theme.text }]}>Equ</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  const next = !toneEnabled;
                  setToneEnabled(next);
                  audioEngine.setToneBass({ freqHz: 90, gainDb: ((bassPct - 50) / 50) * 12, q: 0.7, enabled: next });
                  audioEngine.setToneTreble({ freqHz: 8500, gainDb: ((treblePct - 50) / 50) * 12, q: 0.7, enabled: next });
                }}
                style={[
                  styles.dspToggleBtn,
                  { backgroundColor: toneEnabled ? theme.accent : theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.dspToggleText, { color: toneEnabled ? '#051B11' : theme.text }]}>Tone</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  const next = !limiterEnabled;
                  setLimiterEnabled(next);
                  audioEngine.setLimiterEnabled(next);
                }}
                style={[
                  styles.dspToggleBtn,
                  { backgroundColor: limiterEnabled ? theme.accent : theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.dspToggleText, { color: limiterEnabled ? '#051B11' : theme.text }]}>Limit</Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* Rotary Bass & Treble Knobs */}
        {uiModules.showToneKnobs && (
          <View style={[styles.card, cardStyle]}>
            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>TONE KNOBS</Text>
            <View style={styles.knobRow}>
              <RotaryKnob
                label="BASS"
                value={bassPct}
                color={theme.accentSecondary}
                theme={theme}
                onChange={handleBassChange}
              />
              <RotaryKnob
                label="TREBLE"
                value={treblePct}
                color={theme.accent}
                theme={theme}
                onChange={handleTrebleChange}
              />
            </View>
          </View>
        )}

        {/* Quick Demo Tracks */}
        {uiModules.showLibrary && (
          <View style={[styles.card, cardStyle]}>
            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>QUICK DEMO TRACKS</Text>
            {MOCK_TRACKS.map((track) => {
              const active = currentTrack?.uri === track.uri;
              return (
                <Pressable
                  key={track.uri}
                  onPress={() => handleSelectMockTrack(track)}
                  style={[
                    styles.trackRow,
                    active && { backgroundColor: theme.surfaceAlt, borderColor: theme.accent, borderWidth: 1 },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.trackRowTitle, { color: theme.text, fontFamily: theme.fontFamily }]}>
                      {track.title}
                    </Text>
                    <Text style={[styles.trackRowSub, { color: theme.textMuted }]}>
                      {track.artist} • {track.format} {track.sampleRateHz / 1000}kHz/{track.bitDepth}b
                    </Text>
                  </View>
                  <Text style={[styles.mono, { color: theme.textMuted }]}>{formatTime(track.durationMs)}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 18, gap: 14, maxWidth: 680, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { fontSize: 22, fontWeight: '900', letterSpacing: 3 },
  subBrand: { fontSize: 10, fontWeight: '700', letterSpacing: 1.5, marginTop: 2 },
  headerActions: { flexDirection: 'row', gap: 8 },
  pillBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  pillText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  banner: { padding: 10, borderRadius: 8, borderWidth: 1 },
  bannerText: { fontSize: 12, fontWeight: '600' },
  card: { padding: 16, gap: 12 },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  nowPlayingRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  albumDisc: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  albumHole: { width: 16, height: 16, borderRadius: 8, borderWidth: 1 },
  trackTitle: { fontSize: 18, fontWeight: '800' },
  trackMeta: { fontSize: 13, marginTop: 2 },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  controlsRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 16 },
  ctrlBtn: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 10, borderWidth: 1 },
  ctrlText: { fontWeight: '700' },
  playBtn: { paddingVertical: 12, paddingHorizontal: 34, borderRadius: 999 },
  playBtnText: { color: '#051B11', fontWeight: '900', letterSpacing: 1 },
  mono: { fontSize: 12, fontFamily: 'monospace' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: '700' },
  miniChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  miniChipText: { fontSize: 10, fontWeight: '800' },
  faderRow: { gap: 8, paddingVertical: 6 },
  paramRow: { gap: 12, paddingVertical: 6 },
  paramCard: { width: 170, padding: 12, alignItems: 'center', gap: 6 },
  paramHeader: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  paramMeta: { color: '#D1D5DB', fontSize: 11, fontFamily: 'monospace' },
  dspToggleRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  dspToggleBtn: { flex: 1, paddingVertical: 9, borderRadius: 8, borderWidth: 1, alignItems: 'center' },
  dspToggleText: { fontSize: 12, fontWeight: '800' },
  knobRow: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 6 },
  trackRow: { flexDirection: 'row', alignItems: 'center', padding: 10, borderRadius: 10, gap: 10 },
  trackRowTitle: { fontSize: 14, fontWeight: '700' },
  trackRowSub: { fontSize: 12, marginTop: 2 },
});