import { SafeAreaView } from 'react-native';
import { useLokdinApp } from '../context/LokdinAppContext';
import LibraryScreen from '../screens/LibraryScreen';

export default function LibraryTab() {
  const { theme, dspThemeTokens, setCurrentTrack, setQueue } = useLokdinApp();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
      <LibraryScreen
        theme={dspThemeTokens}
        onTrackSelected={(track, queue) => {
          setCurrentTrack(track);
          setQueue(queue);
        }}
      />
    </SafeAreaView>
  );
}