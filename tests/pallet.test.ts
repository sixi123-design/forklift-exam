import { expect, test } from 'vitest';
import { FORKLIFT } from '../src/config/forklift';
import { forkGeom } from '../src/sim/mast';
import { DRUM_H, DRUM_R, holeSlack, PALLET_DIM, PALLET_H } from '../src/sim/load/props';
import { Pallet, SLIDE, toFork, type LoadEvent, type PalletPose, type SupportHit } from '../src/sim/load/pallet';

const m = FORKLIFT;
const deg = Math.PI / 180;
const S = PALLET_DIM.size;
const TIP = m.a + m.forkLen;
/** 구멍 높이 가운데에 포크 아랫면 (리프트 = 아랫면, 틸트 0) */
const holeMid = (y: number) => y + PALLET_DIM.bottom + (PALLET_DIM.gap - m.forkT) / 2;
const DRUM = { x: 10, z: 0 };
const STD = { x: 20, z: 0 };

/** 드럼(가운데 DRUM)과 표준 파렛트(가운데 STD, 같은 방향) 위인지: 파렛트 발자국이 겹치면 그 받침 */
function supportAt(x: number, z: number): SupportHit {
  if (Math.hypot(x - DRUM.x, z - DRUM.z) < DRUM_R + S / 2) return { top: DRUM_H, kind: 'drum', c: DRUM, heading: 0 };
  if (Math.abs(x - STD.x) < S && Math.abs(z - STD.z) < S) return { top: PALLET_H, kind: 'std', c: STD, heading: 0 };
  return { top: 0, kind: 'ground' };
}

/** 정면 정렬한 차 (heading 0, +x로 들어감). 차 이동은 moved로 직접 */
class Rig {
  axle: { x: number; z: number };
  heading = 0;
  lift: number;
  tilt = 0;
  events: LoadEvent[] = [];
  constructor(
    readonly p: Pallet,
    tipGap = 0.05,
    lift = holeMid(p.pose.y),
  ) {
    // 포크 끝이 파렛트 앞면 tipGap 앞
    this.axle = { x: p.pose.x - S / 2 - tipGap - TIP, z: p.pose.z };
    this.lift = lift;
    this.step(0);
  }
  ctx() {
    return { m, axle: this.axle, heading: this.heading, g: forkGeom(m, this.lift, this.tilt), tilt: this.tilt };
  }
  step(dx: number, dz = 0) {
    this.axle = { x: this.axle.x + dx, z: this.axle.z + dz };
    const ev = this.p.step(this.ctx(), { dx, dz, dh: 0 }, supportAt);
    this.events.push(...ev);
    return ev;
  }
  drive(dist: number, dz = 0, n = Math.max(1, Math.round(Math.abs(dist) / 0.01))) {
    for (let i = 0; i < n; i++) this.step(dist / n, dz / n);
  }
  raise(dy: number, n = Math.max(1, Math.round(Math.abs(dy) / 0.005))) {
    for (let i = 0; i < n; i++) {
      this.lift += dy / n;
      this.step(0);
    }
  }
  tiltTo(t: number, n = 60) {
    const t0 = this.tilt;
    for (let i = 1; i <= n; i++) {
      this.tilt = t0 + ((t - t0) * i) / n;
      this.step(0);
    }
  }
  depth() {
    return toFork(this.p.pose, this.ctx()).depth;
  }
  of<T extends LoadEvent['t']>(t: T) {
    return this.events.filter((e) => e.t === t) as Extract<LoadEvent, { t: T }>[];
  }
}
const onDrum = (): PalletPose => ({ x: DRUM.x, z: DRUM.z, heading: 0, y: DRUM_H });

test('holeSlack from dims', () => {
  const s = holeSlack(FORKLIFT);
  expect(s.max).toBeCloseTo(0.45 - (FORKLIFT.forkZ + FORKLIFT.forkW / 2), 6);
  expect(s.min).toBeCloseTo(-s.max, 6);
});

test('aligned forks slide into holes without moving pallet', () => {
  const p = new Pallet('moving', onDrum(), 'drum');
  expect(p.id).toBe('moving');
  const r = new Rig(p);
  r.drive(0.85);
  expect(p.pose).toEqual(onDrum());
  expect(r.depth()).toBeCloseTo(0.8, 6);
  expect(p.state).toBe('rest');
  expect(r.events).toEqual([]);
});

test('blocked fork pushes pallet, never passes through', () => {
  const p = new Pallet('moving', onDrum(), 'drum');
  // 포크가 윗판 높이 (구멍 천장보다 위)
  const r = new Rig(p, 0.05, DRUM_H + PALLET_DIM.bottom + PALLET_DIM.gap - 0.01);
  r.drive(0.35);
  expect(p.pose.x - DRUM.x).toBeCloseTo(0.3, 6);
  expect(p.pose.y).toBe(DRUM_H);
  expect(r.depth()).toBeLessThanOrEqual(0.001);
  const pushed = r.of('pushed');
  expect(pushed.length).toBeGreaterThan(0);
  expect(pushed.every((e) => e.who === 'moving')).toBe(true);
  expect(pushed.reduce((s, e) => s + e.dist, 0)).toBeCloseTo(0.3, 6);
});

test('fork off to the side hits runner and pushes', () => {
  const p = new Pallet('moving', onDrum(), 'drum');
  const r = new Rig(p);
  r.axle.z += holeSlack(m).max + 0.02;
  r.drive(0.25);
  expect(p.pose.x - DRUM.x).toBeCloseTo(0.2, 6);
  expect(r.of('pushed').length).toBeGreaterThan(0);
});

test('backrest contact pushes a little', () => {
  const p = new Pallet('moving', onDrum(), 'drum');
  const r = new Rig(p);
  r.drive(0.05 + m.forkLen);
  expect(p.gap).toBeCloseTo(0, 6);
  expect(p.pose.x).toBeCloseTo(DRUM.x, 9);
  r.drive(0.04);
  expect(p.pose.x - DRUM.x).toBeCloseTo(0.04, 6);
  expect(p.gap).toBeCloseTo(0, 6);
});

test('lift records shortfall once', () => {
  const p = new Pallet('moving', onDrum(), 'drum');
  const r = new Rig(p);
  r.drive(0.05 + m.forkLen - 0.25);
  expect(p.gap).toBeCloseTo(0.25, 6);
  r.raise(0.1);
  expect(p.state).toBe('forks');
  expect(p.support).toBeNull();
  const ups = r.of('pickup');
  expect(ups.length).toBe(1);
  expect(ups[0].shortfall).toBeCloseTo(0.25, 6);
  const n = r.events.length;
  r.raise(0.3);
  expect(r.events.length).toBe(n);
  expect(p.pose.y).toBeCloseTo(r.lift + m.forkT - (PALLET_DIM.bottom + PALLET_DIM.gap), 6);
  // 실은 채 움직이면 같이 감
  r.drive(-0.5);
  expect(p.pose.x - DRUM.x).toBeCloseTo(-0.5, 6);
  expect(p.state).toBe('forks');
});

test('fast lift while creeping forward: inserted forks never push, pallet moves with the car', () => {
  const p = new Pallet('moving', onDrum(), 'drum');
  const r = new Rig(p);
  r.drive(0.05 + m.forkLen - 0.25);
  // 포크 윗면이 윗판 밑면에 막 닿음 (아직 rest)
  r.lift = DRUM_H + PALLET_DIM.bottom + PALLET_DIM.gap - m.forkT;
  r.step(0);
  expect(p.state).toBe('rest');
  // 스텝마다 8mm 올리며 1cm씩 전진 (0.48m/s 리프트)
  for (let i = 0; i < 20; i++) {
    r.lift += 0.008;
    r.step(0.01);
  }
  expect(p.pose.x - DRUM.x).toBeCloseTo(0.2, 6);
  expect(r.of('pushed').length).toBe(0);
  expect(p.state).toBe('forks');
  expect(r.of('pickup').length).toBe(1);
  expect(r.of('pickup')[0].shortfall).toBeCloseTo(0.25, 6);
  expect(p.gap).toBeCloseTo(0.25, 6);
});

test('tilt alone can lift when tip touches deck', () => {
  const p = new Pallet('moving', onDrum(), 'drum');
  // 윗판 바로 밑: 포크 윗면이 구멍 천장보다 3mm 아래
  const ceil = DRUM_H + PALLET_DIM.bottom + PALLET_DIM.gap;
  const r = new Rig(p, 0.05, ceil - 0.003 - m.forkT);
  r.drive(0.05 + m.forkLen - 0.1);
  expect(p.state).toBe('rest');
  r.tiltTo(6 * deg);
  expect(p.state).toBe('forks');
  expect(r.of('pickup').length).toBe(1);
  expect(r.of('pickup')[0].shortfall).toBeCloseTo(0.1, 6);
});

/** 드럼 위 파렛트를 들어 표준 파렛트 위로 옮겨 dz만큼 어긋나게 내림 (수평, 포크는 윗판에서 떨어질 만큼 더 내림) */
function carryToStd(dz = 0, tilt = 0) {
  const p = new Pallet('moving', onDrum(), 'drum');
  const r = new Rig(p);
  r.drive(0.05 + m.forkLen - 0.02);
  r.raise(0.1);
  expect(p.state).toBe('forks');
  r.tiltTo(tilt, 10);
  r.drive(STD.x - DRUM.x, dz);
  // 표준 파렛트 위로 내림: 받침에 닿을 때까지
  while (p.state === 'forks') r.raise(-0.005, 1);
  return { p, r };
}

test('lower onto std pallet then level withdraw leaves pallet, offset recorded after forks out', () => {
  const { p, r } = carryToStd(0.04);
  expect(p.state).toBe('rest');
  expect(p.support).toBe('std');
  expect(p.pose.y).toBeCloseTo(PALLET_H, 6);
  expect(r.of('place').length).toBe(0);
  r.raise(-0.03);
  const at = { ...p.pose };
  r.drive(-0.5);
  // 아직 안 빠짐 → place 없음
  expect(r.depth()).toBeGreaterThan(0);
  expect(r.of('place').length).toBe(0);
  r.drive(-0.6);
  expect(p.pose).toEqual(at);
  const pl = r.of('place');
  expect(pl.length).toBe(1);
  expect(pl[0].on).toBe('std');
  expect(pl[0].dx).toBeCloseTo(0, 6);
  expect(pl[0].dz).toBeCloseTo(0.04, 6);
  expect(pl[0].dYaw).toBeCloseTo(0, 6);
  r.drive(-0.5);
  expect(r.of('place').length).toBe(1);
});

test('back-tilted withdraw drags pallet', () => {
  const { p, r } = carryToStd(0, 0);
  r.raise(-0.03);
  const x0 = p.pose.x;
  // 내려놓은 뒤 후경 6°: 포크 끝 윗면이 윗판 밑면에 막 닿을 높이로
  r.tilt = 6 * deg;
  const tf = toFork(p.pose, r.ctx());
  const uEnd = Math.min(TIP, tf.gap + m.a + S);
  const g = forkGeom(m, 0, r.tilt);
  const topAtEnd = g.heelY + ((g.tipY - g.heelY) * (uEnd - m.a)) / m.forkLen + m.forkT;
  // 포크 높이는 리프트에 cos(tilt)로 비례
  r.lift = (p.pose.y + PALLET_DIM.bottom + PALLET_DIM.gap + 0.002 - topAtEnd) / Math.cos(r.tilt);
  r.step(0);
  expect(p.state).toBe('rest');
  r.drive(-0.3);
  expect(p.pose.x - x0).toBeCloseTo(-0.3, 6);
  expect(p.state).toBe('rest');
  expect(r.of('place').length).toBe(0);
});

test('placed off drum center falls', () => {
  const p = new Pallet('std', { x: DRUM.x - 3, z: 0, heading: 0, y: 0 }, 'ground');
  const r = new Rig(p);
  r.drive(0.05 + m.forkLen - 0.02);
  r.raise(DRUM_H + 0.1);
  expect(p.state).toBe('forks');
  r.drive(3, 0.35);
  while (p.state === 'forks') r.raise(-0.005, 1);
  expect(p.state).toBe('fallen');
  expect(r.of('fall').length).toBe(1);
  // [아스트라 2026-12-03] 떨어진 파렛트는 땅에 (화면과 같은 높이)
  expect(p.pose.y).toBe(0);
  const n = r.events.length;
  r.drive(-1);
  expect(r.events.length).toBe(n);
});

/** 실은 파렛트: 포크 끝까지 꽂고 들어올린 상태 (gap 0) */
function carried(shortfall = 0) {
  const p = new Pallet('moving', onDrum(), 'drum');
  const r = new Rig(p);
  r.drive(0.05 + m.forkLen - shortfall);
  r.raise(0.1);
  expect(p.state).toBe('forks');
  return { p, r };
}
/** 매 스텝 slide 후 step (LoadSim 순서). 사건을 모아 돌려줌 */
function brakeFor(p: Pallet, r: Rig, secs: number, accel: number, tilt: number) {
  const ev: LoadEvent[] = [];
  r.tilt = tilt;
  for (let i = 0; i < secs * 60; i++) {
    ev.push(...p.slide(1 / 60, accel, tilt));
    ev.push(...r.step(0));
  }
  return ev;
}

test('forward tilt hard brake slides', () => {
  const { p, r } = carried();
  const g0 = p.gap;
  brakeFor(p, r, 0.5, -3.5, -6 * deg);
  // sv = (3.5 − lim)·t, lim = g(mu cos6° + sin(−6°)) ≈ 2.39 → 거리 ≈ 0.5·1.1·0.25 ≈ 0.14
  expect(p.gap - g0).toBeGreaterThan(0.1);
  expect(p.gap - g0).toBeLessThan(0.2);
});

test('slide then step keeps the slid gap (pose follows)', () => {
  const { p, r } = carried();
  p.slide(0.2, -3.5, -6 * deg);
  const g = p.gap;
  expect(g).toBeGreaterThan(0);
  r.step(0);
  expect(p.gap).toBeCloseTo(g, 9);
  expect(toFork(p.pose, r.ctx()).gap).toBeCloseTo(g, 9);
});

test('back tilt never slides', () => {
  const { p, r } = carried();
  const g0 = p.gap;
  brakeFor(p, r, 1, -3.5, 5 * deg);
  expect(p.gap).toBeCloseTo(g0, 9);
});

test('normal driving never slides', () => {
  const { p, r } = carried();
  const g0 = p.gap;
  brakeFor(p, r, 3, -1.0, 0);
  brakeFor(p, r, 3, 1.0, 0);
  expect(p.gap).toBeCloseTo(g0, 9);
  expect(SLIDE.mu).toBe(0.35);
});

test('slides off the tips -> fall once', () => {
  const { p, r } = carried();
  const ev = brakeFor(p, r, 5, -3.5, -6 * deg);
  expect(ev.filter((e) => e.t === 'fall').length).toBe(1);
  expect(p.state).toBe('fallen');
  expect(p.pose.y).toBe(0);
  // 떨어진 뒤엔 더 나지 않음
  expect(p.slide(1 / 60, -3.5, -6 * deg)).toEqual([]);
});

test('fork passing under a pallet on the drum does not push it', () => {
  const p = new Pallet('moving', onDrum(), 'drum');
  // 포크가 드럼 몸통 높이 (파렛트 바닥보다 아래), 날은 받침목 쪽으로 어긋남
  const r = new Rig(p, 0.05, 0.3);
  r.axle.z += m.forkZ;
  r.drive(0.4);
  expect(r.depth()).toBeGreaterThan(0.3);
  expect(p.pose).toEqual(onDrum());
  expect(r.of('pushed').length).toBe(0);
});

test('blocked shove below PUSH_EPS leaves no pushed event (P3 carry-over)', () => {
  // [5차 2026-12-04] 막힘 밀기에도 부동소수 잡음 문턱
  const p = new Pallet('moving', onDrum(), 'drum');
  const r = new Rig(p, 0.05, DRUM_H + PALLET_DIM.bottom + PALLET_DIM.gap - 0.01);
  r.drive(0.05);
  const n = r.of('pushed').length;
  r.step(5e-7);
  expect(r.of('pushed').length).toBe(n);
});
