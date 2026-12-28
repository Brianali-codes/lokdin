import { SafeAreaView } from 'react-native';
import { useLokdinApp } from '../context/LokdinAppContext';
import LyricsAndToolsScreen from '../screens/LyricsAndToolsScreen';

export default function LyricsTab() {
  const { theme, dspThemeTokens, currentTrack } = useLokdinApp();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
      <LyricsAndToolsScreen
        theme={dspThemeTokens}
        trackPath={currentTrack?.path}
        trackTitle={currentTrack?.title ?? 'Now Playing'}
      />
    </SafeAreaView>
  );
}