import { Asset } from 'expo-asset';
import type { Item, ItemIcon } from '@kakehashi/shared';
import { fileUrl } from './api';

// The picture of an item: the cartoon made from her own photo, or a drawing chosen by its name until there is one.
export interface Picture { uri: string; w: number; h: number }
type Pictured = Pick<Item, 'id' | 'name' | 'nameJa'> & { icon?: ItemIcon };

const DRAWN = {
  box: [require('../assets/items/box.png'), 307, 215],
  cooker: [require('../assets/items/cooker.png'), 246, 247],
  tv: [require('../assets/items/tv.png'), 298, 284],
  camera: [require('../assets/items/camera.png'), 285, 192],
  desk: [require('../assets/items/desk.png'), 343, 164],
  kimono: [require('../assets/items/kimono.png'), 278, 304],
  sewing: [require('../assets/items/sewing.png'), 320, 267],
} as const;
const BY_NAME: [RegExp, keyof typeof DRAWN][] = [
  [/sewing|ミシン/i, 'sewing'], [/desk|table|机|卓/i, 'desk'], [/kimono|着物/i, 'kimono'],
  [/camera|カメラ/i, 'camera'], [/\btv\b|television|テレビ/i, 'tv'], [/cooker|炊飯器/i, 'cooker'],
];

export function pictureFor(item: Pictured): Picture {
  if (item.icon?.url) return { uri: fileUrl(item.icon.url)!, w: item.icon.w, h: item.icon.h };
  const [file, w, h] = DRAWN[BY_NAME.find(([re]) => re.test(`${item.name} ${item.nameJa ?? ''}`))?.[1] ?? 'box'];
  return { uri: Asset.fromModule(file).uri, w, h };
}
