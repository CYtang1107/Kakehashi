import { useAccessibilityPreferences } from './design-system/preferences';
import React from 'react';
import { Platform } from 'react-native';
import Svg, { G, Image as SvgImage, Line, Rect, Circle, Polygon, Text as SvgText } from 'react-native-svg';
import { hasLeft, type Item, type Room, type SafetyFix } from '@kakehashi/shared';
import { getFixColors } from './SaferHome';
import { fonts, getDecisionColors, getRoomColors } from './theme';
import { pictureFor } from './pictures';
import { useI18n } from './i18n';

const WALL = '#AD7C52'; // the same brown as the wall tops of the 3D house
const R = { small: 12, medium: 14.5, large: 17 } as const;

// On the web, react-native-svg hands onPress's responder props to the DOM <g> (console warnings);
// a plain click does the same job there. onPress must be null, not missing: the library copies
// onPress over onClick unless it is null.
const pressProps = (fn: () => void) =>
  (Platform.OS === 'web' ? { onPress: null, onClick: fn, style: { cursor: 'pointer' } } : { onPress: fn }) as { onPress?: () => void };

// 2D floor plan on the shared 320 x 240 grid. Each item is its cartoon picture on a round tile, ringed by her
// choice; one that has left the house stays as a faint, dashed tile.
export function FloorPlan({ rooms, items, selected, onSelect, fixes = [], fill }: { rooms: Room[]; items: Item[]; selected?: string; onSelect: (id: string) => void; fixes?: SafetyFix[]; fill?: boolean }) {
  const { palette: colors } = useAccessibilityPreferences();
  const fixTone = getFixColors(colors);
  const decisionColor = getDecisionColors(colors);
  const roomColor = getRoomColors(colors);
  const { lang } = useI18n();
  const tatami = rooms.find((r) => r.id === 'washitsu');
  const stairs = rooms.find((r) => r.id === 'stairs');
  return (
    <Svg viewBox="-3 -3 326 246" width="100%" height={fill ? '100%' : undefined} style={fill ? { flex: 1 } : { aspectRatio: 326 / 246 }} accessibilityLabel="Floor plan of the home">
      {rooms.map((r) => (
        <Rect key={r.id} x={r.x} y={r.y} width={r.w} height={r.h} rx={3} fill={roomColor[r.status]} stroke={WALL} strokeWidth={4} strokeLinejoin="round" />
      ))}
      {tatami ? [1, 2].map((i) => (
        <Line key={i} x1={tatami.x + (tatami.w / 3) * i} y1={tatami.y + 18} x2={tatami.x + (tatami.w / 3) * i} y2={tatami.y + tatami.h - 2} stroke={colors.line} strokeWidth={1} />
      )) : null}
      {stairs ? [1, 2, 3, 4, 5].map((i) => (
        <Line key={i} x1={stairs.x + (stairs.w / 6) * i} y1={stairs.y + 20} x2={stairs.x + (stairs.w / 6) * i} y2={stairs.y + stairs.h - 1} stroke={colors.line} strokeWidth={1} />
      )) : null}
      {rooms.map((r) => (
        <SvgText key={`l-${r.id}`} x={r.x + 7} y={r.y + 15} fontSize={10.5} fontFamily={fonts.bold} fill={colors.inkSoft}>{lang === 'ja' ? r.nameJa : r.name}</SvgText>
      ))}
      {/* Safer home plan: a small diamond per fix, coloured by her decision */}
      {fixes.filter((f) => f.status !== 'not-now').map((f) => (
        <G key={f.id}>
          <Polygon points={`${f.x},${f.y - 7} ${f.x + 7},${f.y} ${f.x},${f.y + 7} ${f.x - 7},${f.y}`} fill={fixTone[f.status].bg} stroke={fixTone[f.status].fg} strokeWidth={1.5} />
          <SvgText x={f.x} y={f.y + 3.5} fontSize={9} fontWeight="bold" fill={fixTone[f.status].fg} textAnchor="middle">+</SvgText>
        </G>
      ))}
      {items.map((it) => {
        const c = decisionColor[it.decision].fg, gone = hasLeft(it), r = R[it.size ?? 'medium'], p = r * 1.44;
        return (
          <G key={it.id} {...pressProps(() => onSelect(it.id))}>
            {selected === it.id ? <Circle cx={it.x} cy={it.y} r={r + 4} fill="none" stroke={c} strokeWidth={2.5} /> : null}
            <Circle cx={it.x} cy={it.y} r={r} fill={colors.sheet} fillOpacity={gone ? 0.6 : 1} stroke={c} strokeWidth={1.8} strokeDasharray={gone ? '3 3' : undefined} />
            <SvgImage href={{ uri: pictureFor(it).uri }} x={it.x - p / 2} y={it.y - p / 2} width={p} height={p} opacity={gone ? 0.35 : 1} preserveAspectRatio="xMidYMid meet" />
          </G>
        );
      })}
    </Svg>
  );
}
