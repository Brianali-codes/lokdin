// src/app/_layout.tsx
type DockTabBarProps = { state: { index: number; routes: { name: string }[] }; navigation: { navigate: (name: string) => void } };
import { BlurView } from 'expo-blur';
import { Tabs } from 'expo-router';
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
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LokdinAppProvider, useLokdinApp } from '../context/LokdinAppContext';
import { hapticTap } from '../utils/haptics';

const LEFT_TABS = [
  { name: 'index', label: 'Home', Icon: Home },
  { name: 'library', label: 'Library', Icon: Library },
  { name: 'playlists', label: 'Playlists', Icon: ListMusic },
] as const;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const DockTabButton = memo(function DockTabButton({
  label,
  Icon,
  focused,
  accent,
  onPress,
}: {
  label: string;
  Icon: typeof Home;
  focused: boolean;
  accent: string;
  onPress: () => void;
}) {
  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      onPressIn={() => {
        scale.value = withSpring(0.92, { damping: 16, stiffness: 320 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 14, stiffness: 280 });
      }}
      onPress={() => {
        hapticTap();
        onPress();
      }}
      style={[
        styles.pillTabBtn,
        focused && {
          backgroundColor: accent,
          shadowColor: accent,
          shadowOpacity: 0.45,
          shadowRadius: 10,
          elevation: 6,
        },
        animStyle,
      ]}
    >
      <Icon
        size={17}
        color={focused ? '#FFFFFF' : '#9A9AA3'}
        strokeWidth={focused ? 2.4 : 1.9}
      />
      {focused && (
        <Text style={styles.pillLabel} numberOfLines={1}>
          {label}
        </Text>
      )}
    </AnimatedPressable>
  );
});

const SplitFloatingDock = memo(function SplitFloatingDock({
  state,
  navigation,
}: DockTabBarProps) {
  const { theme } = useLokdinApp();
  const insets = useSafeAreaInsets();
  const activeRouteName = state.routes[state.index]?.name ?? 'index';
  const bottomOffset = Math.max(12, insets.bottom + 8);
  const searchActive = activeRouteName === 'search';

  const searchScale = useSharedValue(1);
  const searchAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: searchScale.value }],
  }));

  return (
    <View
      pointerEvents="box-none"
      style={[styles.dockRow, { bottom: bottomOffset }]}
    >
      {/* Left Frosted Glass Pill: Home • Library • Playlists */}
      <View style={styles.leftPillShadow}>
        <BlurView intensity={75} tint="dark" style={styles.leftPillBlur}>
          <View style={styles.leftPillInner}>
            {LEFT_TABS.map((t) => (
              <DockTabButton
                key={t.name}
                label={t.label}
                Icon={t.Icon}
                focused={activeRouteName === t.name}
                accent={theme.accent}
                onPress={() => navigation.navigate(t.name)}
              />
            ))}
          </View>
        </BlurView>
      </View>

      {/* Right Standalone Frosted Search Orb */}
      <AnimatedPressable
        onPressIn={() => {
          searchScale.value = withSpring(0.9, { damping: 16, stiffness: 320 });
        }}
        onPressOut={() => {
          searchScale.value = withSpring(1, { damping: 14, stiffness: 280 });
        }}
        onPress={() => {
          hapticTap();
          navigation.navigate('search');
        }}
        style={[
          styles.searchShadow,
          searchActive && {
            shadowColor: theme.accent,
            shadowOpacity: 0.55,
          },
          searchAnimStyle,
        ]}
      >
        <BlurView intensity={75} tint="dark" style={styles.searchBlur}>
          <View
            style={[
              styles.searchInner,
              searchActive && {
                backgroundColor: theme.accent,
                borderColor: 'rgba(255,255,255,0.28)',
              },
            ]}
          >
            <Search
              size={21}
              color={searchActive ? '#FFFFFF' : '#E4E4E7'}
              strokeWidth={searchActive ? 2.5 : 2}
            />
          </View>
        </BlurView>
      </AnimatedPressable>
    </View>
  );
});

function LokdinTabs() {
  const { theme } = useLokdinApp();
  const insets = useSafeAreaInsets();
  const isLightTheme =
    theme.id === 'vinyl' || theme.id === 'neumorphic' || theme.id === 'sketch';

  useEffect(() => {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
      ).catch(() => {});
    }
  }, []);

  const bottomOffset = Math.max(12, insets.bottom + 8);

  return (
    <>
      <StatusBar barStyle={isLightTheme ? 'dark-content' : 'light-content'} />
      <Tabs
        tabBar={(props) => <SplitFloatingDock {...props} />}
        detachInactiveScreens={false}
        screenOptions={{
          headerShown: false,
          lazy: false,
          freezeOnBlur: true,
          animation: 'none',
          sceneStyle: {
            backgroundColor: theme.bg,
            paddingTop: insets.top,
            paddingBottom: 76 + bottomOffset,
          },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="library" options={{ title: 'Library' }} />
        <Tabs.Screen name="playlists" options={{ title: 'Playlists' }} />
        <Tabs.Screen name="search" options={{ title: 'Search' }} />
        <Tabs.Screen name="dsp" options={{ href: null }} />
        <Tabs.Screen name="lyrics" options={{ href: null }} />
      </Tabs>
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <LokdinAppProvider>
        <LokdinTabs />
      </LokdinAppProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  dockRow: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  leftPillShadow: {
    flex: 1,
    borderRadius: 32,
    elevation: 16,
    shadowColor: '#000',
    shadowOpacity: 0.36,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  leftPillBlur: {
    borderRadius: 32,
    overflow: 'hidden',
  },
  leftPillInner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(18, 18, 22, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.11)',
    borderRadius: 32,
    padding: 5,
    gap: 4,
  },
  pillTabBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  pillLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  searchShadow: {
    width: 58,
    height: 58,
    borderRadius: 29,
    elevation: 16,
    shadowColor: '#000',
    shadowOpacity: 0.36,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  searchBlur: {
    width: 58,
    height: 58,
    borderRadius: 29,
    overflow: 'hidden',
  },
  searchInner: {
    flex: 1,
    borderRadius: 29,
    backgroundColor: 'rgba(18, 18, 22, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.11)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});