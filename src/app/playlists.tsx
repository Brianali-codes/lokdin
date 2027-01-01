// src/app/playlists.tsx
import { useRouter } from 'expo-router';
import {
  ChevronLeft,
  Info,
  ListPlus,
  ListStart,
  MoreVertical,
  Play,
  Plus,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Star,
  Trash2,
} from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ScannedTrack } from '../audio/engineContract';
import { formatDurationMs } from '../audio/libraryUtils';
import { BitChordContextMenu } from '../components/BitChordContextMenu';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { SpringPressable } from '../components/MotionPrimitives';
import { PlayingEqBadge } from '../components/PlayingEqBadge';
import { PlaylistMosaicCover } from '../components/PlaylistMosaicCover';
import { SwipeableTrackRow } from '../components/SwipeableTrackRow';
import { TrackArtwork } from '../components/TrackArtwork';
import { useGlassScroll } from '../context/GlassScrollContext';
import { useLokdinApp } from '../context/LokdinAppContext';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';

const SCREEN_W = Dimensions.get('window').width;
const GRID_CARD_W = Math.floor((SCREEN_W - 18 * 2 - 14) / 2);

function formatTotalMins(tracks: ScannedTrack[]): string {
  const totalSec = Math.round(tracks.reduce((acc, t) => acc + (t.durationMs || 0), 0) / 1000);
  const mins = Math.floor(totalSec / 60);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return `${hrs}h ${rem}m`;
  }
  return `${mins} min`;
}

export default function PlaylistsTab() {
  const router = useRouter();
  const glassScroll = useGlassScroll();
  const {
    theme,
    allTracks,
    currentTrack,
    playlists,
    createPlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
    playTrackFromList,
    playNext,
    addToQueue,
    toggleFavorite,
  } = useLokdinApp();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [menuTrack, setMenuTrack] = useState<ScannedTrack | null>(null);

  const trackMap = useMemo(() => new Map(allTracks.map((t) => [t.id, t])), [allTracks]);
  const favIds = useMemo(
    () => new Set(playlists.find((p) => p.id === 'pl_favorites')?.trackIds ?? []),
    [playlists]
  );

  const resolveTracks = useCallback(
    (trackIds: string[]): ScannedTrack[] =>
      trackIds
        .map((id) => trackMap.get(id))
        .filter((t): t is ScannedTrack => Boolean(t)),
    [trackMap]
  );

  const activePl = useMemo(
    () => playlists.find((p) => p.id === selectedId) ?? null,
    [playlists, selectedId]
  );

  const activeTracks = useMemo(
    () => (activePl ? resolveTracks(activePl.trackIds) : []),
    [activePl, resolveTracks]
  );

  const handlePlayList = useCallback(
    async (tracks: ScannedTrack[], startIdx = 0, shuffle = false) => {
      if (tracks.length === 0) return;
      hapticMedium();
      const list = shuffle ? [...tracks].sort(() => Math.random() - 0.5) : tracks;
      const idx = shuffle ? 0 : startIdx;
      await playTrackFromList(list[idx], list, idx);
      router.push('/player');
    },
    [playTrackFromList, router]
  );

  const accentBtnText = theme.isLight ? '#FFFFFF' : '#090B0E';
  const softBg = theme.isLight ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.055)';

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* HEADER */}
      <View style={styles.topHeader}>
        {activePl ? (
          <SpringPressable
            scaleTo={0.9}
            onPress={() => {
              hapticTap();
              setSelectedId(null);
            }}
            style={[
              styles.circleBtn,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          >
            <ChevronLeft size={21} color={theme.text} strokeWidth={2.3} />
          </SpringPressable>
        ) : null}

        <View style={{ flex: 1 }}>
          <Text
            style={[styles.pageTitle, { color: theme.text, fontFamily: theme.fontFamily }]}
            numberOfLines={1}
          >
            {activePl ? activePl.name : 'Playlists'}
          </Text>
          <Text style={[styles.pageSub, { color: theme.textMuted }]}>
            {activePl
              ? `${activeTracks.length} songs · ${formatTotalMins(activeTracks)}`
              : `${playlists.length} collections`}
          </Text>
        </View>

        {!activePl && (
          <LiquidGlassSurface
            radius={22}
            intensity={64}
            contentStyle={styles.headerCapsuleInner}
          >
            <SpringPressable
              scaleTo={0.88}
              onPress={() => {
                hapticTap();
                router.push('/dsp');
              }}
              style={styles.capsuleIconBtn}
            >
              <SlidersHorizontal size={17} color={theme.text} strokeWidth={2} />
            </SpringPressable>
            <View style={[styles.capsuleDivider, { backgroundColor: theme.border }]} />
            <SpringPressable
              scaleTo={0.88}
              onPress={() => {
                hapticTap();
                router.push('/lyrics');
              }}
              style={styles.capsuleIconBtn}
            >
              <Settings size={17} color={theme.text} strokeWidth={2} />
            </SpringPressable>
          </LiquidGlassSurface>
        )}
      </View>

      {!activePl ? (
        <>
          {/* CREATE PLAYLIST GLASS BAR */}
          <View style={styles.createWrap}>
            <LiquidGlassSurface radius={20} contentStyle={styles.createBar}>
              <TextInput
                value={newName}
                onChangeText={setNewName}
                placeholder="Create a new playlist..."
                placeholderTextColor={theme.textMuted}
                returnKeyType="done"
                onSubmitEditing={() => {
                  if (!newName.trim()) return;
                  hapticMedium();
                  createPlaylist(newName.trim());
                  setNewName('');
                }}
                style={[styles.input, { color: theme.text }]}
              />
              <SpringPressable
                scaleTo={0.92}
                onPress={() => {
                  if (!newName.trim()) return;
                  hapticMedium();
                  createPlaylist(newName.trim());
                  setNewName('');
                }}
                style={[styles.addBtn, { backgroundColor: theme.accent }]}
              >
                <Plus size={15} color={accentBtnText} strokeWidth={2.6} />
                <Text style={{ color: accentBtnText, fontWeight: '800', fontSize: 12 }}>
                  New
                </Text>
              </SpringPressable>
            </LiquidGlassSurface>
          </View>

          {/* 2-COLUMN MOSAIC PLAYLIST GRID */}
          <FlatList
            data={playlists}
            keyExtractor={(p) => p.id}
            numColumns={2}
            columnWrapperStyle={styles.gridRow}
            contentContainerStyle={styles.gridContent}
            showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={(e) => { if (glassScroll) glassScroll.scrollY.value = e.nativeEvent.contentOffset.y; }}
            initialNumToRender={10}
            maxToRenderPerBatch={8}
            windowSize={7}
            renderItem={({ item }) => {
              const tracks = resolveTracks(item.trackIds);
              const isFavPl = item.id === 'pl_favorites';
              return (
                <SpringPressable
                  scaleTo={0.96}
                  onPress={() => {
                    hapticTap();
                    setSelectedId(item.id);
                  }}
                  style={[styles.gridCard, { width: GRID_CARD_W }]}
                >
                  <View style={styles.mosaicHost}>
                    <PlaylistMosaicCover
                      tracks={tracks}
                      size={GRID_CARD_W}
                      borderRadius={20}
                      isFavorites={isFavPl}
                      theme={theme}
                    />
                    {tracks.length > 0 && (
                      <SpringPressable
                        scaleTo={0.88}
                        onPress={(e) => {
                          e.stopPropagation();
                          handlePlayList(tracks, 0, false);
                        }}
                        style={[styles.fabPlay, { backgroundColor: theme.accent }]}
                      >
                        <Play
                          size={14}
                          color={accentBtnText}
                          fill={accentBtnText}
                          style={{ marginLeft: 1.5 }}
                        />
                      </SpringPressable>
                    )}
                  </View>

                  <View style={styles.cardFooter}>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.cardTitle, { color: theme.text }]}
                        numberOfLines={1}
                      >
                        {item.name}
                      </Text>
                      <Text style={[styles.cardSub, { color: theme.textMuted }]} numberOfLines={1}>
                        {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}
                        {tracks.length > 0 ? ` · ${formatTotalMins(tracks)}` : ''}
                      </Text>
                    </View>
                    {!isFavPl && (
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          hapticMedium();
                          deletePlaylist(item.id);
                        }}
                        style={styles.trashBtn}
                      >
                        <Trash2 size={15} color={theme.textMuted} />
                      </Pressable>
                    )}
                  </View>
                </SpringPressable>
              );
            }}
          />
        </>
      ) : (
        /* PLAYLIST DETAIL VIEW WITH LARGE 2x2 MOSAIC HERO */
        <FlatList
          data={activeTracks}
          keyExtractor={(item, idx) => `${item.id}-${idx}`}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={(e) => { if (glassScroll) glassScroll.scrollY.value = e.nativeEvent.contentOffset.y; }}
          contentContainerStyle={styles.detailContent}
          ListHeaderComponent={
            <View style={styles.detailHero}>
              <PlaylistMosaicCover
                tracks={activeTracks}
                size={184}
                borderRadius={24}
                isFavorites={activePl.id === 'pl_favorites'}
                theme={theme}
              />

              <View style={styles.heroBtnRow}>
                <SpringPressable
                  scaleTo={0.95}
                  onPress={() => handlePlayList(activeTracks, 0, false)}
                  style={[styles.heroActionBtn, { backgroundColor: theme.accent }]}
                >
                  <Play size={16} color={accentBtnText} fill={accentBtnText} />
                  <Text style={{ color: accentBtnText, fontSize: 13.5, fontWeight: '800' }}>
                    Play
                  </Text>
                </SpringPressable>

                <SpringPressable
                  scaleTo={0.95}
                  onPress={() => handlePlayList(activeTracks, 0, true)}
                  style={[styles.heroActionBtn, { backgroundColor: softBg }]}
                >
                  <Shuffle size={16} color={theme.text} strokeWidth={2.2} />
                  <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: '700' }}>
                    Shuffle
                  </Text>
                </SpringPressable>
              </View>
            </View>
          }
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No songs in this playlist yet. Long-press any track to add it here.
            </Text>
          }
          renderItem={({ item, index }) => {
            const active = currentTrack?.id === item.id;
            return (
              <SwipeableTrackRow
                onSwipeRight={() => playNext(item)}
                onSwipeLeft={() => {
                  hapticSnap();
                  removeTrackFromPlaylist(activePl.id, item.id);
                }}
                leftMode="remove"
              >
                <SpringPressable
                  scaleTo={0.985}
                  onPress={() => handlePlayList(activeTracks, index, false)}
                  onLongPress={() => {
                    hapticMedium();
                    setMenuTrack(item);
                  }}
                  style={[
                    styles.trackRow,
                    {
                      backgroundColor: active ? `${theme.accent}14` : 'transparent',
                    },
                  ]}
                >
                  <View style={{ position: 'relative' }}>
                    <TrackArtwork
                      uri={item.uri}
                      artworkUri={item.artworkUri}
                      size={50}
                      borderRadius={11}
                      theme={theme}
                    />
                    {active && <PlayingEqBadge active color={theme.accent} borderRadius={11} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.trackTitle,
                        { color: active ? theme.accent : theme.text },
                      ]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text style={[styles.trackSub, { color: theme.textMuted }]} numberOfLines={1}>
                      {item.artist} · {formatDurationMs(item.durationMs)}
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
                  label: 'Play next',
                  Icon: ListStart,
                  onPress: () => playNext(menuTrack),
                },
                {
                  label: 'Add to queue',
                  Icon: ListPlus,
                  onPress: () => addToQueue(menuTrack),
                },
                ...(activePl
                  ? [
                      {
                        label: `Remove from ${activePl.name}`,
                        Icon: Trash2,
                        dividerAbove: true,
                        onPress: () => removeTrackFromPlaylist(activePl.id, menuTrack.id),
                      },
                    ]
                  : []),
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 12,
    marginBottom: 14,
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageTitle: { fontSize: 23, fontWeight: '800', letterSpacing: -0.4 },
  pageSub: { fontSize: 12, fontWeight: '600', marginTop: 1 },
  headerCapsuleInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    height: 40,
  },
  capsuleIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleDivider: { width: StyleSheet.hairlineWidth, height: 16 },
  createWrap: { paddingHorizontal: 18, marginBottom: 16 },
  createBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
    gap: 8,
  },
  input: { flex: 1, fontSize: 13.5, fontWeight: '600', paddingVertical: 4 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  gridContent: { paddingHorizontal: 18, paddingBottom: 170, gap: 18 },
  gridRow: { justifyContent: 'space-between' },
  gridCard: { gap: 8 },
  mosaicHost: { position: 'relative' },
  fabPlay: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  cardFooter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTitle: { fontSize: 14.5, fontWeight: '700' },
  cardSub: { fontSize: 11.5, fontWeight: '500', marginTop: 1 },
  trashBtn: { padding: 6 },
  detailContent: { paddingHorizontal: 18, paddingBottom: 170, gap: 6 },
  detailHero: { alignItems: 'center', gap: 16, paddingVertical: 12, marginBottom: 8 },
  heroBtnRow: { flexDirection: 'row', gap: 12, width: '100%' },
  heroActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 999,
    paddingVertical: 12,
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  trackTitle: { fontSize: 14.5, fontWeight: '700' },
  trackSub: { fontSize: 12, marginTop: 2 },
  rowMoreBtn: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center' },
  emptyText: { textAlign: 'center', marginTop: 32, fontSize: 13.5, lineHeight: 20 },
});