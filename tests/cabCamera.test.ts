import { describe, expect, it, test } from 'vitest';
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
test('lean puts the head out to the left of the front post, not the whole body (실기공식: 왼쪽으로 고개를 내밀어)', () => {
  const g = cabGaze('F', 0, 0, true);
  expect(g.eye.z).toBeLessThan(-0.6);
  expect(g.eye.z).toBeGreaterThan(-0.85);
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
  // 겨냥보다 5° 더 내려다봄 (조작부에 덜 가리게)
  expect(g.pitch).toBeCloseTo(want - 5 * deg, 5);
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
/** 가리는 것 (forkliftView 치수): 왼쪽 앞기둥 (가운데 z −0.555, 폭 0.07 → 바깥면 −0.59, 높이 1.5쯤에서 x 0.1~0.2) */
const POST = { x0: 0.1, x1: 0.2, zOut: -0.59 };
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
    // 기둥 바깥으로 지나감 (기둥 앞뒤 두께 전체에서)
    return { inFov, clear: Math.max(zAt(POST.x0), zAt((POST.x0 + POST.x1) / 2), zAt(POST.x1)) < POST.zOut };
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
    // 왼쪽 포크 바깥 날 끝: 앞기둥 바깥으로 지나감 (마스트 레일·실린더는 기둥보다 안쪽이라 자연히 안 가림)
    const f = see({ x: tipX, y: tipY, z: -forkOuter });
    expect(f.inFov).toBe(true);
    expect(f.clear).toBe(true);
    // 파렛트 왼쪽 면: 앞 모서리와 뒤쪽 2/3 지점
    for (const k of [0.05, 0.66]) {
      const p = see({ x: front + PALLET_DIM.size * k, y: tipY + 0.09, z: -half });
      expect(p.inFov).toBe(true);
      expect(p.clear).toBe(true);
    }
  }
  // 몸은 자리에: 눈은 차 옆면에서 고개 하나 (0.25m) 안쪽까지만 내밈 [가정]
  expect(LEAN_EYE.z).toBeGreaterThan(-FORKLIFT.D / 2 - 0.25);
});

describe('몸 내밀기 저절로 풀림 (LEAN_MAX_SPEED) [6차 재검토 빈 곳]', () => {
  it('서 있거나 꽂는 크리프(약 0.35m/s)·경계값까지는 그대로, 넘으면 풂 — 앞뒤 같음', async () => {
    const { leanHolds, LEAN_MAX_SPEED } = await import('../src/app/cabCamera');
    expect(LEAN_MAX_SPEED).toBeGreaterThan(0.35 * 1.5);
    expect(LEAN_MAX_SPEED).toBeLessThan(1.5);
    for (const s of [0, 0.35, -0.35, LEAN_MAX_SPEED, -LEAN_MAX_SPEED]) expect(leanHolds(s)).toBe(true);
    for (const s of [LEAN_MAX_SPEED + 0.01, -(LEAN_MAX_SPEED + 0.01), 3]) expect(leanHolds(s)).toBe(false);
  });
});

// ---- 후진 몸 내밀기: 왼쪽 뒷바퀴와 그 옆 선 [강사 최종 2026-12-04 §5-1] ----
import { REAR_LEAN_AIM, REAR_LEAN_EYE } from '../src/app/cabCamera';

describe('rear lean (R, or the 뒷바퀴 일자 step)', () => {
  const e0 = { x: -FORKLIFT.eye.back, y: FORKLIFT.eye.up, z: 0 };
  const aim = { eye: e0, tip: { x: 1.5, y: 0.2, z: -0.3 } };
  /** 시선 방향과 점 사이 각 (rad) */
  function off(g: ReturnType<typeof cabGaze>, p: { x: number; y: number; z: number }) {
    const e = { x: e0.x + g.eye.x, y: e0.y + g.eye.y, z: e0.z + g.eye.z };
    const d = { x: Math.cos(g.pitch) * Math.cos(g.yaw), y: Math.sin(g.pitch), z: -Math.cos(g.pitch) * Math.sin(g.yaw) };
    const v = { x: p.x - e.x, y: p.y - e.y, z: p.z - e.z };
    const n = Math.hypot(v.x, v.y, v.z);
    return Math.acos((d.x * v.x + d.y * v.y + d.z * v.z) / n);
  }
  test('in R the head goes out past the left rear post and looks back down at the left rear wheel', () => {
    const g = cabGaze('R', 0, 0, true, aim);
    // 뒷기둥 바깥면 약 −0.57에서 15~20cm 바깥
    expect(g.eye.z).toBeLessThanOrEqual(-0.57 - 0.15);
    expect(g.eye.z).toBeGreaterThanOrEqual(-0.57 - 0.2);
    expect(Math.abs(g.yaw)).toBeGreaterThan(120 * deg);
    expect(g.pitch).toBeLessThan(-35 * deg);
    // 뒷바퀴 접지점과 바퀴 바깥 40cm 땅(선)이 세로 화각 62°의 반 안
    const wheel = { x: -FORKLIFT.wheelbase, y: 0, z: -FORKLIFT.treadR / 2 };
    expect(off(g, wheel)).toBeLessThan(28 * deg);
    expect(off(g, { x: -FORKLIFT.wheelbase, y: 0, z: wheel.z - 0.4 })).toBeLessThan(28 * deg);
    expect(g.eye).toEqual(REAR_LEAN_EYE);
    expect(REAR_LEAN_AIM.x).toBeLessThan(-FORKLIFT.wheelbase);
  });
  test('F and N still look at the fork; the rear flag turns N into the rear-wheel view', () => {
    for (const gear of ['F', 'N'] as const) {
      expect(cabGaze(gear, 0, 0, true, aim).eye).toEqual(LEAN_EYE);
      expect(cabGaze(gear, 0, 0, true, aim, true).eye).toEqual(REAR_LEAN_EYE);
    }
    // 몸 내밀기 안 하면 rear 깃발은 상관없음
    expect(cabGaze('N', 0, 0, false, aim, true).eye).toEqual({ x: 0, y: 0, z: 0 });
  });
});
