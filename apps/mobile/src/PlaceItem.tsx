import React from 'react';
import { Pressable, View } from 'react-native';
import { ITEM_SIZES, PIECES, fitsSlot, freeSlots, freeSpot, insideRoom, keptIn, pick, slotPlace, type Home, type Item, type ItemSize, type KeptAt, type KeptHow } from '@kakehashi/shared';
import { AppText as Text } from './design-system/AppText';
import { useAccessibilityPreferences } from './design-system/preferences';
import { useResponsiveLayout } from './design-system/useResponsiveLayout';
import { Home3D } from './Home3D';
import { useI18n } from './i18n';
import { useKept } from './kept';
import type { Picture } from './pictures';
import { fonts, type } from './theme';

// Where an item is really kept and how big it is: choose the room, then a piece of furniture or a spot on the floor.
export interface Spot { roomId: string; x: number; y: number; size: ItemSize; kept?: KeptAt }
const FLOOR = 'floor';

export function floorSpot(home: Home, items: Item[], roomId: string, size: ItemSize): Spot {
  return { roomId, size, ...freeSpot(home.rooms.find((r) => r.id === roomId)!, items.filter((i) => i.roomId === roomId), home.furniture) };
}
// The kinds of place still free in a room for something this size: "on the shelf", "in a drawer of the chest"…
function choices(home: Home, items: Item[], roomId: string, size: ItemSize) {
  return (home.furniture ?? []).filter((p) => p.roomId === roomId).flatMap((piece) => {
    const free = freeSlots(piece, size, items), hows = [...new Set(free.map((n) => PIECES[piece.kind].slots[n].how))];
    return hows.map((how) => ({ id: `${piece.id} ${how}`, piece, how, slot: free.find((n) => PIECES[piece.kind].slots[n].how === how)! }));
  });
}
const inside = (c: ReturnType<typeof choices>[number], size: ItemSize): Spot => {
  const { x, y } = slotPlace(c.piece, c.slot);
  return { roomId: c.piece.roomId, size, x, y, kept: { piece: c.piece.id, slot: c.slot } };
};
// Start with a piece of furniture when one has room, since that is where most things are.
export function firstSpot(home: Home, items: Item[], roomId: string, size: ItemSize = 'medium'): Spot {
  const [first] = choices(home, items, roomId, size);
  return first ? inside(first, size) : floorSpot(home, items, roomId, size);
}

export function PlaceItem({ home, items, picture, value, onChange }: { home: Home; items: Item[]; picture: Picture; value: Spot; onChange: (s: Spot) => void }) {
  const { compact } = useResponsiveLayout();
  const { t, lang } = useI18n();
  const words = useKept();
  const room = home.rooms.find((r) => r.id === value.roomId)!, now = keptIn(home.furniture, value);
  const mine = now ? `${now.piece.id} ${now.slot.how}` : FLOOR;
  const open = choices(home, items, value.roomId, value.size);
  const where: { id: string; label: string; to?: Spot }[] = [
    ...open.map((c) => ({ id: c.id, label: words.inPiece(c.piece, c.how), to: inside(c, value.size) })),
    ...(now && !open.some((c) => c.id === mine) ? [{ id: mine, label: words.inPiece(now.piece, now.slot.how as KeptHow) }] : []),
    { id: FLOOR, label: t('keptFloor'), to: floorSpot(home, items, value.roomId, value.size) },
  ];
  // A bigger item may no longer fit where it was: find it another place.
  const resize = (size: ItemSize) => onChange(now && !fitsSlot(now.slot, size) ? firstSpot(home, items, value.roomId, size) : { ...value, size });
  return (
    <View style={{ gap: 14 }}>
      <Chips label={t('room')} value={value.roomId} options={home.rooms.filter((r) => r.status !== 'safety').map((r) => [r.id, pick(lang, r.name, r.nameJa)] as const)}
        onChange={(id) => onChange(firstSpot(home, items, id, value.size))} />
      <Chips label={t('plSize')} value={value.size} options={ITEM_SIZES.map((s) => [s, t(`plSize_${s}`)] as const)} onChange={resize} note={t(`plFits_${value.size}`)} />
      <Chips label={t('plWhere')} value={mine} options={where.map((w) => [w.id, w.label] as const)} onChange={(id) => { const to = where.find((w) => w.id === id)?.to; if (to && id !== mine) onChange(to); }} />
      <Text style={type.body}>{t(open.length ? 'plTap' : 'plTapFloor')}</Text>
      <Home3D rooms={home.rooms} furniture={home.furniture} items={items} ratio={compact ? 1 : 1.5} placing={{ ...value, picture }}
        onPlace={({ x, y, kept }) => onChange({ roomId: value.roomId, size: value.size, ...(kept ? { x, y, kept } : insideRoom(room, x, y, home.furniture)) })} />
    </View>
  );
}

export function Chips<V extends string>({ label, value, options, onChange, note }: { label: string; value: V; options: (readonly [V, string])[]; onChange: (v: V) => void; note?: string }) {
  const { palette } = useAccessibilityPreferences();
  return (
    <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={type.bodyBold}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map(([v, text]) => (
          <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: v === value }} aria-checked={v === value} onPress={() => onChange(v)}
            style={{ minHeight: 48, maxWidth: '100%', justifyContent: 'center', paddingHorizontal: 14, borderRadius: 99, borderWidth: v === value ? 2 : 1, borderColor: v === value ? palette.ai : palette.line, backgroundColor: v === value ? palette.aiTint : palette.sheet }}>
            <Text style={{ fontFamily: fonts.medium, fontSize: 17, color: v === value ? palette.ai : palette.ink }}>{text}</Text>
          </Pressable>
        ))}
      </View>
      {note ? <Text style={type.caption}>{note}</Text> : null}
    </View>
  );
}
