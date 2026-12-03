import * as THREE from 'three';
import { expect, test } from 'vitest';
import { FORKLIFT } from '../src/config/forklift';
import { CourseView } from '../src/render/courseView';
import { ForkliftView } from '../src/render/forkliftView';
import { buildCourse } from '../src/sim/course/courseGeo';
import { DRUM_H, DRUM_R, PALLET_DIM, PALLET_H } from '../src/sim/load/props';
import { toFork, type LoadEvent } from '../src/sim/load/pallet';
import { BACKREST_T, GATE, LoadSim } from '../src/sim/load/loadSim';
import { Mast } from '../src/sim/mast';
import { LOADED_BRAKE, Vehicle } from '../src/sim/vehicle';

const m = FORKLIFT;
const DT = 1 / 60;
const S = PALLET_DIM.size;
const TIP = m.a + m.forkLen;
/** 구멍 높이 가운데에 포크 아랫면 (틸트 0이면 리프트 = 아랫면) */
const holeMid = (y: number) => y + PALLET_DIM.bottom + (PALLET_DIM.gap - m.forkT) / 2;

/** 차·마스트를 직접 옮기며 LoadSim을 돌림 (속도 0 → 미끄러짐 없음) */
class Rig {
  c = buildCourse(m);
  sim = new LoadSim(this.c, m);
  v = new Vehicle(m, this.c.startPose);
  mast = new Mast(m);
  constructor() {
    this.mast.tilt = 0;
    this.mast.lift = 0;
  }
  ctx() {
    return { m, axle: this.v.frontAxle, heading: this.v.heading, g: this.mast.geom, tilt: this.mast.tilt };
  }
  /** 포크 끝이 (x, z) 물체 앞면 tipGap 앞, heading 방향으로 정렬 */
  alignTo(p: { x: number; z: number }, heading: number, tipGap = 0.05, side = 0) {
    const f = { x: Math.cos(heading), z: Math.sin(heading) };
    const l = { x: Math.sin(heading), z: -Math.cos(heading) };
    const back = S / 2 + tipGap + TIP;
    this.v.frontAxle = { x: p.x - f.x * back + l.x * side, z: p.z - f.z * back + l.z * side };
    this.v.heading = heading;
  }
  setLift(h: number) {
    this.mast.lift = h;
  }
  step(dx = 0, dz = 0) {
    const prev = { x: this.v.frontAxle.x, z: this.v.frontAxle.z, heading: this.v.heading, speed: this.v.speed };
    this.v.frontAxle = { x: prev.x + dx, z: prev.z + dz };
    this.sim.step(DT, this.v, this.mast, prev);
  }
  /** 차 앞 방향으로 dist (1cm씩) */
  drive(dist: number) {
    const n = Math.max(1, Math.round(Math.abs(dist) / 0.01));
    const f = this.v.fwd;
    for (let i = 0; i < n; i++) this.step((f.x * dist) / n, (f.z * dist) / n);
  }
  raise(dy: number) {
    const n = Math.max(1, Math.round(Math.abs(dy) / 0.005));
    for (let i = 0; i < n; i++) {
      this.mast.lift = this.mast.lift + dy / n;
      this.step();
    }
  }
  of<T extends LoadEvent['t']>(t: T) {
    return this.sim.events.filter((e) => e.t === t) as Extract<LoadEvent, { t: T }>[];
  }
}

test('initial layout: moving pallet on drum, std on ground', () => {
  const r = new Rig();
  expect(GATE).toBe(2);
  expect(r.sim.moving.pose).toEqual({ x: r.c.drum.c.x, z: r.c.drum.c.z, heading: 0, y: DRUM_H });
  expect(r.sim.moving.support).toBe('drum');
  expect(r.sim.std.pose).toEqual({ x: r.c.stdPallet.c.x, z: r.c.stdPallet.c.z, heading: r.c.stdPallet.heading, y: 0 });
  expect(r.sim.std.support).toBe('ground');
});

test('gate skips far objects', () => {
  const r = new Rig();
  const mast = new Mast(m); // 출발 그대로 (포크 땅에)
  const v = new Vehicle(m, r.c.startPose);
  const prev = { x: v.frontAxle.x, z: v.frontAxle.z, heading: v.heading, speed: 0 };
  r.sim.step(DT, v, mast, prev);
  expect(r.sim.checked).toBe(0);
  // 대조: 드럼 앞이면 계산함 (파렛트 + 드럼)
  r.alignTo(r.c.drum.c, 0);
  r.setLift(holeMid(DRUM_H));
  r.step();
  expect(r.sim.checked).toBe(2);
});

test('full pickup sequence from drum', () => {
  const r = new Rig();
  r.alignTo(r.c.drum.c, 0);
  r.setLift(holeMid(DRUM_H));
  r.drive(0.05 + m.forkLen - 0.02);
  expect(r.sim.moving.state).toBe('rest');
  r.raise(0.1);
  expect(r.sim.moving.state).toBe('forks');
  r.drive(-1.5);
  const ups = r.of('pickup');
  expect(ups.length).toBe(1);
  expect(ups[0].shortfall).toBeCloseTo(0.02, 6);
  expect(r.sim.moving.state).toBe('forks');
  expect(r.sim.moving.pose.x - r.c.drum.c.x).toBeCloseTo(-1.5, 6);
  expect(r.of('drumTouch').length).toBe(0);
  expect(r.sim.drum.active).toBe(false);
  expect(r.sim.drum.lean).toBe(0);
  // 렌더용 자세 = sim 자세
  const pose = r.sim.carriedPose(r.v.frontAxle, r.v.heading, r.mast.lift, r.mast.tilt)!;
  expect(pose.x).toBeCloseTo(r.sim.moving.pose.x, 9);
  expect(pose.z).toBeCloseTo(r.sim.moving.pose.z, 9);
  expect(pose.heading).toBeCloseTo(r.sim.moving.pose.heading, 9);
  expect(pose.y).toBeCloseTo(r.sim.moving.pose.y, 9);
});

test('pushed off drum falls', () => {
  const r = new Rig();
  r.alignTo(r.c.drum.c, 0);
  // 윗판 높이 (구멍 천장보다 위): 포크 날이 드럼통 위라 드럼은 안 닿음
  r.setLift(DRUM_H + PALLET_DIM.bottom + PALLET_DIM.gap - 0.01);
  r.drive(0.05 + 0.6);
  expect(r.of('pushed').length).toBeGreaterThan(0);
  expect(r.of('fall').length).toBe(1);
  expect(r.sim.moving.state).toBe('fallen');
  expect(r.of('drumTouch').length).toBe(0);
  // 떨어진 뒤 더 밀어도 fall은 한 번
  r.drive(0.2);
  expect(r.of('fall').length).toBe(1);
});

test('fork hits drum body -> drumTouch', () => {
  const r = new Rig();
  // 두 날이 드럼통을 끼고 지나가지 않게 한쪽 날을 드럼 가운데 쪽으로
  r.alignTo(r.c.drum.c, 0, 0.05, m.forkZ);
  r.setLift(0.3);
  r.drive(0.05 + S / 2 - DRUM_R + 0.03);
  expect(r.of('drumTouch').length).toBe(1);
  expect(r.of('drumTopple').length).toBe(0);
  expect(r.sim.drum.active).toBe(true);
  expect(r.sim.moving.state).toBe('rest');
  // 물러나면 흔들림이 잦아들고 끝
  r.drive(-0.5);
  for (let i = 0; i < 4 * 60; i++) r.step();
  expect(r.sim.drum.active).toBe(false);
  expect(r.sim.drum.lean).toBe(0);
  expect(r.of('drumTouch').length).toBe(1);
});

test('fork deep into drum topples it and the pallet on top falls', () => {
  const r = new Rig();
  r.alignTo(r.c.drum.c, 0, 0.05, m.forkZ);
  r.setLift(0.3);
  r.drive(0.05 + S / 2 - DRUM_R + 0.12);
  expect(r.of('drumTopple').length).toBe(1);
  expect(r.sim.drum.toppled).toBe(true);
  expect(r.of('fall').length).toBe(1);
  expect(r.sim.moving.state).toBe('fallen');
});

test('centered forks at drum body height touch the drum', () => {
  // [강사 검토 2026-12-03] forkZ 0.28: 날 안쪽(0.22)이 드럼 반지름(0.29) 안이라 두 날 사이로 드럼이 못 지나감
  expect(m.forkZ - m.forkW / 2).toBeLessThan(DRUM_R);
  const r = new Rig();
  r.alignTo(r.c.drum.c, 0);
  r.setLift(0.3);
  const w = m.forkZ - m.forkW / 2;
  r.drive(0.05 + S / 2 - Math.sqrt(DRUM_R ** 2 - w ** 2) + 0.03);
  expect(r.of('drumTouch').length).toBe(1);
  expect(r.of('drumTopple').length).toBe(0);
});

test('brakeScale follows carried state (loaded scale wired, sentinel overwritten)', () => {
  const r = new Rig();
  expect(r.sim.loadedBrake).toBe(LOADED_BRAKE);
  // 기본값(1)과 다른 배율로 연결을 확인
  r.sim.loadedBrake = 0.7;
  r.v.brakeScale = 0.5;
  r.step();
  expect(r.v.brakeScale).toBe(1);
  r.alignTo(r.c.drum.c, 0);
  r.setLift(holeMid(DRUM_H));
  r.drive(0.05 + m.forkLen - 0.02);
  r.raise(0.1);
  expect(r.sim.moving.state).toBe('forks');
  r.v.brakeScale = 0.5;
  r.step();
  expect(r.v.brakeScale).toBe(0.7);
  // 제자리에 다시 내려놓음
  while (r.sim.moving.state === 'forks') r.raise(-0.005);
  expect(r.sim.moving.state).toBe('rest');
  expect(r.sim.moving.support).toBe('drum');
  r.v.brakeScale = 0.5;
  r.step();
  expect(r.v.brakeScale).toBe(1);
  // 빼면 place (드럼 중심 기준)
  r.raise(-0.03);
  r.drive(-1.3);
  const pl = r.of('place');
  expect(pl.length).toBe(1);
  expect(pl[0].on).toBe('drum');
  expect(Math.hypot(pl[0].dx, pl[0].dz)).toBeLessThan(0.01);
});

test('carried pallet lowered to ground: palletGround once', () => {
  const r = new Rig();
  r.alignTo(r.c.drum.c, 0);
  r.setLift(holeMid(DRUM_H));
  r.drive(0.05 + m.forkLen - 0.02);
  r.raise(0.1);
  r.drive(-1.5);
  while (r.sim.moving.state === 'forks') r.raise(-0.01);
  expect(r.sim.moving.support).toBe('ground');
  expect(r.sim.moving.pose.y).toBe(0);
  expect(r.of('palletGround').length).toBe(1);
  expect(r.of('forkGround').length).toBe(0);
  // 포크를 더 내려도 꽂힌 채면 아랫판에 얹힘 (땅에 안 닿음) [최종 리뷰 2026-12-03]
  r.raise(-0.2);
  expect(r.of('forkGround').length).toBe(0);
  // 빼면 땅에 떨어짐: forkGround 한 번
  r.drive(-1.3);
  expect(r.of('forkGround').length).toBe(1);
  r.raise(-0.1);
  expect(r.of('forkGround').length).toBe(1);
});

test('low carried pallet pushes std pallet ahead', () => {
  const r = new Rig();
  r.alignTo(r.c.drum.c, 0);
  r.setLift(holeMid(DRUM_H));
  r.drive(0.05 + m.forkLen - 0.02);
  r.raise(0.1);
  expect(r.sim.moving.state).toBe('forks');
  // 차째로 표준 파렛트 앞으로 옮김 (실린 파렛트는 따라옴)
  const sp = r.c.stdPallet;
  const prev = { x: r.v.frontAxle.x, z: r.v.frontAxle.z, heading: r.v.heading, speed: 0 };
  const back = S / 2 + 0.3 + TIP;
  r.v.frontAxle = { x: sp.c.x, z: sp.c.z + back };
  r.v.heading = sp.heading;
  r.sim.step(DT, r.v, r.mast, prev);
  expect(r.sim.moving.state).toBe('forks');
  // 실린 파렛트 바닥을 표준 파렛트 윗면보다 낮게
  r.raise(-(r.sim.moving.pose.y - 0.05));
  expect(r.sim.moving.pose.y).toBeLessThan(PALLET_H);
  expect(r.sim.moving.state).toBe('forks');
  const z0 = r.sim.std.pose.z;
  r.drive(0.6);
  const pushed = r.of('pushed').filter((e) => e.who === 'std');
  expect(pushed.length).toBeGreaterThan(0);
  // 실린 앞면은 포크 끝보다 (gap + S − forkLen) 앞 → 표준 파렛트까지 남은 틈만큼 덜 밀림
  const clear = 0.3 - (r.sim.moving.gap + S - m.forkLen);
  expect(z0 - r.sim.std.pose.z).toBeCloseTo(0.6 - clear, 6);
  expect(pushed.reduce((s, e) => s + e.dist, 0)).toBeCloseTo(0.6 - clear, 6);
  // 겹치지 않음: 실린 앞면 ≤ 표준 뒷면 (fwd 방향)
  const f = r.v.fwd;
  const um = (r.sim.moving.pose.x - r.v.frontAxle.x) * f.x + (r.sim.moving.pose.z - r.v.frontAxle.z) * f.z;
  const us = (r.sim.std.pose.x - r.v.frontAxle.x) * f.x + (r.sim.std.pose.z - r.v.frontAxle.z) * f.z;
  expect(us - um).toBeGreaterThanOrEqual(S - 1e-9);
  expect(toFork(r.sim.std.pose, r.ctx()).depth).toBeLessThanOrEqual(0);
});

/** 드럼 위 파렛트를 들어 1.5m 물러난 뒤 바닥을 y로 낮춤 */
function carriedLow(y: number) {
  const r = new Rig();
  r.alignTo(r.c.drum.c, 0);
  r.setLift(holeMid(DRUM_H));
  r.drive(0.05 + m.forkLen - 0.02);
  r.raise(0.1);
  r.drive(-1.5);
  r.raise(-(r.sim.moving.pose.y - y));
  expect(r.sim.moving.state).toBe('forks');
  expect(r.sim.moving.pose.y).toBeCloseTo(y, 2);
  return r;
}

test('carried pallet driven low into drum -> drumTouch, no fall, no y jump', () => {
  const r = carriedLow(0.2);
  const y = r.sim.moving.pose.y;
  // 파렛트 앞면이 드럼 옆면에 3cm 파고들 때까지
  r.drive(1.5 - (S / 2 + DRUM_R) + 0.03);
  expect(r.of('drumTouch').length).toBe(1);
  expect(r.of('fall').length).toBe(0);
  expect(r.sim.moving.state).toBe('forks');
  expect(r.sim.moving.pose.y).toBeCloseTo(y, 9);
  expect(r.sim.drum.active).toBe(true);
});

test('low carried pallet slid sideways over std pallet is not set down on it', () => {
  const r = carriedLow(0.05);
  const y = r.sim.moving.pose.y;
  const sp = r.c.stdPallet.c;
  const mv = r.sim.moving;
  // 차째로 옮김: 실린 파렛트 중심이 표준 파렛트 옆(−z 1.2m), fwd(+x)로 0.3m 앞
  const prev = { x: r.v.frontAxle.x, z: r.v.frontAxle.z, heading: r.v.heading, speed: 0 };
  const off = { x: sp.x + 0.3 - mv.pose.x, z: sp.z - 1.2 - mv.pose.z };
  r.v.frontAxle = { x: prev.x + off.x, z: prev.z + off.z };
  r.sim.step(DT, r.v, r.mast, prev);
  // 옆으로 1.2m (가운데가 표준 파렛트 사각형 안으로 들어감)
  for (let i = 0; i < 120; i++) r.step(0, 0.01);
  expect(Math.abs(mv.pose.z - sp.z)).toBeLessThan(0.05);
  expect(mv.state).toBe('forks');
  expect(mv.pose.y).toBeCloseTo(y, 9);
  expect(r.of('place').length).toBe(0);
});

test('low carried pallet sliding in from the side does not shove std pallet', () => {
  const r = carriedLow(0.05);
  const sp = r.c.stdPallet.c;
  const mv = r.sim.moving;
  // 실린 파렛트 중심이 표준 파렛트보다 fwd(+x)로 0.1m 뒤, 옆(−z) 1.2m
  const prev = { x: r.v.frontAxle.x, z: r.v.frontAxle.z, heading: r.v.heading, speed: 0 };
  const off = { x: sp.x - 0.1 - mv.pose.x, z: sp.z - 1.2 - mv.pose.z };
  r.v.frontAxle = { x: prev.x + off.x, z: prev.z + off.z };
  r.sim.step(DT, r.v, r.mast, prev);
  const s0 = { ...r.sim.std.pose };
  // 옆으로 1.2m 미끄러져 들어옴 (fwd로는 안 움직임)
  for (let i = 0; i < 120; i++) r.step(0, 0.01);
  const pushed = r.of('pushed').filter((e) => e.who === 'std');
  expect(pushed.every((e) => e.dist <= 0.001 + 1e-9)).toBe(true);
  expect(Math.hypot(r.sim.std.pose.x - s0.x, r.sim.std.pose.z - s0.z)).toBeLessThan(0.02);
});

test('stationary carried pallet overlapping std pallet does not keep pushing it', () => {
  // [아스트라 2026-12-03] 나간 거리(adv) ≤ 0이면 밀지 않음 (PUSH_SLACK이 매 스텝 쌓이던 것)
  const r = carriedLow(0.05);
  const sp = r.c.stdPallet.c;
  const mv = r.sim.moving;
  const prev = { x: r.v.frontAxle.x, z: r.v.frontAxle.z, heading: r.v.heading, speed: 0 };
  const off = { x: sp.x - 0.1 - mv.pose.x, z: sp.z - 1.2 - mv.pose.z };
  r.v.frontAxle = { x: prev.x + off.x, z: prev.z + off.z };
  r.sim.step(DT, r.v, r.mast, prev);
  for (let i = 0; i < 120; i++) r.step(0, 0.01);
  // 정면으로 겹친 채 서 있음
  const s0 = { ...r.sim.std.pose };
  const n0 = r.of('pushed').filter((e) => e.who === 'std').length;
  for (let i = 0; i < 120; i++) r.step();
  expect(r.of('pushed').filter((e) => e.who === 'std').length).toBe(n0);
  expect(r.sim.std.pose.x).toBe(s0.x);
  expect(r.sim.std.pose.z).toBe(s0.z);
});

/** 옮길 파렛트를 드럼에서 들어, 표준 파렛트 가운데 위로 옮겨(heading 0) 내려놓고 포크를 뺌 */
function stackOnStd(r: Rig) {
  r.alignTo(r.c.drum.c, 0);
  r.setLift(holeMid(DRUM_H));
  r.drive(0.05 + m.forkLen);
  r.raise(0.1);
  const mv = r.sim.moving;
  expect(mv.state).toBe('forks');
  const sp = r.sim.std.pose;
  const prev = { x: r.v.frontAxle.x, z: r.v.frontAxle.z, heading: r.v.heading, speed: 0 };
  r.v.frontAxle = { x: sp.x - (m.a + mv.gap + S / 2), z: sp.z };
  r.v.heading = 0;
  r.sim.step(DT, r.v, r.mast, prev);
  while (mv.state === 'forks') r.raise(-0.005);
  expect(mv.support).toBe('std');
  r.raise(-0.03);
  r.drive(-1.3);
}

/** 표준 파렛트 구멍에 포크를 끝까지 꽂고 extra만큼 더 밀고 뺌 */
function shoveStd(r: Rig, extra: number) {
  r.alignTo(r.sim.std.pose, r.sim.std.pose.heading);
  r.setLift(holeMid(0));
  r.drive(0.05 + m.forkLen + extra);
  r.drive(-(m.forkLen + extra + 0.2));
}

test('backrest shoving std pallet records pushed std', () => {
  // [아스트라 2026-12-03] 백레스트로 민 것도 밀림 사건
  const r = new Rig();
  const z0 = r.sim.std.pose.z;
  shoveStd(r, 0.04);
  expect(z0 - r.sim.std.pose.z).toBeCloseTo(0.04, 6);
  const d = r.of('pushed').filter((e) => e.who === 'std').reduce((s, e) => s + e.dist, 0);
  expect(d).toBeCloseTo(0.04, 6);
  expect(r.sim.std.state).toBe('rest');
});

test('pallet stacked on std moves with it when std is shoved', () => {
  // [아스트라 2026-12-03] 받침(표준 파렛트)이 밀리면 위에 놓인 파렛트도 같이 (공중에 남지 않음)
  const r = new Rig();
  stackOnStd(r);
  const mv = r.sim.moving;
  const o = { x: mv.pose.x - r.sim.std.pose.x, z: mv.pose.z - r.sim.std.pose.z };
  shoveStd(r, 0.3);
  expect(mv.state).toBe('rest');
  expect(mv.support).toBe('std');
  expect(mv.pose.x - r.sim.std.pose.x).toBeCloseTo(o.x, 6);
  expect(mv.pose.z - r.sim.std.pose.z).toBeCloseTo(o.z, 6);
});

test('place offset on std is measured from where std is now', () => {
  // [아스트라 2026-12-03] 밀린 표준 파렛트 위 하차 어긋남은 지금 표준 파렛트 가운데 기준
  const r = new Rig();
  shoveStd(r, 0.25);
  stackOnStd(r);
  const pl = r.of('place');
  expect(pl.length).toBe(1);
  expect(pl[0].on).toBe('std');
  expect(Math.hypot(pl[0].dx, pl[0].dz)).toBeLessThan(0.01);
});

test('gate covers the farthest contact for this forklift', () => {
  // [아스트라 2026-12-03] 거리 조건은 포크 끝 기준: 포크가 길어져 백레스트·실린 파렛트 뒤쪽 접촉이 2m 밖이 되면 여기서 걸림
  const H = S / 2;
  // 백레스트 모서리에 닿은 드럼 중심
  expect(Math.hypot(m.forkLen + BACKREST_T + DRUM_R, m.forkZ + m.forkW / 2 + DRUM_R)).toBeLessThan(GATE);
  // 실린 파렛트 뒤 모서리(백레스트 쪽)에 닿은 드럼 중심
  expect(Math.hypot(m.forkLen + DRUM_R, H + DRUM_R)).toBeLessThan(GATE);
  // 실린 파렛트 옆에 나란히 닿은 표준 파렛트 중심 (가장 뒤)
  expect(Math.hypot(m.forkLen - H, S)).toBeLessThan(GATE);
});

test('forks lowered inside a pallet resting on the drum do not touch the drum', () => {
  // [강사 검토 2026-12-03] 포크 간격 0.28이면 날(|w| 0.22~0.34)이 드럼 반지름 0.29와 겹침: 파렛트 아랫판이 사이에 있어 드럼에 안 닿음
  const r = new Rig();
  r.alignTo(r.c.drum.c, 0);
  r.setLift(holeMid(DRUM_H));
  r.drive(0.05 + m.forkLen - 0.02);
  r.raise(0.1);
  expect(r.sim.moving.state).toBe('forks');
  while (r.sim.moving.state === 'forks') r.raise(-0.005);
  expect(r.sim.moving.support).toBe('drum');
  // 끝까지 내림 (날이 드럼 높이 아래로)
  r.raise(-0.5);
  expect(r.mast.geom.lowY).toBeLessThan(DRUM_H);
  r.drive(-1.3);
  expect(r.of('drumTouch').length).toBe(0);
  expect(r.sim.drum.active).toBe(false);
  expect(r.sim.drum.toppled).toBe(false);
  expect(r.sim.moving.state).toBe('rest');
  expect(r.of('place').length).toBe(1);
});

/** 드럼 위 파렛트를 들어 올림 (포크 끝까지 꽂고 10cm) */
function carryFromDrum(r: Rig, tipGapBack = 0) {
  r.alignTo(r.c.drum.c, 0);
  r.setLift(holeMid(DRUM_H));
  r.drive(0.05 + m.forkLen - tipGapBack);
  r.raise(0.1);
  expect(r.sim.moving.state).toBe('forks');
}

test('over-lowering forks inside a pallet set on std: std not inserted or pushed, no forkGround inside', () => {
  // [최종 리뷰 2026-12-03] 표준 파렛트 위에 내려놓고 레버를 더 당겨 포크가 아랫판을 지나 표준 파렛트 구멍 높이로 내려가도
  // 표준 파렛트는 꽂힌 것이 아님 (구멍에는 앞에서만 들어옴) → 백레스트로 밀리지 않음
  const r = new Rig();
  carryFromDrum(r);
  const mv = r.sim.moving;
  const sp = r.sim.std.pose;
  // 차째로 표준 파렛트 방향으로 돌리고, 가운데보다 3cm 먼 쪽에 오게 옮김
  {
    const prev = { x: r.v.frontAxle.x, z: r.v.frontAxle.z, heading: r.v.heading, speed: 0 };
    r.v.heading = sp.heading;
    r.sim.step(DT, r.v, r.mast, prev);
  }
  {
    const prev = { x: r.v.frontAxle.x, z: r.v.frontAxle.z, heading: r.v.heading, speed: 0 };
    const fx = Math.cos(sp.heading);
    const fz = Math.sin(sp.heading);
    const b = m.a + mv.gap + S / 2 - 0.03;
    r.v.frontAxle = { x: sp.x - fx * b, z: sp.z - fz * b };
    r.sim.step(DT, r.v, r.mast, prev);
  }
  while (mv.state === 'forks') r.raise(-0.005);
  expect(mv.support).toBe('std');
  const s0 = { x: sp.x, z: sp.z };
  const n0 = r.sim.events.length;
  // 땅까지 내림 (넘친 레버)
  r.raise(-r.mast.lift);
  expect(r.mast.geom.lowY).toBeLessThan(0.005);
  const lowered = r.sim.events.slice(n0);
  expect(lowered.filter((e) => e.t === 'pushed')).toEqual([]);
  expect(lowered.filter((e) => e.t === 'forkGround')).toEqual([]);
  expect(r.sim.std.forksIn()).toBe(false);
  expect(sp.x).toBeCloseTo(s0.x, 9);
  expect(sp.z).toBeCloseTo(s0.z, 9);
  // 빼면: 밀림 없음, 놓인 자리 그대로 기록
  r.drive(-1.3);
  const after = r.sim.events.slice(n0);
  expect(after.filter((e) => e.t === 'pushed')).toEqual([]);
  const pl = r.of('place');
  expect(pl.length).toBe(1);
  expect(pl[0].on).toBe('std');
  expect(Math.hypot(pl[0].dx, pl[0].dz)).toBeCloseTo(0.03, 6);
});

test('carried pallet just above drum top passing the drum edge is not set down', () => {
  // [최종 리뷰 2026-12-03] 실린 파렛트는 가운데가 드럼 반지름 안일 때만 드럼에 얹힘 (발자국만 걸치면 놓였다가 바로 떨어지던 것)
  const r = new Rig();
  carryFromDrum(r);
  r.drive(-1.5);
  r.step(0, 0.4); // 옆으로 0.4m
  // 파렛트 바닥 = 드럼 윗면 + 3mm (틸트 0: 포크 윗면 = 리프트 + forkT)
  r.setLift(DRUM_H + 0.003 + PALLET_DIM.bottom + PALLET_DIM.gap - m.forkT);
  r.step();
  expect(r.sim.moving.pose.y).toBeCloseTo(DRUM_H + 0.003, 6);
  r.drive(1.5);
  expect(r.of('fall').length).toBe(0);
  expect(r.of('place').length).toBe(0);
  expect(r.sim.moving.state).toBe('forks');
  expect(Math.hypot(r.sim.moving.pose.x - r.c.drum.c.x, r.sim.moving.pose.z - r.c.drum.c.z)).toBeCloseTo(0.4, 3);
});

test('carried pallet drawn at full back tilt: deck underside lies on the fork top line', () => {
  // [최종 리뷰 2026-12-03] 화면만: 파렛트를 바닥 가운데 축으로 기울이므로 윗판 밑면이 포크 윗면 선에 오게 놓음 (판정 y는 그대로)
  const r = new Rig();
  carryFromDrum(r, 0.02);
  r.drive(-1.5);
  r.mast.tilt = m.tiltBack;
  r.step();
  const { lift, tilt } = r.mast;
  const pose = r.sim.carriedPose(r.v.frontAxle, r.v.heading, lift, tilt)!;
  const view = new CourseView(r.c, 1);
  view.setPallet('moving', pose, tilt);
  view.movingPallet.updateMatrixWorld(true);
  const fv = new ForkliftView(m, 1);
  fv.setPose({ x: r.v.frontAxle.x, z: r.v.frontAxle.z, heading: r.v.heading, steer: 0, roll: 0, lift, tilt });
  fv.root.updateMatrixWorld(true);
  const car = fv.forkTips.parent!;
  const P = m.mastPivot;
  const heel = car.localToWorld(new THREE.Vector3(m.a - P.x, m.forkT, 0));
  const tipTop = car.localToWorld(new THREE.Vector3(m.a + m.forkLen - P.x, m.forkT, 0));
  const fwd = r.v.fwd;
  const ax = r.v.frontAxle;
  const uy = (p: THREE.Vector3) => [(p.x - ax.x) * fwd.x + (p.z - ax.z) * fwd.z, p.y] as const;
  const [hu, hy] = uy(heel);
  const [tu, ty] = uy(tipTop);
  const H = S / 2;
  const CEIL = PALLET_DIM.bottom + PALLET_DIM.gap;
  for (const lx of [-H, H]) {
    const [u, y] = uy(new THREE.Vector3(lx, CEIL, 0).applyMatrix4(view.movingPallet.matrixWorld));
    const lineY = hy + ((ty - hy) * (u - hu)) / (tu - hu);
    expect(Math.abs(y - lineY)).toBeLessThan(0.005);
  }
});

/** 실은 파렛트를 표준 파렛트 위에 (가운데에서 fwd 반대로 off만큼) 내려놓고 포크를 땅 높이까지 더 내림 */
function placedOnStdOverLowered(r: Rig, off = 0.03) {
  carryFromDrum(r);
  const mv = r.sim.moving;
  const sp = r.sim.std.pose;
  {
    const prev = { x: r.v.frontAxle.x, z: r.v.frontAxle.z, heading: r.v.heading, speed: 0 };
    r.v.heading = sp.heading;
    r.sim.step(DT, r.v, r.mast, prev);
  }
  {
    const prev = { x: r.v.frontAxle.x, z: r.v.frontAxle.z, heading: r.v.heading, speed: 0 };
    const b = m.a + mv.gap + S / 2 - off;
    r.v.frontAxle = { x: sp.x - Math.cos(sp.heading) * b, z: sp.z - Math.sin(sp.heading) * b };
    r.sim.step(DT, r.v, r.mast, prev);
  }
  while (mv.state === 'forks') r.raise(-0.005);
  expect(mv.support).toBe('std');
  r.raise(-r.mast.lift);
}

test('forks inside a pallet set on std: creeping forward does not push std (P3 carry-over)', () => {
  // [5차 2026-12-04] 3차 최종 검토에서 넘긴 것: 위 파렛트에 꽂힌 포크를 너무 내린 채 앞으로 가도 표준 파렛트와는 닿지 않음 (위 파렛트 아랫판이 막음)
  const r = new Rig();
  placedOnStdOverLowered(r);
  const s0 = { x: r.sim.std.pose.x, z: r.sim.std.pose.z };
  const n0 = r.sim.events.length;
  r.drive(0.02);
  const ev = r.sim.events.slice(n0);
  expect(ev.filter((e) => e.t === 'pushed' && e.who === 'std')).toEqual([]);
  expect(r.sim.std.pose.x).toBeCloseTo(s0.x, 9);
  expect(r.sim.std.pose.z).toBeCloseTo(s0.z, 9);
});

test('carried pallet lowered onto the drum rim (center off the drum) falls, drum not toppled (P3 carry-over)', () => {
  // [5차 2026-12-04] 가운데가 드럼 반지름 밖인 채 위에서 내리면 테두리에 걸쳤다가 기울어 떨어짐 (드럼 옆을 들이받은 게 아님)
  const r = new Rig();
  carryFromDrum(r);
  r.drive(-1.5);
  r.step(0, 0.4);
  r.raise(0.1);
  r.drive(1.5);
  const mv = r.sim.moving;
  expect(mv.state).toBe('forks');
  expect(mv.pose.y).toBeGreaterThan(DRUM_H);
  expect(Math.hypot(mv.pose.x - r.c.drum.c.x, mv.pose.z - r.c.drum.c.z)).toBeGreaterThan(DRUM_R);
  while (mv.state === 'forks') r.raise(-0.005);
  expect(r.of('fall').length).toBe(1);
  expect(r.of('drumTopple').length).toBe(0);
  expect(r.of('drumTouch').length).toBe(0);
  expect(r.sim.drum.toppled).toBe(false);
});

test('forkOnGround: forks on ground (not inside a resting pallet)', () => {
  const r = new Rig();
  r.alignTo({ x: r.c.drum.c.x - 6, z: r.c.drum.c.z }, 0);
  r.setLift(0);
  r.step();
  expect(r.sim.forkOnGround).toBe(true);
  r.raise(0.1);
  expect(r.sim.forkOnGround).toBe(false);
  // 표준 파렛트 위 파렛트 속에서 너무 내린 포크는 땅이 아님
  const q = new Rig();
  placedOnStdOverLowered(q);
  expect(q.mast.geom.lowY).toBeLessThan(0.005);
  expect(q.sim.forkOnGround).toBe(false);
});
