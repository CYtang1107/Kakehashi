import React from 'react';
import { Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Tabs, router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from './AppText';
import { Brand } from './Brand';
import { useI18n } from '../i18n';
import { useAccessibilityPreferences } from './preferences';
import { BesideMenu, NavigationSurface } from './AppBottomBar';
import { layout, radii } from '../theme';
import { SIDE_MENU, sideMenuFits, wordRoom, wordSize } from './responsive';
import { useKeyboardVisible, useResponsiveLayout } from './useResponsiveLayout';

type Icon = React.ComponentProps<typeof Feather>['name'];
type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

// The family's and the students' pages, with their menu below on a phone and beside them on a laptop.
export function RoleTabs({ icons, children }: { icons: Record<string, Icon>; children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const { scale } = useAccessibilityPreferences();
  const side = Platform.OS === 'web' && sideMenuFits(width, scale);
  return <BesideMenu.Provider value={side}>
    <Tabs backBehavior="history" screenOptions={{ headerShown: false, tabBarPosition: side ? 'left' : 'bottom' }}
      tabBar={props => <RoleTabBar {...props} icons={icons} side={side} />}>{children}</Tabs>
  </BesideMenu.Provider>;
}

// Retains Expo's tab state and history, while allowing labels to grow naturally.
function RoleTabBar({ state, descriptors, navigation, icons, side }: TabBarProps & { icons: Record<string, Icon>; side: boolean }) {
  const { palette, scale } = useAccessibilityPreferences();
  const { t } = useI18n();
  const { bottom, left, right } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const compact = width < 600 * scale;
  const { short, fontScale, navigation: sizing } = useResponsiveLayout();
  const keyboardVisible = useKeyboardVisible();
  if (keyboardVisible) return null;

  const edge = compact ? 4 : 12;
  const pages = state.routes.map((route, index) => ({ route, index, options: descriptors[route.key].options as { title?: string; href?: string | null; tabBarItemStyle?: { display?: string } } }))
    .filter(({ options }) => options.href !== null && options.tabBarItemStyle?.display !== 'none'); // the others are opened from another tab
  // On a phone the words grow with the reading size until the longest one fills its button.
  const words = [...pages.map(({ route, options }) => options.title ?? route.name), t('hSettings')];
  const maxSize = compact && !side ? wordSize(words, wordRoom(width - left - right - 2 * edge, words.length, sizing.padding)) / fontScale : undefined;
  const entry = (icon: Icon, label: string, active: boolean, props: Partial<React.ComponentProps<typeof Pressable>>) => (
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} {...props}
      style={({ pressed }) => ({ ...(side
        ? { minHeight: 56, paddingHorizontal: 14, paddingVertical: 8, gap: 12, flexDirection: 'row' as const }
        : { flex: 1, minWidth: 0, minHeight: short ? 48 : sizing.minimum, padding: sizing.padding, gap: sizing.gap, justifyContent: 'center' as const }),
        alignItems: 'center', borderRadius: radii.control, borderWidth: 1,
        borderColor: active ? palette.primary : 'transparent', backgroundColor: active || pressed ? palette.secondary : 'transparent' })}>
      <Feather name={icon} size={side ? 24 : sizing.icon} color={active ? palette.primary : palette.textSecondary} accessible={false} />
      <AppText variant="navigation" maxSize={maxSize} style={{ maxWidth: '100%', ...(side ? { fontSize: 18, lineHeight: 27 } : { textAlign: 'center' }),
        fontWeight: active ? '600' : '400', color: active ? palette.primary : palette.inkSoft }}>{label}</AppText>
    </Pressable>
  );
  const tabs = pages.map(({ route, index, options }) => {
    const active = state.index === index;
    return entry(icons[route.name] ?? 'circle', options.title ?? route.name, active, {
      accessibilityRole: 'tab', accessibilityState: { selected: active }, 'aria-selected': active,
      onPress: () => { const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        if (!active && !event.defaultPrevented) navigation.navigate(route.name, route.params); },
      onLongPress: () => navigation.emit({ type: 'tabLongPress', target: route.key }),
    });
  });
  const settings = entry('settings', t('hSettings'), false, { onPress: () => router.push('/settings') });

  if (side) return <ScrollView testID="side-menu" style={{ flexGrow: 0, flexShrink: 0, width: SIDE_MENU * scale, backgroundColor: palette.surface, borderRightWidth: 1, borderRightColor: palette.separator }}
    contentContainerStyle={{ flexGrow: 1, padding: 16, gap: 8 }}>
    <Pressable accessibilityRole="link" accessibilityLabel={`KAKEHASHI 架け橋 · ${t('hHome')}`} onPress={() => router.navigate('/')} style={{ padding: 8, marginBottom: 8 }}><Brand /></Pressable>
    <View role="tablist" aria-label={t('hNavigation')} style={{ gap: 8 }}>{tabs}</View>
    <View style={{ flex: 1 }} />
    {entry('users', t('chooseRole'), false, { onPress: () => router.navigate('/roles') })}
    {settings}
  </ScrollView>;

  return <View testID="mobile-navigation" style={{ flexShrink: 0, alignItems: 'center', paddingLeft: left + edge, paddingRight: right + edge }}>
    <NavigationSurface style={{ padding: compact ? 4 : 8, marginTop: compact ? 4 : 8, marginBottom: bottom + edge, width: '100%', maxWidth: layout.wideWidth - 48 }}>
      <View role="tablist" style={{ flexDirection: 'row', gap: compact ? 2 : 4 }}>{tabs}{settings}</View>
    </NavigationSurface>
  </View>;
}
