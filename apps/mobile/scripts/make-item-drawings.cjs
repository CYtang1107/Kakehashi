// Cartoon drawings for items that have no photo yet. Drawn here as SVG, saved as PNG so the 3D house can use them.
// Usage (from apps/mobile): node scripts/make-item-drawings.cjs
const path = require('node:path');
const sharp = require('sharp');

const K = '#3E2D24'; // the same dark outline as the pictures made from photos
const at = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const box = (x, y, w, h, r, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${extra}/>`;
const dot = (x, y, r, fill, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const thin = 'stroke-width="4"', none = 'stroke="none"';

const DRAWINGS = {
  box: [240, 210,
    at('M24 74 L120 44 L216 74 L216 172 L120 202 L24 172 Z', '#D9A873') + at('M24 74 L120 104 L120 202 L24 172 Z', '#E5BC8B') + at('M216 74 L120 104 L120 202 L216 172 Z', '#C98F5A') +
    at('M24 74 L120 104 L98 130 L6 98 Z', '#F0CDA2') + at('M216 74 L120 104 L142 130 L234 98 Z', '#DCAA76') + at('M24 74 L120 44 L120 104 Z', '#A87446', none) + at('M216 74 L120 44 L120 104 Z', '#94633A', none) +
    at('M24 74 L120 44 L216 74 L120 104 Z', 'none') + at('M46 150 L78 160', 'none', thin)],
  cooker: [230, 210,
    box(24, 62, 182, 132, 40, '#F7F2E8') + at('M24 118 Q115 134 206 118 L206 154 Q206 194 166 194 L64 194 Q24 194 24 154 Z', '#E6DDCB', none) + at('M34 78 Q38 26 115 26 Q192 26 196 78 Q115 100 34 78 Z', '#FFFDF8') +
    box(92, 12, 46, 20, 10, '#D98A76') + box(74, 118, 82, 50, 14, '#E9A78F') + box(88, 128, 54, 16, 5, '#5F4A3E', none) + dot(98, 156, 5, '#FFF6E6', none) + dot(115, 156, 5, '#FFF6E6', none) + dot(132, 156, 5, '#F4C95D', none) +
    box(24, 62, 182, 132, 40, 'none') + at('M56 48 Q72 38 92 36', 'none', 'stroke="#fff" stroke-width="7"')],
  tv: [250, 230,
    at('M125 52 L82 10 M125 52 L172 14', 'none') + dot(82, 10, 5, '#D8C6A4') + dot(172, 14, 5, '#D8C6A4') + box(14, 50, 222, 150, 22, '#B57B4E') + box(26, 62, 198, 126, 14, '#EBD3AC') +
    box(38, 74, 128, 102, 26, '#55636B') + at('M52 104 Q54 88 74 86', 'none', 'stroke="#C9DBE0" stroke-width="9"') + dot(196, 92, 14, '#6B5344') + dot(196, 128, 10, '#6B5344') + at('M180 154 H212 M180 166 H212 M180 178 H212', 'none', thin) +
    box(48, 200, 20, 16, 4, '#8A5836') + box(182, 200, 20, 16, 4, '#8A5836')],
  camera: [240, 180,
    box(14, 42, 212, 122, 20, '#4A4340') + at('M34 42 H206 Q226 42 226 62 V82 H14 V62 Q14 42 34 42 Z', '#DCD8D0') + box(40, 24, 36, 20, 6, '#BDB6AB') + box(162, 26, 30, 18, 6, '#BDB6AB') + box(146, 52, 50, 22, 6, '#77878D') +
    dot(110, 106, 46, '#CFC9BF') + dot(110, 106, 34, '#3F3A38') + dot(110, 106, 19, '#6C8590') + at('M99 98 Q103 90 112 90', 'none', 'stroke="#E6F0F2" stroke-width="6"')],
  desk: [280, 170,
    box(38, 84, 26, 74, 5, '#93592F') + box(216, 84, 26, 74, 5, '#93592F') + at('M52 40 H228 L268 80 H12 Z', '#C98A55') + box(12, 78, 256, 26, 7, '#B07245') + at('M112 50 L164 50 L174 68 L104 68 Z', '#FFF6E6', thin) + at('M182 48 L200 66', 'none') + box(126, 104, 28, 6, 3, '#7A4826', none)],
  kimono: [230, 260,
    at('M12 34 H86 L115 20 L144 34 H218 V148 H160 V246 H70 V148 H12 Z', '#8C5478') + at('M86 34 L115 82 L144 34 L132 26 L115 52 L98 26 Z', '#FFF6E6') + at('M98 26 L115 52 L132 26', 'none', thin) + box(68, 108, 94, 42, 4, '#E8C07A') + at('M68 129 H162', 'none', 'stroke="#B4574A" stroke-width="7"') +
    at('M115 82 V108 M115 150 V246', 'none', thin) + [[38, 62], [188, 74], [44, 118], [196, 122], [92, 186], [138, 214], [90, 226], [136, 174]].map(([x, y]) => dot(x, y, 8, '#F3C9D3', none) + dot(x, y, 3, '#E8C07A', none)).join('')],
  sewing: [270, 220,
    box(16, 172, 238, 34, 8, '#9A623A') + box(28, 150, 214, 24, 8, '#F5E6C8') + at('M44 44 Q44 32 56 32 H222 Q236 32 236 46 V152 H184 V94 H92 V116 H44 Z', '#F9EBD0') + box(44, 50, 192, 18, 2, '#33506B', none) + at('M68 116 V148', 'none') + box(56, 112, 24, 12, 3, '#BDB6AB') +
    box(236, 52, 18, 52, 8, '#C9BEAC') + box(176, 8, 24, 26, 5, '#C6483C') + dot(210, 112, 11, '#D8C6A4') + at('M44 44 Q44 32 56 32 H222 Q236 32 236 46 V152 H184 V94 H92 V116 H44 Z', 'none')],
};

(async () => {
  for (const [name, [w, h, art]] of Object.entries(DRAWINGS)) {
    const m = 8, svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-m} ${-m} ${w + m * 2} ${h + m * 2}" width="${(w + m * 2) * 1.3}"><g stroke="${K}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">${art}</g></svg>`;
    const { data, info } = await sharp(Buffer.from(svg)).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 2 }).png({ palette: true, colours: 64 }).toBuffer({ resolveWithObject: true });
    require('node:fs').writeFileSync(path.join(__dirname, '..', 'assets', 'items', `${name}.png`), data);
    console.log(`${name}: [${info.width}, ${info.height}],`);
  }
})();
