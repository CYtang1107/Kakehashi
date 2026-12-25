import React, { useCallback, useRef } from 'react';
import { AccessibilityInfo, Platform, ScrollView, View, findNodeHandle } from 'react-native';
import { router, useFocusEffect, usePathname } from 'expo-router';
import { AppText, Button, ScreenFrame, StatusBanner, type ScreenHeader } from '../ui';
import { useData } from '../data';
import { useI18n } from '../i18n';
import { herLocation } from './navigation';
import { CareLoadingScreen } from '../design-system/CareLoadingScreen';
import { useResponsiveLayout } from '../design-system/useResponsiveLayout';

// The persistent shell owns navigation and feedback; pages own a single scroll area.
export function HerPage({ children, title, description, header, back, wide, requiresHome = true, footer, scrollRef }: {
  children: React.ReactNode; title?: string; description?: string; header?: ScreenHeader;
  back?: boolean; wide?: boolean | 'always'; fit?: boolean; requiresHome?: boolean; footer?: React.ReactNode; scrollRef?: React.Ref<ScrollView>;
}) {
  const { data, error, refresh } = useData();
  const { t } = useI18n();
  const location = herLocation(usePathname());
  const heading = useRef<View>(null);
  const { compact } = useResponsiveLayout();
  const beside = Boolean(header?.trailing); // buttons beside the heading, on a laptop: the page needs all its height
  const inLine = back && (compact || beside);
  const backAction = back ? <Button label={t('back')} icon="chevron-left" kind="tertiary" style={{ alignSelf: 'flex-start', paddingHorizontal: 12 }}
    onPress={() => router.canGoBack() ? router.back() : router.replace('/her')} /> : null;
  const breadcrumb = location.parent ? <AppText variant="caption">{t(location.parent)}{location.label ? ` / ${t(location.label)}` : ''}</AppText> : null;
  useFocusEffect(useCallback(() => {
    const timer = setTimeout(() => {
      if (Platform.OS === 'web') (heading.current as unknown as HTMLElement)?.focus();
      else { const handle = findNodeHandle(heading.current); if (handle) AccessibilityInfo.setAccessibilityFocus(handle); }
    }, 150);
    return () => clearTimeout(timer);
  }, []));
  return <ScreenFrame safeTop={false} safeBottom={false} wide={Boolean(wide)} footer={footer} scrollRef={scrollRef}>
    {inLine ? null : backAction}
    <View style={{ flexDirection: beside ? 'row' : 'column', alignItems: beside ? 'flex-end' : 'stretch', gap: 16 }}>
    <View ref={heading} tabIndex={-1} accessibilityLabel={title ?? header?.title} style={{ flexGrow: beside ? 1 : 0, flexShrink: 1, gap: 8 }}>
      {inLine ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>{backAction}{breadcrumb}</View> : breadcrumb}
      <AppText variant="title">{title ?? header?.title}</AppText>
      {description || header?.sub ? <AppText variant="caption">{description ?? header?.sub}</AppText> : null}
    </View>
    {header?.trailing}
    </View>
    {requiresHome && error ? <StatusBanner tone="error" title={t('dsConnectionTitle')} message={t('dsConnectionBody')}
      action={{ label: t('retry'), onPress: refresh }} /> : requiresHome && !data ? <CareLoadingScreen /> : children}
  </ScreenFrame>;
}
