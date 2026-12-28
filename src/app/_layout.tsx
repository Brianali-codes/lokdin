import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { LokdinAppProvider, useLokdinApp } from '../context/LokdinAppContext';

function TabGlyph({ symbol, color }: { symbol: string; color: string }) {
  return <Text style={{ color, fontSize: 18, fontWeight: '700' }}>{symbol}</Text>;
}

function LokdinTabs() {
  const { theme } = useLokdinApp();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          borderTopWidth: theme.borderWidth,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
          fontFamily: theme.fontFamily,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Player',
          tabBarIcon: ({ color }) => <TabGlyph symbol="♪" color={color} />,
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: 'Library',
          tabBarIcon: ({ color }) => <TabGlyph symbol="▤" color={color} />,
        }}
      />
      <Tabs.Screen
        name="dsp"
        options={{
          title: 'DSP',
          tabBarIcon: ({ color }) => <TabGlyph symbol="≡" color={color} />,
        }}
      />
      <Tabs.Screen
        name="lyrics"
        options={{
          title: 'Lyrics',
          tabBarIcon: ({ color }) => <TabGlyph symbol="¶" color={color} />,
        }}
      />
    </Tabs>
  );
}

export default function RootLayout() {
  return (
    <LokdinAppProvider>
      <LokdinTabs />
    </LokdinAppProvider>
  );
}