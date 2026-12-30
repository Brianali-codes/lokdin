// src/app/_layout.tsx
import { Tabs } from 'expo-router';
import { memo, useEffect } from 'react';
import {
  type ColorValue,
  PermissionsAndroid,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LokdinAppProvider, useLokdinApp } from '../context/LokdinAppContext';

const TabGlyph = memo(function TabGlyph({
  symbol,
  color,
  focused,
  pillBg,
}: {
  symbol: string;
  color: ColorValue;
  focused: boolean;
  pillBg: string;
}) {
  return (
    <View style={[styles.iconPill, focused && { backgroundColor: pillBg }]}>
      <Text style={[styles.glyph, { color }]}>{symbol}</Text>
    </View>
  );
});

function LokdinTabs() {
  const { theme } = useLokdinApp();
  const insets = useSafeAreaInsets();
  const isLightTheme =
    theme.id === 'neumorphic' || theme.id === 'sketch' || theme.id === 'vinyl';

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
      <StatusBar
        barStyle={isLightTheme ? 'dark-content' : 'light-content'}
      />
      <Tabs
        detachInactiveScreens={false}
        screenOptions={{
          headerShown: false,
          lazy: false,
          freezeOnBlur: true,
          animation: 'none',
          tabBarHideOnKeyboard: true,
          tabBarActiveTintColor: theme.accent,
          tabBarInactiveTintColor: theme.textMuted,
          sceneStyle: {
            backgroundColor: theme.bg,
            paddingTop: insets.top,
            paddingBottom: 68 + bottomOffset,
          },
          tabBarStyle: {
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: bottomOffset,
            height: 62,
            borderRadius: 28,
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderTopColor: theme.border,
            borderWidth: theme.borderWidth,
            borderTopWidth: theme.borderWidth,
            borderStyle: theme.borderStyle,
            paddingBottom: 6,
            paddingTop: 6,
            paddingHorizontal: 8,
            elevation: 12,
            shadowColor: '#000000',
            shadowOpacity: 0.3,
            shadowRadius: 12,
            shadowOffset: { width: 0, height: 6 },
          },
          tabBarItemStyle: {
            borderRadius: 20,
          },
          tabBarLabelStyle: {
            fontSize: 10,
            fontWeight: '700',
            fontFamily: theme.fontFamily,
            marginTop: 2,
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Player',
            tabBarIcon: ({ color, focused }) => (
              <TabGlyph
                symbol="♪"
                color={color}
                focused={focused}
                pillBg={theme.surfaceAlt}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="library"
          options={{
            title: 'Library',
            tabBarIcon: ({ color, focused }) => (
              <TabGlyph
                symbol="▤"
                color={color}
                focused={focused}
                pillBg={theme.surfaceAlt}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="dsp"
          options={{
            title: 'DSP',
            tabBarIcon: ({ color, focused }) => (
              <TabGlyph
                symbol="≡"
                color={color}
                focused={focused}
                pillBg={theme.surfaceAlt}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="lyrics"
          options={{
            title: 'Lyrics',
            tabBarIcon: ({ color, focused }) => (
              <TabGlyph
                symbol="¶"
                color={color}
                focused={focused}
                pillBg={theme.surfaceAlt}
              />
            ),
          }}
        />
      </Tabs>
    </>
  );
}

export default function RootLayout() {
  return (
    <LokdinAppProvider>
      <LokdinTabs />
    </LokdinAppProvider>
  );
}

const styles = StyleSheet.create({
  iconPill: {
    width: 44,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: {
    fontSize: 17,
    fontWeight: '700',
  },
});