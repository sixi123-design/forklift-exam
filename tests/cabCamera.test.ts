import { expect, test } from 'vitest';
import { cabGaze } from '../src/app/cabCamera';

const deg = Math.PI / 180;
test('reverse looks back over the shoulder', () => {
  const g = cabGaze('R', 0, -0.5, false);
  expect(Math.abs(g.yaw)).toBeGreaterThan(150 * deg);
  expect(g.pitch).toBeLessThan(0);
  expect(g.eye.z).toBeGreaterThan(0); // 몸을 오른쪽으로 틂
});
test('forward follows steer, bounded', () => {
  expect(Math.abs(cabGaze('F', 1.3, 1, false).yaw)).toBeLessThanOrEqual(15 * deg + 1e-9);
  expect(cabGaze('F', 0.5, 1, false).yaw).toBeGreaterThan(0); // 왼쪽으로 꺾으면 왼쪽을 봄
});
test('lean tilts the head inside the guard (가드 밖으로 머리 빼기는 정석 아님)', () => {
  const g = cabGaze('F', 0, 0, true);
  expect(g.eye.z).toBeLessThan(-0.3);
  expect(g.eye.z).toBeGreaterThan(-0.5);
  expect(g.pitch).toBeLessThan(-15 * deg);
});
test('reverse looks over the shoulder on the side the tail swings to', () => {
  // 후진 중 steer + → 앞이 오른쪽, 꼬리가 왼쪽으로 → 왼쪽 어깨 너머
  const l = cabGaze('R', 0.4, -0.5, false);
  expect(l.yaw).toBeGreaterThan(150 * deg);
  expect(l.eye.z).toBeLessThan(-0.05);
  const r = cabGaze('R', -0.4, -0.5, false);
  expect(r.yaw).toBeLessThan(-150 * deg);
  expect(r.eye.z).toBeGreaterThan(0.05);
});
test('lean aims at the fork tip', () => {
  // 눈(−0.85, 1.9, 0)에서 몸을 뺀 자리 → 포크 끝(1.54, 0.25, −0.33)
  const g = cabGaze('F', 0, 0, true, { eye: { x: -0.85, y: 1.9, z: 0 }, tip: { x: 1.54, y: 0.25, z: -0.33 } });
  const ex = -0.85 + g.eye.x, ey = 1.9 + g.eye.y, ez = g.eye.z;
  const want = Math.atan2(0.25 - ey, Math.hypot(1.54 - ex, -0.33 - ez));
  expect(g.pitch).toBeCloseTo(want, 5);
  expect(g.yaw).toBeLessThan(0); // 몸이 왼쪽에 있으니 오른쪽(가운데)으로 살짝
});
test('neutral at rest looks ahead', () => {
  const g = cabGaze('N', 0, 0, false);
  expect(g.yaw).toBe(0);
  expect(g.eye.z).toBe(0);
});
