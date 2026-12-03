import { expect, test } from 'vitest';
import { leverShape, pickAxis } from '../src/ui/lever';

test('drag down = pull = +', () => {
  expect(leverShape(100, 100)).toBe(1);
  expect(leverShape(-100, 100)).toBe(-1);
});
test('deadzone', () => {
  expect(leverShape(0.1 * 100, 100)).toBe(0);
});
test('clamped', () => {
  expect(leverShape(500, 100)).toBe(1);
});
test('pickAxis takes the stronger, not the sum', () => {
  expect(pickAxis(0.6, 1, 0)).toBe(1);
  expect(pickAxis(0.6, 0.6)).toBe(0.6);
  expect(pickAxis(-0.9, 0.5)).toBe(-0.9);
  expect(pickAxis()).toBe(0);
});
