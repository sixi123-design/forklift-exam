import { expect, test } from 'vitest';
import { FORKLIFT } from '../src/config/forklift';
import { EXAM, PRACTICE, type ModeFlags } from '../src/core/ruleEngine';
import { buildCourse, COURSE_D } from '../src/sim/course/courseGeo';
import { FWD_ROUTE, REV_ROUTE, Route } from '../src/sim/judge/area';
import { Judge, type JudgeEvent } from '../src/sim/judge/judge';
import { JUDGE, JUDGE_RULES, NOT_JUDGED } from '../src/sim/judge/rules';
import { makeResult } from '../src/sim/judge/score';
import { LoadSim } from '../src/sim/load/loadSim';
import { DRUM_H, PALLET_DIM, PALLET_H } from '../src/sim/load/props';
import { Mast } from '../src/sim/mast';
import { Vehicle } from '../src/sim/vehicle';

const m = FORKLIFT;
const DT = 1 / 60;
const S = PALLET_DIM.size;
const TIP = m.a + m.forkLen;
const deg = Math.PI / 180;
const N = -Math.PI / 2; // 도면 위(북)쪽

/** 차를 순간이동으로 옮기며 짐·판정만 돌림 (속도 0: 미끄러짐 없음) */
class JRig {
  c = buildCourse(m);
  v = new Vehicle(m, this.c.startPose);
  mast = new Mast(m);
  load = new LoadSim(this.c, m);
  j: Judge;
  ev: JudgeEvent[] = [];
  constructor(flags: ModeFlags = PRACTICE) {
    this.j = new Judge(this.c, m, flags);
    this.v.parking = false;
  }
  get D() {
    return this.c.D;
  }
  /** 한 스텝: prev = 이번 스텝에 옮기기 전 차 (없으면 제자리) */
  tick(n = 1, prev0?: { x: number; z: number; heading: number; speed: number }) {
    for (let i = 0; i < n; i++) {
      const v = this.v;
      const prev = prev0 ?? { x: v.frontAxle.x, z: v.frontAxle.z, heading: v.heading, speed: v.speed };
      this.load.step(DT, v, this.mast, prev);
      this.ev.push(...this.j.step(DT, v, this.mast, this.load));
    }
  }
  /** 앞차축을 (x, z)까지 곧게, 한 스텝 step m씩. 방향 h는 첫 스텝에 바꿈 */
  moveTo(x: number, z: number, h = this.v.heading, step = 0.03) {
    const v = this.v;
    const x0 = v.frontAxle.x;
    const z0 = v.frontAxle.z;
    const n = Math.max(1, Math.ceil(Math.hypot(x - x0, z - z0) / step));
    for (let i = 1; i <= n; i++) {
      const prev = this.snap();
      v.heading = h;
      v.frontAxle = { x: x0 + ((x - x0) * i) / n, z: z0 + ((z - z0) * i) / n };
      this.tick(1, prev);
    }
  }
  /** 차 앞으로 dist */
  drive(dist: number) {
    const f = this.v.fwd;
    this.moveTo(this.v.frontAxle.x + f.x * dist, this.v.frontAxle.z + f.z * dist);
  }
  /** 방향만 조금씩 (앞차축 제자리) */
  turnTo(h: number, steps = 30) {
    const h0 = this.v.heading;
    for (let i = 1; i <= steps; i++) {
      const prev = this.snap();
      this.v.heading = h0 + ((h - h0) * i) / steps;
      this.tick(1, prev);
    }
  }
  snap() {
    const v = this.v;
    return { x: v.frontAxle.x, z: v.frontAxle.z, heading: v.heading, speed: v.speed };
  }
  fork(lift: number, tilt = 0) {
    this.mast.tilt = tilt;
    this.mast.lift = lift;
  }
  /** 리프트를 조금씩 (짐 상태가 따라오게) */
  raiseTo(lift: number, steps = 40) {
    const l0 = this.mast.lift;
    for (let i = 1; i <= steps; i++) {
      this.mast.lift = l0 + ((lift - l0) * i) / steps;
      this.tick();
    }
  }
  fails() {
    return this.ev.filter((e) => e.t === 'fail').map((e) => (e as { v: { id: string } }).v.id);
  }
  fixes() {
    return this.ev.filter((e) => e.t === 'fix').map((e) => (e as { v: { id: string } }).v.id);
  }
  /** 신호 → 포크 25cm 수평 → 출발선 넘어 박스 가운데 줄로 x까지 */
  start(x = COURSE_D.X_START * this.D + 0.5) {
    this.fork(0.25);
    this.j.signal();
    this.tick();
    this.moveTo(x, this.v.frontAxle.z, 0);
  }
  /** 드럼 위 파렛트를 끝까지 꽂아 들고 1.5m 물러남 (shortfall만큼 덜 꽂음) */
  pickupAtDrum(shortfall = 0) {
    const d = this.c.drum.c;
    const holeMid = DRUM_H + PALLET_DIM.bottom + (PALLET_DIM.gap - m.forkT) / 2;
    this.moveTo(d.x - S / 2 - 0.3 - TIP, d.z, 0);
    this.fork(holeMid);
    this.tick();
    this.drive(0.3 + m.forkLen - shortfall);
    this.raiseTo(holeMid + 0.1);
    this.drive(-1.5);
  }
}

test('18 clauses: each judged by exactly one code or listed as not judged', () => {
  const clauses = [...JUDGE_RULES.filter((r) => r.kind === 'disqualify').map((r) => r.clause!), ...NOT_JUDGED.map((n) => n.clause)];
  expect([...clauses].sort((a, b) => a - b)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
  // 알림 문구에 숫자 없음 (숫자 HUD 금지)
  for (const r of JUDGE_RULES) expect(r.title).not.toMatch(/\d/);
});

test('before the signal nothing is judged', () => {
  const r = new JRig();
  r.fork(0);
  r.moveTo(COURSE_D.X_START * r.D + 1, r.v.frontAxle.z, 0);
  expect(r.ev).toEqual([]);
  expect(r.j.stage).toBe('ready');
});

test('[강사 검토 2026-12-04] D-START can be switched off until a real start signal exists', () => {
  const r = new JRig();
  r.j.startCheck = false;
  r.j.signal();
  r.tick(60 * 60 + 5);
  expect(r.fails()).toEqual([]);
});

test('[최종 검토 I1] W-DRUMTILT: tilting while the carried pallet hangs just above the drum on the way back', () => {
  const r = new JRig();
  r.start();
  r.pickupAtDrum();
  r.j.stage = 'courseRev';
  r.j.route = new Route(REV_ROUTE);
  for (const c of REV_ROUTE) r.j.route.at(c);
  r.drive(1.5);
  const mv = r.load.moving;
  expect(mv.state).toBe('forks');
  expect(mv.pose.y - DRUM_H).toBeLessThan(JUDGE.drumAbove);
  expect(r.fixes()).not.toContain('W-DRUMTILT');
  const t0 = r.mast.tilt;
  for (let i = 1; i <= 20; i++) {
    r.mast.tilt = t0 - ((2 * deg) * i) / 20;
    r.tick();
  }
  expect(r.fixes()).toContain('W-DRUMTILT');
  expect(r.fails()).toEqual([]);
});

test('D-START: not across the start line a minute after the signal', () => {
  const r = new JRig();
  r.j.signal();
  r.tick(60 * 60 + 5);
  expect(r.fails()).toEqual(['D-START']);
});

test('D-FORKDRAG: forks on the ground until the tips reach the start line', () => {
  const r = new JRig();
  r.j.signal();
  r.tick();
  r.moveTo(COURSE_D.X_START * r.D - TIP + 0.05, r.v.frontAxle.z, 0);
  expect(r.fails()).toEqual(['D-FORKDRAG']);
});

test('start: forks up, crossing the start line starts the clock; crossing lines unloaded is fine', () => {
  const r = new JRig();
  r.start();
  expect(r.j.stage).toBe('load1');
  expect(r.fails()).toEqual([]);
  const t0 = r.j.taskT;
  r.tick(60);
  expect(r.j.taskT - t0).toBeCloseTo(1, 6);
  expect(r.j.result().taskTime).toBeCloseTo(r.j.taskT, 9);
});

test('D-TIME after four minutes on the clock', () => {
  const r = new JRig();
  r.start();
  r.tick(240 * 60);
  expect(r.fails()).toEqual(['D-TIME']);
});

test('D-LINE once per touch; start line only when loaded', () => {
  const r = new JRig();
  r.start();
  r.moveTo(r.v.frontAxle.x, COURSE_D.BOX_TOP * r.D + 0.5, 0);
  expect(r.fails()).toEqual(['D-LINE']);
  expect(r.j.lineHits.has('box')).toBe(true);
  r.tick(5);
  expect(r.fails()).toEqual(['D-LINE']);
});

test('D-HIGH: forks above 50cm (heel) in the drive section, fine in the park zone', () => {
  const r = new JRig();
  r.fork(0.6);
  r.j.signal();
  r.tick(10);
  expect(r.fails()).toEqual([]);
  r.moveTo((COURSE_D.X_PARK_AUX + COURSE_D.X_START) / 2 * r.D, r.v.frontAxle.z, 0);
  expect(r.fails()).toEqual(['D-HIGH']);
  // 후경 끝이라도 뒤꿈치 기준: 끝이 50cm를 넘어도 뒤꿈치가 낮으면 실격 아님 [강사 검토 2026-12-03]
  const q = new JRig();
  q.fork(0.4, m.tiltBack);
  expect(q.mast.geom.tipY).toBeGreaterThan(0.5);
  q.j.signal();
  q.moveTo((COURSE_D.X_PARK_AUX + COURSE_D.X_START) / 2 * q.D, q.v.frontAxle.z, 0);
  expect(q.fails()).toEqual([]);
});

test('D-NOLOAD: leaving work zone 1 before loading', () => {
  const r = new JRig();
  r.start();
  r.moveTo(COURSE_D.X_START * r.D - 0.5, r.v.frontAxle.z, 0);
  expect(r.fails()).toEqual(['D-NOLOAD']);
});

test('tilting back right after lifting off the drum is the normal pickup, not W-DRUMTILT', () => {
  const r = new JRig();
  r.start();
  const d = r.c.drum.c;
  const holeMid = DRUM_H + PALLET_DIM.bottom + (PALLET_DIM.gap - m.forkT) / 2;
  r.moveTo(d.x - S / 2 - 0.3 - TIP, d.z, 0);
  r.fork(holeMid);
  r.tick();
  r.drive(0.3 + m.forkLen);
  r.raiseTo(holeMid + 0.08);
  for (let i = 1; i <= 20; i++) {
    r.mast.tilt = (4 * Math.PI) / 180 * (i / 20);
    r.tick();
  }
  expect(r.load.moving.state).toBe('forks');
  expect(r.fixes()).not.toContain('W-DRUMTILT');
});

test('pickup at the drum starts the forward course; D-SHORT when inserted 20cm short', () => {
  const r = new JRig();
  r.start();
  r.pickupAtDrum();
  expect(r.j.stage).toBe('courseFwd');
  expect(r.fails()).toEqual([]);
  const q = new JRig();
  q.start();
  q.pickupAtDrum(0.25);
  expect(q.load.moving.state).toBe('forks');
  expect(q.fails()).toEqual(['D-SHORT']);
  const w = new JRig();
  w.start();
  w.pickupAtDrum(0.08);
  expect(w.fails()).toEqual([]);
  expect(w.fixes()).toContain('W-INSERT');
});

test('drum touched by the forks -> D-DRUMTOUCH; rammed over -> D-DRUMFALL once', () => {
  const r = new JRig();
  r.start();
  const d = r.c.drum.c;
  r.fork(0.3);
  r.moveTo(d.x - 0.17 - TIP, d.z, 0);
  expect(r.fails()).toEqual(['D-DRUMTOUCH']);
  const q = new JRig();
  q.start();
  q.fork(0.3);
  q.moveTo(d.x - 0.22 - TIP, d.z, 0);
  // 한 스텝에 백레스트가 10cm 파고듦 (날만으로는 드럼 반지름 − 날 안쪽 0.22 = 7cm까지라 못 넘어뜨림)
  const prev = q.snap();
  q.v.frontAxle = { x: d.x - q.c.drum.r - m.a + 0.1, z: q.v.frontAxle.z };
  q.tick(1, prev);
  // 위에 있던 파렛트가 같이 떨어져도 사유는 하나 [아스트라 2026-12-04]
  expect(q.fails()).toEqual(['D-DRUMFALL']);
});

/** 실은 채 스텁 표준 파렛트 앞(북쪽 보기)으로 순간이동: 바닥이 표준 파렛트 위 */
function carryToStub(r: JRig) {
  r.start();
  r.pickupAtDrum();
  r.raiseTo(0.32);
  const sp = r.c.stdPallet.c;
  const prev = r.snap();
  r.v.frontAxle = { x: sp.x, z: sp.z + S / 2 + 0.5 + TIP };
  r.v.heading = N;
  r.load.step(DT, r.v, r.mast, prev);
  r.j.resetMotion();
  r.j.stage = 'courseFwd';
  r.j.route = new Route(FWD_ROUTE);
  for (const c of FWD_ROUTE) r.j.route.at(c);
  r.tick();
}

test('unloading on the std pallet: D-OFFSET when it lands more than 20cm off', () => {
  const r = new JRig();
  carryToStub(r);
  const mv = r.load.moving;
  const sp = r.c.stdPallet.c;
  // 가운데 맞춰 내림 → 실격 없음, unload 단계
  r.moveTo(sp.x, sp.z + m.a + mv.gap + S / 2, N);
  r.fork(0.25);
  while (mv.state === 'forks') r.raiseTo(r.mast.lift - 0.005, 1);
  expect(mv.support).toBe('std');
  expect(r.j.stage).toBe('unload');
  expect(r.fails()).toEqual([]);
  // 옆으로 25cm
  const q = new JRig();
  carryToStub(q);
  const mq = q.load.moving;
  q.moveTo(sp.x + 0.25, sp.z + m.a + mq.gap + S / 2, N);
  q.fork(0.25);
  while (mq.state === 'forks') q.raiseTo(q.mast.lift - 0.005, 1);
  expect(q.fails()).toEqual(['D-OFFSET']);
});

test('D-STDPUSH: a low carried pallet shoves the std pallet more than 5cm', () => {
  const r = new JRig();
  carryToStub(r);
  r.raiseTo(0.13);
  expect(r.load.moving.pose.y).toBeLessThan(PALLET_H);
  expect(r.load.moving.pose.y).toBeGreaterThan(0);
  r.drive(0.6);
  expect(r.fails()).toContain('D-STDPUSH');
  expect(r.fails().filter((f) => f === 'D-STDPUSH').length).toBe(1);
});

/** 후진선 터치 자리: 북쪽을 보고 포크 끝이 후진선 가운데 + off(북쪽 −) */
function atBackLine(r: JRig, off = 0) {
  const bz = -Math.sqrt(COURSE_D.RING_IN ** 2 - COURSE_D.LANE ** 2) * r.D;
  r.j.signal();
  r.fork(0.25);
  r.tick();
  r.j.stage = 'backLine';
  r.v.heading = N;
  r.v.frontAxle = { x: 0, z: bz + off + r.mast.geom.tipX };
  r.j.resetMotion();
  r.tick();
  return bz;
}

test('back line touch with the tips (forward tilt) is accepted; then reload', () => {
  const r = new JRig();
  atBackLine(r);
  r.fork(0, -3 * deg);
  r.tick(10);
  expect(r.load.forkOnGround).toBe(true);
  expect(r.fails()).toEqual([]);
  expect(r.j.backTouched).toBe(true);
  expect(r.j.stage).toBe('reload');
  r.fork(0.2, 0);
  r.tick(10);
  expect(r.fails()).toEqual([]);
});

test('[강사 검토 2026-12-04] W-BACKFLAT is measured where the forks really touch: tips only is fine, flat forks are a fix', () => {
  const r = new JRig();
  atBackLine(r);
  r.fork(0, -3 * deg);
  r.tick(10);
  expect(r.j.backTouched).toBe(true);
  expect(r.fixes()).not.toContain('W-BACKFLAT');
  const q = new JRig();
  atBackLine(q, -0.5);
  q.fork(0, 0);
  q.tick(10);
  expect(q.j.backTouched).toBe(true);
  expect(q.fixes()).toContain('W-BACKFLAT');
});

test('[최종 검토 I3] forks dropping to the ground while pulling out of an over-lowered unload is clause 12, not 13', () => {
  const r = new JRig();
  carryToStub(r);
  const mv = r.load.moving;
  const sp = r.c.stdPallet.c;
  r.moveTo(sp.x, sp.z + m.a + mv.gap + S / 2, N);
  r.fork(0.25);
  while (mv.state === 'forks') r.raiseTo(r.mast.lift - 0.005, 1);
  // 레버를 조금 더 내림: 포크가 이동 파렛트 아랫판까지 내려감
  r.raiseTo(0, 30);
  r.drive(-1.2);
  expect(r.fails()).not.toContain('D-BACKLINE');
  expect(r.fails()).toContain('D-GROUND');
});

test('D-BACKLINE: forks put down off the back line, or dragged along it', () => {
  const r = new JRig();
  atBackLine(r, -0.4);
  r.fork(0, -3 * deg);
  r.tick(5);
  expect(r.fails()).toEqual(['D-BACKLINE']);
  const q = new JRig();
  atBackLine(q);
  q.fork(0, -3 * deg);
  q.tick(5);
  q.drive(-0.15);
  expect(q.fails()).toEqual(['D-BACKLINE']);
});

test('[아스트라 2026-12-04] backLine stage: forks put down anywhere off the line is D-BACKLINE; steering on the line drags the tips', () => {
  const r = new JRig();
  atBackLine(r, -1.5);
  r.fork(0, -3 * deg);
  r.tick(5);
  expect(r.fails()).toEqual(['D-BACKLINE']);
  // 앞차축 제자리에서 방향만 틀어 포크 끝이 옆으로 10cm 넘게 끌림
  const q = new JRig();
  atBackLine(q);
  q.fork(0, -3 * deg);
  q.tick(5);
  expect(q.fails()).toEqual([]);
  q.turnTo(N + 0.07, 10);
  expect(q.fails()).toEqual(['D-BACKLINE']);
});

test('[아스트라 2026-12-04] landing on the std pallet before the forward route is done is D-COURSE', () => {
  const r = new JRig();
  carryToStub(r);
  r.j.route = new Route(FWD_ROUTE);
  r.j.route.at('box');
  const mv = r.load.moving;
  const sp = r.c.stdPallet.c;
  r.moveTo(sp.x, sp.z + m.a + mv.gap + S / 2, N);
  r.fork(0.25);
  while (mv.state === 'forks') r.raiseTo(r.mast.lift - 0.005, 1);
  expect(r.fails()).toEqual(['D-COURSE']);
});

test('[아스트라 2026-12-04] exam: after the fail at pickup no stage moves on', () => {
  const r = new JRig(EXAM);
  r.start();
  r.pickupAtDrum(0.25);
  expect(r.fails()).toEqual(['D-SHORT']);
  expect(r.j.stage).toBe('load1');
});

test('D-NOLOAD: after unloading, forks pulled well past the back line', () => {
  const r = new JRig();
  atBackLine(r);
  // 1m까지는 지나쳤다 살짝 전진해 내리는 교정 [강사 검토 2026-12-04]
  r.drive(-0.9);
  expect(r.fails()).toEqual([]);
  r.drive(-0.3);
  expect(r.fails()).toEqual(['D-NOLOAD']);
});

test('D-GROUND: forks on the ground on the course', () => {
  const r = new JRig();
  r.start();
  r.fork(0);
  r.tick(3);
  expect(r.fails()).toEqual(['D-GROUND']);
});

test('D-COURSE: turning left at the center on the forward course', () => {
  const r = new JRig();
  r.start(COURSE_D.X_START * r.D + 1);
  r.j.stage = 'courseFwd';
  // 상차한 셈 치고 경로만 (Route는 onPickup이 만드는데 여기선 직접)
  r.j.route = new Route(FWD_ROUTE);
  r.j.route.at('box');
  r.moveTo(0, r.v.frontAxle.z, 0);
  r.turnTo(N);
  r.moveTo(0, -0.5, N);
  r.turnTo(-Math.PI);
  r.moveTo(-4 * r.D, -0.5, -Math.PI);
  expect(r.fails()).toContain('D-COURSE');
});

test('park: stopped with forks down across the parking aux line finishes; fail and finish never both pass', () => {
  const r = new JRig();
  r.j.signal();
  r.tick();
  r.j.stage = 'park';
  r.fork(0, 0);
  r.tick(40);
  const fin = r.ev.filter((e) => e.t === 'finish');
  expect(fin.length).toBe(1);
  const res = r.j.result();
  expect(res.finished).toBe(true);
  expect(res.pass).toBe(true);
  expect(res.fixes).toEqual([]);
  expect(res.score).toBe(100);
  // 실격 뒤 끝: 불합격
  const q = new JRig();
  q.j.signal();
  q.fork(0.25);
  q.tick(60 * 61);
  q.j.stage = 'park';
  q.fork(0, 0);
  q.tick(40);
  expect(q.fails()).toEqual(['D-START']);
  expect(q.j.result().finished).toBe(true);
  expect(q.j.result().pass).toBe(false);
  expect(q.j.result().score).toBe(0);
  expect(q.j.result().fail?.clause).toBe(4);
});

test('failEnds (exam): judging stops at the first fail', () => {
  const r = new JRig(EXAM);
  r.start();
  r.moveTo(r.v.frontAxle.x, COURSE_D.BOX_TOP * r.D + 0.5, 0);
  expect(r.fails()).toEqual(['D-LINE']);
  expect(r.j.ended).toBe(true);
  const n = r.ev.length;
  r.fork(0);
  r.tick(100);
  expect(r.ev.length).toBe(n);
});

test('score: fixes cost 5 each but a pass never drops below 60', () => {
  const w = (id: string) => ({ id, basis: '해석', kind: 'warning' as const, title: id, detail: '', t: 0 });
  const r1 = makeResult([w('W-HEIGHT'), w('W-REDO')], true, 200);
  expect(r1.pass).toBe(true);
  expect(r1.load).toBe(40);
  expect(r1.unload).toBe(50);
  expect(r1.score).toBe(90);
  const all = ['W-HEIGHT', 'W-TILTFWD', 'W-INSERT', 'W-PUSH', 'W-REDO', 'W-DRUMTILT', 'W-BACKFLAT', 'W-PARKAUX'].map(w);
  expect(makeResult(all, true, 200).score).toBe(JUDGE.passFloor);
  expect(makeResult([], false, 100).pass).toBe(false);
});

test('step cost does not depend on where the load is', () => {
  const time = (near: boolean) => {
    const r = new JRig();
    r.start();
    if (near) r.moveTo(r.c.drum.c.x - S / 2 - 0.3 - TIP, r.c.drum.c.z, 0);
    const t0 = performance.now();
    r.tick(600);
    return (performance.now() - t0) / 600;
  };
  time(false);
  const far = time(false);
  const near = time(true);
  expect(near).toBeLessThan(0.5);
  expect(far).toBeLessThan(0.5);
});
