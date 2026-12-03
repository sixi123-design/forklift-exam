import { expect, test } from 'vitest';
import { FORKLIFT } from '../src/config/forklift';
import { forkGeom, leverCurve, Mast, MAST_PARAMS } from '../src/sim/mast';

const m = FORKLIFT;
test('level forks on ground at start', () => {
  const s = new Mast(m);
  expect(s.geom.lowY).toBeCloseTo(0, 6);
  expect(s.onGround).toBe(true);
});
test('back tilt raises the tip', () => {
  expect(forkGeom(m, 0.3, 0.1).tipY).toBeGreaterThan(forkGeom(m, 0.3, 0).tipY);
});
test('tip height matches rotation about pivot', () => {
  const t = 0.1;
  const lift = 0.5;
  const px = m.mastPivot.x;
  const py = m.mastPivot.y;
  const x = m.a + m.forkLen - px;
  const y = lift - py;
  expect(forkGeom(m, lift, t).tipY).toBeCloseTo(py + x * Math.sin(t) + y * Math.cos(t), 9);
  expect(forkGeom(m, lift, t).tipX).toBeCloseTo(px + x * Math.cos(t) - y * Math.sin(t), 9);
});
test('lift speed follows rpm', () => {
  const a = new Mast(m);
  const b = new Mast(m);
  a.input.lift = b.input.lift = 1;
  for (let i = 0; i < 60; i++) {
    a.step(1 / 60, 0.3);
    b.step(1 / 60, 1);
  }
  expect(b.lift).toBeCloseTo(MAST_PARAMS.vLift, 2);
  expect(a.lift / b.lift).toBeCloseTo(0.3, 2);
});
test('lowering ignores rpm', () => {
  const a = new Mast(m);
  const b = new Mast(m);
  a.lift = b.lift = 1;
  a.input.lift = b.input.lift = -1;
  for (let i = 0; i < 30; i++) {
    a.step(1 / 60, 0.3);
    b.step(1 / 60, 1);
  }
  expect(a.lift).toBeCloseTo(b.lift, 9);
  expect(a.lift).toBeCloseTo(1 - MAST_PARAMS.vLower * 0.5, 6);
});
test('fork never goes below ground', () => {
  const s = new Mast(m);
  s.input.lift = -1;
  for (let i = 0; i < 120; i++) s.step(1 / 60, 1);
  expect(s.geom.lowY).toBeGreaterThanOrEqual(-1e-9);
});
test('forward tilt on ground lifts heel', () => {
  const s = new Mast(m);
  s.input.tilt = -1;
  for (let i = 0; i < 120; i++) s.step(1 / 60, 1);
  expect(s.tilt).toBeCloseTo(-m.tiltFwd, 6);
  expect(s.geom.tipY).toBeCloseTo(0, 6);
  expect(s.geom.heelY).toBeGreaterThan(0.01);
});
test('clamps at stroke ends', () => {
  const s = new Mast(m);
  s.input.lift = 1;
  s.input.tilt = 1;
  for (let i = 0; i < 60 * 30; i++) s.step(1 / 60, 1);
  expect(s.lift).toBe(m.liftMax);
  expect(s.tilt).toBe(m.tiltBack);
  expect(s.atEnd).toBe(true);
  s.input.lift = 0;
  s.input.tilt = 0;
  s.step(1 / 60, 1);
  expect(s.atEnd).toBe(false);
});
test('leverCurve is fine near center, full at ends', () => {
  expect(leverCurve(0.5)).toBeCloseTo(0.25);
  expect(leverCurve(-1)).toBe(-1);
});
