import React, { useContext, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, usePathname } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import type { Decision } from '@kakehashi/shared';
import { colors, getDecisionColors, fonts, systemFont, type, control, layout, radii, spacing } from './theme';
import { useI18n } from './i18n';
import { useData } from './data';
import { AppText } from './design-system/AppText';
import { Button, IconLabelButton, AccessibleTextInput } from './design-system/Controls';
import { Card } from './design-system/Cards';
import { StatusBanner, ToastFeedback } from './design-system/Feedback';
import { ConfirmationDialog } from './design-system/ConfirmationDialog';
import { useAccessibilityPreferences } from './design-system/preferences';
import { AppBottomBar, BesideMenu, GlobalBottomBar } from './design-system/AppBottomBar';
import { Brand } from './design-system/Brand';
import { useResponsiveLayout } from './design-system/useResponsiveLayout';
import { CareLoadingScreen } from './design-system/CareLoadingScreen';
import { NoticeBar } from './design-system/ScreenNotice';
export { AppText } from './design-system/AppText';
export { Button, PrimaryButton, SecondaryButton, TertiaryButton, DestructiveButton, IconButton, IconLabelButton, AccessibleSwitch, AccessibleTextInput } from './design-system/Controls';
export { Card, UpcomingVisitCard, MemoryCard, FriendRecommendationCard, HomeAssistanceCard, DeviceControlCard, ReminderCard, SafetyCard } from './design-system/Cards';
export { StatusBanner, ToastFeedback, EmptyState } from './design-system/Feedback';
export { ConfirmationDialog } from './design-system/ConfirmationDialog';
export { TaskWorkspace, TaskPanel, SectionTabs } from './design-system/TaskWorkspace';
export { ScreenFrame } from './design-system/ScreenFrame';

export function LangToggle() {
  const { lang, setLang, t } = useI18n();
  return <Button label={lang === 'en' ? '日本語' : 'English'} kind="secondary" icon="globe"
    accessibilityLabel={t('dsChangeLanguage')} onPress={() => setLang(lang === 'en' ? 'ja' : 'en')} />;
}

export function TopBar({ back, roleSwitch }: { back?: boolean; roleSwitch?: boolean }) {
  const insets = useSafeAreaInsets();
  const { top } = insets;
  const { t } = useI18n();
  const { palette, scale } = useAccessibilityPreferences();
  const { width } = useWindowDimensions();
  const path = usePathname();
  const desktop = width >= 1000 * scale;
  const { gutter, toolbarPadding } = useResponsiveLayout();
  const beside = useContext(BesideMenu);
  if (beside && !back) return null;
  return <View testID="app-toolbar" style={{ paddingTop: top + toolbarPadding, paddingLeft: Math.max(gutter, insets.left), paddingRight: Math.max(gutter, insets.right), paddingBottom: toolbarPadding,
    backgroundColor: palette.surface, borderBottomWidth: 1, borderBottomColor: palette.separator }}>
    <View style={{ width: '100%', maxWidth: layout.wideWidth - layout.margin * 2, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md }}>
      {beside ? null : <><Brand /><View style={{ flex: 1 }} /></>}
      {desktop && !beside && roleSwitch !== false ? <View role="navigation" accessibilityLabel={t('hNavigation')} style={{ flexDirection: 'row', gap: spacing.sm }}>
        {([
          ['/', t('hHome'), 'home'], ['/roles', t('chooseRole'), 'users'], ['/settings', t('hSettings'), 'settings'],
        ] as const).map(([href, label, icon]) => {
          const active = href === '/' ? path === '/' || path === '/stories' : path === href;
          return <Button key={href} label={label} icon={icon} kind="tertiary" selected={active}
            style={{ minHeight: 48, paddingHorizontal: spacing.lg }} onPress={() => href === '/settings' && path.startsWith('/worker') ? router.push(href) : router.navigate(href)} />;
        })}
      </View> : null}
      {back ? <IconLabelButton label={t('back')} kind="secondary" icon="chevron-left"
        style={{ minHeight: 48, paddingHorizontal: spacing.lg }}
        onPress={() => router.canGoBack() ? router.back() : router.replace('/')} /> : null}
    </View>
  </View>;
}

export type ScreenHeader = { eyebrow?: string; title: string; sub?: string; leading?: React.ReactNode; trailing?: React.ReactNode; large?: boolean };

// Laptop layouts start at this width; below it everything is one column.
export const WIDE_MIN = layout.wideMin;
// always: also in a low window, for a page that is one large picture.
export function useWide(always?: boolean) {
  const { width, height, fontScale } = useWindowDimensions();
  const { scale } = useAccessibilityPreferences();
  return width >= WIDE_MIN * scale && (always || height >= 700 * scale) && fontScale <= 1.2;
}

// fit: on a laptop, the page fills the window and never scrolls; long panels scroll inside (Columns fill).
export function Screen({ children, back, roleSwitch = true, header, wide, fit, requiresHome = true, bottomNav, globalNav }: {
  children: React.ReactNode; back?: boolean; roleSwitch?: boolean; header?: ScreenHeader; wide?: boolean | 'always'; fit?: boolean; requiresHome?: boolean;
  bottomNav?: { id: string; label: string; icon: keyof typeof Feather.glyphMap; active?: boolean; onPress: () => void }[];
  globalNav?: 'home' | 'stories' | 'roles' | 'settings';
}) {
  const { data, error, refresh } = useData();
  const { t } = useI18n();
  const { palette } = useAccessibilityPreferences();
  const insets = useSafeAreaInsets();
  const { bottom } = insets;
  const { gutter, pageBottom, sectionGap } = useResponsiveLayout();
  const isWide = useWide(wide === 'always');
  const maxWidth = wide && isWide ? layout.wideWidth : layout.compactWidth;
  const body = requiresHome && error ? <StatusBanner title={t('dsConnectionTitle')} message={t('dsConnectionBody')}
    tone="error" action={{ label: t('retry'), onPress: refresh }} />
    : requiresHome && !data ? <CareLoadingScreen /> : children;
  return <KeyboardAvoidingView style={{ flex: 1, minHeight: 0, minWidth: 0, backgroundColor: palette.paper }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <TopBar back={back} roleSwitch={roleSwitch} />
    <NoticeBar />
    {fit && isWide && (!requiresHome || (data && !error)) ? <View style={{ flex: 1, minHeight: 0 }}>
      {header ? <NightBand header={header} maxWidth={maxWidth} /> : null}
      <View style={{ flex: 1, minHeight: 0, padding: layout.margin, paddingBottom: bottom + layout.margin,
        gap: layout.gap, maxWidth, width: '100%', alignSelf: 'center' }}>{body}</View>
    </View> : <ScrollView style={{ flex: 1, minHeight: 0 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets={Platform.OS !== 'ios'}
      contentContainerStyle={{ paddingBottom: bottom + pageBottom }}>
      {header ? <NightBand header={header} maxWidth={maxWidth} /> : null}
      <View style={{ paddingVertical: gutter, paddingLeft: Math.max(gutter, insets.left), paddingRight: Math.max(gutter, insets.right), gap: Math.min(layout.gap, sectionGap), maxWidth, minWidth: 0, width: '100%', alignSelf: 'center' }}>{body}</View>
    </ScrollView>}
    <Toast />
    {globalNav ? <GlobalBottomBar active={globalNav} /> : bottomNav ? <AppBottomBar items={bottomNav} /> : null}
  </KeyboardAvoidingView>;
}

// The page heading on night indigo, directly under the top bar so the two read as one band.
export function NightBand({ header, maxWidth }: { header: ScreenHeader; maxWidth: number }) {
  const { palette: colors } = useAccessibilityPreferences();
  const { compact, gutter, pageTop } = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const { eyebrow, title, sub, leading, trailing } = header;
  return <View style={{ paddingTop: pageTop, paddingBottom: spacing.sm }}>
    <View style={{ maxWidth, paddingLeft: Math.max(gutter, insets.left), paddingRight: Math.max(gutter, insets.right), width: '100%', alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.lg }}>
      {leading}
      <View style={{ flex: 1, minWidth: 0, flexBasis: compact && leading ? '100%' : undefined, gap: spacing.sm }}>
        {eyebrow ? <AppText variant="eyebrow" style={{ color: colors.ai }}>{eyebrow}</AppText> : null}
        <AppText variant="title">{title}</AppText>
        {sub ? <AppText variant="caption">{sub}</AppText> : null}
      </View>
      {trailing}
    </View>
  </View>;
}

// Two columns on a laptop (left about 58%), one stacked column on a phone.
// stickyLeft keeps the left column in view while the right one scrolls (web only).
// fill: both columns take the full height left on the page; the right one scrolls inside itself (and the left one too with scrollLeft).
export function Columns({ left, right, stickyLeft, fill, scrollLeft }: { left: React.ReactNode; right: React.ReactNode; stickyLeft?: boolean; fill?: boolean; scrollLeft?: boolean }) {
  const wide = useWide();
  const { sectionGap } = useResponsiveLayout();
  const gap = Math.min(layout.gap, sectionGap);
  if (fill && wide) {
    return (
      <View style={{ flex: 1, minHeight: 0, flexDirection: 'row', gap: layout.gap }}>
        {scrollLeft
          ? <ScrollPanel flex={1.38}>{left}</ScrollPanel>
          : <View style={{ flex: 1.38, minWidth: 0, minHeight: 0, gap: spacing.xl }}>{left}</View>}
        <ScrollPanel flex={1}>{right}</ScrollPanel>
      </View>
    );
  }
  const sticky = stickyLeft && Platform.OS === 'web' ? ({ position: 'sticky', top: 16 } as unknown as ViewStyle) : null;
  return (
    <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'flex-start' : 'stretch', gap }}>
      <View style={[{ flex: wide ? 1.38 : undefined, minWidth: 0, gap }, wide ? sticky : null]}>{left}</View>
      <View style={{ flex: wide ? 1 : undefined, minWidth: 0, gap }}>{right}</View>
    </View>
  );
}

// A column that scrolls on its own. While more content sits below, the bottom fades into the paper,
// so cut-off text reads as "there is more" rather than a broken page.
const FADE_STEPS = [0.15, 0.35, 0.55, 0.75, 0.9];
function ScrollPanel({ children, flex }: { children: React.ReactNode; flex: number }) {
  const { palette: colors } = useAccessibilityPreferences();
  const [box, setBox] = useState(0);
  const [content, setContent] = useState(0);
  const [offset, setOffset] = useState(0);
  const more = content - box - offset > 4;
  return (
    <View style={{ flex, minWidth: 0, minHeight: 0 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: spacing.xl, paddingBottom: spacing.xl, paddingRight: spacing.sm }} keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32} onLayout={(e) => setBox(e.nativeEvent.layout.height)} onContentSizeChange={(_, h) => setContent(h)}
        onScroll={(e) => setOffset(e.nativeEvent.contentOffset.y)}>
        {children}
      </ScrollView>
      {more ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 14, bottom: 0, height: 40 }}>
          {FADE_STEPS.map((o) => <View key={o} style={{ flex: 1, backgroundColor: colors.paper, opacity: o }} />)}
        </View>
      ) : null}
    </View>
  );
}

export function Heading({ eyebrow, title, sub }: { eyebrow?: string; title: string; sub?: string }) {
  return <View style={{ gap: spacing.sm }}>
    <AppText variant="title">{title}</AppText>
    {eyebrow ? <AppText variant="caption">{eyebrow}</AppText> : null}
    {sub ? <AppText variant="caption">{sub}</AppText> : null}
  </View>;
}

// A section folded to one line (title + status) until tapped, to keep long screens short.
export function Fold({ title, summary, icon, children, open: initiallyOpen = false }: {
  title: string; summary?: string; icon?: keyof typeof Feather.glyphMap; children: React.ReactNode; open?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const [focused, setFocused] = useState(false);
  const { palette, preferences } = useAccessibilityPreferences();
  const { contentGap, control: sizing } = useResponsiveLayout();
  return <View style={{ gap: spacing.lg }}>
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }} aria-expanded={open}
      onPress={() => setOpen(value => !value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => ({ minHeight: sizing.secondary, flexDirection: 'row', alignItems: 'center', gap: spacing.md,
        padding: Math.min(spacing.lg, contentGap), borderRadius: radii.control, backgroundColor: pressed || open ? palette.secondary : palette.surface,
        borderWidth: preferences.highContrast ? 2 : 1, borderColor: focused ? palette.focus : preferences.highContrast ? palette.border : palette.separator })}>
      {icon ? <Feather name={icon} size={24} color={palette.primary} accessible={false} /> : null}
      <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
        <AppText variant="bodyBold">{title}</AppText>
        {summary ? <AppText variant="caption">{summary}</AppText> : null}
      </View>
      <Feather testID="disclosure-chevron" name="chevron-down" size={24} color={palette.primary} accessible={false}
        style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }} />
    </Pressable>
    {open ? children : null}
  </View>;
}

// "I read this": a person confirms they read what the app drafted or checked, before it goes out.
export function ReadConfirm({ checked, onChange, label, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  const { palette } = useAccessibilityPreferences();
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked, disabled: Boolean(disabled) }} aria-checked={checked} aria-disabled={Boolean(disabled)} disabled={disabled} onPress={() => onChange(!checked)}
    style={{ minHeight: control.secondary, flexDirection: 'row', gap: spacing.md, alignItems: 'center', padding: spacing.lg,
      borderWidth: 1, borderColor: checked ? palette.primary : palette.border, borderRadius: radii.control, backgroundColor: checked ? palette.secondary : palette.surface }}>
    <Feather name={checked ? 'check-square' : 'square'} size={24} color={palette.primary} accessible={false} />
    <AppText style={{ flex: 1 }}>{label}</AppText>
  </Pressable>;
}

export function DecisionChip({ decision }: { decision: Decision }) {
  const { palette: colors } = useAccessibilityPreferences();
  const { t } = useI18n();
  const c = getDecisionColors(colors)[decision];
  return (
    <View style={{ backgroundColor: c.bg, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 99, alignSelf: 'flex-start', borderWidth: decision === 'open' ? 1 : 0, borderColor: colors.line, borderStyle: 'dashed' }}>
      <AppText variant="caption" style={{ color: c.fg, fontFamily: fonts.bold }}>{t(`decision_${decision}`)}</AppText>
    </View>
  );
}

export function Pill({ label, color, bg }: { label: string; color?: string; bg?: string }) {
  const { palette } = useAccessibilityPreferences();
  return (
    <View style={{ backgroundColor: bg ?? palette.aiTint, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 99, alignSelf: 'flex-start' }}>
      <AppText variant="caption" style={{ color: color ?? palette.ai, fontFamily: fonts.bold }}>{label}</AppText>
    </View>
  );
}

export function Glyph({ ch, size = 40 }: { ch: string; size?: number }) {
  const { palette: colors } = useAccessibilityPreferences();
  return (
    <View style={{ width: size, height: size, borderRadius: 10, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: fonts.display, fontSize: size * 0.48, color: colors.ink }}>{ch}</Text>
    </View>
  );
}

export const Field = AccessibleTextInput;

export function Avatar({ initial, tone }: { initial: string; tone: 'plum' | 'moss' }) {
  const { palette: colors } = useAccessibilityPreferences();
  const fg = tone === 'plum' ? colors.plum : colors.moss;
  const bg = tone === 'plum' ? colors.plumTint : colors.mossTint;
  return (
    <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: systemFont, fontWeight: '700', color: fg }}>{initial}</Text>
    </View>
  );
}

function Toast() {
  const { toast, toastAction } = useData();
  return <ToastFeedback message={toast} action={toastAction ?? undefined} />;
}

export const formatDate = (iso: string, lang: 'en' | 'ja') => {
  const d = new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso);
  return lang === 'ja'
    ? `${d.getMonth() + 1}月${d.getDate()}日`
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
};
