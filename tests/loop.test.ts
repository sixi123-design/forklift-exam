import { expect, test } from 'vitest';
import { fixedSteps, MAX_STEPS, SIM_DT } from '../src/app/loop';

test('fixedSteps normal frame', () => expect(fixedSteps(0, 1 / 60).steps).toBe(1));
test('fixedSteps keeps remainder', () => {
  const r = fixedSteps(0, 1.5 / 60);
  expect(r.steps).toBe(1);
  expect(r.acc).toBeCloseTo(0.5 / 60);
});
test('fixedSteps caps catch-up (탭 복귀 등 큰 dt)', () => {
  const r = fixedSteps(0, 5);
  expect(r.steps).toBe(MAX_STEPS);
  expect(r.acc).toBeLessThan(SIM_DT);
});
