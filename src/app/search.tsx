// src/app/search.tsx
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  Clock,
  Disc3,
  Flame,
  Heart,
  Info,
  ListMusic,
  ListPlus,
  ListStart,
  MoreVertical,
  Play,
  Search,
  Settings,
  Sparkles,
  Star,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { audioEngine } from '../audio/engine';
import type { ScannedTrack } from '../audio/engineContract';
import { MOCK_TRACKS } from '../audio/mockLibrary';
import { BitChordContextMenu } from '../components/BitChordContextMenu';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { SpringPressable } from '../components/MotionPrimitives';
import { PlayingEqBadge } from '../components/PlayingEqBadge';
import { SwipeableTrackRow } from '../components/SwipeableTrackRow';
import { TrackActionSheet } from '../components/TrackActionSheet';
import { TrackArtwork } from '../components/TrackArtwork';
import { useGlassScroll } from '../context/GlassScrollContext';
import { useLokdinApp } from '../context/LokdinAppContext';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';

type SearchTab = 'all' | 'songs' | 'albums' | 'artists';
type BrowseCrateId =
  | 'hires'
  | 'recent'
  | 'unplayed'
  | 'long'
  | 'most_played'
  | 'favorites';

const RECENT_SEARCH_FILE = 'lokdin_recent_searches_v1.json';

const SEARCH_TABS: { id: SearchTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'songs', label: 'Songs' },
  { id: 'albums', label: 'Albums' },
  { id: 'artists', label: 'Artists' },
];

const BROWSE_CRATES: {
  id: BrowseCrateId;
  label: string;
  subtitle: string;
  colors: [string, string];
  Icon: typeof Disc3;
}[] = [
  {
    id: 'hires',
    label: 'Hi-Res & Lossless',
    subtitle: 'FLAC, WAV, ALAC',
    colors: ['#0EA5E9', '#1D4ED8'],
    Icon: Disc3,
  },
  {
    id: 'recent',
    label: 'Recently Added',
    subtitle: 'Fresh in library',
    colors: ['#10B981', '#047857'],
    Icon: Sparkles,
  },
  {
    id: 'most_played',
    label: 'Heavy Rotation',
    subtitle: 'Most played songs',
    colors: ['#F97316', '#C2410C'],
    Icon: Flame,
  },
  {
    id: 'favorites',
    label: 'Favorites',
    subtitle: 'Your liked tracks',
    colors: ['#EC4899', '#BE185D'],
    Icon: Heart,
  },
  {
    id: 'unplayed',
    label: 'Unplayed Gems',
    subtitle: 'Zero plays yet',
    colors: ['#8B5CF6', '#5B21B6'],
    Icon: Star,
  },
  {
    id: 'long',
    label: 'Long Sessions',
    subtitle: 'Tracks 8+ mins',
    colors: ['#14B8A6', '#0F766E'],
    Icon: Clock,
  },
];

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

export default function LokdinSearchScreen() {
  const router = useRouter();
  const glassScroll = useGlassScroll();
  const {
    theme,
    allTracks,
    currentTrack,
    playTrackFromList,
    playNext,
    addToQueue,
    playlists,
    toggleFavorite,
    trackMeta,
  } = useLokdinApp();

  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<SearchTab>('all');
  const [activeCrate, setActiveCrate] = useState<BrowseCrateId | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [menuTrack, setMenuTrack] = useState<ScannedTrack | null>(null);
  const [playlistTargetTrack, setPlaylistTargetTrack] = useState<ScannedTrack | null>(null);

  useEffect(() => {
    audioEngine
      .readAppFile(RECENT_SEARCH_FILE)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setRecentSearches(parsed.slice(0, 8));
      })
      .catch(() => {});
  }, []);

  const saveRecentSearch = useCallback((term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(
        0,
        8
      );
      audioEngine.writeAppFile(RECENT_SEARCH_FILE, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const clearRecentSearches = useCallback(() => {
    hapticTap();
    setRecentSearches([]);
    audioEngine.writeAppFile(RECENT_SEARCH_FILE, '[]').catch(() => {});
  }, []);

  const displayTracks = useMemo(
    () => (allTracks.length > 0 ? allTracks : MOCK_TRACKS.map(mockToScannedTrack)),
    [allTracks]
  );

  const favIds = useMemo(
    () => new Set(playlists.find((p) => p.id === 'pl_favorites')?.trackIds ?? []),
    [playlists]
  );

  const getCrateTracks = useCallback(
    (crateId: BrowseCrateId): ScannedTrack[] => {
      switch (crateId) {
        case 'hires':
          return displayTracks.filter((t) => {
            const fmt = `${t.mimeType ?? ''} ${t.path ?? ''}`.toLowerCase();
            return fmt.includes('flac') || fmt.includes('wav') || fmt.includes('alac') || fmt.includes('aiff');
          });
        case 'recent':
          return [...displayTracks]
            .sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0))
            .slice(0, 40);
        case 'most_played':
          return [...displayTracks]
            .filter((t) => (trackMeta[t.id]?.playCount ?? 0) > 0)
            .sort((a, b) => (trackMeta[b.id]?.playCount ?? 0) - (trackMeta[a.id]?.playCount ?? 0));
        case 'favorites':
          return displayTracks.filter((t) => favIds.has(t.id));
        case 'unplayed':
          return displayTracks.filter((t) => (trackMeta[t.id]?.playCount ?? 0) === 0);
        case 'long':
          return displayTracks.filter((t) => t.durationMs >= 8 * 60 * 1000);
      }
    },
    [displayTracks, favIds, trackMeta]
  );

  const results = useMemo(() => {
    const base = activeCrate ? getCrateTracks(activeCrate) : displayTracks;
    const q = query.trim().toLowerCase();
    if (!q) return activeCrate ? base : [];
    return base.filter((t) => {
      if (activeTab === 'albums') return t.album.toLowerCase().includes(q);
      if (activeTab === 'artists') return t.artist.toLowerCase().includes(q);
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
      );
    });
  }, [displayTracks, activeCrate, getCrateTracks, query, activeTab]);

  const showBrowseEmptyState = query.trim().length === 0 && !activeCrate;
  const topResult = query.trim().length > 0 ? results[0] ?? null : null;

  const handlePlay = useCallback(
    async (track: ScannedTrack, index: number) => {
      hapticTap();
      if (query.trim().length > 0) saveRecentSearch(query);
      await playTrackFromList(track, results, index);
      router.push('/player');
    },
    [query, saveRecentSearch, playTrackFromList, results, router]
  );

  const activePillBg = theme.isLight ? theme.text : '#FFFFFF';
  const activePillText = theme.isLight ? theme.bg : '#090B0E';
  const softBg = theme.isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)';
  const accentBtnText = theme.isLight ? '#FFFFFF' : '#090B0E';
  const activeCrateMeta = BROWSE_CRATES.find((c) => c.id === activeCrate);

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* TOP LIQUID GLASS SEARCH BAR + SETTINGS */}
      <View style={styles.topRow}>
        <LiquidGlassSurface radius={24} style={{ flex: 1 }} contentStyle={styles.searchPill}>
          <Search size={18} color={theme.textMuted} strokeWidth={2.1} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => saveRecentSearch(query)}
            placeholder="Search songs, artists, albums..."
            placeholderTextColor={theme.textMuted}
            returnKeyType="search"
            style={[styles.searchInput, { color: theme.text }]}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} style={styles.clearBtn}>
              <X size={17} color={theme.textMuted} />
            </Pressable>
          )}
        </LiquidGlassSurface>

        <SpringPressable
          scaleTo={0.9}
          onPress={() => {
            hapticTap();
            router.push('/lyrics');
          }}
          style={[
            styles.settingsBtn,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
          ]}
        >
          <Settings size={18} color={theme.text} strokeWidth={2} />
        </SpringPressable>
      </View>

      {/* ACTIVE CRATE FILTER CHIP OR SEGMENTED TABS */}
      {activeCrateMeta ? (
        <View style={styles.activeCrateRow}>
          <View style={[styles.activeCrateChip, { backgroundColor: `${theme.accent}20`, borderColor: theme.accent }]}>
            <Text style={{ color: theme.accent, fontSize: 12.5, fontWeight: '800' }}>
              {activeCrateMeta.label} ({results.length})
            </Text>
            <Pressable
              onPress={() => {
                hapticTap();
                setActiveCrate(null);
              }}
              style={{ padding: 2 }}
            >
              <X size={14} color={theme.accent} />
            </Pressable>
          </View>
        </View>
      ) : !showBrowseEmptyState ? (
        <View style={styles.segmentedTrackWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.segmentedTrack}
          >
            {SEARCH_TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <SpringPressable
                  key={t.id}
                  scaleTo={0.94}
                  onPress={() => {
                    hapticSnap();
                    setActiveTab(t.id);
                  }}
                  style={[
                    styles.segTab,
                    { backgroundColor: active ? activePillBg : softBg },
                  ]}
                >
                  <Text
                    style={[
                      styles.segText,
                      { color: active ? activePillText : theme.text },
                    ]}
                  >
                    {t.label}
                  </Text>
                </SpringPressable>
              );
            })}
          </ScrollView>
        </View>
      ) : undefined}

      {/* RICH EMPTY STATE: RECENT SEARCHES + BROWSE CRATES */}
      {showBrowseEmptyState ? (
        <ScrollView
          contentContainerStyle={styles.browseContent}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={(e) => { if (glassScroll) glassScroll.scrollY.value = e.nativeEvent.contentOffset.y; }}
          keyboardShouldPersistTaps="handled"
        >
          {recentSearches.length > 0 && (
            <View style={styles.sectionBlock}>
              <View style={styles.rowBetween}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Recent Searches
                </Text>
                <Pressable onPress={clearRecentSearches}>
                  <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '600' }}>
                    Clear
                  </Text>
                </Pressable>
              </View>
              <View style={styles.recentWrap}>
                {recentSearches.map((term) => (
                  <SpringPressable
                    key={term}
                    scaleTo={0.94}
                    onPress={() => {
                      hapticSnap();
                      setQuery(term);
                    }}
                    style={[
                      styles.recentChip,
                      { backgroundColor: softBg, borderColor: theme.border },
                    ]}
                  >
                    <Clock size={12} color={theme.textMuted} />
                    <Text style={{ color: theme.text, fontSize: 12.5, fontWeight: '600' }}>
                      {term}
                    </Text>
                  </SpringPressable>
                ))}
              </View>
            </View>
          )}

          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Browse Your Library
            </Text>
            <View style={styles.crateGrid}>
              {BROWSE_CRATES.map((crate) => {
                const count = getCrateTracks(crate.id).length;
                return (
                  <SpringPressable
                    key={crate.id}
                    scaleTo={0.96}
                    onPress={() => {
                      hapticSnap();
                      setActiveCrate(crate.id);
                    }}
                    style={styles.crateCard}
                  >
                    <LinearGradient
                      colors={crate.colors}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                    <View style={styles.crateTopRow}>
                      <crate.Icon size={20} color="#FFFFFF" strokeWidth={2.1} />
                      <Text style={styles.crateCount}>{count}</Text>
                    </View>
                    <View>
                      <Text style={styles.crateTitle} numberOfLines={1}>
                        {crate.label}
                      </Text>
                      <Text style={styles.crateSub} numberOfLines={1}>
                        {crate.subtitle}
                      </Text>
                    </View>
                  </SpringPressable>
                );
              })}
            </View>
          </View>
        </ScrollView>
      ) : (
        /* LIVE SEARCH / CRATE RESULTS */
        <FlatList
          data={results}
          keyExtractor={(item, idx) => `${item.id}-${idx}`}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={(e) => { if (glassScroll) glassScroll.scrollY.value = e.nativeEvent.contentOffset.y; }}
          contentContainerStyle={{ paddingBottom: 170 }}
          ListHeaderComponent={
            topResult ? (
              <View style={styles.topResultSection}>
                <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                  TOP RESULT
                </Text>

                <LiquidGlassSurface radius={22} contentStyle={styles.topResultCard}>
                  <SpringPressable
                    scaleTo={0.98}
                    onPress={() => handlePlay(topResult, 0)}
                    style={styles.topResultRow}
                  >
                    <TrackArtwork
                      uri={topResult.uri}
                      artworkUri={topResult.artworkUri}
                      size={60}
                      borderRadius={12}
                      theme={theme}
                    />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.topResultTitle, { color: theme.text }]}
                        numberOfLines={1}
                      >
                        {topResult.title}
                      </Text>
                      <Text
                        style={[styles.topResultArtist, { color: theme.textMuted }]}
                        numberOfLines={1}
                      >
                        {topResult.artist}
                      </Text>
                    </View>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        hapticTap();
                        setMenuTrack(topResult);
                      }}
                      style={styles.rowMoreBtn}
                    >
                      <MoreVertical size={19} color={theme.textMuted} />
                    </Pressable>
                  </SpringPressable>

                  <View style={styles.topActionRow}>
                    <SpringPressable
                      scaleTo={0.95}
                      onPress={() => {
                        hapticMedium();
                        handlePlay(topResult, 0);
                      }}
                      style={[styles.filledPillBtn, { backgroundColor: theme.accent }]}
                    >
                      <Play size={14} color={accentBtnText} fill={accentBtnText} />
                      <Text style={{ color: accentBtnText, fontSize: 13, fontWeight: '800' }}>
                        Play
                      </Text>
                    </SpringPressable>

                    <SpringPressable
                      scaleTo={0.95}
                      onPress={() => {
                        hapticTap();
                        setPlaylistTargetTrack(topResult);
                      }}
                      style={[
                        styles.outlinedPillBtn,
                        { backgroundColor: softBg, borderColor: theme.border },
                      ]}
                    >
                      <ListPlus size={16} color={theme.text} />
                      <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700' }}>
                        Playlist
                      </Text>
                    </SpringPressable>
                  </View>
                </LiquidGlassSurface>

                <Text style={[styles.sectionLabel, { color: theme.textMuted, marginTop: 10 }]}>
                  RESULTS
                </Text>
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No matching tracks found.
            </Text>
          }
          renderItem={({ item, index }) => {
            const active = currentTrack?.id === item.id;
            return (
              <SwipeableTrackRow
                onSwipeRight={() => playNext(item)}
                onSwipeLeft={() => toggleFavorite(item.id)}
                isLiked={favIds.has(item.id)}
              >
                <SpringPressable
                  scaleTo={0.985}
                  onPress={() => handlePlay(item, index)}
                  onLongPress={() => {
                    hapticMedium();
                    setMenuTrack(item);
                  }}
                  style={[
                    styles.hairlineRow,
                    { borderBottomColor: theme.border },
                  ]}
                >
                  <View style={{ position: 'relative' }}>
                    <TrackArtwork
                      uri={item.uri}
                      artworkUri={item.artworkUri}
                      size={48}
                      borderRadius={10}
                      theme={theme}
                    />
                    {active && <PlayingEqBadge active color={theme.accent} borderRadius={10} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.songTitle,
                        { color: active ? theme.accent : theme.text },
                      ]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text style={[styles.songArtist, { color: theme.textMuted }]} numberOfLines={1}>
                      {item.artist}
                    </Text>
                  </View>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      hapticTap();
                      setMenuTrack(item);
                    }}
                    style={styles.rowMoreBtn}
                  >
                    <MoreVertical size={18} color={theme.textMuted} />
                  </Pressable>
                </SpringPressable>
              </SwipeableTrackRow>
            );
          }}
        />
      )}

      <BitChordContextMenu
        visible={Boolean(menuTrack)}
        onClose={() => setMenuTrack(null)}
        topActions={
          menuTrack
            ? [
                {
                  label: favIds.has(menuTrack.id) ? 'Liked' : 'Like',
                  Icon: Star,
                  active: favIds.has(menuTrack.id),
                  onPress: () => toggleFavorite(menuTrack.id),
                },
              ]
            : []
        }
        items={
          menuTrack
            ? [
                {
                  label: 'Add to playlist',
                  Icon: ListMusic,
                  onPress: () => setPlaylistTargetTrack(menuTrack),
                },
                {
                  label: 'Play next',
                  Icon: ListStart,
                  dividerAbove: true,
                  onPress: () => playNext(menuTrack),
                },
                {
                  label: 'Add to queue',
                  Icon: ListPlus,
                  onPress: () => addToQueue(menuTrack),
                },
                {
                  label: 'Song Info',
                  sublabel: menuTrack.album,
                  Icon: Info,
                  dividerAbove: true,
                  onPress: () => router.push('/lyrics'),
                },
              ]
            : []
        }
      />

      <TrackActionSheet
        track={playlistTargetTrack}
        onClose={() => setPlaylistTargetTrack(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    marginBottom: 14,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    height: 46,
  },
  searchInput: { flex: 1, fontSize: 14.5, fontWeight: '600', padding: 0 },
  clearBtn: { padding: 4 },
  settingsBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeCrateRow: {
    flexDirection: 'row',
    paddingHorizontal: 18,
    marginBottom: 12,
  },
  activeCrateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  segmentedTrackWrap: { paddingHorizontal: 18, marginBottom: 12 },
  segmentedTrack: { gap: 8 },
  segTab: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  segText: { fontSize: 13, fontWeight: '700' },
  browseContent: { paddingHorizontal: 18, paddingBottom: 170, gap: 24 },
  sectionBlock: { gap: 12 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  recentWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  recentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  crateGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  crateCard: {
    width: '48%',
    height: 108,
    borderRadius: 20,
    padding: 14,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  crateTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  crateCount: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  crateTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  crateSub: { color: 'rgba(255,255,255,0.78)', fontSize: 11.5, fontWeight: '600', marginTop: 1 },
  topResultSection: { paddingHorizontal: 18, marginBottom: 8, gap: 10 },
  sectionLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 1 },
  topResultCard: { padding: 14, gap: 12 },
  topResultRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  topResultTitle: { fontSize: 17.5, fontWeight: '800' },
  topResultArtist: { fontSize: 13.5, marginTop: 2 },
  topActionRow: { flexDirection: 'row', gap: 10 },
  filledPillBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 999,
    paddingVertical: 10,
  },
  outlinedPillBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 10,
  },
  hairlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  songTitle: { fontSize: 14.5, fontWeight: '700' },
  songArtist: { fontSize: 12.5, marginTop: 2 },
  rowMoreBtn: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center' },
  emptyText: { textAlign: 'center', marginTop: 42, fontSize: 14 },
});