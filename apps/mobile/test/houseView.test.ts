import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PIECES } from '@kakehashi/shared';
import { AIM, FOV, GARDEN, START_YAW, TOWARD_EYE, standBack } from '../src/houseView';

type Point = [x: number, y: number, z: number];
// Where a point of the house lands in the picture, turned by yaw: from -1 at the left or bottom edge to 1 at the other.
const seen = ([x, y, z]: Point, yaw: number, shape: number) => {
  const [, ey, ez] = TOWARD_EYE, cos = Math.cos(yaw), sin = Math.sin(yaw), half = Math.tan((FOV / 2) * (Math.PI / 180));
  const right = x * cos + z * sin, near = -x * sin + z * cos - AIM;
  const away = standBack(shape) - (y * ey + near * ez);
  return { side: right / (away * half * shape), up: (y * ez - near * ey) / (away * half) };
};
const corners = (w: number, d: number, y: number): Point[] => [[-w, y, -d], [w, y, -d], [w, y, d], [-w, y, d]];
const walls = [...corners(4.05, 3.05, 0), ...corners(4.05, 3.05, 0.44)];
const cut = GARDEN.round / 4 - 0.05; // the garden's corners are round
const garden = [...corners(GARDEN.w / 2 - cut, GARDEN.d / 2 - cut, -0.08), ...corners(GARDEN.w / 2 - cut, GARDEN.d / 2 - cut, -0.3)];
const tallest = corners(3.95, 2.95, Math.max(...Object.values(PIECES).map((p) => p.h))); // the tallest furniture, in any corner
const TURNS = Array.from({ length: 126 }, (_, i) => i * 0.05 - Math.PI);
const LAPTOP = [1.6, 2, 2.4, 2.8, 3.2];
const outside = (points: Point[], yaws: number[], shapes: number[]) => shapes.flatMap((shape) => yaws.flatMap((yaw) => points
  .map((p) => ({ shape, yaw: +yaw.toFixed(2), ...seen(p, yaw, shape) })).filter((at) => Math.max(Math.abs(at.side), Math.abs(at.up)) > 1)));

describe('the picture of the house on a laptop', () => {
  it('opens with the whole house and the whole garden in it', () => {
    assert.deepEqual(outside([...walls, ...garden, ...tallest], [START_YAW], LAPTOP), []);
  });
  it('keeps the whole house in it, however it is turned', () => {
    assert.deepEqual(outside([...walls, ...tallest], TURNS, LAPTOP), []);
  });
  it('does not waste the room it has', () => {
    for (const shape of LAPTOP) {
      const ups = [...garden, ...tallest].map((p) => seen(p, START_YAW, shape).up);
      assert.ok(Math.max(...ups) - Math.min(...ups) > 1.8, `${shape}`);
    }
  });
});
