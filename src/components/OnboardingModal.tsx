// src/components/OnboardingModal.tsx
import { LinearGradient } from 'expo-linear-gradient';
import {
    ArrowRight,
    Check,
    ChevronLeft,
    Disc3,
    FolderSearch,
    Headphones,
    Palette,
    Sliders,
    Sparkles,
    Waves,
} from 'lucide-react-native';
import { memo, useCallback, useState } from 'react';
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
import { audioEngine } from '../audio/engine';
import type { MusicFolder } from '../audio/engineContract';
import { useLokdinApp } from '../context/LokdinAppContext';
import { THEMES, type ThemeId } from '../theme/themes';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';

export const ONBOARDING_FLAG_FILE = 'lokdin_onboarded_v1.txt';

interface OnboardingModalProps {
  visible: boolean;
  onComplete: () => void;
}

const STEPS = [
  { key: 'welcome', title: 'Welcome to Lokdin', sub: 'Studio-grade local audio, zero compromises.' },
  { key: 'theme', title: 'Pick Your Studio Look', sub: 'Switch themes anytime — updates live everywhere.' },
  { key: 'library', title: 'Connect Your Music', sub: 'Scan local FLAC, WAV, Opus & MP3 folders.' },
  { key: 'audio', title: 'Tune Your Engine', sub: 'Set crossfade, Hi-Res matching & auto-resume.' },
] as const;

const CROSSFADE_OPTS = [0, 2, 4, 6];

export const OnboardingModal = memo(function OnboardingModal({
  visible,
  onComplete,
}: OnboardingModalProps) {
  const { theme, themeId, setThemeId, setAllTracks, allTracks } = useLokdinApp();

  const [step, setStep] = useState(0);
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

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen">
      <View style={[styles.root, { backgroundColor: theme.bg }]}>
        {/* Top Progress Pills + Skip */}
        <View style={styles.topRow}>
          {step > 0 ? (
            <Pressable
              onPress={() => {
                hapticTap();
                setStep((s) => Math.max(0, s - 1));
              }}
              style={[styles.circleBtn, { backgroundColor: theme.surfaceAlt }]}
            >
              <ChevronLeft size={19} color={theme.text} strokeWidth={2.4} />
            </Pressable>
          ) : (
            <View style={{ width: 40 }} />
          )}

          <View style={styles.dotsRow}>
            {STEPS.map((s, idx) => (
              <View
                key={s.key}
                style={[
                  styles.dot,
                  {
                    width: idx === step ? 26 : 8,
                    backgroundColor: idx <= step ? theme.accent : theme.knobTrack,
                  },
                ]}
              />
            ))}
          </View>

          <Pressable
            onPress={handleFinish}
            style={styles.skipBtn}
          >
            <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '800' }}>Skip</Text>
          </Pressable>
        </View>

        {/* Step Heading */}
        <View style={styles.headerBlock}>
          <Text style={[styles.title, { color: theme.text, fontFamily: theme.fontFamily }]}>
            {currentMeta.title}
          </Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>{currentMeta.sub}</Text>
        </View>

        {/* Step Body */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.bodyContent}
          showsVerticalScrollIndicator={false}
        >
          {step === 0 && (
            <View style={{ gap: 14 }}>
              <LinearGradient
                colors={[theme.accent, theme.accentSecondary]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.welcomeHero}
              >
                <View style={styles.heroDiscCircle}>
                  <Disc3 size={48} color="#FFFFFF" strokeWidth={1.7} />
                </View>
                <Text style={styles.heroLabel}>64-BIT C++ OBOE DSP</Text>
                <Text style={styles.heroHeading}>Your music, unlocked.</Text>
                <Text style={styles.heroSub}>
                  Zero cloud lock-in. Parametric Mid/Side EQ, AutoEq targets, synced offline lyrics,
                  and hardware-grade audio routing.
                </Text>
              </LinearGradient>

              {[
                {
                  Icon: Sliders,
                  title: 'Studio Equalizer & FX',
                  desc: '10-band Graphic, Parametric M/S, Sub-Bass Synth, Tube/Tape Color & Reverb.',
                },
                {
                  Icon: Headphones,
                  title: 'Auto Output & Device Profiles',
                  desc: 'Seamless Bluetooth reconnect and automatic per-headphone DSP switching.',
                },
                {
                  Icon: Sparkles,
                  title: 'Smart Crates & Listening Stats',
                  desc: 'Vibe crates, skip heatmaps, listening receipts, and A-B practice loops.',
                },
              ].map(({ Icon, title, desc }) => (
                <View
                  key={title}
                  style={[styles.featureRow, { backgroundColor: theme.surfaceAlt }]}
                >
                  <View style={[styles.featureIcon, { backgroundColor: `${theme.accent}20` }]}>
                    <Icon size={19} color={theme.accent} strokeWidth={2.2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.featureTitle, { color: theme.text }]}>{title}</Text>
                    <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>{desc}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          {step === 1 && (
            <View style={styles.themeGrid}>
              {(Object.keys(THEMES) as ThemeId[]).map((id) => {
                const t = THEMES[id];
                const active = id === themeId;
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
                        backgroundColor: t.bg,
                        borderColor: active ? t.accent : t.border,
                        borderWidth: active ? 2.5 : 1,
                      },
                    ]}
                  >
                    <View style={styles.swatchRow}>
                      <View style={[styles.swatchDot, { backgroundColor: t.accent }]} />
                      <View style={[styles.swatchDot, { backgroundColor: t.accentSecondary }]} />
                      <View style={[styles.swatchDot, { backgroundColor: t.surfaceAlt }]} />
                      {active && (
                        <View style={[styles.checkBadge, { backgroundColor: t.accent }]}>
                          <Check size={12} color="#FFFFFF" strokeWidth={3} />
                        </View>
                      )}
                    </View>
                    <Text
                      style={{
                        color: t.text,
                        fontSize: 15,
                        fontWeight: '900',
                        fontFamily: t.fontFamily,
                      }}
                    >
                      {t.name}
                    </Text>
                    <Text style={{ color: t.textMuted, fontSize: 11, fontWeight: '600' }}>
                      {id === 'vinyl'
                        ? 'Warm editorial cream & terracotta'
                        : id === 'obsidian'
                        ? 'Matte dark studio hardware'
                        : id === 'zen'
                        ? 'Ultra-clean minimal dark'
                        : id === 'neumorphic'
                        ? 'Soft sage tactile surfaces'
                        : 'Monospace paper & ink'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          {step === 2 && (
            <View style={{ gap: 14 }}>
              <View style={[styles.scanCard, { backgroundColor: theme.surfaceAlt }]}>
                <View style={[styles.scanIconCircle, { backgroundColor: `${theme.accent}22` }]}>
                  <FolderSearch size={28} color={theme.accent} strokeWidth={2} />
                </View>
                <Text style={[styles.scanHeading, { color: theme.text }]}>
                  {scanDoneCount !== null
                    ? `Found ${scanDoneCount} local tracks`
                    : 'Scan Your Device Music'}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 12, textAlign: 'center', lineHeight: 18 }}>
                  Lokdin reads audio directly from your phone storage with zero cloud uploads.
                </Text>
                <Pressable
                  onPress={handleScanNow}
                  disabled={scanning}
                  style={[styles.scanBtn, { backgroundColor: theme.accent }]}
                >
                  {scanning ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>
                      {scanDoneCount !== null ? 'Rescan Folders' : 'Grant Access & Scan'}
                    </Text>
                  )}
                </Pressable>
              </View>

              {folders.length > 0 && (
                <View style={{ gap: 8 }}>
                  <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 }}>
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
                        style={[
                          styles.folderPill,
                          {
                            backgroundColor: theme.surfaceAlt,
                            borderColor: checked ? theme.accent : 'transparent',
                          },
                        ]}
                      >
                        <Text style={{ color: theme.text, fontWeight: '700', flex: 1 }} numberOfLines={1}>
                          {f.name}
                        </Text>
                        <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 12 }}>
                          {f.trackCount} songs
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {step === 3 && (
            <View style={{ gap: 12 }}>
              <View style={[styles.setupCard, { backgroundColor: theme.surfaceAlt }]}>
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
                    trackColor={{ true: theme.accent, false: theme.border }}
                  />
                </View>
              </View>

              <View style={[styles.setupCard, { backgroundColor: theme.surfaceAlt }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Waves size={16} color={theme.accent} strokeWidth={2.2} />
                  <Text style={[styles.featureTitle, { color: theme.text }]}>
                    Default Song Crossfade
                  </Text>
                </View>
                <View style={styles.pillRow}>
                  {CROSSFADE_OPTS.map((s) => (
                    <Pressable
                      key={s}
                      onPress={() => {
                        hapticSnap();
                        setCrossfadeSec(s);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: crossfadeSec === s ? theme.accent : theme.surface,
                          borderColor: crossfadeSec === s ? theme.accent : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: crossfadeSec === s ? '#FFFFFF' : theme.text,
                          fontSize: 12,
                          fontWeight: '800',
                        }}
                      >
                        {s === 0 ? 'Gapless' : `${s}s`}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={[styles.setupCard, { backgroundColor: theme.surfaceAlt }]}>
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
                    trackColor={{ true: theme.accent, false: theme.border }}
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
                    trackColor={{ true: theme.accent, false: theme.border }}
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
                    trackColor={{ true: theme.accent, false: theme.border }}
                  />
                </View>
              </View>
            </View>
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
            <Text style={styles.ctaText}>
              {isLast ? 'Launch Lokdin Studio' : 'Continue'}
            </Text>
            {isLast ? (
              <Palette size={17} color="#FFFFFF" strokeWidth={2.4} />
            ) : (
              <ArrowRight size={17} color="#FFFFFF" strokeWidth={2.5} />
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 24 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 },
  circleBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dotsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { height: 7, borderRadius: 4 },
  skipBtn: { paddingHorizontal: 8, paddingVertical: 6 },
  headerBlock: { gap: 4, marginBottom: 16 },
  title: { fontSize: 26, fontWeight: '900', letterSpacing: -0.5 },
  subtitle: { fontSize: 13, fontWeight: '600' },
  bodyContent: { paddingBottom: 16 },
  welcomeHero: { borderRadius: 28, padding: 22, gap: 8 },
  heroDiscCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  heroLabel: { color: 'rgba(255,255,255,0.85)', fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  heroHeading: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', letterSpacing: -0.4 },
  heroSub: { color: 'rgba(255,255,255,0.88)', fontSize: 13, lineHeight: 19, fontWeight: '500' },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, padding: 14 },
  featureIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  featureTitle: { fontSize: 14, fontWeight: '800' },
  themeGrid: { gap: 10 },
  themeCard: { borderRadius: 22, padding: 16, gap: 6 },
  swatchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  swatchDot: { width: 18, height: 18, borderRadius: 9 },
  checkBadge: {
    marginLeft: 'auto',
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanCard: { borderRadius: 26, padding: 24, alignItems: 'center', gap: 10 },
  scanIconCircle: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  scanHeading: { fontSize: 18, fontWeight: '900' },
  scanBtn: { marginTop: 6, borderRadius: 999, paddingHorizontal: 22, paddingVertical: 12 },
  folderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  setupCard: { borderRadius: 22, padding: 16, gap: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  footer: { paddingTop: 12 },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 22,
    paddingVertical: 15,
  },
  ctaText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
});