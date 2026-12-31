// src/app/playlists.tsx
import { useRouter } from 'expo-router';
import {
  ChevronLeft,
  ListMusic,
  Play,
  Plus,
  Shuffle,
  Star,
  Trash2,
  X,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { formatDurationMs } from '../audio/libraryUtils';
import { TrackArtwork } from '../components/TrackArtwork';
import { useLokdinApp } from '../context/LokdinAppContext';
import { hapticMedium, hapticTap } from '../utils/haptics';

const DETAIL_ART_SIZE = Math.min(240, Dimensions.get('window').width - 120);

export default function BitChordPlaylistsScreen() {
  const router = useRouter();
  const {
    theme,
    allTracks,
    currentTrack,
    playlists,
    createPlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
    playTrackFromList,
  } = useLokdinApp();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');

  const trackMap = useMemo(() => new Map(allTracks.map((t) => [t.id, t])), [allTracks]);
  const activePl = useMemo(
    () => playlists.find((p) => p.id === selectedId) ?? null,
    [playlists, selectedId]
  );

  const activeTracks = useMemo(() => {
    if (!activePl) return [];
    return activePl.trackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is NonNullable<typeof t> => Boolean(t));
  }, [activePl, trackMap]);

  const activePillBg = theme.isLight ? theme.text : '#FFFFFF';
  const activePillText = theme.isLight ? theme.bg : '#000000';
  const hairlineCol = theme.isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)';

  if (activePl) {
    const cover = activeTracks[0];
    return (
      <View style={[styles.root, { backgroundColor: theme.bg }]}>
        <View style={styles.detailTopRow}>
          <Pressable
            onPress={() => {
              hapticTap();
              setSelectedId(null);
            }}
            style={[
              styles.circleBtn,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          >
            <ChevronLeft size={22} color={theme.text} />
          </Pressable>
          {activePl.id !== 'pl_favorites' && (
            <Pressable
              onPress={() => {
                hapticMedium();
                deletePlaylist(activePl.id);
                setSelectedId(null);
              }}
              style={[
                styles.circleBtn,
                { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
              ]}
            >
              <Trash2 size={18} color={theme.danger} />
            </Pressable>
          )}
        </View>

        <FlatList
          data={activeTracks}
          keyExtractor={(item, idx) => `${item.id}-${idx}`}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 165 }}
          ListHeaderComponent={
            <View style={styles.detailHeader}>
              {cover ? (
                <TrackArtwork
                  uri={cover.uri}
                  artworkUri={cover.artworkUri}
                  size={DETAIL_ART_SIZE}
                  borderRadius={20}
                  theme={theme}
                />
              ) : (
                <View
                  style={[
                    styles.placeholderArt,
                    {
                      width: DETAIL_ART_SIZE,
                      height: DETAIL_ART_SIZE,
                      backgroundColor: theme.surfaceAlt,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  {activePl.id === 'pl_favorites' ? (
                    <Star size={54} color={theme.textMuted} />
                  ) : (
                    <ListMusic size={54} color={theme.textMuted} />
                  )}
                </View>
              )}
              <Text
                style={[styles.detailTitle, { color: theme.text, fontFamily: theme.fontFamily }]}
              >
                {activePl.name}
              </Text>
              <Text style={[styles.detailSub, { color: theme.textMuted }]}>
                {activeTracks.length} songs
              </Text>

              <View style={styles.actionRow}>
                <Pressable
                  onPress={() => {
                    if (activeTracks.length === 0) return;
                    hapticMedium();
                    const shuffled = [...activeTracks].sort(() => Math.random() - 0.5);
                    playTrackFromList(shuffled[0], shuffled, 0);
                    router.push('/player');
                  }}
                  style={[
                    styles.circleBtn,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  <Shuffle size={19} color={theme.text} />
                </Pressable>

                <Pressable
                  onPress={() => {
                    if (activeTracks.length === 0) return;
                    hapticMedium();
                    playTrackFromList(activeTracks[0], activeTracks, 0);
                    router.push('/player');
                  }}
                  style={[styles.whitePlayPill, { backgroundColor: activePillBg }]}
                >
                  <Play size={17} color={activePillText} fill={activePillText} />
                  <Text style={[styles.whitePlayText, { color: activePillText }]}>Play</Text>
                </Pressable>
              </View>
            </View>
          }
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No songs in this playlist yet.
            </Text>
          }
          renderItem={({ item, index }) => (
            <Pressable
              onPress={() => {
                hapticTap();
                playTrackFromList(item, activeTracks, index);
                router.push('/player');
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
                    styles.rowTitle,
                    { color: currentTrack?.id === item.id ? theme.accent : theme.text },
                  ]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]} numberOfLines={1}>
                  {item.artist} · {formatDurationMs(item.durationMs)}
                </Text>
              </View>
              <Pressable
                onPress={() => removeTrackFromPlaylist(activePl.id, item.id)}
                style={{ padding: 8 }}
              >
                <X size={17} color={theme.textMuted} />
              </Pressable>
            </Pressable>
          )}
        />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      <Text style={[styles.pageTitle, { color: theme.text, fontFamily: theme.fontFamily }]}>
        Playlists
      </Text>

      <View style={styles.createRow}>
        <TextInput
          value={newName}
          onChangeText={setNewName}
          placeholder="New playlist name..."
          placeholderTextColor={theme.textMuted}
          style={[
            styles.input,
            {
              backgroundColor: theme.surfaceAlt,
              borderColor: theme.border,
              color: theme.text,
            },
          ]}
        />
        <Pressable
          onPress={() => {
            if (!newName.trim()) return;
            hapticMedium();
            createPlaylist(newName.trim());
            setNewName('');
          }}
          style={[styles.createBtn, { backgroundColor: activePillBg }]}
        >
          <Plus size={16} color={activePillText} strokeWidth={2.6} />
          <Text style={[styles.createBtnText, { color: activePillText }]}>Create</Text>
        </Pressable>
      </View>

      <FlatList
        data={playlists}
        numColumns={2}
        keyExtractor={(p) => p.id}
        columnWrapperStyle={{ gap: 14, paddingHorizontal: 16 }}
        contentContainerStyle={{ gap: 18, paddingBottom: 165 }}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => {
          const firstTrack = item.trackIds
            .map((id) => trackMap.get(id))
            .find((t): t is NonNullable<typeof t> => Boolean(t));
          return (
            <Pressable
              onPress={() => {
                hapticTap();
                setSelectedId(item.id);
              }}
              style={styles.gridCard}
            >
              {firstTrack ? (
                <TrackArtwork
                  uri={firstTrack.uri}
                  artworkUri={firstTrack.artworkUri}
                  size={164}
                  borderRadius={16}
                  theme={theme}
                />
              ) : (
                <View
                  style={[
                    styles.gridPlaceholder,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  {item.id === 'pl_favorites' ? (
                    <Star size={36} color={theme.textMuted} />
                  ) : (
                    <ListMusic size={36} color={theme.textMuted} />
                  )}
                </View>
              )}
              <Text style={[styles.gridTitle, { color: theme.text }]} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={[styles.gridSub, { color: theme.textMuted }]} numberOfLines={1}>
                {item.trackIds.length} tracks
              </Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 10 },
  pageTitle: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  createRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    marginBottom: 18,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 16,
    height: 44,
    fontSize: 14,
  },
  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 18,
    height: 44,
  },
  createBtnText: { fontWeight: '700', fontSize: 13.5 },
  gridCard: { flex: 1, gap: 6 },
  gridPlaceholder: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridTitle: { fontSize: 14.5, fontWeight: '700', marginTop: 2 },
  gridSub: { fontSize: 12, marginTop: -2 },
  detailTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailHeader: { alignItems: 'center', paddingVertical: 14, gap: 6 },
  placeholderArt: {
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailTitle: { fontSize: 22, fontWeight: '800', marginTop: 10 },
  detailSub: { fontSize: 14 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 14 },
  whitePlayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    paddingHorizontal: 46,
    borderRadius: 23,
  },
  whitePlayText: { fontSize: 15, fontWeight: '700' },
  hairlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  rowSub: { fontSize: 13, marginTop: 2 },
  emptyText: { textAlign: 'center', marginTop: 32 },
});