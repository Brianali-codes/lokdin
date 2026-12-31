// src/components/ListeningInsightsModal.tsx
import { BarChart3, Clock, Flame, Headphones, Play, Share2, X } from 'lucide-react-native';
import { memo, useCallback, useMemo } from 'react';
import {
    Modal,
    Pressable,
    ScrollView,
    Share,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { OutputRoute, ScannedTrack } from '../audio/engineContract';
import { splitMultiValueTag } from '../audio/libraryUtils';
import {
    createEmptyListeningStats,
    formatListeningReceipt,
    isLosslessTrack,
} from '../audio/lokdinIdentity';
import { useLokdinApp } from '../context/LokdinAppContext';
import { hapticMedium, hapticTap } from '../utils/haptics';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { SpringPressable } from './MotionPrimitives';
import { TrackArtwork } from './TrackArtwork';

interface ListeningInsightsModalProps {
  visible: boolean;
  onClose: () => void;
  onPlayTrack?: (track: ScannedTrack, list: ScannedTrack[], index: number) => void;
}

const HEATMAP_LABELS = ['0–20%', '20–40%', '40–60%', '60–80%', '80–100%'];
const ROUTE_LABELS: Record<OutputRoute, string> = {
  speaker: 'Speaker',
  wired: 'Wired',
  bluetooth: 'Bluetooth',
  usb: 'USB DAC',
};

export const ListeningInsightsModal = memo(function ListeningInsightsModal({
  visible,
  onClose,
  onPlayTrack,
}: ListeningInsightsModalProps) {
  const { theme, allTracks, trackMeta, stats: rawStats } = useLokdinApp();
  const stats = rawStats ?? createEmptyListeningStats();

  const totalMins = Math.round(stats.totalListenSeconds / 60);
  const totalHrs = (stats.totalListenSeconds / 3600).toFixed(1);
  const streakGoal = Math.max(7, Math.ceil((stats.currentStreakDays + 1) / 7) * 7);
  const streakRatio = Math.min(1, stats.currentStreakDays / streakGoal);

  const topRoute = useMemo(() => {
    const entries = Object.entries(stats.routeSeconds) as [OutputRoute, number][];
    entries.sort((a, b) => b[1] - a[1]);
    return entries[0] && entries[0][1] > 0 ? ROUTE_LABELS[entries[0][0]] : 'Speaker';
  }, [stats.routeSeconds]);

  const losslessPct = useMemo(() => {
    if (allTracks.length === 0) return 0;
    const count = allTracks.filter(isLosslessTrack).length;
    return Math.round((count / allTracks.length) * 100);
  }, [allTracks]);

  const topTracks = useMemo(() => {
    return [...allTracks]
      .map((t) => ({ track: t, plays: trackMeta[t.id]?.playCount ?? 0 }))
      .filter((x) => x.plays > 0)
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 5);
  }, [allTracks, trackMeta]);

  const topArtists = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of allTracks) {
      const plays = trackMeta[t.id]?.playCount ?? 0;
      if (plays <= 0) continue;
      for (const a of splitMultiValueTag(t.artist)) {
        map.set(a, (map.get(a) ?? 0) + plays);
      }
    }
    const sorted = Array.from(map.entries())
      .map(([name, plays]) => ({ name, plays }))
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 4);
    const maxPlays = sorted[0]?.plays ?? 1;
    return sorted.map((a) => ({ ...a, ratio: a.plays / maxPlays }));
  }, [allTracks, trackMeta]);

  const maxSkipBucket = Math.max(1, ...stats.skipHeatmapBuckets);

  const handleShareReceipt = useCallback(async () => {
    hapticMedium();
    const receipt = formatListeningReceipt(stats, allTracks, trackMeta);
    try {
      await Share.share({ message: receipt });
    } catch {
      // dismissed
    }
  }, [stats, allTracks, trackMeta]);

  const ringSize = 86;
  const strokeW = 7;
  const r = (ringSize - strokeW) / 2;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - streakRatio);
  const accentBtnText = theme.isLight ? '#FFFFFF' : '#090B0E';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <LiquidGlassSurface radius={28} intensity={86} contentStyle={styles.sheet}>
          {/* HEADER */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <BarChart3 size={18} color={theme.accent} strokeWidth={2.3} />
              <Text style={[styles.title, { color: theme.text, fontFamily: theme.fontFamily }]}>
                Listening Insights
              </Text>
            </View>
            <View style={styles.headerRight}>
              <SpringPressable
                scaleTo={0.92}
                onPress={handleShareReceipt}
                style={[styles.sharePill, { backgroundColor: theme.accent }]}
              >
                <Share2 size={13} color={accentBtnText} strokeWidth={2.4} />
                <Text style={{ color: accentBtnText, fontSize: 11.5, fontWeight: '800' }}>
                  Receipt
                </Text>
              </SpringPressable>
              <SpringPressable
                scaleTo={0.9}
                onPress={() => {
                  hapticTap();
                  onClose();
                }}
                style={[
                  styles.closeBtn,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <X size={15} color={theme.text} />
              </SpringPressable>
            </View>
          </View>

          <ScrollView
            style={{ maxHeight: 470 }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.body}
          >
            {/* HERO STREAK RING + CORE METRICS */}
            <View
              style={[
                styles.heroCard,
                { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
              ]}
            >
              <View style={styles.ringWrap}>
                <Svg width={ringSize} height={ringSize}>
                  <Circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={r}
                    stroke={theme.knobTrack}
                    strokeWidth={strokeW}
                    fill="none"
                  />
                  <Circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={r}
                    stroke={theme.accent}
                    strokeWidth={strokeW}
                    strokeLinecap="round"
                    strokeDasharray={`${circ} ${circ}`}
                    strokeDashoffset={dashOffset}
                    rotation={-90}
                    origin={`${ringSize / 2}, ${ringSize / 2}`}
                    fill="none"
                  />
                </Svg>
                <View style={styles.ringCenter}>
                  <Flame size={15} color={theme.accent} />
                  <Text style={[styles.ringNum, { color: theme.text }]}>
                    {stats.currentStreakDays}d
                  </Text>
                </View>
              </View>

              <View style={styles.heroMetrics}>
                <View style={styles.metricRow}>
                  <Clock size={14} color={theme.accent} />
                  <Text style={[styles.metricVal, { color: theme.text }]}>
                    {totalMins >= 60 ? `${totalHrs} hrs` : `${totalMins} min`}
                  </Text>
                  <Text style={[styles.metricLabel, { color: theme.textMuted }]}>listened</Text>
                </View>
                <View style={styles.metricRow}>
                  <Headphones size={14} color={theme.accentSecondary} />
                  <Text style={[styles.metricVal, { color: theme.text }]}>{topRoute}</Text>
                  <Text style={[styles.metricLabel, { color: theme.textMuted }]}>top output</Text>
                </View>
                <Text style={[styles.metricSub, { color: theme.textMuted }]}>
                  {allTracks.length} songs in library · {losslessPct}% lossless
                </Text>
              </View>
            </View>

            {/* TOP ARTISTS */}
            {topArtists.length > 0 && (
              <View style={styles.section}>
                <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                  TOP ARTISTS
                </Text>
                <View style={styles.artistList}>
                  {topArtists.map((art) => (
                    <View key={art.name} style={styles.artistItem}>
                      <View style={styles.rowBetween}>
                        <Text style={[styles.artistName, { color: theme.text }]} numberOfLines={1}>
                          {art.name}
                        </Text>
                        <Text style={[styles.artistPlays, { color: theme.accent }]}>
                          {art.plays} plays
                        </Text>
                      </View>
                      <View style={[styles.barTrack, { backgroundColor: theme.knobTrack }]}>
                        <View
                          style={[
                            styles.barFill,
                            {
                              width: `${Math.max(12, Math.round(art.ratio * 100))}%`,
                              backgroundColor: theme.accent,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* HEAVY ROTATION */}
            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                HEAVY ROTATION
              </Text>
              {topTracks.length === 0 ? (
                <Text style={[styles.emptyHint, { color: theme.textMuted }]}>
                  Play a few tracks to build your heavy rotation list.
                </Text>
              ) : (
                <View style={{ gap: 8 }}>
                  {topTracks.map(({ track, plays }, idx) => (
                    <SpringPressable
                      key={track.id}
                      scaleTo={0.98}
                      onPress={() => {
                        hapticTap();
                        onPlayTrack?.(
                          track,
                          topTracks.map((x) => x.track),
                          idx
                        );
                        onClose();
                      }}
                      style={[
                        styles.trackRow,
                        { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                      ]}
                    >
                      <Text style={[styles.rankNum, { color: theme.textMuted }]}>
                        0{idx + 1}
                      </Text>
                      <TrackArtwork
                        uri={track.uri}
                        artworkUri={track.artworkUri}
                        size={40}
                        borderRadius={9}
                        theme={theme}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.trackTitle, { color: theme.text }]} numberOfLines={1}>
                          {track.title}
                        </Text>
                        <Text style={[styles.trackArtist, { color: theme.textMuted }]} numberOfLines={1}>
                          {track.artist}
                        </Text>
                      </View>
                      <View style={[styles.playCountPill, { backgroundColor: `${theme.accent}20` }]}>
                        <Play size={10} color={theme.accent} fill={theme.accent} />
                        <Text style={{ color: theme.accent, fontSize: 11, fontWeight: '800' }}>
                          {plays}
                        </Text>
                      </View>
                    </SpringPressable>
                  ))}
                </View>
              )}
            </View>

            {/* SKIP-POINT HEATMAP */}
            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                SKIP-POINT HEATMAP
              </Text>
              <View
                style={[
                  styles.heatmapCard,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <View style={styles.heatmapBars}>
                  {stats.skipHeatmapBuckets.map((count, i) => {
                    const h = Math.max(6, Math.round((count / maxSkipBucket) * 46));
                    return (
                      <View key={i} style={styles.heatCol}>
                        <Text style={[styles.heatCount, { color: theme.textMuted }]}>
                          {count}
                        </Text>
                        <View
                          style={[
                            styles.heatBar,
                            {
                              height: h,
                              backgroundColor: count > 0 ? theme.accentSecondary : theme.knobTrack,
                            },
                          ]}
                        />
                        <Text style={[styles.heatLabel, { color: theme.textMuted }]}>
                          {HEATMAP_LABELS[i]}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            </View>
          </ScrollView>
        </LiquidGlassSurface>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'flex-end',
    paddingHorizontal: 14,
    paddingBottom: 16,
  },
  sheet: { padding: 16, gap: 14 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 17, fontWeight: '800' },
  sharePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { gap: 16, paddingBottom: 6 },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderWidth: 1,
    borderRadius: 20,
    padding: 14,
  },
  ringWrap: {
    width: 86,
    height: 86,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  ringNum: { fontSize: 17, fontWeight: '900' },
  heroMetrics: { flex: 1, gap: 6 },
  metricRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metricVal: { fontSize: 15, fontWeight: '800' },
  metricLabel: { fontSize: 12, fontWeight: '600' },
  metricSub: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  section: { gap: 8 },
  sectionLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 1 },
  artistList: { gap: 9 },
  artistItem: { gap: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  artistName: { fontSize: 13, fontWeight: '700', flex: 1, paddingRight: 8 },
  artistPlays: { fontSize: 11.5, fontWeight: '800', fontFamily: 'monospace' },
  barTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  emptyHint: { fontSize: 12.5, fontWeight: '500' },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    padding: 8,
  },
  rankNum: { fontSize: 11, fontWeight: '800', fontFamily: 'monospace', width: 20, textAlign: 'center' },
  trackTitle: { fontSize: 13.5, fontWeight: '700' },
  trackArtist: { fontSize: 11.5, marginTop: 1 },
  playCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  heatmapCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  heatmapBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 82,
    gap: 8,
  },
  heatCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  heatCount: { fontSize: 10, fontWeight: '700', fontFamily: 'monospace' },
  heatBar: { width: '65%', borderRadius: 5 },
  heatLabel: { fontSize: 9.5, fontWeight: '700' },
});