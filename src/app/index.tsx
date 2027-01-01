// src/app/index.tsx
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  BarChart3,
  ChevronRight,
  Download,
  Info,
  ListPlus,
  ListStart,
  MoreVertical,
  Play,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Star,
} from 'lucide-react-native';
import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { audioEngine } from '../audio/engine';
import type { ScannedTrack } from '../audio/engineContract';
import { splitMultiValueTag } from '../audio/libraryUtils';
import { MOCK_TRACKS } from '../audio/mockLibrary';
import { BitChordContextMenu } from '../components/BitChordContextMenu';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { ListeningInsightsModal } from '../components/ListeningInsightsModal';
import { LokdinLogoPlaceholder } from '../components/LokdinLogoPlaceholder';
import { MOTION, SpringPressable } from '../components/MotionPrimitives';
import { ONBOARDING_FLAG_FILE, OnboardingModal } from '../components/OnboardingModal';
import { PlayingEqBadge } from '../components/PlayingEqBadge';
import { SwipeableTrackRow } from '../components/SwipeableTrackRow';
import { VinylSleeveArtwork } from '../components/VinylSleeveArtwork';
import { TrackArtwork } from '../components/TrackArtwork';
import { useGlassScroll } from '../context/GlassScrollContext';
import { useLokdinApp } from '../context/LokdinAppContext';
import { useHomeLayout } from "../theme/homeLayoutStore";
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';
import {
  checkForAppUpdate,
  openUpdateDownload,
  type UpdateCheckResult,
} from '../utils/updateChecker';

const SCREEN_W = Dimensions.get('window').width;
const HERO_CARD_W = Math.min(246, Math.round(SCREEN_W * 0.65));
const MIX_COL_W = Math.min(336, SCREEN_W - 44);

type HomePill = 'all' | 'recent' | 'favorites' | 'most_played' | 'unplayed';

const HOME_PILLS: { id: HomePill; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'recent', label: 'Recent' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'most_played', label: 'Most Played' },
  { id: 'unplayed', label: 'Unplayed' },
];

const chameleonArtCache = new Map<string, string | null>();

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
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

/** Subtle staggered entrance for organic page reveal (100% UI-thread) */
const OrganicSection = memo(function OrganicSection({
  delay = 0,
  children,
}: {
  delay?: number;
  children: React.ReactNode;
}) {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(14);

  useEffect(() => {
    opacity.value = withDelay(delay, withTiming(1, { duration: 340 }));
    translateY.value = withDelay(delay, withSpring(0, MOTION.glide));
  }, [delay, opacity, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={[styles.sectionBlock, animStyle]}>{children}</Animated.View>;
});

export default function LokdinHomeScreen() {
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
    trackMeta,
  } = useLokdinApp();
  const { sections: homeSections } = useHomeLayout();

  const [activePill, setActivePill] = useState<HomePill>('all');
  const [chameleonUri, setChameleonUri] = useState<string | null>(
    currentTrack?.artworkUri ?? null
  );
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showInsights, setShowInsights] = useState(false);
  const [menuTrack, setMenuTrack] = useState<ScannedTrack | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);

  // UI-thread scroll parallax for ambient artwork wash
  const scrollY = useSharedValue(0);
  const glassScroll = useGlassScroll();
  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  const parallaxWashStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: interpolate(
          scrollY.value,
          [-60, 0, 260],
          [24, 0, -68],
          Extrapolation.CLAMP
        ),
      },
      {
        scale: interpolate(
          scrollY.value,
          [-80, 0],
          [1.12, 1],
          Extrapolation.CLAMP
        ),
      },
    ],
    opacity: interpolate(scrollY.value, [0, 220], [1, 0.25], Extrapolation.CLAMP),
  }));

  const displayTracks = useMemo(
    () => (allTracks.length > 0 ? allTracks : MOCK_TRACKS.map(mockToScannedTrack)),
    [allTracks]
  );

  useEffect(() => {
    let active = true;
    audioEngine
      .readAppFile(ONBOARDING_FLAG_FILE)
      .then((val) => {
        if (active && val !== '1') setShowOnboarding(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (currentTrack?.artworkUri) {
      setChameleonUri(currentTrack.artworkUri);
      return;
    }
    const uri = currentTrack?.uri;
    if (!uri) {
      setChameleonUri(null);
      return;
    }
    if (chameleonArtCache.has(uri)) {
      setChameleonUri(chameleonArtCache.get(uri) ?? null);
      return;
    }
    let active = true;
    audioEngine
      .getEmbeddedArtworkBase64(uri)
      .then((b64) => {
        const dataUri = b64 ? `data:image/jpeg;base64,${b64}` : null;
        chameleonArtCache.set(uri, dataUri);
        if (active) setChameleonUri(dataUri);
      })
      .catch(() => {
        if (active) setChameleonUri(null);
      });
    return () => {
      active = false;
    };
  }, [currentTrack?.uri, currentTrack?.artworkUri]);

  useEffect(() => {
    checkForAppUpdate().then(setUpdateInfo).catch(() => {});
  }, []);

  const favIds = useMemo(
    () => new Set(playlists.find((p) => p.id === 'pl_favorites')?.trackIds ?? []),
    [playlists]
  );

  const pillTracks = useMemo(() => {
    if (activePill === 'recent') {
      return [...displayTracks].sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0));
    }
    if (activePill === 'favorites') {
      const liked = displayTracks.filter((t) => favIds.has(t.id));
      return liked.length > 0 ? liked : displayTracks;
    }
    if (activePill === 'most_played') {
      return [...displayTracks].sort(
        (a, b) => (trackMeta[b.id]?.playCount ?? 0) - (trackMeta[a.id]?.playCount ?? 0)
      );
    }
    if (activePill === 'unplayed') {
      const unplayed = displayTracks.filter((t) => (trackMeta[t.id]?.playCount ?? 0) === 0);
      return unplayed.length > 0 ? unplayed : displayTracks;
    }
    return displayTracks;
  }, [activePill, displayTracks, favIds, trackMeta]);

  const jumpBackTracks = useMemo(() => {
    return [...pillTracks]
      .sort((a, b) => (trackMeta[b.id]?.lastPlayedAt ?? 0) - (trackMeta[a.id]?.lastPlayedAt ?? 0))
      .slice(0, 4);
  }, [pillTracks, trackMeta]);

  const spotlightTracks = useMemo(() => {
    if (activePill === 'all') {
      return [...displayTracks]
        .sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0))
        .slice(0, 8);
    }
    return pillTracks.slice(0, 8);
  }, [activePill, displayTracks, pillTracks]);

  const spotlightHeading = useMemo(() => {
    if (activePill === 'recent') return 'Recently Added';
    if (activePill === 'favorites') return 'Your Favorites';
    if (activePill === 'most_played') return 'Most Played';
    if (activePill === 'unplayed') return 'Unplayed Tracks';
    return 'New Songs';
  }, [activePill]);

  const favoriteTracks = useMemo(() => {
    const liked = displayTracks.filter((t) => favIds.has(t.id));
    if (liked.length > 0) return liked.slice(0, 12);
    return [...displayTracks]
      .sort((a, b) => (trackMeta[b.id]?.playCount ?? 0) - (trackMeta[a.id]?.playCount ?? 0))
      .slice(0, 10);
  }, [displayTracks, favIds, trackMeta]);

  const hasLikedSongs = useMemo(
    () => displayTracks.some((t) => favIds.has(t.id)),
    [displayTracks, favIds]
  );

  const albumGroups = useMemo(() => {
    const map = new Map<
      string,
      { album: string; artist: string; cover: ScannedTrack; tracks: ScannedTrack[] }
    >();
    for (const t of pillTracks) {
      const key = t.album || t.title;
      const ex = map.get(key);
      if (ex) ex.tracks.push(t);
      else map.set(key, { album: key, artist: t.artist, cover: t, tracks: [t] });
    }
    return Array.from(map.values()).slice(0, 12);
  }, [pillTracks]);

  const artistGroups = useMemo(() => {
    const map = new Map<string, ScannedTrack[]>();
    for (const t of pillTracks) {
      for (const artist of splitMultiValueTag(t.artist)) {
        const list = map.get(artist);
        if (list) list.push(t);
        else map.set(artist, [t]);
      }
    }
    return Array.from(map.entries())
      .map(([name, tracks]) => ({ name, tracks, cover: tracks[0] }))
      .sort((a, b) => b.tracks.length - a.tracks.length)
      .slice(0, 12);
  }, [pillTracks]);

  const quickPickColumns = useMemo(() => {
    const cols: ScannedTrack[][] = [];
    const pool = pillTracks.slice(0, 16);
    for (let i = 0; i < pool.length; i += 4) {
      cols.push(pool.slice(i, i + 4));
    }
    return cols;
  }, [pillTracks]);

  const handlePlay = useCallback(
    async (track: ScannedTrack, list: ScannedTrack[], idx: number) => {
      hapticTap();
      await playTrackFromList(track, list, idx);
      router.push('/player');
    },
    [playTrackFromList, router]
  );

  const handleShuffleAll = useCallback(async () => {
    if (pillTracks.length === 0) return;
    hapticMedium();
    const shuffled = [...pillTracks].sort(() => Math.random() - 0.5);
    await playTrackFromList(shuffled[0], shuffled, 0);
    router.push('/player');
  }, [pillTracks, playTrackFromList, router]);

  const activePillBg = theme.isLight ? theme.text : '#FFFFFF';
  const activePillText = theme.isLight ? theme.bg : '#000000';
  const softTileBg = theme.isLight ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.055)';

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* Parallax Ambient Artwork Wash */}
      <Animated.View pointerEvents="none" style={[styles.chameleonWrap, parallaxWashStyle]}>
        {chameleonUri ? (
          <Image
            source={{ uri: chameleonUri }}
            style={[StyleSheet.absoluteFill, { opacity: theme.isLight ? 0.22 : 0.34 }]}
            contentFit="cover"
            blurRadius={70}
            transition={550}
          />
        ) : (
          <LinearGradient
            colors={[`${theme.accent}2E`, 'transparent']}
            start={{ x: 0.12, y: 0 }}
            end={{ x: 0.85, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        )}
        <LinearGradient
          colors={['transparent', theme.bg]}
          locations={[0.14, 1]}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <Animated.ScrollView
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        contentContainerStyle={styles.scrollBody}
        showsVerticalScrollIndicator={false}
      >
        {/* QUIET EDITORIAL HEADER */}
        <View style={styles.topHeader}>
          <View style={styles.brandLeft}>
            <LokdinLogoPlaceholder size={30} color={theme.text} />
            <View>
              <Text style={[styles.greetingText, { color: theme.textMuted }]}>
                {getGreeting()}
              </Text>
              <Text style={[styles.brandTitle, { color: theme.text, fontFamily: theme.fontFamily }]}>
                Lokdin
              </Text>
            </View>
          </View>

          <LiquidGlassSurface
            radius={22}
            intensity={64}
            contentStyle={styles.headerCapsuleInner}
          >
            <SpringPressable
              scaleTo={0.88}
              onPress={() => {
                hapticTap();
                setShowInsights(true);
              }}
              style={styles.capsuleIconBtn}
            >
              <BarChart3 size={17} color={theme.text} strokeWidth={2} />
            </SpringPressable>
            <View style={[styles.capsuleDivider, { backgroundColor: theme.border }]} />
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
        </View>

        {/* FILTER PILLS + SHUFFLE */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillsRow}
        >
          <SpringPressable
            scaleTo={0.94}
            onPress={handleShuffleAll}
            style={[
              styles.shufflePill,
              { backgroundColor: `${theme.accent}1C` },
            ]}
          >
            <Shuffle size={13} color={theme.accent} strokeWidth={2.4} />
            <Text style={[styles.shufflePillText, { color: theme.accent }]}>Shuffle</Text>
          </SpringPressable>

          {HOME_PILLS.map((pill) => {
            const active = activePill === pill.id;
            return (
              <SpringPressable
                key={pill.id}
                scaleTo={0.94}
                onPress={() => {
                  hapticSnap();
                  setActivePill(pill.id);
                }}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: active ? activePillBg : softTileBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    { color: active ? activePillText : theme.text },
                  ]}
                >
                  {pill.label}
                </Text>
              </SpringPressable>
            );
          })}
        </ScrollView>

        {/* UPDATE BANNER (Only shown when a newer GitHub APK release exists) */}
        {updateInfo?.hasUpdate && (
          <View style={{ paddingHorizontal: 18 }}>
            <SpringPressable
              scaleTo={0.98}
              onPress={() => {
                hapticMedium();
                openUpdateDownload(updateInfo.downloadUrl);
              }}
            >
              <LiquidGlassSurface radius={18} contentStyle={styles.updateBanner}>
                <Download size={18} color={theme.accent} strokeWidth={2.2} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.updateTitle, { color: theme.text }]}>
                    Lokdin v{updateInfo.latestVersion} is available
                  </Text>
                  <Text style={[styles.updateSub, { color: theme.textMuted }]}>
                    Installed v{updateInfo.currentVersion} · Tap to download
                  </Text>
                </View>
                <ChevronRight size={17} color={theme.textMuted} />
              </LiquidGlassSurface>
            </SpringPressable>
          </View>
        )}

        {/* COMPACT 2x2 JUMP BACK IN (Borderless Tonal Tiles) */}
        {homeSections.filter((s) => s.enabled).map((sec) => {
          if (sec.id === "jumpBack") return <View key="jumpBack">{jumpBackTracks.length > 0 && (
          <OrganicSection delay={30}>
            <View style={styles.quickGrid}>
              {jumpBackTracks.map((track, idx) => {
                const active = currentTrack?.id === track.id;
                return (
                  <SpringPressable
                    key={`jb-${track.id}-${idx}`}
                    scaleTo={0.96}
                    onPress={() => handlePlay(track, jumpBackTracks, idx)}
                    onLongPress={() => {
                      hapticMedium();
                      setMenuTrack(track);
                    }}
                    style={[
                      styles.quickTile,
                      {
                        backgroundColor: active ? `${theme.accent}18` : softTileBg,
                      },
                    ]}
                  >
                    <TrackArtwork
                      uri={track.uri}
                      artworkUri={track.artworkUri}
                      size={52}
                      borderRadius={10}
                      theme={theme}
                    />
                    <View style={styles.quickTileMeta}>
                      <Text
                        style={[
                          styles.quickTileTitle,
                          { color: active ? theme.accent : theme.text },
                        ]}
                        numberOfLines={1}
                      >
                        {track.title}
                      </Text>
                      <Text
                        style={[styles.quickTileSub, { color: theme.textMuted }]}
                        numberOfLines={1}
                      >
                        {track.artist}
                      </Text>
                    </View>
                  </SpringPressable>
                );
              })}
            </View>
          </OrganicSection>
        )}

        {/* 1. NEW SONGS / ACTIVE SPOTLIGHT */}</View>;
          if (sec.id === "spotlight") return <View key="spotlight"><OrganicSection delay={70}>
          <Text
            style={[
              styles.sectionTitle,
              { color: theme.text, fontFamily: theme.fontFamily },
            ]}
          >
            {spotlightHeading}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hScroll}
          >
            {spotlightTracks.map((track, idx) => (
              <SpringPressable
                key={`spot-${track.id}-${idx}`}
                scaleTo={0.97}
                onPress={() => handlePlay(track, spotlightTracks, idx)}
                onLongPress={() => {
                  hapticMedium();
                  setMenuTrack(track);
                }}
                style={styles.portraitCard}
              >
                <VinylSleeveArtwork uri={track.uri} artworkUri={track.artworkUri} size={HERO_CARD_W} isActive={currentTrack?.id === track.id} theme={theme} />
                <LinearGradient
                  pointerEvents="none"
                  colors={['transparent', 'rgba(6,8,10,0.42)', 'rgba(6,8,10,0.92)']}
                  locations={[0.42, 0.74, 1]}
                  style={StyleSheet.absoluteFill}
                />
                <View style={styles.portraitBottomRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.portraitTitle} numberOfLines={1}>
                      {track.title}
                    </Text>
                    <Text style={styles.portraitSub} numberOfLines={1}>
                      {track.artist}
                    </Text>
                  </View>
                  <View style={styles.heroPlayBubble}>
                    <Play size={13} color="#090B0E" fill="#090B0E" style={{ marginLeft: 1.5 }} />
                  </View>
                </View>
              </SpringPressable>
            ))}
          </ScrollView>
        </OrganicSection>

        {/* 2. FAVORITES */}</View>;
          if (sec.id === "favorites") return <View key="favorites">{activePill !== 'favorites' && (
          <OrganicSection delay={110}>
            <View style={styles.sectionHeaderSpread}>
              <Text
                style={[
                  styles.sectionTitleInline,
                  { color: theme.text, fontFamily: theme.fontFamily },
                ]}
              >
                {hasLikedSongs ? 'Favorites' : 'Top Songs'}
              </Text>
              <SpringPressable
                scaleTo={0.94}
                onPress={() => {
                  hapticTap();
                  router.push('/playlists');
                }}
                style={styles.seeAllBtn}
              >
                <Text style={{ color: theme.textMuted, fontSize: 12.5, fontWeight: '600' }}>
                  See all
                </Text>
                <ChevronRight size={15} color={theme.textMuted} />
              </SpringPressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.hScroll}
            >
              {favoriteTracks.map((track, idx) => (
                <SpringPressable
                  key={`fav-${track.id}-${idx}`}
                  scaleTo={0.96}
                  onPress={() => handlePlay(track, favoriteTracks, idx)}
                  onLongPress={() => {
                    hapticMedium();
                    setMenuTrack(track);
                  }}
                  style={styles.squareCard}
                >
                  <View style={styles.squareArtWrap}>
                    <TrackArtwork
                      uri={track.uri}
                      artworkUri={track.artworkUri}
                      size={150}
                      borderRadius={18}
                      theme={theme}
                    />
                    <View style={styles.cornerPlayBadge}>
                      <Play size={11} color="#FFFFFF" fill="#FFFFFF" style={{ marginLeft: 1 }} />
                    </View>
                  </View>
                  <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={1}>
                    {track.title}
                  </Text>
                  <Text style={[styles.cardSub, { color: theme.textMuted }]} numberOfLines={1}>
                    {track.artist}
                  </Text>
                </SpringPressable>
              ))}
            </ScrollView>
          </OrganicSection>
        )}

        {/* 3. ALBUMS */}</View>;
          if (sec.id === "albums") return <View key="albums"><OrganicSection delay={150}>
          <View style={styles.sectionHeaderSpread}>
            <Text
              style={[
                styles.sectionTitleInline,
                { color: theme.text, fontFamily: theme.fontFamily },
              ]}
            >
              Albums
            </Text>
            <SpringPressable
              scaleTo={0.94}
              onPress={() => {
                hapticTap();
                router.push('/library');
              }}
              style={styles.seeAllBtn}
            >
              <Text style={{ color: theme.textMuted, fontSize: 12.5, fontWeight: '600' }}>
                Library
              </Text>
              <ChevronRight size={15} color={theme.textMuted} />
            </SpringPressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hScroll}
          >
            {albumGroups.map((grp, idx) => (
              <SpringPressable
                key={`alb-${grp.album}-${idx}`}
                scaleTo={0.96}
                onPress={() => handlePlay(grp.tracks[0], grp.tracks, 0)}
                style={styles.squareCard}
              >
                <TrackArtwork
                  uri={grp.cover.uri}
                  artworkUri={grp.cover.artworkUri}
                  size={150}
                  borderRadius={18}
                  theme={theme}
                />
                <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={1}>
                  {grp.album}
                </Text>
                <Text style={[styles.cardSub, { color: theme.textMuted }]} numberOfLines={1}>
                  {grp.artist}
                </Text>
              </SpringPressable>
            ))}
          </ScrollView>
        </OrganicSection>

        {/* 4. ARTISTS */}</View>;
          if (sec.id === "artists") return <View key="artists"><OrganicSection delay={190}>
          <Text
            style={[
              styles.sectionTitle,
              { color: theme.text, fontFamily: theme.fontFamily },
            ]}
          >
            Artists
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hScroll}
          >
            {artistGroups.map((art) => (
              <SpringPressable
                key={art.name}
                scaleTo={0.95}
                onPress={() => handlePlay(art.tracks[0], art.tracks, 0)}
                style={styles.artistCard}
              >
                <TrackArtwork
                  uri={art.cover?.uri}
                  artworkUri={art.cover?.artworkUri}
                  size={112}
                  borderRadius={56}
                  theme={theme}
                />
                <Text style={[styles.artistName, { color: theme.text }]} numberOfLines={1}>
                  {art.name}
                </Text>
                <Text style={[styles.artistSub, { color: theme.textMuted }]} numberOfLines={1}>
                  {art.tracks.length} {art.tracks.length === 1 ? 'song' : 'songs'}
                </Text>
              </SpringPressable>
            ))}
          </ScrollView>
        </OrganicSection>

        {/* 5. QUICK PICKS */}</View>;
          if (sec.id === "quickPicks") return <View key="quickPicks"><OrganicSection delay={220}>
          <Text
            style={[
              styles.sectionTitle,
              { color: theme.text, fontFamily: theme.fontFamily },
            ]}
          >
            Quick Picks
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={MIX_COL_W + 14}
            decelerationRate="fast"
            contentContainerStyle={styles.hScroll}
          >
            {quickPickColumns.map((col, colIdx) => (
              <View key={`qp-${colIdx}`} style={[styles.mixCol, { width: MIX_COL_W }]}>
                {col.map((track, rowIdx) => {
                  const globalIdx = colIdx * 4 + rowIdx;
                  const active = currentTrack?.id === track.id;
                  return (
                    <SwipeableTrackRow
                      key={`${track.id}-${rowIdx}`}
                      onSwipeRight={() => playNext(track)}
                      onSwipeLeft={() => toggleFavorite(track.id)}
                      isLiked={favIds.has(track.id)}
                    >
                    <SpringPressable
                      scaleTo={0.98}
                      onPress={() => handlePlay(track, pillTracks, globalIdx)}
                      onLongPress={() => {
                        hapticMedium();
                        setMenuTrack(track);
                      }}
                      style={styles.mixSongRow}
                    >
                      <View style={{ position: 'relative' }}>
                        <TrackArtwork
                          uri={track.uri}
                          artworkUri={track.artworkUri}
                          size={52}
                          borderRadius={12}
                          theme={theme}
                        />
                        {active && <PlayingEqBadge active color={theme.accent} borderRadius={12} />}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.mixSongTitle,
                            { color: active ? theme.accent : theme.text },
                          ]}
                          numberOfLines={1}
                        >
                          {track.title}
                        </Text>
                        <Text
                          style={[styles.mixSongArtist, { color: theme.textMuted }]}
                          numberOfLines={1}
                        >
                          {track.artist}
                        </Text>
                      </View>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          hapticTap();
                          setMenuTrack(track);
                        }}
                        style={styles.rowMoreBtn}
                      >
                        <MoreVertical size={18} color={theme.textMuted} />
                      </Pressable>
                    </SpringPressable>
                    </SwipeableTrackRow>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </OrganicSection></View>;
          return null;
        })}
      </Animated.ScrollView>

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
                {
                  label: 'Equalizer',
                  Icon: SlidersHorizontal,
                  dividerAbove: true,
                  onPress: () => router.push('/dsp'),
                },
                {
                  label: 'Song Info',
                  sublabel: `${menuTrack.artist} • ${menuTrack.album}`,
                  Icon: Info,
                  onPress: () => router.push('/lyrics'),
                },
              ]
            : []
        }
      />

      <ListeningInsightsModal visible={showInsights} onClose={() => setShowInsights(false)} onPlayTrack={handlePlay} />

      <OnboardingModal
        visible={showOnboarding}
        onComplete={() => setShowOnboarding(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  chameleonWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 310,
    overflow: 'hidden',
  },
  scrollBody: { paddingTop: 12, paddingBottom: 170, gap: 26 },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  greetingText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  brandTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: -2,
  },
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
  capsuleDivider: {
    width: StyleSheet.hairlineWidth,
    height: 16,
  },
  pillsRow: {
    paddingHorizontal: 18,
    gap: 8,
  },
  shufflePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 15,
    paddingVertical: 9,
  },
  shufflePillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  filterPill: {
    borderRadius: 999,
    paddingHorizontal: 17,
    paddingVertical: 9,
  },
  filterPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  updateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  updateTitle: { fontSize: 14, fontWeight: '700' },
  updateSub: { fontSize: 11.5, marginTop: 1 },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 18,
  },
  quickTile: {
    width: '48.4%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    padding: 5,
    paddingRight: 10,
  },
  quickTileMeta: { flex: 1, gap: 1 },
  quickTileTitle: { fontSize: 12.5, fontWeight: '700' },
  quickTileSub: { fontSize: 11, fontWeight: '500' },
  sectionBlock: { gap: 13 },
  sectionHeaderSpread: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  seeAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  sectionTitle: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.4,
    paddingHorizontal: 18,
  },
  sectionTitleInline: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  hScroll: { paddingHorizontal: 18, gap: 14 },
  portraitCard: {
    width: HERO_CARD_W,
    height: Math.round(HERO_CARD_W * 1.14),
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#121214',
    justifyContent: 'flex-end',
  },
  portraitBottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    padding: 16,
  },
  portraitTitle: { color: '#FFFFFF', fontSize: 17.5, fontWeight: '800', letterSpacing: -0.2 },
  portraitSub: { color: 'rgba(255,255,255,0.74)', fontSize: 12.5, fontWeight: '500', marginTop: 1 },
  heroPlayBubble: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareCard: { width: 150, gap: 6 },
  squareArtWrap: { width: 150, height: 150, position: 'relative' },
  cornerPlayBadge: {
    position: 'absolute',
    right: 9,
    bottom: 9,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(10,12,15,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 14, fontWeight: '700', marginTop: 3 },
  cardSub: { fontSize: 12, fontWeight: '500', marginTop: -2 },
  artistCard: { width: 114, alignItems: 'center', gap: 6 },
  artistName: { fontSize: 13.5, fontWeight: '700', textAlign: 'center', marginTop: 3 },
  artistSub: { fontSize: 11.5, fontWeight: '500', marginTop: -3 },
  mixCol: { gap: 13 },
  mixSongRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mixSongTitle: { fontSize: 14.5, fontWeight: '700' },
  mixSongArtist: { fontSize: 12.5, marginTop: 2 },
  rowMoreBtn: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center' },
});