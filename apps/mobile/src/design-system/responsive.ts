import { control, herMobileControl, herMobileType, herType, layout, mobileControl, mobileNavigation, mobileSurface, mobileType, spacing, surface, type } from '../theme';

export function responsiveValue(phone: number, desktop: number, width: number) {
  const progress = Math.max(0, Math.min(1, (width - 600) / (layout.wideMin - 600)));
  return phone + (desktop - phone) * progress;
}

export function responsiveMetrics(width: number, olderAdult: boolean) {
  const value = (phone: number, desktop: number) => responsiveValue(phone, desktop, width);
  const controls = olderAdult ? herMobileControl : mobileControl;
  return {
    gutter: value(mobileSurface.gutter, layout.margin),
    cardPadding: value(mobileSurface.cardPadding, surface.cardPadding),
    contentGap: value(mobileSurface.contentGap, surface.contentGap),
    sectionGap: value(mobileSurface.sectionGap, surface.sectionGap),
    pageTop: value(mobileSurface.pageTop, spacing.xxl),
    pageBottom: value(mobileSurface.pageBottom, spacing.section),
    toolbarPadding: value(mobileSurface.toolbarPadding, spacing.md),
    navigation: {
      minimum: value(mobileNavigation.minimum, 64),
      icon: value(mobileNavigation.icon, 24),
      gap: value(mobileNavigation.gap, 4),
      padding: value(mobileNavigation.padding, 6),
    },
    control: {
      minimum: control.minimum,
      primary: value(controls.primary, control.primary),
      secondary: value(controls.secondary, control.secondary),
      icon: value(controls.icon, control.icon),
      paddingHorizontal: value(spacing.lg, spacing.xl),
      paddingVertical: value(controls.paddingVertical, spacing.md),
      inputMultiline: value(controls.inputMultiline, 140),
    },
  };
}

type Variant = keyof typeof type;
type TextMetrics = { fontSize: number; lineHeight: number; letterSpacing?: number };
export function responsiveText(variant: Variant, width: number, olderAdult: boolean, overrides: Partial<TextMetrics> = {}): TextMetrics {
  const desktopTokens = { ...type, ...(olderAdult ? herType : {}) };
  const base = desktopTokens[variant];
  const desktop = { ...base, ...overrides };
  const phoneTokens = olderAdult ? herMobileType : mobileType;
  // Older screens pass complete type tokens as styles; resolve those centrally too.
  const matches = (style: TextMetrics) => style.fontSize === desktop.fontSize && style.lineHeight === desktop.lineHeight;
  const keys = Object.keys(type) as Variant[];
  const token = matches(base) ? variant : keys.find(key => matches(type[key])) ?? keys.find(key => matches(desktopTokens[key]));
  const target = token ? phoneTokens[token] : {
    fontSize: desktop.fontSize < 15 ? desktop.fontSize : Math.max(phoneTokens.caption.fontSize,
      desktop.fontSize * (desktop.fontSize >= 28 ? phoneTokens.title.fontSize / desktopTokens.title.fontSize
        : desktop.fontSize >= 21 ? phoneTokens.section.fontSize / desktopTokens.section.fontSize
        : phoneTokens.body.fontSize / type.body.fontSize)),
    lineHeight: 0,
  };
  const phoneLineHeight = target.lineHeight || target.fontSize * Math.max(1.35, Math.min(1.5, desktop.lineHeight / desktop.fontSize));
  const desktopStyle = token ? desktopTokens[token] : desktop;
  return {
    fontSize: responsiveValue(target.fontSize, desktopStyle.fontSize, width),
    lineHeight: responsiveValue(phoneLineHeight, desktopStyle.lineHeight, width),
    letterSpacing: responsiveValue('letterSpacing' in target ? target.letterSpacing ?? desktop.letterSpacing ?? 0 : desktop.letterSpacing ?? 0,
      desktop.letterSpacing ?? 0, width),
  };
}

// How wide a letter is, in sizes of the text, in the wider fonts phones and laptops use. A Japanese one is a square.
const letterWidth = (letter: string) => letter > '\u2E80' ? 1 : /[ijlI]/.test(letter) ? 0.28 : /[ftr]/.test(letter) ? 0.39
  : /[mwMW]/.test(letter) ? 0.9 : /[A-Z]/.test(letter) ? 0.72 : 0.59;

// The largest text at which the longest word still fits in this much room.
export function wordSize(labels: string[], room: number) {
  const width = (word: string) => [...word].reduce((sum, letter) => sum + letterWidth(letter), 0);
  return room / Math.max(...labels.flatMap(label => label.split(' ')).map(width));
}

// The room for a word in one of the equal buttons of a phone's bottom menu, less the lines and spaces around it.
export const wordRoom = (menuWidth: number, buttons: number, padding: number) => (menuWidth - 12 - 2 * (buttons - 1)) / buttons - 2 * padding - 2;

// On a laptop the family's and the students' menu stands beside the page, once two columns still fit next to it.
export const SIDE_MENU = 240;
export const sideMenuFits = (width: number, scale: number) => width >= (SIDE_MENU + layout.wideMin) * scale;

// How tall the house is drawn, given the room the window has left for it: all of it in view,
// and from 420 on with the top of the next heading below it, so people see there is more.
export const NEXT_HEADING = 68;
export const stageHeight = (room: number) => Math.max(320, Math.min(640, Math.max(room - NEXT_HEADING, Math.min(room, 420))));
