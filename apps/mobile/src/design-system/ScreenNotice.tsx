import React, { createContext, useContext } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '../theme';
import { useAccessibilityPreferences } from './preferences';
import { useResponsiveLayout } from './useResponsiveLayout';

// A notice that must be seen on every page: an open fall alert for family and students.
export const ScreenNotice = createContext<React.ReactNode>(null);

// Pinned under the top bar, so it shows however far down the page someone has scrolled.
// With very large text it scrolls inside itself rather than covering the page.
export function NoticeBar({ safeTop }: { safeTop?: boolean }) {
  const notice = useContext(ScreenNotice);
  const { palette } = useAccessibilityPreferences();
  const { gutter } = useResponsiveLayout();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  if (!notice) return null;
  return <ScrollView style={{ flexGrow: 0, flexShrink: 0, maxHeight: height * 0.55, backgroundColor: palette.paper }} keyboardShouldPersistTaps="handled"
    contentContainerStyle={{ paddingTop: (safeTop ? insets.top : 0) + 12, paddingBottom: 12, paddingLeft: Math.max(gutter, insets.left), paddingRight: Math.max(gutter, insets.right) }}>
    <View style={{ width: '100%', maxWidth: layout.wideWidth - layout.margin * 2, alignSelf: 'center' }}>{notice}</View>
  </ScrollView>;
}
