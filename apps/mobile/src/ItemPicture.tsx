import React from 'react';
import { Image, View } from 'react-native';
import type { Item, ItemIcon } from '@kakehashi/shared';
import { useAccessibilityPreferences } from './design-system/preferences';
import { pictureFor } from './pictures';

// An item's cartoon picture on a small tile. Faded when the item has left the house.
export function ItemPicture({ item, size = 48, faded, bare }: { item: Pick<Item, 'id' | 'name' | 'nameJa'> & { icon?: ItemIcon }; size?: number; faded?: boolean; bare?: boolean }) {
  const { palette } = useAccessibilityPreferences();
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.24, backgroundColor: bare ? undefined : palette.paper, alignItems: 'center', justifyContent: 'center' }}>
      <Image source={{ uri: pictureFor(item).uri }} resizeMode="contain" style={{ width: size * 0.84, height: size * 0.84, opacity: faded ? 0.4 : 1 }} accessible={false} alt="" />
    </View>
  );
}
