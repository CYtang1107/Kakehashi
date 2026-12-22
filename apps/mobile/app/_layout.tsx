import React, { useEffect, useState } from 'react';
import '../src/design-system/global.css';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { ZenKakuGothicNew_400Regular } from '@expo-google-fonts/zen-kaku-gothic-new/400Regular';
import { ZenKakuGothicNew_500Medium } from '@expo-google-fonts/zen-kaku-gothic-new/500Medium';
import { ZenKakuGothicNew_700Bold } from '@expo-google-fonts/zen-kaku-gothic-new/700Bold';
import { ShipporiMincho_600SemiBold } from '@expo-google-fonts/shippori-mincho/600SemiBold';
import { ShipporiMincho_700Bold } from '@expo-google-fonts/shippori-mincho/700Bold';
import { I18nProvider } from '../src/i18n';
import { DataProvider } from '../src/data';
import { AccessibilityProvider, useAccessibilityPreferences } from '../src/design-system/preferences';
import { AuthProvider } from '../src/auth';
import { CareLoadingScreen } from '../src/design-system/CareLoadingScreen';
import { FallAlertProvider } from '../src/FallAlert';

export default function RootLayout() {
  const [loaded, error] = useFonts({ ZenKakuGothicNew_400Regular, ZenKakuGothicNew_500Medium, ZenKakuGothicNew_700Bold, ShipporiMincho_600SemiBold, ShipporiMincho_700Bold });
  const [minimumStartupElapsed, setMinimumStartupElapsed] = useState(false);
  // The root layout stays mounted across routes; only startup gets this minimum.
  useEffect(() => {
    const timer = setTimeout(() => setMinimumStartupElapsed(true), 4500);
    return () => clearTimeout(timer);
  }, []);
  return (
    <I18nProvider>
      <AccessibilityProvider>
      {!minimumStartupElapsed || (!loaded && !error) ? <CareLoadingScreen fullScreen /> : <AuthProvider>
      <DataProvider>
        <FallAlertProvider><AppStack /></FallAlertProvider>
      </DataProvider>
      </AuthProvider>}
      </AccessibilityProvider>
    </I18nProvider>
  );
}

function AppStack() {
  const { reducedMotion, preferences, palette } = useAccessibilityPreferences();
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const root = document.documentElement;
    const resize = () => {
      // Safari's keyboard resizes the visual viewport, while its layout viewport stays tall.
      if (viewport.scale !== 1) return;
      root.style.setProperty('--kk-viewport-height', `${viewport.height}px`);
      root.dataset.keyboardOpen = String(window.innerHeight - viewport.height > 120 &&
        Boolean(document.activeElement?.matches('input, textarea, [contenteditable="true"]')));
    };
    resize();
    viewport.addEventListener('resize', resize);
    document.addEventListener('focusin', resize);
    document.addEventListener('focusout', resize);
    return () => {
      viewport.removeEventListener('resize', resize);
      document.removeEventListener('focusin', resize);
      document.removeEventListener('focusout', resize);
      root.style.removeProperty('--kk-viewport-height');
      delete root.dataset.keyboardOpen;
    };
  }, []);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    for (const key of ['paper', 'surface', 'ink', 'primary', 'secondary', 'border', 'separator'] as const) {
      root.style.setProperty(`--kk-${key}`, palette[key]);
    }
    root.dataset.reducedMotion = String(reducedMotion);
    root.dataset.highContrast = String(preferences.highContrast);
    root.style.colorScheme = preferences.darkMode && !preferences.highContrast ? 'dark' : 'light';
    let theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!theme) { theme = document.createElement('meta'); theme.name = 'theme-color'; document.head.appendChild(theme); }
    theme.content = palette.surface;
    const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (viewport) viewport.content = 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content';
  }, [palette, reducedMotion, preferences.highContrast, preferences.darkMode]);
  return <><StatusBar style={preferences.darkMode && !preferences.highContrast ? 'light' : 'dark'} /><Stack screenOptions={{ headerShown: false,
    animation: 'none', contentStyle: { backgroundColor: palette.paper } }} /></>;
}
