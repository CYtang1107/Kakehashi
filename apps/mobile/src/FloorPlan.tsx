import { useAccessibilityPreferences } from './design-system/preferences';
import React, { useMemo } from 'react';
import { Platform } from 'react-native';
import Svg, { G, Image as SvgImage, Line, Rect, Circle, Polygon, Text as SvgText } from 'react-native-svg';
import { areaOf, hasLeft, type Item, type Piece, type Room, type SafetyFix } from '@kakehashi/shared';
import { getFixColors } from './SaferHome';
import { getDecisionColors, getRoomColors } from './theme';
import { pictureFor } from './pictures';
import { useI18n } from './i18n';

const WALL = '#AD7C52'; // the same brown as the wall tops of the 3D house
const LETTERS = Platform.OS === 'web' ? 'system-ui, sans-serif' : undefined; // a drawing does not know the app's own 'System'
const R = { small: 8.5, medium: 10, large: 12 } as const;

// Things kept close together (a drawer under a clock, say) are moved a little apart, so each can be seen and tapped.
function spread(items: Item[]) {
  const at = items.map((i) => ({ x: i.x, y: i.y, r: R[i.size ?? 'medium'] }));
  for (let n = 0; n < 40; n++) for (let a = 0; a < at.length; a++) for (let b = a + 1; b < at.length; b++) {
    const p = at[a], q = at[b], dx = q.x - p.x, dy = q.y - p.y, gap = Math.hypot(dx, dy), need = p.r + q.r + 2 - gap;
    if (need <= 0) continue;
    const [ux, uy] = gap ? [dx / gap, dy / gap] : [1, 0];
    p.x -= (ux * need) / 2; p.y -= (uy * need) / 2; q.x += (ux * need) / 2; q.y += (uy * need) / 2;
  }
  return new Map(items.map((i, n) => [i.id, at[n]]));
}

// On the web, react-native-svg hands onPress's responder props to the DOM <g> (console warnings);
// a plain click does the same job there. onPress must be null, not missing: the library copies
// onPress over onClick unless it is null.
const pressProps = (fn: () => void) =>
  (Platform.OS === 'web' ? { onPress: null, onClick: fn, style: { cursor: 'pointer' } } : { onPress: fn }) as { onPress?: () => void };

// 2D floor plan on the shared 320 x 240 grid. Each item is its cartoon picture on a round tile, ringed by her
// choice; one that has left the house stays as a faint, dashed tile.
export function FloorPlan({ rooms, furniture = [], items, selected, onSelect, fixes = [], fill }: { rooms: Room[]; furniture?: Piece[]; items: Item[]; selected?: string; onSelect: (id: string) => void; fixes?: SafetyFix[]; fill?: boolean }) {
  const { palette: colors } = useAccessibilityPreferences();
  const fixTone = getFixColors(colors);
  const decisionColor = getDecisionColors(colors);
  const roomColor = getRoomColors(colors);
  const { lang } = useI18n();
  const places = useMemo(() => spread(items), [items]);
  const tatami = rooms.find((r) => r.id === 'washitsu');
  const stairs = rooms.find((r) => r.id === 'stairs');
  return (
    <Svg viewBox="-3 -3 326 246" width="100%" height={fill ? '100%' : undefined} style={fill ? { flex: 1 } : { aspectRatio: 326 / 246 }} accessibilityLabel="Floor plan of the home">
      {rooms.map((r) => (
        <Rect key={r.id} x={r.x} y={r.y} width={r.w} height={r.h} rx={3} fill={roomColor[r.status]} stroke={WALL} strokeWidth={4} strokeLinejoin="round" />
      ))}
      {tatami ? [1, 2].map((i) => (
        <Line key={i} x1={tatami.x + (tatami.w / 3) * i} y1={tatami.y + 2} x2={tatami.x + (tatami.w / 3) * i} y2={tatami.y + tatami.h - 20} stroke={colors.line} strokeWidth={1} />
      )) : null}
      {stairs ? [1, 2, 3, 4, 5].map((i) => (
        <Line key={i} x1={stairs.x + (stairs.w / 6) * i} y1={stairs.y + 2} x2={stairs.x + (stairs.w / 6) * i} y2={stairs.y + stairs.h - 18} stroke={colors.line} strokeWidth={1} />
      )) : null}
      {furniture.map((p) => { const a = areaOf(p); return <Rect key={p.id} x={a.x} y={a.y} width={a.w} height={a.h} rx={2.5} fill={WALL} fillOpacity={0.22} stroke={WALL} strokeOpacity={0.6} strokeWidth={1} />; })}
      {/* Names go in the near corner: furniture stands along the back walls */}
      {rooms.map((r) => (
        <SvgText key={`l-${r.id}`} x={r.x + r.w - 7} y={r.y + r.h - 7} textAnchor="end" fontSize={10.5} fontFamily={LETTERS} fontWeight="700" fill={colors.inkSoft}>{lang === 'ja' ? r.nameJa : r.name}</SvgText>
      ))}
      {/* Safer home plan: a small diamond per fix, coloured by her decision */}
      {fixes.filter((f) => f.status !== 'not-now').map((f) => (
        <G key={f.id}>
          <Polygon points={`${f.x},${f.y - 7} ${f.x + 7},${f.y} ${f.x},${f.y + 7} ${f.x - 7},${f.y}`} fill={fixTone[f.status].bg} stroke={fixTone[f.status].fg} strokeWidth={1.5} />
          <SvgText x={f.x} y={f.y + 3.5} fontSize={9} fontWeight="bold" fill={fixTone[f.status].fg} textAnchor="middle">+</SvgText>
        </G>
      ))}
      {items.map((it) => {
        const c = decisionColor[it.decision].fg, gone = hasLeft(it), { x, y, r } = places.get(it.id)!, p = r * 1.44;
        return (
          <G key={it.id} {...pressProps(() => onSelect(it.id))}>
            {selected === it.id ? <Circle cx={x} cy={y} r={r + 3.5} fill="none" stroke={c} strokeWidth={2.5} /> : null}
            <Circle cx={x} cy={y} r={r} fill={colors.sheet} fillOpacity={gone ? 0.6 : 1} stroke={c} strokeWidth={1.8} strokeDasharray={gone ? '3 3' : undefined} />
            <SvgImage href={{ uri: pictureFor(it).uri }} x={x - p / 2} y={y - p / 2} width={p} height={p} opacity={gone ? 0.35 : 1} preserveAspectRatio="xMidYMid meet" />
          </G>
        );
      })}
    </Svg>
  );
}
