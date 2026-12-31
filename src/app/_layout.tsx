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
import { installGlobalMontserrat } from '../theme/typography';
import { Tabs, useRouter } from 'expo-router';
import { Home, Library, ListMusic, Search } from 'lucide-react-native';
import { memo, useEffect } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { DockedSpotifyMiniPlayer } from '../components/MiniPlayerBar';
import { LokdinAppProvider, useLokdinApp } from '../context/LokdinAppContext';
import { hapticTap } from '../utils/haptics';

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

  if (activeRouteName === 'player') return null;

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
    <View
      pointerEvents="box-none"
      style={[styles.dockWrapper, { bottom: bottomOffset }]}
    >
      {/* Floating Mini-Player Pill */}
      <DockedSpotifyMiniPlayer />

      {/* Split Floating Bottom Row: [Home | Library | Playlists]  (Search) */}
      <View pointerEvents="box-none" style={styles.splitRow}>
        <View style={styles.mainPillWrap}>
          <LiquidGlassSurface
            radius={34}
            backgroundColorOverride={theme.dockBg}
            contentStyle={styles.mainPillInner}
          >
            {MAIN_TABS.map(({ name, label, Icon }) => {
              const focused = activeRouteName === name;
              const iconCol = focused ? theme.pillActiveText : theme.textMuted;
              return (
                <Pressable
                  key={name}
                  onPress={() => goTo(name)}
                  style={[
                    styles.tabPillItem,
                    focused && { backgroundColor: theme.pillActiveBg },
                  ]}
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

        {/* Detached Floating Search Circle on the Right */}
        <Pressable onPress={() => goTo('search')}>
          <LiquidGlassSurface
            radius={30}
            backgroundColorOverride={
              searchFocused ? theme.accent : theme.dockBg
            }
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
        </Pressable>
      </View>
    </View>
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
            animation: 'none',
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

installGlobalMontserrat();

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
        <LokdinTabs />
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