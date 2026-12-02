import { expect, test } from 'vitest';
import { FORKLIFT } from '../src/config/forklift';

test('D is outer tire span', () => expect(FORKLIFT.D).toBeCloseTo(FORKLIFT.treadF + FORKLIFT.tireF.w, 3));
test('2.5t class ranges', () => {
  expect(FORKLIFT.D).toBeGreaterThan(1.05);
  expect(FORKLIFT.D).toBeLessThan(1.25);
  expect(FORKLIFT.wheelbase).toBeGreaterThan(1.5);
  expect(FORKLIFT.wheelbase).toBeLessThan(1.8);
  expect(FORKLIFT.forkLen).toBeCloseTo(1.07, 2);
});
test('length to fork face = a + wheelbase + rear overhang', () =>
  expect(FORKLIFT.a + FORKLIFT.wheelbase + FORKLIFT.rearOverhang).toBeCloseTo(FORKLIFT.bodyLen, 3));
