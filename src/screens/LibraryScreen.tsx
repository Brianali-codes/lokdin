import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Modal,
    PermissionsAndroid,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    useColorScheme,
    View,
} from 'react-native';
import { audioEngine } from '../audio/engine';
import type { MusicFolder, ScannedTrack } from '../audio/engineContract';
import {
    filterByCategory,
    formatDurationMs,
    LIBRARY_CATEGORIES,
    type LibraryCategoryId,
    SORT_ORDERS,
    type SortOrderId,
    sortTracks,
    splitMultiValueTag,
} from '../audio/libraryUtils';
import type { DspThemeTokens } from './DspRackScreen';

interface LibraryScreenProps {
  theme?: Partial<DspThemeTokens>;
  onTrackSelected?: (track: ScannedTrack, queue: ScannedTrack[], index: number) => void;
}

export default function LibraryScreen({ theme, onTrackSelected }: LibraryScreenProps) {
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

  const [tracks, setTracks] = useState<ScannedTrack[]>([]);
  const [folders, setFolders] = useState<MusicFolder[]>([]);
  const [selectedFolders, setSelectedFolders] = useState<string[]>([]);
  const [category, setCategory] = useState<LibraryCategoryId>('all_songs');
  const [sortOrder, setSortOrder] = useState<SortOrderId>('title');
  const [reverseSort, setReverseSort] = useState(false);
  const [query, setQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const [showFoldersModal, setShowFoldersModal] = useState(false);
  const [showSortModal, setShowSortModal] = useState(false);

  const requestAudioPermission = useCallback(async (): Promise<boolean> => {
    if (Platform.OS !== 'android') return true;
    const perm =
      Number(Platform.Version) >= 33
        ? PermissionsAndroid.PERMISSIONS.READ_MEDIA_AUDIO
        : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;
    const result = await PermissionsAndroid.request(perm);
    return result === PermissionsAndroid.RESULTS.GRANTED;
  }, []);

  const runScan = useCallback(
    async (folderFilter: string[] = selectedFolders) => {
      setScanning(true);
      try {
        const granted = await requestAudioPermission();
        if (!granted) return;
        const [foundFolders, foundTracks] = await Promise.all([
          audioEngine.getMusicFolders(),
          audioEngine.scanLibrary(folderFilter, 5000),
        ]);
        setFolders(foundFolders);
        setTracks(foundTracks);
      } finally {
        setScanning(false);
      }
    },
    [requestAudioPermission, selectedFolders]
  );

  useEffect(() => {
    runScan([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const groupedMode =
    category === 'folders' ||
    category === 'albums' ||
    category === 'artists' ||
    category === 'album_artists' ||
    category === 'genres' ||
    category === 'composers' ||
    category === 'years';

  const groups = useMemo(() => {
    if (!groupedMode) return [];
    const counts = new Map<string, number>();

    for (const t of tracks) {
      let keys: string[] = [];
      if (category === 'folders') keys = [t.folderPath || 'Unknown Folder'];
      else if (category === 'albums') keys = [t.album || 'Unknown Album'];
      else if (category === 'artists') keys = splitMultiValueTag(t.artist);
      else if (category === 'album_artists') keys = splitMultiValueTag(t.albumArtist);
      else if (category === 'genres') keys = splitMultiValueTag(t.genre || 'Unknown Genre');
      else if (category === 'composers') keys = splitMultiValueTag(t.composer || 'Unknown Composer');
      else if (category === 'years') keys = [t.year ? String(t.year) : 'Unknown Year'];

      for (const k of keys) {
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }

    const q = query.trim().toLowerCase();
    return Array.from(counts.entries())
      .filter(([name]) => !q || name.toLowerCase().includes(q))
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [groupedMode, tracks, category, query]);

  const visibleTracks = useMemo(() => {
    let list = filterByCategory(tracks, category);

    if (groupedMode && activeGroup) {
      list = list.filter((t) => {
        if (category === 'folders') return t.folderPath === activeGroup;
        if (category === 'albums') return t.album === activeGroup;
        if (category === 'artists') return splitMultiValueTag(t.artist).includes(activeGroup);
        if (category === 'album_artists') return splitMultiValueTag(t.albumArtist).includes(activeGroup);
        if (category === 'genres') return splitMultiValueTag(t.genre || 'Unknown Genre').includes(activeGroup);
        if (category === 'composers') return splitMultiValueTag(t.composer || 'Unknown Composer').includes(activeGroup);
        if (category === 'years') return (t.year ? String(t.year) : 'Unknown Year') === activeGroup;
        return true;
      });
    }

    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q)
      );
    }

    return sortTracks(list, sortOrder, reverseSort);
  }, [tracks, category, groupedMode, activeGroup, query, sortOrder, reverseSort]);

  const handlePlayTrack = useCallback(
    async (track: ScannedTrack, index: number) => {
      const uris = visibleTracks.map((t) => t.uri);
      await audioEngine.setQueue(uris, index);
      if (track.isCueTrack && track.startMs && track.startMs > 0) {
        await audioEngine.seekTo(track.startMs);
      }
      await audioEngine.play();
      onTrackSelected?.(track, visibleTracks, index);
    },
    [visibleTracks, onTrackSelected]
  );

  const toggleFolder = (path: string) => {
    setSelectedFolders((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      {/* Search + Action Bar */}
      <View style={styles.topRow}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search songs, artists, albums..."
          placeholderTextColor={palette.textMuted}
          style={[
            styles.searchInput,
            { backgroundColor: palette.card, borderColor: palette.border, color: palette.text },
          ]}
        />
        <Pressable
          onPress={() => setShowFoldersModal(true)}
          style={[styles.iconBtn, { backgroundColor: palette.card, borderColor: palette.border }]}
        >
          <Text style={{ color: palette.accent, fontWeight: '700', fontSize: 12 }}>Folders</Text>
        </Pressable>
        <Pressable
          onPress={() => setShowSortModal(true)}
          style={[styles.iconBtn, { backgroundColor: palette.card, borderColor: palette.border }]}
        >
          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 12 }}>Sort</Text>
        </Pressable>
      </View>

      {/* 20-Category Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.catStrip}
        contentContainerStyle={{ gap: 8 }}
      >
        {LIBRARY_CATEGORIES.map((c) => {
          const active = category === c.id;
          return (
            <Pressable
              key={c.id}
              onPress={() => {
                setCategory(c.id);
                setActiveGroup(null);
              }}
              style={[
                styles.catChip,
                {
                  backgroundColor: active ? palette.accent : palette.surface,
                  borderColor: active ? palette.accent : palette.border,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? palette.accentText : palette.text,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                {c.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Breadcrumb & Rescan Header */}
      <View style={styles.metaBar}>
        {activeGroup ? (
          <Pressable onPress={() => setActiveGroup(null)}>
            <Text style={{ color: palette.accent, fontWeight: '700', fontSize: 13 }}>
              ← Back to {category.replace('_', ' ')} ({activeGroup})
            </Text>
          </Pressable>
        ) : (
          <Text style={{ color: palette.textMuted, fontSize: 12 }}>
            {groupedMode ? `${groups.length} groups` : `${visibleTracks.length} tracks`}
          </Text>
        )}

        <Pressable onPress={() => runScan(selectedFolders)}>
          <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '700' }}>
            {scanning ? 'Scanning...' : 'Rescan'}
          </Text>
        </Pressable>
      </View>

      {scanning ? (
        <View style={styles.center}>
          <ActivityIndicator color={palette.accent} size="large" />
        </View>
      ) : groupedMode && !activeGroup ? (
        <FlatList
          data={groups}
          keyExtractor={(item) => item.name}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => setActiveGroup(item.name)}
              style={[styles.rowCard, { backgroundColor: palette.card, borderColor: palette.border }]}
            >
              <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={[styles.rowSub, { color: palette.textMuted }]}>
                {item.count} {item.count === 1 ? 'track' : 'tracks'}
              </Text>
            </Pressable>
          )}
        />
      ) : (
        <FlatList
          data={visibleTracks}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={{ color: palette.textMuted, textAlign: 'center' }}>
                No tracks found yet. Tap Folders or Rescan after installing the updated APK.
              </Text>
            </View>
          }
          renderItem={({ item, index }) => (
            <Pressable
              onPress={() => handlePlayTrack(item, index)}
              style={[styles.rowCard, { backgroundColor: palette.card, borderColor: palette.border }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[styles.rowSub, { color: palette.textMuted }]} numberOfLines={1}>
                  {item.artist} · {item.album}
                  {item.isCueTrack ? ' · CUE' : ''}
                </Text>
              </View>
              <Text style={[styles.durationText, { color: palette.textMuted }]}>
                {formatDurationMs(item.durationMs)}
              </Text>
            </Pressable>
          )}
        />
      )}

      {/* Folder Selection Modal */}
      <Modal
        visible={showFoldersModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowFoldersModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <Text style={[styles.modalTitle, { color: palette.text }]}>Music Folders</Text>
            <Text style={{ color: palette.textMuted, fontSize: 12, marginBottom: 8 }}>
              Leave all unchecked to scan every music folder, or check specific folders to ignore ringtones/WhatsApp audio.
            </Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {folders.map((f) => {
                const checked = selectedFolders.includes(f.path);
                return (
                  <Pressable
                    key={f.path}
                    onPress={() => toggleFolder(f.path)}
                    style={[
                      styles.folderRow,
                      {
                        borderColor: checked ? palette.accent : palette.border,
                        backgroundColor: palette.surface,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: palette.text, fontWeight: '700', fontSize: 13 }}>
                        {checked ? '☑ ' : '☐ '}
                        {f.name}
                      </Text>
                      <Text style={{ color: palette.textMuted, fontSize: 11 }} numberOfLines={1}>
                        {f.path}
                      </Text>
                    </View>
                    <Text style={{ color: palette.accent, fontWeight: '700', fontSize: 12 }}>
                      {f.trackCount}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => {
                  setShowFoldersModal(false);
                  runScan(selectedFolders);
                }}
                style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={{ color: palette.accentText, fontWeight: '800' }}>Apply & Rescan</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 22 Sort Orders Modal */}
      <Modal
        visible={showSortModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSortModal(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowSortModal(false)}>
          <View style={[styles.modalCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <View style={styles.metaBar}>
              <Text style={[styles.modalTitle, { color: palette.text }]}>Sort Order (22)</Text>
              <Pressable onPress={() => setReverseSort((r) => !r)}>
                <Text style={{ color: palette.accent, fontWeight: '700', fontSize: 12 }}>
                  {reverseSort ? 'Descending ↓' : 'Ascending ↑'}
                </Text>
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 340 }}>
              <View style={styles.wrapGrid}>
                {SORT_ORDERS.map((s) => {
                  const active = sortOrder === s.id;
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => {
                        setSortOrder(s.id);
                        setShowSortModal(false);
                      }}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: active ? palette.accent : palette.surface,
                          borderColor: palette.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? palette.accentText : palette.text,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {s.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 12 },
  topRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  iconBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  catStrip: { maxHeight: 40, marginBottom: 10 },
  catChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    justifyContent: 'center',
  },
  metaBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  listContent: { paddingBottom: 36, gap: 8 },
  rowCard: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  rowTitle: { fontSize: 14, fontWeight: '700' },
  rowSub: { fontSize: 12, marginTop: 2 },
  durationText: { fontSize: 12, fontWeight: '600' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { borderWidth: 1, borderRadius: 18, padding: 16, gap: 8 },
  modalTitle: { fontSize: 16, fontWeight: '800' },
  folderRow: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalActions: { marginTop: 8, alignItems: 'flex-end' },
  primaryBtn: { borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  wrapGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});