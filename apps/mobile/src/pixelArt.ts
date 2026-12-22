import { PIXEL_PALETTE, type Item, type ItemIcon } from '@kakehashi/shared';

// Pixel-art sprites drawn as character grids: one character per pixel, '.' is transparent.
// The same grids feed the 3D house (as textures) and the item lists (as SVG icons).

export const PALETTE: Record<string, string> = PIXEL_PALETTE;

export const SPRITES: Record<string, string[]> = {
  sewing: [
    '................',
    '.........N......',
    '........KRK.....',
    '........KRK.....',
    '..KKKKKKKKKKKK..',
    '.KAAAAAAAAAAAAK.',
    '.KBBIIIIIIIBBBKM',
    '.KBGCCCCCCCCBBKN',
    '.KBBKKKKKKKKBBK.',
    '.KBBK......KBCK.',
    '.KKKK......KBCK.',
    '...N.......KBCK.',
    '..NNN......KBCK.',
    'KKKKKKKKKKKKKKKK',
    'KAAMMAAAAAAAAAAK',
    'KWWWWWWWWWWWWWWK',
  ],
  desk: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '......KKKK......',
    '......KHHK...X..',
    '......KHCK...X..',
    'KKKKKKKKKKKKKKKK',
    'KWWWWWWWWWWWWWWK',
    'KXXXXXXXXXXXXXXK',
    '.KWK........KWK.',
    '.KWK........KWK.',
    '.KWK........KWK.',
    '.KXK........KXK.',
    '.KKK........KKK.',
  ],
  kimono: [
    '................',
    '................',
    'XXXXXXXXXXXXXXXX',
    'KKKKKKKKKKKKKKKK',
    'KPPPPPPHHPPPPPPK',
    'KPpPPPPPHPPPPpPK',
    'KPPPPPPPPHPPPPPK',
    'KKKKKPPPPPPKKKKK',
    '....KGGGGGGK....',
    '....KGGQGGGK....',
    '....KPPPPPPK....',
    '....KPpPPPPK....',
    '....KPPPPpPK....',
    '....KPPPPPPK....',
    '....KPpPPPPK....',
    '....KKKKKKKK....',
  ],
  camera: [
    '................',
    '................',
    '................',
    '................',
    '....KKK...KKK...',
    '..KKKKKKKKKKKK..',
    '.KMMMMMMMMMMMMK.',
    '.KNNNNKKKKNNNNK.',
    '.KSSSKLLLLKSSSK.',
    '.KSSSKLHLLKSSSK.',
    '.KSSSKLLLLKSSSK.',
    '.KSSSSKKKKSSSSK.',
    '.KSSSSSSSSSSSSK.',
    '..KKKKKKKKKKKK..',
    '................',
    '................',
  ],
  tv: [
    '...N.......N....',
    '....N.....N.....',
    '.....N...N......',
    '......KKKK......',
    '.KKKKKKKKKKKKKK.',
    '.KBBBBBBBBBBBBK.',
    '.KBKKKKKKKKBMBK.',
    '.KBKLLLLLLKBBBK.',
    '.KBKLSSSSLKBMBK.',
    '.KBKLSSSSLKBBBK.',
    '.KBKLLLLLLKBNBK.',
    '.KBKKKKKKKKBBBK.',
    '.KCCCCCCCCCCCCK.',
    '.KKKKKKKKKKKKKK.',
    '..KK........KK..',
    '................',
  ],
  cooker: [
    '................',
    '................',
    '................',
    '.....KKKKKK.....',
    '.....K....K.....',
    '...KKKKKKKKKK...',
    '..KMMMMMMMMMMK..',
    '..KNNNNNNNNNNK..',
    '.KAAAAAAAAAAAAK.',
    '.KAAAAAAAAAAAAK.',
    '.KAAAAKKKKAAAAK.',
    '.KAAAAKRSKAAAAK.',
    '.KBAAAKKKKAAABK.',
    '.KBBBBBBBBBBBBK.',
    '..KKKKKKKKKKKK..',
    '................',
  ],
  box: [
    '................',
    '................',
    '................',
    '................',
    '..KKKKKKKKKKKK..',
    '..KBBBBGGBBBBK..',
    '..KBBBBGGBBBBK..',
    '..KKKKKKKKKKKK..',
    '..KCBBBBBBBBCK..',
    '..KCBBBBBBBBCK..',
    '..KCBBBBBBBBCK..',
    '..KCBBBBBBBBCK..',
    '..KCBBBBBBBBCK..',
    '..KKKKKKKKKKKK..',
    '................',
    '................',
  ],
};

const BY_NAME: [RegExp, string][] = [
  [/sewing|ミシン/i, 'sewing'],
  [/desk|机/i, 'desk'],
  [/kimono|着物/i, 'kimono'],
  [/camera|カメラ/i, 'camera'],
  [/tv|television|テレビ/i, 'tv'],
  [/cooker|炊飯器/i, 'cooker'],
];

// Icons made from photos: rows of palette keys with their own colours, registered under 'icon-<item id>'.
export const PHOTO_ICONS: Record<string, ItemIcon> = {};
const KEYS = '0123456789abcdef';
// Rows and colours for any sprite key: a photo icon, or a drawn sprite in the shared palette.
export function spriteGrid(key: string): { rows: string[]; colour: (ch: string) => string | undefined } {
  const icon = PHOTO_ICONS[key];
  if (icon) return { rows: icon.rows, colour: (ch) => icon.palette[KEYS.indexOf(ch)] };
  return { rows: SPRITES[key] ?? SPRITES.box, colour: (ch) => PALETTE[ch] };
}

export function spriteFor(item: Pick<Item, 'id' | 'name' | 'nameJa'> & { icon?: ItemIcon }): string {
  if (item.icon) {
    const key = `icon-${item.id}-${item.icon.fromId}`;
    PHOTO_ICONS[key] = item.icon;
    return key;
  }
  if (SPRITES[item.id]) return item.id;
  const label = `${item.name} ${item.nameJa ?? ''}`;
  return BY_NAME.find(([re]) => re.test(label))?.[1] ?? 'box';
}

const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// RGBA pixels, top row first.
export function spritePixels(key: string): { data: Uint8Array; w: number; h: number } {
  const { rows: grid, colour } = spriteGrid(key);
  const h = grid.length, w = grid[0].length;
  const data = new Uint8Array(w * h * 4);
  grid.forEach((row, y) => [...row].forEach((ch, x) => {
    const c = colour(ch);
    if (!c) return;
    const [r, g, b] = hex(c);
    data.set([r, g, b, 255], (y * w + x) * 4);
  }));
  return { data, w, h };
}

// Small tiling textures for floors, walls and grass, drawn pixel by pixel.
type Tile = { data: Uint8Array; w: number; h: number };
function tile(w: number, h: number, color: (x: number, y: number) => string): Tile {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = hex(color(x, y));
    data.set([r, g, b, 255], (y * w + x) * 4);
  }
  return { data, w, h };
}
// Deterministic noise so the art is the same every render.
const noise = (x: number, y: number) => ((x * 73856093) ^ (y * 19349663)) % 7;

export const FLOORS: Record<string, () => Tile> = {
  tatami: () => tile(16, 16, (x, y) => (x === 0 || x === 15 ? '#3E4A2E' : y % 2 ? '#A9A462' : '#BDB874')),
  wood: () => tile(16, 16, (x, y) => (y % 4 === 3 ? '#7A4C2E' : x === (y < 8 ? 5 : 12) ? '#7A4C2E' : noise(x, y) === 0 ? '#A36F47' : '#B07A4F')),
  lightwood: () => tile(16, 16, (x, y) => (y % 4 === 3 ? '#93633F' : x === (y < 8 ? 9 : 2) ? '#93633F' : noise(x, y) === 0 ? '#BB875A' : '#C8956A')),
  tiles: () => tile(16, 16, (x, y) => (x % 8 === 7 || y % 8 === 7 ? '#B9B1A0' : (Math.floor(x / 8) + Math.floor(y / 8)) % 2 ? '#E9E4D8' : '#D8D1C2')),
  dark: () => tile(16, 16, (x, y) => (y % 4 === 3 ? '#4A2F1E' : noise(x, y) === 0 ? '#6A4630' : '#7A5236')),
  // Pale blue bathroom tiles, and stair treads seen from above: a lit edge, the tread, then the shadow of the next step.
  bathtiles: () => tile(16, 16, (x, y) => (x % 4 === 3 || y % 4 === 3 ? '#8FB3BE' : noise(x, y) === 0 ? '#CFE3E8' : '#BCD6DD')),
  treads: () => tile(16, 16, (x) => (x % 8 === 0 ? '#E3B98C' : x % 8 >= 6 ? '#5E3C26' : '#B07A4F')),
};

export const ROOM_FLOOR: Record<string, keyof typeof FLOORS> = {
  living: 'wood', kitchen: 'tiles', washitsu: 'tatami', bedroom: 'lightwood', storage: 'dark', bath: 'bathtiles', stairs: 'treads',
};

export const wallTile = () => tile(16, 8, (x, y) => (y <= 1 || y === 7 ? '#6B4A2E' : x === 0 ? '#C9BBA0' : noise(x, y) === 0 ? '#DCCFB4' : '#E8DCC2'));
export const grassTile = () => tile(16, 16, (x, y) => (noise(x, y) === 0 ? '#5F7F3F' : noise(x, y) < 3 ? '#7FA05A' : '#6E8F4B'));
