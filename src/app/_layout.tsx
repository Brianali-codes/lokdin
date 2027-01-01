// src/app/_layout.tsx
import {
  Montserrat_400Regular,
  Montserrat_500Medium,
  Montserrat_600SemiBold,
  Montserrat_700Bold,
  Montserrat_800ExtraBold,
  Montserrat_900Black,
  useFonts,
} from '@expo-google-fonts/montserrat';
import { Tabs, useRouter } from 'expo-router';
import { Home, Library, ListMusic, Search } from 'lucide-react-native';
import { memo, useEffect, useState } from 'react';
import {
  PermissionsAndroid,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { DockedSpotifyMiniPlayer } from '../components/MiniPlayerBar';
import { MOTION, SpringPressable } from '../components/MotionPrimitives';
import { GlassScrollProvider } from '../context/GlassScrollContext';
import { LokdinAppProvider, useLokdinApp } from '../context/LokdinAppContext';
import { installGlobalMontserrat } from '../theme/typography';
import { hapticTap } from '../utils/haptics';

installGlobalMontserrat();

type DockTabBarProps = {
  state: { index: number; routes: { name: string }[] };
  navigation?: { navigate: (name: string) => void };
};

const MAIN_TABS = [
  { name: 'index', label: 'Home', Icon: Home },
  { name: 'library', label: 'Library', Icon: Library },
  { name: 'playlists', label: 'Playlists', Icon: ListMusic },
] as const;

const SplitFloatingDock = memo(function SplitFloatingDock({
  state,
  navigation,
}: DockTabBarProps) {
  const { theme } = useLokdinApp();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const activeRouteName = state.routes[state.index]?.name ?? 'index';
  const bottomOffset = Math.max(12, insets.bottom + 8);
  const isPlayer = activeRouteName === 'player';

  // Gliding Liquid Glass Lens state
  const [pillTrackW, setPillTrackW] = useState(0);
  const mainIdx = MAIN_TABS.findIndex((t) => t.name === activeRouteName);
  const lensX = useSharedValue(0);
  const lensOpacity = useSharedValue(1);

  // Smooth Dock Hide/Show when maximizing or minimizing /player
  const dockTranslateY = useSharedValue(isPlayer ? 150 : 0);
  const dockOpacity = useSharedValue(isPlayer ? 0 : 1);

  useEffect(() => {
    dockTranslateY.value = withSpring(isPlayer ? 150 : 0, MOTION.sheet);
    dockOpacity.value = withTiming(isPlayer ? 0 : 1, { duration: isPlayer ? 160 : 220 });
  }, [isPlayer, dockTranslateY, dockOpacity]);

  useEffect(() => {
    if (pillTrackW <= 0) return;
    const slotW = (pillTrackW - 12) / MAIN_TABS.length;
    if (mainIdx >= 0) {
      lensX.value = withSpring(mainIdx * slotW, MOTION.glide);
      lensOpacity.value = withTiming(1, { duration: 180 });
    } else {
      lensOpacity.value = withTiming(0, { duration: 150 });
    }
  }, [mainIdx, pillTrackW, lensX, lensOpacity]);

  const dockAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: dockTranslateY.value }],
    opacity: dockOpacity.value,
  }));

  const slotW = pillTrackW > 12 ? (pillTrackW - 12) / MAIN_TABS.length : 0;
  const lensAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: lensX.value }],
    opacity: lensOpacity.value,
  }));

  const goTo = (name: string) => {
    hapticTap();
    if (navigation?.navigate) {
      navigation.navigate(name);
    } else {
      router.navigate((name === 'index' ? '/' : `/${name}`) as '/');
    }
  };

  const searchFocused = activeRouteName === 'search';

  return (
    <Animated.View
      pointerEvents={isPlayer ? 'none' : 'box-none'}
      style={[styles.dockWrapper, { bottom: bottomOffset }, dockAnimStyle]}
    >
      <DockedSpotifyMiniPlayer />

      <View pointerEvents="box-none" style={styles.splitRow}>
        <View
          style={styles.mainPillWrap}
          onLayout={(e) => setPillTrackW(e.nativeEvent.layout.width)}
        >
          <LiquidGlassSurface
            radius={34}
            backgroundColorOverride={theme.dockBg}
            contentStyle={styles.mainPillInner}
          >
            {/* Gliding Liquid Glass Active Lens */}
            {slotW > 0 && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.glidingLens,
                  {
                    width: slotW,
                    backgroundColor: theme.pillActiveBg,
                    borderColor: theme.glassBorder,
                  },
                  lensAnimStyle,
                ]}
              />
            )}

            {MAIN_TABS.map(({ name, label, Icon }) => {
              const focused = activeRouteName === name;
              const iconCol = focused ? theme.pillActiveText : theme.textMuted;
              return (
                <Pressable
                  key={name}
                  onPress={() => goTo(name)}
                  style={styles.tabPillItem}
                >
                  <Icon
                    size={21}
                    color={iconCol}
                    strokeWidth={focused ? 2.3 : 1.8}
                  />
                  <Text
                    style={[
                      styles.tabLabel,
                      { color: iconCol, fontFamily: theme.fontFamily },
                    ]}
                    numberOfLines={1}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </LiquidGlassSurface>
        </View>

        <SpringPressable scaleTo={0.92} onPress={() => goTo('search')}>
          <LiquidGlassSurface
            radius={30}
            backgroundColorOverride={searchFocused ? theme.accent : theme.dockBg}
            contentStyle={styles.searchCircleInner}
          >
            <Search
              size={22}
              color={
                searchFocused
                  ? theme.isLight
                    ? '#FFFFFF'
                    : '#090B0E'
                  : theme.text
              }
              strokeWidth={searchFocused ? 2.5 : 2}
            />
          </LiquidGlassSurface>
        </SpringPressable>
      </View>
    </Animated.View>
  );
});

function LokdinTabs() {
  const { theme } = useLokdinApp();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
      ).catch(() => {});
    }
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <StatusBar barStyle={theme.isLight ? 'dark-content' : 'light-content'} />
      <Tabs
        tabBar={(props) => <SplitFloatingDock {...props} />}
        detachInactiveScreens={false}
        screenOptions={({ route }) => {
          const isPlayer = route.name === 'player';
          return {
            headerShown: false,
            lazy: false,
            freezeOnBlur: true,
            animation: 'fade',
            tabBarStyle: {
              backgroundColor: 'transparent',
              borderTopWidth: 0,
              elevation: 0,
              position: 'absolute',
            },
            sceneStyle: {
              backgroundColor: theme.bg,
              paddingTop: isPlayer ? 0 : insets.top,
              paddingBottom: 0,
            },
          };
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="library" options={{ title: 'Library' }} />
        <Tabs.Screen name="playlists" options={{ title: 'Playlists' }} />
        <Tabs.Screen name="search" options={{ title: 'Search' }} />
        <Tabs.Screen name="dsp" options={{ href: null }} />
        <Tabs.Screen name="player" options={{ href: null }} />
        <Tabs.Screen name="lyrics" options={{ href: null }} />
      </Tabs>
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Montserrat_400Regular,
    Montserrat_500Medium,
    Montserrat_600SemiBold,
    Montserrat_700Bold,
    Montserrat_800ExtraBold,
    Montserrat_900Black,
  });
  if (!fontsLoaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <LokdinAppProvider>
          <GlassScrollProvider>
        <LokdinTabs />
                </GlassScrollProvider>
        </LokdinAppProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  dockWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: 'transparent',
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 14,
    backgroundColor: 'transparent',
  },
  mainPillWrap: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  mainPillInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingVertical: 6,
    height: 60,
    position: 'relative',
  },
  glidingLens: {
    position: 'absolute',
    left: 6,
    top: 6,
    bottom: 6,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tabPillItem: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 28,
    gap: 3,
  },
  tabLabel: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  searchCircleInner: {
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
});