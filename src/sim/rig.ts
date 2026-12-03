/**
 * 한 판 리그: 코스 + 차 + 마스트 + 짐 + 판정. 다시 하기는 리그를 통째로 새로 만든다 (6단계).
 * 고정 스텝 하나 = 차 → 마스트 → 짐 → 판정 (화면 DriveScreen.simStep과 골든 런이 같은 순서).
 * 중간 자리(레슨 시작·구간 다시 하기)는 자동 운전을 표시까지 빨리 감아 만든다: 판정 단계도 같이 따라온다.
 */
import { FORKLIFT } from '../config/forklift';
import type { ModeFlags } from '../core/ruleEngine';
import { Autopilot, type Mark } from '../dev/autopilot';
import { buildCourse, type Course } from './course/courseGeo';
import { Judge, type JudgeEvent } from './judge/judge';
import { LoadSim } from './load/loadSim';
import { Mast } from './mast';
import { Vehicle } from './vehicle';

export const RIG_DT = 1 / 60;

export interface Rig {
  c: Course;
  v: Vehicle;
  mast: Mast;
  load: LoadSim;
  judge: Judge;
}

let shared: Course | null = null;
/** 코스는 한 번만 만든다 (치수가 같으면 같은 코스) */
export function course(): Course {
  return (shared ??= buildCourse(FORKLIFT));
}

/** 출발 원위치의 새 판: 포크는 땅, 주차브레이크 걸림, 판정은 신호 전(ready) */
export function makeRig(flags: ModeFlags, c: Course = course()): Rig {
  return { c, v: new Vehicle(FORKLIFT, c.startPose), mast: new Mast(FORKLIFT), load: new LoadSim(c, FORKLIFT), judge: new Judge(c, FORKLIFT, flags) };
}

/** 고정 스텝 하나. pilot이 있으면 입력을 먼저 정함 */
export function stepRig(r: Rig, dt = RIG_DT, pilot?: { control(dt: number): boolean } | null): JudgeEvent[] {
  const { v, mast, load, judge } = r;
  pilot?.control(dt);
  const prev = { x: v.frontAxle.x, z: v.frontAxle.z, heading: v.heading, speed: v.speed };
  v.step(dt);
  mast.step(dt, v.rpm);
  load.step(dt, v, mast, prev);
  return judge.step(dt, v, mast, load);
}

/** 빨리 감기 상한 (s): 표시에 못 닿으면 멈춤 (자동 운전이 막힌 경우 무한 반복 방지) */
const FF_MAX_T = 300;

/**
 * 표시까지 빨리 감기. 저가폰에서 화면이 멈추지 않게 run(예산 ms)으로 나눠 돌린다.
 * 신호를 주고(시계는 모드 플래그대로) 자동 운전이 몰며, 끝나면 자동 운전이 받은 고칠 점을 지운다.
 */
export class FastForward {
  readonly pilot: Autopilot;
  t = 0;
  ok = false;
  done = false;
  constructor(
    readonly r: Rig,
    readonly until: Mark,
    now: () => number = () => performance.now(),
  ) {
    this.now = now;
    r.v.parking = false;
    r.judge.signal();
    this.pilot = new Autopilot(r, {}, { until });
  }
  private now: () => number;
  /** 예산 안에서 돌림. 끝나면 true */
  run(budgetMs = Infinity): boolean {
    if (this.done) return true;
    const t0 = this.now();
    let n = 0;
    while (!this.pilot.done && this.t < FF_MAX_T) {
      stepRig(this.r, RIG_DT, this.pilot);
      this.t += RIG_DT;
      // 시계는 120스텝마다만 봄 (가볍게)
      if (++n % 120 === 0 && this.now() - t0 > budgetMs) return false;
    }
    this.done = true;
    this.ok = this.pilot.done;
    this.r.judge.clearFixes();
    this.r.judge.resetMotion();
    return true;
  }
}
