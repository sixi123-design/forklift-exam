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

// ---- 몸 내밀기: 왼쪽 포크와 파렛트 왼쪽 면이 같이 보임 (강사 검수 3차 보류 → 6차) ----
import { LEAN_EYE, leanAim } from '../src/app/cabCamera';
import { FORKLIFT } from '../src/config/forklift';
import { PALLET_DIM } from '../src/sim/load/props';

/** 기본 눈 (차체 좌표, forkliftView eyeLocal = (−eye.back, eye.up, 0)) */
const E0 = { x: -FORKLIFT.eye.back, y: FORKLIFT.eye.up, z: 0 };
/** 가리는 것 (forkliftView 치수): 왼쪽 마스트 바깥 레일 바깥면 (x 0.29, z −0.415), 왼쪽 앞기둥 안쪽면 (x ≈ 0.15, z −0.52) */
const RAIL = { x: 0.29, z: -0.415 };
const POST = { x: 0.15, z: -0.52 };
const forkOuter = FORKLIFT.forkZ + FORKLIFT.forkW / 2;
const half = PALLET_DIM.size / 2;
const tipX = FORKLIFT.a + FORKLIFT.forkLen;

function view(tipY: number, portrait: boolean) {
  const g = cabGaze('F', 0, 0, true, { eye: E0, tip: leanAim({ x: tipX, y: tipY, z: -forkOuter }, forkOuter, half) });
  const e = { x: E0.x + g.eye.x, y: E0.y + g.eye.y, z: E0.z + g.eye.z };
  const fovV = (portrait ? 88 : 62) * deg;
  const aspect = portrait ? 390 / 844 : 844 / 390;
  const fovH = 2 * Math.atan(Math.tan(fovV / 2) * aspect);
  return (p: { x: number; y: number; z: number }) => {
    const dx = p.x - e.x;
    const yaw = Math.atan2(-(p.z - e.z), dx);
    const pitch = Math.atan2(p.y - e.y, Math.hypot(dx, p.z - e.z));
    const inFov = Math.abs(yaw - g.yaw) < fovH / 2 - 2 * deg && Math.abs(pitch - g.pitch) < fovV / 2 - 2 * deg;
    const zAt = (x: number) => e.z + ((x - e.x) / dx) * (p.z - e.z);
    return { inFov, zRail: zAt(RAIL.x), zPost: zAt(POST.x) };
  };
}

test.each([
  ['drum, approaching', 0.93, tipX + 1.0],
  ['drum, inserted', 0.93, FORKLIFT.a],
  ['standard pallet, inserted', 0.2, FORKLIFT.a],
  ['standard pallet, approaching', 0.2, tipX + 0.8],
])('lean view sees the left fork tip and the pallet left face: %s', (_n, tipY, front) => {
  for (const portrait of [false, true]) {
    const see = view(tipY, portrait);
    // 왼쪽 포크 바깥 날 끝: 레일 바깥으로 지나감
    const f = see({ x: tipX, y: tipY, z: -forkOuter });
    expect(f.inFov).toBe(true);
    expect(f.zRail).toBeLessThan(RAIL.z);
    // 파렛트 왼쪽 면 (앞면에서 뒤쪽 2/3 지점): 앞기둥 안쪽으로 지나감
    const p = see({ x: front + PALLET_DIM.size * 0.66, y: tipY + 0.09, z: -half });
    expect(p.inFov).toBe(true);
    expect(p.zPost).toBeGreaterThan(POST.z);
  }
  // 눈은 가드 안 (기둥 안쪽면보다 안쪽)
  expect(LEAN_EYE.z).toBeGreaterThan(POST.z);
});
