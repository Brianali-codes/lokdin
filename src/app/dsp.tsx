import { SafeAreaView } from 'react-native';
import { useLokdinApp } from '../context/LokdinAppContext';
import DspRackScreen from '../screens/DspRackScreen';

export default function DspTab() {
  const { theme, dspThemeTokens } = useLokdinApp();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
      <DspRackScreen theme={dspThemeTokens} />
    </SafeAreaView>
  );
}