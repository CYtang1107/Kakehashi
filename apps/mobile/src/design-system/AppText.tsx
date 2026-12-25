import React from 'react';
import { Platform, Text, StyleSheet, useWindowDimensions, type TextProps, type TextStyle } from 'react-native';
import { fonts, herType, systemFont, themedText, type as typography } from '../theme';
import { useI18n } from '../i18n';
import { useAccessibilityPreferences } from './preferences';
import { responsiveText } from './responsive';

export type AppTextProps = TextProps & { variant?: keyof typeof typography; maxSize?: number };
export function AppText({ variant = 'body', style, maxSize = Infinity, ...props }: AppTextProps) {
  const { scale, palette, olderAdult } = useAccessibilityPreferences();
  const { lang } = useI18n();
  const { width } = useWindowDimensions();
  const base = olderAdult && (variant === 'title' || variant === 'section') ? herType[variant] : typography[variant];
  const merged: TextStyle = { ...StyleSheet.flatten([base, style]) };
  // Legacy callers pass a type token as style instead of using variant.
  const legacyHeading = olderAdult && merged.fontSize === typography.title.fontSize && merged.lineHeight === typography.title.lineHeight ? herType.title
    : olderAdult && merged.fontSize === typography.section.fontSize && merged.lineHeight === typography.section.lineHeight ? herType.section : undefined;
  if (legacyHeading) {
    merged.fontSize = legacyHeading.fontSize; merged.lineHeight = legacyHeading.lineHeight; merged.letterSpacing = legacyHeading.letterSpacing;
  }
  const metrics = responsiveText(variant, width, olderAdult, {
    fontSize: merged.fontSize, lineHeight: merged.lineHeight, letterSpacing: merged.letterSpacing,
  });
  const legacyUI = merged.fontFamily === fonts.regular || merged.fontFamily === fonts.medium || merged.fontFamily === fonts.bold;
  const fontWeight = legacyUI ? merged.fontFamily === fonts.bold ? '700' : merged.fontFamily === fonts.medium ? '500' : '400' : merged.fontWeight;
  const color = themedText(merged.color, palette);
  const grow = Math.min(scale, maxSize / metrics.fontSize);
  return <Text testID="app-text" accessibilityLanguage={lang === 'ja' ? 'ja-JP' : 'en-GB'}
    accessibilityRole={variant === 'title' || variant === 'section' ? 'header' : undefined}
    {...(Platform.OS === 'web' && (variant === 'title' || variant === 'section') ? { 'aria-level': variant === 'title' ? 1 : 2 } : {})}
    {...props} allowFontScaling
    style={[merged, { fontFamily: legacyUI ? systemFont : merged.fontFamily, fontWeight,
      color, fontSize: metrics.fontSize * grow,
      lineHeight: metrics.lineHeight * grow, letterSpacing: metrics.letterSpacing, flexShrink: 1 }]} />;
}
