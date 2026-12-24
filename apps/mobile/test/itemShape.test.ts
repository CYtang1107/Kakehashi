import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { giveBody, readAlpha, traceOutline, type Alpha } from '../src/itemShape';

const drawn = path.join(__dirname, '../assets/items');
const draw = (w: number, h: number, on: (x: number, y: number) => boolean): Alpha => ({ w, h, a: Uint8Array.from({ length: w * h }, (_, i) => (on(i % w, Math.floor(i / w)) ? 255 : 0)) });
const png = (a: Alpha) => sharp(Buffer.from(Array.from(a.a).flatMap((v) => [120, 80, 40, v])), { raw: { width: a.w, height: a.h, channels: 4 } });

describe('reading the see-through part of a picture', () => {
  it('reads the same as an image library, for every drawing', async () => {
    for (const name of fs.readdirSync(drawn)) {
      const file = fs.readFileSync(path.join(drawn, name)), got = readAlpha(new Uint8Array(file)), want = await sharp(file).ensureAlpha().extractChannel(3).raw().toBuffer();
      assert.equal(got.a.length, want.length, name);
      assert.ok(got.a.every((v, i) => v === want[i]), name);
    }
  });
  it('reads full colour, small palettes and pictures with nothing see-through', async () => {
    const ring = draw(61, 40, (x, y) => Math.hypot(x - 30, y - 20) < 18 && Math.hypot(x - 30, y - 20) > 7);
    for (const file of [await png(ring).png({ palette: false }).toBuffer(), await png(ring).png({ palette: true, colours: 2 }).toBuffer()]) assert.deepEqual(readAlpha(new Uint8Array(file)).a, ring.a);
    assert.ok(readAlpha(new Uint8Array(await png(ring).removeAlpha().png().toBuffer())).a.every((v) => v === 255));
  });
  it('refuses what is not a picture it knows', async () => {
    assert.throws(() => readAlpha(new TextEncoder().encode('<html>not a picture, but long enough to look at</html>')));
    const file = new Uint8Array(await png(draw(9, 9, () => true)).jpeg().toBuffer());
    assert.throws(() => readAlpha(file));
  });
});

describe('the outline of an item', () => {
  it('keeps a hole, such as the space under a handle, and leaves out specks', () => {
    const o = traceOutline(draw(200, 200, (x, y) => (x > 20 && x < 180 && y > 20 && y < 180 && !(x > 70 && x < 130 && y > 70 && y < 130)) || (x < 5 && y < 5)));
    assert.deepEqual([o.shapes.length, o.shapes[0].holes.length], [1, 1]);
  });
  it('keeps two separate parts, such as a pair of cups', () => {
    assert.equal(traceOutline(draw(200, 100, (x, y) => y > 20 && ((x > 10 && x < 80) || (x > 120 && x < 190)))).shapes.length, 2);
  });
  it('knows a photo from the front from one taken at a corner', () => {
    const table = draw(200, 100, (x, y) => y < 20 || x < 15 || x > 185), cup = draw(100, 100, (x, y) => Math.abs(x - 50) < 45 - y * 0.25);
    const corner = draw(200, 160, (x, y) => y > Math.abs(x - 100) * 0.5 && y < 159 - Math.abs(x - 100) * 0.5), desk = draw(200, 120, (x, y) => (y > 20 && y < 50) || (x < 15 && y < 70 && y > 20) || (x > 140 && x < 160 && y > 20));
    assert.deepEqual([table, cup, corner, desk].map((a) => traceOutline(a).angled), [false, false, true, true]);
  });
  it('does not fail on an empty picture', () => { assert.deepEqual(traceOutline(draw(50, 50, () => false)).shapes, []); });
});

describe('the body of an item', () => {
  it('stands on the floor, keeps its size and is never thicker than its place allows', () => {
    for (const name of fs.readdirSync(drawn)) for (const most of [0.08, 0.2, 0.3]) {
      const a = readAlpha(new Uint8Array(fs.readFileSync(path.join(drawn, name)))), w = 0.5, tall = (w * a.h) / a.w, { body, depth } = giveBody(traceOutline(a), w, tall, most, a.w);
      body.computeBoundingBox();
      const { min, max } = body.boundingBox!, close = (got: number, want: number, what: string) => assert.ok(Math.abs(got - want) < 0.02, `${name}: ${what} ${got.toFixed(3)}, not ${want.toFixed(3)}`);
      close(min.y, 0, 'bottom'); close(max.y, tall, 'top'); close(max.x - min.x, w, 'width'); close(max.z - min.z, depth, 'depth');
      assert.ok(depth <= most && depth >= 0.03);
      for (const part of ['position', 'normal', 'uv']) assert.ok(Array.from(body.attributes[part].array).every(Number.isFinite), `${name} ${part}`);
    }
  });
  it('is light enough for a phone', () => {
    const cloud = traceOutline(draw(400, 400, (x, y) => Math.hypot(x - 200, y - 200) < 150 + 40 * Math.sin(Math.atan2(y - 200, x - 200) * 24)));
    assert.ok(giveBody(cloud, 0.5, 0.5, 0.3, 400).body.attributes.position.count / 3 < 6000);
  });
});
