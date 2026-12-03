import { expect, test } from 'vitest';
import { FORKLIFT } from '../src/config/forklift';
import { forkGeom, leverCurve, Mast, MAST_PARAMS } from '../src/sim/mast';

const m = FORKLIFT;
test('start: slight forward tilt, tips on ground, heel up', () => {
  const s = new Mast(m);
  expect(s.tilt).toBeCloseTo(MAST_PARAMS.startTilt, 9);
  expect(s.tilt).toBeLessThan(0);
  expect(s.geom.tipY).toBeCloseTo(0, 6);
  expect(s.geom.heelY).toBeGreaterThan(0.01);
  expect(s.onGround).toBe(true);
});
test('idle pump flow caps speed: half lever already full speed', () => {
  const half = new Mast(m);
  const full = new Mast(m);
  half.input.lift = 0.6;
  full.input.lift = 1;
  half.input.tilt = 0.6;
  full.input.tilt = 1;
  for (let i = 0; i < 30; i++) {
    half.step(1 / 60, 0.3);
    full.step(1 / 60, 0.3);
  }
  expect(half.lift).toBeCloseTo(full.lift, 9);
  expect(half.tilt).toBeCloseTo(full.tilt, 9);
});
test('small lever at idle is slower than full', () => {
  const a = new Mast(m);
  const b = new Mast(m);
  const c0 = a.cyl;
  a.input.lift = 0.3;
  b.input.lift = 1;
  for (let i = 0; i < 30; i++) {
    a.step(1 / 60, 0.3);
    b.step(1 / 60, 0.3);
  }
  // 실린더 기준 (출발 직후는 땅에 얹혀 있어 처음 몇 cm는 체인 여유)
  expect(a.cyl - c0).toBeLessThan((b.cyl - c0) * 0.8);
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
  const a0 = a.cyl;
  const b0 = b.cyl;
  for (let i = 0; i < 60; i++) {
    a.step(1 / 60, 0.3);
    b.step(1 / 60, 1);
  }
  expect(b.cyl - b0).toBeCloseTo(MAST_PARAMS.vLift, 2);
  expect((a.cyl - a0) / (b.cyl - b0)).toBeCloseTo(0.3, 2);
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
test('ground push-up is released when tilting back', () => {
  const s = new Mast(m);
  s.input.tilt = -1;
  for (let i = 0; i < 120; i++) s.step(1 / 60, 1);
  s.input.tilt = 1;
  for (let i = 0; i < 300; i++) s.step(1 / 60, 1);
  expect(s.tilt).toBeCloseTo(m.tiltBack, 6);
  expect(s.geom.lowY).toBeCloseTo(0, 4);
  expect(s.onGround).toBe(true);
});
test('level after start rests on ground (chains slack, not floating)', () => {
  const s = new Mast(m);
  s.input.tilt = 1;
  for (let i = 0; i < 60 && s.tilt < 0; i++) s.step(1 / 60, 0.3);
  expect(s.geom.lowY).toBeCloseTo(0, 4);
});
test('after slack is taken up, lifting raises forks', () => {
  const s = new Mast(m);
  s.input.lift = 1;
  for (let i = 0; i < 120; i++) s.step(1 / 60, 1);
  expect(s.onGround).toBe(false);
});
