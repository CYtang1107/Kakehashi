import React from 'react';
import { Pressable, View } from 'react-native';
import { hasLeft, pick, type Item, type Room } from '@kakehashi/shared';
import { AppText as Text } from './design-system/AppText';
import { IconButton } from './design-system/Controls';
import { useAccessibilityPreferences } from './design-system/preferences';
import { useI18n } from './i18n';
import { ItemPicture } from './ItemPicture';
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

// The card for an item tapped in the house: what it is, where it is now, the start of its story.
export function ItemCard({ item, room, onOpen, onClose }: { item: Item; room?: Room; onOpen: () => void; onClose: () => void }) {
  const { palette } = useAccessibilityPreferences();
  const { t, lang } = useI18n();
  const whereNow = useWhereNow();
  const gone = hasLeft(item), name = pick(lang, item.name, item.nameJa), story = pick(lang, item.story, item.storyJa);
  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: palette.sheet, borderRadius: 18, borderWidth: 1, borderColor: palette.separator, padding: 14, gap: 12, ...floatingElevation }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <Pressable accessible={false} tabIndex={-1} onPress={onOpen}><ItemPicture item={item} size={64} faded={gone} /></Pressable>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={type.bodyBold}>{name}{item.year ? ` · ${item.year}` : ''}</Text>
          <Text style={type.caption}>{room ? `${pick(lang, room.name, room.nameJa)} · ` : ''}{whereNow(item)}</Text>
        </View>
        <IconButton icon="x" label={t('close')} onPress={onClose} />
      </View>
      {gone ? <Text style={type.caption}>{t('icStays')}</Text> : null}
      <Text numberOfLines={2} style={type.body}>{story ? `“${story}”` : t('icNoStory')}</Text>
      <Button label={t('icOpen')} icon="book-open" onPress={onOpen} />
    </View>
  );
}
