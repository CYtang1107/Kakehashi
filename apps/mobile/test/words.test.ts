import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { responsiveMetrics, wordRoom, wordSize } from '../src/design-system/responsive';
import { herMobileType, mobileType, textScale } from '../src/theme';
import { greetingFor } from '../src/greeting';

describe('the greeting on the family page', () => {
  it('follows the time of day', () => {
    assert.deepEqual([4, 8, 11].map(greetingFor), Array(3).fill('greetingMorning'));
    assert.deepEqual([12, 15, 17].map(greetingFor), Array(3).fill('greetingAfternoon'));
    assert.deepEqual([18, 22, 0, 3].map(greetingFor), Array(4).fill('greetingEvening'));
  });
});

describe('the words under the pictures in a phone menu', () => {
  // Measured in a browser, in sizes of the text: the widest of the usual phone and laptop fonts.
  const HERS = { Today: 2.87, 'My Home': 2.78, Memories: 4.67, Friends: 3.85, 今日: 2, 家: 1, 思い出: 3, つながり: 4 };
  const FAMILY = { Home: 2.78, House: 3.06, Plan: 2.11, Reports: 3.78, Settings: 3.94, ホーム: 3, プラン: 3, 報告: 2, 設定: 2 };
  // Her menu has four buttons, the family's and the students' five.
  const MENUS = [{ words: HERS, buttons: 4, hers: true, text: herMobileType.navigation.fontSize }, { words: FAMILY, buttons: 5, hers: false, text: mobileType.navigation.fontSize }];
  const room = (width: number, { buttons, hers }: { buttons: number; hers: boolean }) => wordRoom(width - 8, buttons, responsiveMetrics(width, hers).navigation.padding);

  it('stay in one piece on every phone and in every text size', () => {
    const broken: string[] = [];
    for (const menu of MENUS) for (const width of [320, 360, 390, 430]) for (const scale of Object.values(textScale)) {
      const size = Math.min(menu.text * scale, wordSize(Object.keys(menu.words), room(width, menu)));
      const real = (width - 8 - 12 - 2 * (menu.buttons - 1)) / menu.buttons - 2 * responsiveMetrics(width, menu.hers).navigation.padding - 2;
      for (const [word, wide] of Object.entries(menu.words)) if (size * wide > real) broken.push(`${word} at ${width} px, ${scale} times`);
    }
    assert.deepEqual(broken, []);
  });
  it('are not made smaller when they fit', () => {
    for (const menu of MENUS) assert.ok(wordSize(Object.keys(menu.words), room(390, menu)) >= menu.text * textScale.normal);
  });
});
