import { expect, test } from 'vitest';
import { FORKLIFT } from '../src/config/forklift';
import type { P } from '../src/sim/course/courseGeo';
import { LOADED_BRAKE, Vehicle } from '../src/sim/vehicle';

const start = { frontAxle: { x: 0, z: 0 }, heading: 0 };
const run = (v: Vehicle, s: number) => {
  for (let i = 0; i < s * 60; i++) v.step(1 / 60);
};
/** 원 맞추기 (Kasa): 점들이 지나는 원의 반지름 */
function radiusOf(pts: P[]) {
  let sx = 0, sz = 0, sxx = 0, szz = 0, sxz = 0, sx3 = 0, sz3 = 0, sxzz = 0, sxxz = 0;
  const n = pts.length;
  for (const { x, z } of pts) {
    sx += x; sz += z; sxx += x * x; szz += z * z; sxz += x * z;
    sx3 += x * x * x; sz3 += z * z * z; sxzz += x * z * z; sxxz += x * x * z;
  }
  const A = n * sxx - sx * sx, B = n * sxz - sx * sz, C = n * szz - sz * sz;
  const Dd = 0.5 * (n * (sx3 + sxzz) - sx * (sxx + szz));
  const E = 0.5 * (n * (sz3 + sxxz) - sz * (sxx + szz));
  const cx = (Dd * C - B * E) / (A * C - B * B), cz = (A * E - B * Dd) / (A * C - B * B);
  return pts.reduce((s, p) => s + Math.hypot(p.x - cx, p.z - cz), 0) / n;
}

test('idle in F does not creep: needs the accel pedal (앱 주인 2026-12-02)', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.parking = false;
  v.setGear('F');
  run(v, 4);
  expect(Math.abs(v.speed)).toBeLessThan(0.01);
});
test('a little pedal moves slowly', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.parking = false;
  v.setGear('F');
  v.input.accel = 0.2;
  run(v, 4);
  expect(v.speed).toBeGreaterThan(0.05);
  expect(v.speed).toBeLessThan(0.5);
});
test('no self-centering: steer stays when hands off (유압 조향, 강사 검토)', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.parking = false;
  v.setGear('F');
  v.steer = 0.4;
  v.input.accel = 0.5;
  run(v, 3);
  expect(v.steer).toBeCloseTo(0.4, 6);
});
test('half pedal gives exam-course speed (0.7~1.5m/s)', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.parking = false;
  v.setGear('F');
  v.input.accel = 0.5;
  run(v, 6);
  expect(v.speed).toBeGreaterThan(0.7);
  expect(v.speed).toBeLessThan(1.6);
});
test('brake+accel revs without moving', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.parking = false;
  v.setGear('F');
  v.input = { wheelDelta: 0, steerRate: 0, accel: 1, brake: 1 };
  run(v, 2);
  expect(v.rpm).toBeGreaterThan(0.9);
  expect(Math.abs(v.speed)).toBeLessThan(0.01);
});
test('full accel is fast, N does not move', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.parking = false;
  v.setGear('F');
  v.input.accel = 1;
  run(v, 4);
  expect(v.speed).toBeGreaterThan(2);
  const n = new Vehicle(FORKLIFT, start);
  n.parking = false;
  n.input.accel = 1;
  run(n, 2);
  expect(n.speed).toBe(0);
});
test('gear change refused while moving', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.parking = false;
  v.setGear('F');
  v.input.accel = 1;
  run(v, 1);
  expect(v.setGear('R')).toBe(false);
  expect(v.gear).toBe('F');
});
test('R goes backward', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.parking = false;
  v.setGear('R');
  v.input.accel = 0.3;
  run(v, 2);
  expect(v.frontAxle.x).toBeLessThan(0);
});
test('rear swings out on left turn', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.parking = false;
  v.setGear('F');
  v.steer = FORKLIFT.maxSteer * 0.6;
  const r0 = v.rearAxle;
  v.input.accel = 0.3;
  run(v, 0.5);
  expect(v.heading).toBeLessThan(0); // 왼쪽 = −z 쪽으로 돎
  const d = { x: v.rearAxle.x - r0.x, z: v.rearAxle.z - r0.z };
  expect(d.x * v.left.x + d.z * v.left.z).toBeLessThan(0);
});
test('steer clamps at lock', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.input.wheelDelta = 100;
  v.step(1 / 60);
  expect(v.steer).toBeCloseTo(FORKLIFT.maxSteer);
  expect(v.lockPush).toBeGreaterThan(0);
});
test('lock to lock takes lockTurns of the wheel', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.steer = -FORKLIFT.maxSteer;
  v.input.wheelDelta = FORKLIFT.lockTurns * 2 * Math.PI;
  v.step(1 / 60);
  expect(v.steer).toBeCloseTo(FORKLIFT.maxSteer, 3);
});
test('parking brake holds idle creep', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.setGear('F');
  run(v, 3);
  expect(Math.abs(v.speed)).toBeLessThan(0.01);
});
test('parking brake caps speed', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.setGear('F');
  v.input.accel = 1;
  run(v, 3);
  expect(v.speed).toBeLessThanOrEqual(0.2 + 1e-6);
});
test('min turn radius ~ 2.2m class', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.parking = false;
  v.setGear('F');
  v.steer = FORKLIFT.maxSteer;
  v.input.accel = 0.3;
  const pts: P[] = [];
  for (let i = 0; i < 60 * 40; i++) {
    v.step(1 / 60);
    pts.push(v.rearAxle);
  }
  const R = radiusOf(pts);
  expect(R).toBeGreaterThan(1.4);
  expect(R).toBeLessThan(2.6);
});
test('wheel rects: front fixed, rear turned by steer', () => {
  const v = new Vehicle(FORKLIFT, start);
  v.steer = 0.5;
  const r = v.wheelRects();
  expect(r).toHaveLength(4);
  const ang = (q: P[]) => Math.atan2(q[0].z - q[3].z, q[0].x - q[3].x);
  expect(ang(r[0])).toBeCloseTo(0, 6);
  expect(Math.abs(ang(r[2]))).toBeCloseTo(0.5, 6);
});

test('brakeScale stretches braking; loaded scale is 1 [강사 검토 2026-12-03]', () => {
  const stopDist = (scale: number) => {
    const v = new Vehicle(FORKLIFT, start);
    v.parking = false;
    v.setGear('F');
    v.speed = 3;
    v.brakeScale = scale;
    v.input = { wheelDelta: 0, steerRate: 0, accel: 0, brake: 1 };
    const x0 = v.frontAxle.x;
    run(v, 3);
    expect(v.speed).toBe(0);
    return v.frontAxle.x - x0;
  };
  expect(LOADED_BRAKE).toBe(1);
  // 연결은 살아 있음: 배율을 낮추면 제동거리가 늘어남
  expect(stopDist(0.9)).toBeGreaterThan(stopDist(1));
});
