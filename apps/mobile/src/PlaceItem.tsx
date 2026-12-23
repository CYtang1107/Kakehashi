import React from 'react';
import { Pressable, View } from 'react-native';
import { ITEM_SIZES, freeSpot, insideRoom, pick, type Home, type Item, type ItemSize } from '@kakehashi/shared';
import { AppText as Text } from './design-system/AppText';
import { useAccessibilityPreferences } from './design-system/preferences';
import { useResponsiveLayout } from './design-system/useResponsiveLayout';
import { Home3D } from './Home3D';
import { useI18n } from './i18n';
import type { Picture } from './pictures';
import { fonts, type } from './theme';

// Where an item stands and how big it is: choose the room, then tap the real spot on its floor.
export interface Spot { roomId: string; x: number; y: number; size: ItemSize }
export function firstSpot(home: Home, items: Item[], roomId: string, size: ItemSize = 'medium'): Spot {
  const room = home.rooms.find((r) => r.id === roomId)!;
  return { roomId, size, ...freeSpot(room, items.filter((i) => i.roomId === roomId)) };
}

export function PlaceItem({ home, items, picture, value, onChange }: { home: Home; items: Item[]; picture: Picture; value: Spot; onChange: (s: Spot) => void }) {
  const { compact } = useResponsiveLayout();
  const { t, lang } = useI18n();
  const room = home.rooms.find((r) => r.id === value.roomId)!;
  return (
    <View style={{ gap: 14 }}>
      <Chips label={t('room')} value={value.roomId} options={home.rooms.filter((r) => r.status !== 'safety').map((r) => [r.id, pick(lang, r.name, r.nameJa)] as const)}
        onChange={(id) => onChange(firstSpot(home, items, id, value.size))} />
      <Chips label={t('plSize')} value={value.size} options={ITEM_SIZES.map((s) => [s, t(`plSize_${s}`)] as const)} onChange={(size) => onChange({ ...value, size })} />
      <Text style={type.body}>{t('plTap')}</Text>
      <Home3D rooms={home.rooms} items={items} ratio={compact ? 1 : 1.5} placing={{ ...value, picture }} onPlace={(x, y) => onChange({ ...value, ...insideRoom(room, x, y) })} />
    </View>
  );
}

function Chips<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: (readonly [V, string])[]; onChange: (v: V) => void }) {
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
    </View>
  );
}
