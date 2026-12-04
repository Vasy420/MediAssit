import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useSettings } from '../contexts/SettingsContext';
import { isDarkTheme } from './theme';

function meta(name: string): HTMLMetaElement {
  const found = document.querySelector(`meta[name="${name}"]`);
  if (found instanceof HTMLMetaElement) return found;
  const created = document.createElement('meta');
  created.setAttribute('name', name);
  document.head.appendChild(created);
  return created;
}

/** Paint the system status bar and page backdrop with the selected theme. */
export function ThemeChrome() {
  const { theme, themeName } = useSettings();

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const dark = isDarkTheme(themeName);
    meta('theme-color').setAttribute('content', theme.background);
    meta('apple-mobile-web-app-status-bar-style').setAttribute('content', dark ? 'black-translucent' : 'default');
    document.documentElement.style.backgroundColor = theme.background;
    document.body.style.backgroundColor = theme.background;
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  }, [theme.background, themeName]);

  return null;
}
