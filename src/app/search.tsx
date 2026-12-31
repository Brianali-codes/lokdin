// src/app/search.tsx
import { useRouter } from 'expo-router';
import {
  Info,
  ListMusic,
  ListPlus,
  ListStart,
  MoreVertical,
  Play,
  Search,
  Settings,
  Star,
  X,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ScannedTrack } from '../audio/engineContract';
import { MOCK_TRACKS } from '../audio/mockLibrary';
import { BitChordContextMenu } from '../components/BitChordContextMenu';
import { TrackActionSheet } from '../components/TrackActionSheet';
import { TrackArtwork } from '../components/TrackArtwork';
import { useLokdinApp } from '../context/LokdinAppContext';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';

type SearchTab = 'all' | 'songs' | 'albums' | 'artists' | 'playlists';

const SEARCH_TABS: { id: SearchTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'songs', label: 'Songs' },
  { id: 'albums', label: 'Albums' },
  { id: 'artists', label: 'Artists' },
  { id: 'playlists', label: 'Playlists' },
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

export default function BitChordSearchScreen() {
  const router = useRouter();
  const {
    theme,
    allTracks,
    currentTrack,
    playTrackFromList,
    playNext,
    addToQueue,
    playlists,
    toggleFavorite,
  } = useLokdinApp();

  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<SearchTab>('all');
  const [menuTrack, setMenuTrack] = useState<ScannedTrack | null>(null);
  const [playlistTargetTrack, setPlaylistTargetTrack] = useState<ScannedTrack | null>(null);

  const displayTracks = useMemo(
    () => (allTracks.length > 0 ? allTracks : MOCK_TRACKS.map(mockToScannedTrack)),
    [allTracks]
  );

  const favIds = useMemo(
    () => new Set(playlists.find((p) => p.id === 'pl_favorites')?.trackIds ?? []),
    [playlists]
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return displayTracks.slice(0, 25);
    return displayTracks.filter((t) => {
      if (activeTab === 'albums') return t.album.toLowerCase().includes(q);
      if (activeTab === 'artists') return t.artist.toLowerCase().includes(q);
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
      );
    });
  }, [displayTracks, query, activeTab]);

  const topResult = results[0] ?? null;
  const hairlineCol = theme.isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)';

  const handlePlay = async (track: ScannedTrack, index: number) => {
    hapticTap();
    await playTrackFromList(track, results, index);
    router.push('/player');
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      <View style={styles.topRow}>
        <View
          style={[
            styles.searchPill,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
          ]}
        >
          <Search size={18} color={theme.textMuted} strokeWidth={2.1} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search songs, artists, albums..."
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.text }]}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} style={styles.clearBtn}>
              <X size={17} color={theme.textMuted} />
            </Pressable>
          )}
        </View>

        <Pressable
          onPress={() => {
            hapticTap();
            router.push('/lyrics');
          }}
          style={[
            styles.avatarRing,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
          ]}
        >
          <Settings size={19} color={theme.text} strokeWidth={2} />
        </Pressable>
      </View>

      {/* Segmented Filter Track */}
      <View style={styles.segmentedTrackWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.segmentedTrack,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
          ]}
        >
          {SEARCH_TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => {
                  hapticSnap();
                  setActiveTab(t.id);
                }}
                style={[
                  styles.segTab,
                  active && { backgroundColor: theme.pillActiveBg },
                ]}
              >
                <Text
                  style={[
                    styles.segText,
                    { color: active ? theme.pillActiveText : theme.textMuted },
                    active && styles.segTextActive,
                  ]}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={results}
        keyExtractor={(item, idx) => `${item.id}-${idx}`}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 165 }}
        ListHeaderComponent={
          topResult ? (
            <View style={styles.topResultSection}>
              <Text style={[styles.sectionLabel, { color: theme.text }]}>Top result</Text>

              <Pressable
                onPress={() => handlePlay(topResult, 0)}
                onLongPress={() => {
                  hapticMedium();
                  setMenuTrack(topResult);
                }}
                style={styles.topResultRow}
              >
                <TrackArtwork
                  uri={topResult.uri}
                  artworkUri={topResult.artworkUri}
                  size={64}
                  borderRadius={12}
                  theme={theme}
                />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.topResultTitle,
                      { color: theme.text, fontFamily: theme.fontFamily },
                    ]}
                    numberOfLines={1}
                  >
                    {topResult.title}
                  </Text>
                  <Text style={[styles.topResultArtist, { color: theme.textMuted }]} numberOfLines={1}>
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
              </Pressable>

              <View style={styles.topActionRow}>
                <Pressable
                  onPress={() => {
                    hapticMedium();
                    handlePlay(topResult, 0);
                  }}
                  style={[
                    styles.outlinedPillBtn,
                    { borderColor: theme.border, backgroundColor: theme.surfaceAlt },
                  ]}
                >
                  <Play size={15} color={theme.text} fill={theme.text} />
                  <Text style={[styles.outlinedPillText, { color: theme.text }]}>Play</Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    hapticTap();
                    setPlaylistTargetTrack(topResult);
                  }}
                  style={[
                    styles.outlinedPillBtn,
                    { borderColor: theme.border, backgroundColor: theme.surfaceAlt },
                  ]}
                >
                  <ListPlus size={17} color={theme.text} />
                  <Text style={[styles.outlinedPillText, { color: theme.text }]}>Playlist</Text>
                </Pressable>
              </View>

              <Text style={[styles.sectionLabel, { color: theme.text, marginTop: 18 }]}>Songs</Text>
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
            <Pressable
              onPress={() => handlePlay(item, index)}
              onLongPress={() => {
                hapticMedium();
                setMenuTrack(item);
              }}
              style={[styles.hairlineRow, { borderBottomColor: hairlineCol }]}
            >
              <TrackArtwork
                uri={item.uri}
                artworkUri={item.artworkUri}
                size={48}
                borderRadius={8}
                theme={theme}
              />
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
            </Pressable>
          );
        }}
      />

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
    paddingHorizontal: 16,
    paddingTop: 10,
    marginBottom: 12,
  },
  searchPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 16,
    height: 46,
  },
  searchInput: { flex: 1, fontSize: 15, padding: 0 },
  clearBtn: { padding: 4 },
  avatarRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedTrackWrap: { paddingHorizontal: 16, marginBottom: 16 },
  segmentedTrack: { borderWidth: 1, borderRadius: 999, padding: 4, gap: 4 },
  segTab: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 8 },
  segText: { fontSize: 13.5, fontWeight: '600' },
  segTextActive: { fontWeight: '700' },
  topResultSection: { paddingHorizontal: 16, marginBottom: 8, gap: 12 },
  sectionLabel: { fontSize: 14, fontWeight: '700' },
  topResultRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  topResultTitle: { fontSize: 19, fontWeight: '800' },
  topResultArtist: { fontSize: 14, marginTop: 2 },
  topActionRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  outlinedPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 26,
    paddingVertical: 11,
  },
  outlinedPillText: { fontSize: 13.5, fontWeight: '600' },
  hairlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  songTitle: { fontSize: 15, fontWeight: '600' },
  songArtist: { fontSize: 13, marginTop: 2 },
  rowMoreBtn: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center' },
  emptyText: { textAlign: 'center', marginTop: 42, fontSize: 14 },
});