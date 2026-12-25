import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NEXT_HEADING, SIDE_MENU, sideMenuFits, stageHeight } from '../src/design-system/responsive';
import { layout, textScale } from '../src/theme';

describe('the menu beside the page', () => {
  it('is there on a laptop, and not on a phone or a tablet', () => {
    assert.deepEqual([1280, 1366, 1440, 1536, 1920].filter((w) => !sideMenuFits(w, 1)), []);
    assert.deepEqual([390, 768, 1024, 1180].filter((w) => sideMenuFits(w, 1)), []);
  });
  it('always leaves a page the room its two columns need', () => {
    for (const scale of Object.values(textScale)) for (let width = 900; width < 2400; width += 7) {
      if (sideMenuFits(width, scale)) assert.ok(width - SIDE_MENU * scale >= layout.wideMin * scale, `${width} px, ${scale} times`);
    }
  });
});

describe('the picture of the house', () => {
  const rooms = Array.from({ length: 60 }, (_, i) => 100 + i * 20);
  it('fits in the room the window has left, so all of it is seen', () => {
    for (const room of rooms.filter((r) => r >= 320)) assert.ok(stageHeight(room) <= room, `${room} px`);
  });
  it('is still worth looking at in a very low window', () => {
    assert.equal(stageHeight(150), 320);
  });
  it('leaves the next heading in sight as soon as there is room for both', () => {
    for (const room of rooms.filter((r) => r >= 420 + NEXT_HEADING)) assert.ok(room - stageHeight(room) >= NEXT_HEADING, `${room} px`);
  });
  it('never gets smaller in a taller window, and stops at 640', () => {
    const tall = rooms.map(stageHeight);
    assert.deepEqual(tall, [...tall].sort((a, b) => a - b));
    assert.equal(tall.at(-1), 640);
  });
});
