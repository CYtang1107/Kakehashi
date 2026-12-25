import React from 'react';
import { Pressable, View } from 'react-native';
import { hasLeft, pick, type Home, type Item, type Piece } from '@kakehashi/shared';
import { AppText as Text } from './design-system/AppText';
import { IconButton } from './design-system/Controls';
import { useAccessibilityPreferences } from './design-system/preferences';
import { useI18n } from './i18n';
import { ItemPicture } from './ItemPicture';
import { useKept } from './kept';
import { floatingElevation, type } from './theme';
import { Button } from './ui';

// Where an item is today, in a few words.
export function useWhereNow() {
  const { t } = useI18n();
  return (item: Item): string => {
    const last = item.journey.at(-1);
    if (!last || last.stage === 'home' || item.decision === 'keep') return t('stillHome');
    if (last.stage === 'recycler' || last.stage === 'collected') return t('nowRecycled');
    if (last.stage === 'delivered') return t('nowWith', { who: item.thanks.at(-1)?.from ?? last.by });
    if (item.delivery) return t('onItsWayWith', { who: item.delivery.by });
    return item.decision === 'pass' || item.decision === 'recycle' || item.decision === 'family' ? t('onItsWay') : t('stillHome');
  };
}

// The card for an item tapped in the house: what it is, where it is kept, the start of its story.
export function ItemCard({ item, home, onOpen, onClose }: { item: Item; home: Home; onOpen: () => void; onClose: () => void }) {
  const { palette } = useAccessibilityPreferences();
  const { t, lang } = useI18n();
  const whereNow = useWhereNow(), { where } = useKept();
  const room = home.rooms.find((r) => r.id === item.roomId);
  const gone = hasLeft(item), name = pick(lang, item.name, item.nameJa), story = pick(lang, item.story, item.storyJa);
  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: palette.sheet, borderRadius: 18, borderWidth: 1, borderColor: palette.separator, padding: 14, gap: 12, ...floatingElevation }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <Pressable accessible={false} tabIndex={-1} onPress={onOpen}><ItemPicture item={item} size={64} faded={gone} /></Pressable>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={type.bodyBold}>{name}{item.year ? ` · ${item.year}` : ''}</Text>
          <Text style={type.caption}>{room ? `${pick(lang, room.name, room.nameJa)} · ` : ''}{gone ? whereNow(item) : where(home, item)}</Text>
          {!gone && item.decision !== 'open' && item.decision !== 'keep' ? <Text style={type.caption}>{whereNow(item)}</Text> : null}
        </View>
        <IconButton icon="x" label={t('close')} onPress={onClose} />
      </View>
      {gone ? <Text style={type.caption}>{t('icStays')}</Text> : null}
      <Text numberOfLines={2} style={type.body}>{story ? `“${story}”` : t('icNoStory')}</Text>
      <Button label={t('icOpen')} icon="book-open" onPress={onOpen} />
    </View>
  );
}

// One line in a list of items: its picture, its name and where to find it.
export function ItemRow({ item, home, withRoom, onPress }: { item: Item; home: Home; withRoom?: boolean; onPress: () => void }) {
  const { palette } = useAccessibilityPreferences();
  const { lang } = useI18n();
  const whereNow = useWhereNow(), { where } = useKept();
  const room = withRoom ? home.rooms.find((r) => r.id === item.roomId) : undefined;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, borderTopWidth: 1, borderColor: palette.separator, paddingTop: 10 }}>
      <ItemPicture item={item} size={48} faded={hasLeft(item)} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={type.bodyBold}>{pick(lang, item.name, item.nameJa)}</Text>
        <Text style={type.caption}>{hasLeft(item) ? whereNow(item) : `${room ? `${pick(lang, room.name, room.nameJa)} · ` : ''}${where(home, item)}`}</Text>
      </View>
    </Pressable>
  );
}

// The card for a piece of furniture: everything kept on it or in it.
export function PieceCard({ piece, home, items, onItem, onMove, onClose }: { piece: Piece; home: Home; items: Item[]; onItem: (id: string) => void; onMove?: () => void; onClose: () => void }) {
  const { palette } = useAccessibilityPreferences();
  const { t, lang } = useI18n();
  const { pieceName } = useKept();
  const room = home.rooms.find((r) => r.id === piece.roomId), name = pieceName(piece), here = items.filter((i) => i.kept?.piece === piece.id);
  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: palette.sheet, borderRadius: 18, borderWidth: 1, borderColor: palette.separator, padding: 14, gap: 10, ...floatingElevation }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={type.bodyBold}>{name[0].toUpperCase() + name.slice(1)}</Text>
          {room ? <Text style={type.caption}>{pick(lang, room.name, room.nameJa)}</Text> : null}
        </View>
        <IconButton icon="x" label={t('close')} onPress={onClose} />
      </View>
      {here.length ? here.map((i) => <ItemRow key={i.id} item={i} home={home} onPress={() => onItem(i.id)} />) : <Text style={type.body}>{t('pcEmpty')}</Text>}
      {onMove ? <Button label={t('frMove')} icon="move" kind="secondary" onPress={onMove} /> : null}
    </View>
  );
}
