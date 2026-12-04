import { Linking, Platform, type StyleProp, type ViewStyle } from 'react-native';
import { Button } from './Button';
import type { ThemeColors } from './theme';

export const ANDROID_APK_URL =
  'https://github.com/Vasy420/MediAssit/releases/download/v1.0.0-android/MedAssist.apk';

function runningInsideInstalledApp(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches
  );
}

export function DownloadAppButton({
  style,
  themeOverride,
}: {
  style?: StyleProp<ViewStyle>;
  themeOverride?: ThemeColors;
}) {
  if (Platform.OS !== 'web' || runningInsideInstalledApp()) return null;
  return (
    <Button
      title="Download the app"
      icon="logo-android"
      variant="secondary"
      themeOverride={themeOverride}
      style={style}
      onPress={() => {
        void Linking.openURL(ANDROID_APK_URL);
      }}
    />
  );
}
