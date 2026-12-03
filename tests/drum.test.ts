import { expect, test } from 'vitest';
import { Drum, DRUM_WOBBLE } from '../src/sim/load/drum';
import type { LoadEvent } from '../src/sim/load/pallet';

const run = (d: Drum, secs: number) => {
  for (let i = 0; i < secs * 60; i++) d.step(1 / 60);
};
const of = (ev: LoadEvent[], t: LoadEvent['t']) => ev.filter((e) => e.t === t).length;

test('small touch wobbles then settles and goes inactive', () => {
  const d = new Drum({ x: 0, z: 0 }, 0.29);
  expect(d.active).toBe(false);
  const ev = d.hit(0.02, { x: 1, z: 0 });
  expect(of(ev, 'drumTouch')).toBe(1);
  expect(d.active).toBe(true);
  d.step(1 / 60);
  expect(d.lean).toBeGreaterThan(0);
  expect(d.lean).toBeLessThanOrEqual(DRUM_WOBBLE.k * 0.02 + 1e-12);
  expect(d.dir).toEqual({ x: 1, z: 0 });
  run(d, 3);
  expect(d.active).toBe(false);
  expect(d.lean).toBeCloseTo(0, 9);
  expect(d.toppled).toBe(false);
});

test('touch event once per contact, again after contact ends', () => {
  const d = new Drum({ x: 0, z: 0 }, 0.29);
  expect(of(d.hit(0.01, { x: 1, z: 0 }), 'drumTouch')).toBe(1);
  expect(of(d.hit(0.02, { x: 1, z: 0 }), 'drumTouch')).toBe(0);
  expect(d.hit(0, { x: 1, z: 0 })).toEqual([]);
  expect(of(d.hit(0.01, { x: 1, z: 0 }), 'drumTouch')).toBe(1);
});

test('deep push topples once', () => {
  const d = new Drum({ x: 0, z: 0 }, 0.29);
  const ev = d.hit(0.09, { x: 0, z: 1 });
  expect(of(ev, 'drumTopple')).toBe(1);
  expect(d.toppled).toBe(true);
  expect(d.active).toBe(false);
  expect(d.lean).toBeCloseTo(Math.PI / 2, 9);
  expect(d.dir).toEqual({ x: 0, z: 1 });
  expect(d.hit(0.12, { x: 0, z: 1 })).toEqual([]);
});
