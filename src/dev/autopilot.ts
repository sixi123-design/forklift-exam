/**
 * 자동 운전: 골든 런·직접 해 보기, 배우기 시범·레슨 시작 자리·구간 다시 하기 (6단계). 실제 Vehicle·Mast·LoadSim을 페달·레버·핸들 입력으로만 몬다.
 * 표시(Mark)는 스텝을 쓰지 않는 이름표: from 표시에서 시작해 until 표시에서 멈출 수 있다 (표시를 더해도 골든 런은 그대로).
 *
 * - 경로는 앞차축 가운데가 지나갈 선(직선·원호)으로 도면 값에서 만든다. 후진은 진행 방향(차 뒤쪽)으로 같은 식.
 * - 핸들: 앞차축은 외바퀴처럼 움직이므로 곡률 κ(진행 방향 왼쪽 +)를 바로 고른다 → 전진 steer = atan(κ·축간), 후진은 부호 반대.
 *   경로 곡률 + 옆 어긋남·방향 어긋남 되먹임. 핸들 손 속도는 제한 (사람이 감는 속도 [가정]).
 * - 순서는 공개문제 작업 순서 그대로 (docs/판정명세_지게차.md 1장). 틀린 판은 PilotPlan으로 일부러 어긋나게.
 * 판정 코드는 이 파일을 모른다 (판정은 화면과 같은 입력만 본다).
 */
import { COURSE_D, type Course } from '../sim/course/courseGeo';
import type { LoadSim } from '../sim/load/loadSim';
import { DRUM_H, PALLET_DIM, PALLET_H } from '../sim/load/props';
import type { Mast } from '../sim/mast';
import type { Gear, Vehicle } from '../sim/vehicle';

export interface PilotRig {
  v: Vehicle;
  mast: Mast;
  load: LoadSim;
  c: Course;
}
export interface PilotPlan {
  /** 후진선 터치를 빼먹음 (→ 실격 3) */
  skipBackLine: boolean;
  /** 세로 통로를 오른쪽 선에 붙여 감 (→ 라인 터치) */
  hitLine: boolean;
  /** 드럼 위 파렛트를 이만큼 덜 꽂고 듦 (m) */
  shortInsert: number;
  /** 중앙에서 왼쪽으로 돎 (→ 실격 3) */
  wrongTurn: boolean;
  /** 배우기 '직진·후진' 시범: 드럼 앞에서 서고 조금 후진한 뒤 끝 */
  backOff: boolean;
  /** 직선 최고 속도 (m/s) */
  vmax: number;
  /** 경로 모양 (m): 3시·9시 링 진입의 가로 통로 옆 위치·회전 반지름, 링 위 반지름. 기본값은 골든 런으로 고른 값 */
  geo: { z1: number; Rt: number; ring: number; z1r: number; Rt2: number; ringR: number };
}
// 골든 런으로 고른 값 (둘레 ±0.1m·반지름 ±0.2m 바꿔도 합격하는 가운데) [가정 2026-12-04]
export const DEFAULT_GEO: PilotPlan['geo'] = { z1: 0, Rt: 2, ring: 9.65, z1r: 0.25, Rt2: 2, ringR: 9.6 };
export const DEFAULT_PLAN: PilotPlan = { backOff: false, skipBackLine: false, hitLine: false, shortInsert: 0, wrongTurn: false, vmax: 1.6, geo: DEFAULT_GEO };

const deg = Math.PI / 180;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** 경로 표본: 위치, 진행 방향 ψ (heading과 같은 식: (cos ψ, sin ψ)), 곡률 κ (진행 왼쪽 +, 왼쪽으로 돌면 ψ가 줄어듦), 누적 길이 */
interface Pt {
  x: number;
  z: number;
  psi: number;
  k: number;
  s: number;
}
const DS = 0.02;

/** 거북이 경로: 지금 자리·방향에서 직선과 원호를 이어 붙인다 */
export class PathB {
  pts: Pt[];
  constructor(x: number, z: number, psi: number) {
    this.pts = [{ x, z, psi, k: 0, s: 0 }];
  }
  get end(): Pt {
    return this.pts[this.pts.length - 1];
  }
  line(len: number): this {
    const e = this.end;
    const n = Math.max(1, Math.ceil(Math.abs(len) / DS));
    const c = Math.cos(e.psi);
    const s = Math.sin(e.psi);
    for (let i = 1; i <= n; i++) {
      const d = (len * i) / n;
      this.pts.push({ x: e.x + c * d, z: e.z + s * d, psi: e.psi, k: 0, s: e.s + Math.abs(d) });
    }
    return this;
  }
  /** (x, z)까지 곧게 (지금 방향 그대로, 앞으로 남은 거리만큼) */
  lineTo(x: number, z: number): this {
    const e = this.end;
    return this.line((x - e.x) * Math.cos(e.psi) + (z - e.z) * Math.sin(e.psi));
  }
  /** 반지름 R로 dpsi만큼 돎 (dpsi < 0 = 왼쪽) */
  arc(R: number, dpsi: number): this {
    const e = this.end;
    const left = dpsi < 0;
    // 왼쪽 = (sin ψ, −cos ψ)
    const lx = Math.sin(e.psi);
    const lz = -Math.cos(e.psi);
    const cx = e.x + (left ? lx : -lx) * R;
    const cz = e.z + (left ? lz : -lz) * R;
    const rx = e.x - cx;
    const rz = e.z - cz;
    const n = Math.max(1, Math.ceil((Math.abs(dpsi) * R) / DS));
    const k = left ? 1 / R : -1 / R;
    for (let i = 1; i <= n; i++) {
      const a = (dpsi * i) / n;
      const c = Math.cos(a);
      const s = Math.sin(a);
      this.pts.push({ x: cx + rx * c - rz * s, z: cz + rx * s + rz * c, psi: e.psi + a, k, s: e.s + Math.abs(a) * R });
    }
    return this;
  }
}

type Task = { name: string; f: (dt: number) => boolean; mark?: Mark };

/**
 * 구간 표시 (작업 순서 그대로):
 * drumFront 드럼 앞 포크 끝 1m에 섬 · loaded 들고 틸트 뒤로 · fwdStart 전진 코스 출발 자리 · stubFront 하차 통로 표준 파렛트 앞 ·
 * reloadReady 후진선 터치 뒤 포크를 구멍 높이로 · revStart 다시 상차해 후진 기어 · boxBack 후진 코스를 돌아 출발 구역에 섬 · end 끝
 */
export type Mark = 'drumFront' | 'loaded' | 'fwdStart' | 'stubFront' | 'reloadReady' | 'revStart' | 'boxBack' | 'end';
export const MARKS: readonly Mark[] = ['drumFront', 'loaded', 'fwdStart', 'stubFront', 'reloadReady', 'revStart', 'boxBack', 'end'];
/** 이 표시에서 시작해(차가 그 자리에 있어야 함) until 표시에서 멈춤 */
export interface PilotRange {
  from?: Mark;
  until?: Mark;
}

export class Autopilot {
  readonly plan: PilotPlan;
  readonly log: string[] = [];
  private tasks: Task[] = [];
  private i = 0;
  private t = 0;
  private st: Record<string, number> = {};
  /** 경로 따라가기 상태 */
  private path: Pt[] | null = null;
  private pi = 0;
  /** 여기(작업 번호)에 오면 끝 (until 표시) */
  private end: number;

  constructor(
    readonly rig: PilotRig,
    plan: Partial<PilotPlan> = {},
    range: PilotRange = {},
  ) {
    this.plan = { ...DEFAULT_PLAN, ...plan, geo: { ...DEFAULT_GEO, ...plan.geo } };
    this.build();
    const at = (m: Mark) => this.tasks.findIndex((t) => t.mark === m);
    this.end = range.until && at(range.until) >= 0 ? at(range.until) : this.tasks.length;
    if (range.from && at(range.from) >= 0) this.i = at(range.from);
    this.skipMarks();
  }

  get done(): boolean {
    return this.i >= this.end;
  }
  /** 이 표시가 이번 판 작업에 있나 (틀린 판은 중간에 끝남) */
  has(m: Mark): boolean {
    return this.tasks.some((t) => t.mark === m);
  }
  /** 표시는 스텝을 쓰지 않고 지나감 */
  private skipMarks() {
    while (this.i < this.end && this.tasks[this.i].mark) this.i++;
  }
  get task(): string {
    return this.tasks[this.i]?.name ?? 'done';
  }

  /** 매 sim 스텝 전에 부름: 입력을 정함. 다 끝나면 true */
  control(dt: number): boolean {
    const { v, mast } = this.rig;
    if (this.done) {
      this.pedals(0);
      mast.input.lift = 0;
      mast.input.tilt = 0;
      return true;
    }
    const tk = this.tasks[this.i];
    this.t += dt;
    if (tk.f(dt)) {
      this.log.push(`${this.t.toFixed(1)}s ${tk.name} · 차 (${v.frontAxle.x.toFixed(2)}, ${v.frontAxle.z.toFixed(2)}) · 포크 ${mast.lift.toFixed(2)}`);
      this.i++;
      this.st = {};
      this.path = null;
      mast.input.lift = 0;
      mast.input.tilt = 0;
      this.skipMarks();
    }
    return this.done;
  }

  // ---------- 손발 ----------
  /** 목표 속도 (부호 없음, 기어 방향으로). 0이면 브레이크 끝까지 */
  private pedals(want: number) {
    const v = this.rig.v;
    const cur = Math.abs(v.speed);
    if (want < 0.01) {
      v.input.accel = 0;
      v.input.brake = 1;
      return;
    }
    const vmax = v.gear === 'R' ? v.p.vRev : v.p.vFwd;
    if (cur > want + 0.08) {
      v.input.accel = 0;
      v.input.brake = 0.5 + Math.min(0.5, (cur - want) * 1.2);
    } else {
      v.input.brake = 0;
      v.input.accel = clamp(Math.sqrt(want / vmax) + 1.2 * (want - cur), 0, 1);
    }
  }
  /** 바퀴 각을 target 쪽으로 (손 속도 제한) */
  private steerTo(target: number, dt: number) {
    const v = this.rig.v;
    const t = clamp(target, -v.m.maxSteer, v.m.maxSteer);
    // [가정] 끝↔끝 4바퀴를 약 2초에 감는 손: 바퀴 각 약 90°/s
    const max = 90 * deg * dt;
    const d = clamp(t - v.steer, -max, max);
    v.input.wheelDelta = d * v.steerRatio;
  }
  /** 리프트를 y로 (true = 닿음). 'ground'면 포크가 땅에 닿을 때까지 */
  private liftTo(y: number | 'ground'): boolean {
    const { mast, load } = this.rig;
    if (y === 'ground') {
      mast.input.lift = -1;
      return load.forkOnGround || mast.onGround;
    }
    const e = y - mast.lift;
    if (Math.abs(e) < 0.004) {
      mast.input.lift = 0;
      return true;
    }
    mast.input.lift = clamp(e * 30, -1, 1);
    return false;
  }
  private tiltTo(a: number): boolean {
    const mast = this.rig.mast;
    const e = a - mast.tilt;
    if (Math.abs(e) < 0.2 * deg || (mast.atEnd && Math.sign(mast.input.tilt) === Math.sign(e))) {
      mast.input.tilt = 0;
      return true;
    }
    mast.input.tilt = clamp(e * 25, -1, 1);
    return false;
  }

  // ---------- 동작 ----------
  private add(name: string, f: (dt: number) => boolean) {
    this.tasks.push({ name, f });
  }
  private mark(m: Mark) {
    this.tasks.push({ name: `#${m}`, f: () => true, mark: m });
  }
  /** 서서 기어 바꾸기 */
  private gear(g: Gear) {
    this.add(`기어 ${g}`, () => {
      const v = this.rig.v;
      this.pedals(0);
      this.steerTo(v.steer, 1);
      return Math.abs(v.speed) < 0.01 && v.setGear(g);
    });
  }
  /** 서서 포크 맞추기 (lift·tilt 동시) */
  private fork(name: string, lift: number | 'ground' | null, tilt: number | null, hold = 0) {
    this.add(name, (dt) => {
      this.pedals(0);
      const a = lift === null ? true : this.liftTo(lift);
      const b = tilt === null ? true : this.tiltTo(tilt);
      if (a && b) this.st.h = (this.st.h ?? 0) + dt;
      return a && b && (this.st.h ?? 0) >= hold;
    });
  }
  /** 경로 따라가기 (dir 1 전진, −1 후진). 가는 동안 포크도 맞춤 */
  private follow(name: string, mk: () => PathB, dir: 1 | -1, vmax = this.plan.vmax, lift: number | null = null, tilt: number | null = null) {
    this.add(name, (dt) => {
      if (!this.path) {
        this.path = mk().pts;
        this.pi = 0;
      }
      const fl = lift === null ? true : this.liftTo(lift);
      const ft = tilt === null ? true : this.tiltTo(tilt);
      const arrived = this.track(dt, dir, vmax);
      return arrived && fl && ft;
    });
  }
  /** 곧게 (처음 방향 그대로) 남은 거리 rem()이 0이 될 때까지. 섬 때까지 true 아님 */
  private creep(name: string, dir: 1 | -1, want: number, rem: () => number) {
    this.add(name, (dt) => {
      const v = this.rig.v;
      if (!this.path) {
        const ph = dir > 0 ? v.heading : v.heading + Math.PI;
        this.path = new PathB(v.frontAxle.x, v.frontAxle.z, ph).line(30).pts;
        this.pi = 0;
      }
      this.steerPath(dt, dir);
      const r = rem();
      const stop = (v.speed * v.speed) / (2 * 3.0);
      if (this.st.b || r - stop <= 0) {
        this.st.b = 1;
        this.pedals(0);
        return Math.abs(v.speed) < 0.005;
      }
      this.pedals(Math.min(want, Math.max(0.12, Math.sqrt(2 * 1.0 * r))));
      return false;
    });
  }

  /** 경로 위 가장 가까운 점을 찾고 핸들을 맞춤 (곡률 앞먹임 + 옆·방향 어긋남 되먹임). 그 점 번호 */
  private steerPath(dt: number, dir: 1 | -1): number {
    const v = this.rig.v;
    const P = this.path!;
    const a = v.frontAxle;
    let best = this.pi;
    let bd = Infinity;
    for (let j = this.pi; j < Math.min(P.length, this.pi + 150); j++) {
      const d = (P[j].x - a.x) ** 2 + (P[j].z - a.z) ** 2;
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    this.pi = best;
    const p = P[best];
    // 진행 방향 (후진이면 차 뒤쪽)
    const ph = dir > 0 ? v.heading : v.heading + Math.PI;
    const nx = Math.sin(p.psi);
    const nz = -Math.cos(p.psi);
    const e = (a.x - p.x) * nx + (a.z - p.z) * nz;
    const eh = Math.cos(ph) * nx + Math.sin(ph) * nz; // + = 경로보다 왼쪽을 봄
    // 곡률은 조금 앞에서 읽음 (핸들 손이 늦는 만큼)
    const ahead = P[Math.min(P.length - 1, best + Math.round(0.25 / DS))];
    const steer = Math.atan((ahead.k - 2.0 * e - 2.8 * eh) * v.m.wheelbase);
    const target = dir > 0 ? steer : -steer;
    this.steerTo(target, dt);
    this.st.lag = Math.abs(target - v.steer);
    return best;
  }

  /** 경로 따라가기 한 스텝. 끝에 서면 true */
  private track(dt: number, dir: 1 | -1, vmax: number): boolean {
    const v = this.rig.v;
    const P = this.path!;
    const best = this.steerPath(dt, dir);
    const end = P[P.length - 1];
    const rem = end.s - P[best].s;
    // 속도: 남은 거리, 앞 2m의 곡률, 핸들이 덜 감긴 정도
    let kmax = 0;
    for (let j = best; j < Math.min(P.length, best + Math.round(2.0 / DS)); j += 5) kmax = Math.max(kmax, Math.abs(P[j].k));
    let want = Math.min(vmax, kmax > 0.5 ? 0.45 : kmax > 0.15 ? 0.8 : vmax, Math.sqrt(2 * 0.9 * Math.max(0, rem)));
    if ((this.st.lag ?? 0) > 12 * deg) want = Math.min(want, 0.2);
    if (rem < 0.02 || best >= P.length - 2) {
      this.pedals(0);
      return Math.abs(v.speed) < 0.005;
    }
    this.pedals(Math.max(want, 0.1));
    return false;
  }

  // ---------- 한 판 ----------
  private build() {
    const { c, load } = this.rig;
    const m = this.rig.v.m;
    const D = c.D;
    const S = PALLET_DIM.size;
    const plan = this.plan;
    const drum = c.drum.c;
    const std = c.stdPallet.c;
    const zBox = drum.z;
    const holeOnDrum = DRUM_H + PALLET_DIM.bottom + (PALLET_DIM.gap - m.forkT) / 2;
    const holeOnStd = PALLET_H + PALLET_DIM.bottom + (PALLET_DIM.gap - m.forkT) / 2;
    const gapTo = (p: { x: number; z: number }) => {
      const v = this.rig.v;
      return (p.x - v.frontAxle.x) * Math.cos(v.heading) + (p.z - v.frontAxle.z) * Math.sin(v.heading) - S / 2 - m.a;
    };
    const mv = load.moving;
    const geo = plan.geo;
    const ring = geo.ring;
    const x0Fwd = -1.5; // 전진 코스 출발 자리 (드럼에서 물러난 곳): 뒷바퀴가 출발선 13cm 앞

    // 1. 출발: 포크 20~30cm 수평 → 전진
    this.add('주차브레이크 풀기', () => {
      this.rig.v.parking = false;
      return true;
    });
    this.fork('포크 25cm 수평', 0.25, 0);
    this.gear('F');
    // 2. 드럼 앞 (파렛트 앞면에서 포크 끝 1m)까지 가며 구멍 높이로
    this.follow('드럼 앞으로', () => new PathB(this.rig.v.frontAxle.x, zBox, 0).lineTo(drum.x - S / 2 - 1.0 - m.a - m.forkLen, zBox), 1, plan.vmax);
    this.mark('drumFront');
    if (plan.backOff) {
      this.gear('R');
      const x1 = drum.x - S / 2 - 1.0 - m.a - m.forkLen - 1.2;
      this.creep('조금 후진', -1, 0.5, () => this.rig.v.frontAxle.x - x1);
      this.mark('end');
      return;
    }
    this.fork('구멍 높이', holeOnDrum, 0);
    this.creep('꽂기', 1, 0.35, () => gapTo(mv.pose) - 0.005 - plan.shortInsert);
    this.fork('들기', holeOnDrum + 0.08, 4 * deg);
    this.mark('loaded');
    // 3. 후진·정지 → 포크 20~30cm
    this.gear('R');
    this.creep('드럼에서 물러남', -1, 0.6, () => this.rig.v.frontAxle.x - (drum.x - S / 2 - 0.3 - m.a - m.forkLen - 0.5));
    this.fork('포크 25cm', 0.25, null);
    this.creep('전진 코스 자리로', -1, 0.9, () => this.rig.v.frontAxle.x - x0Fwd);
    this.gear('F');
    this.mark('fwdStart');

    // 4. 전진 코스: 박스 → 개구부 → 세로 통로 북진 → 중앙 우회전 → 3시 → 링 → 12시 → 스텁
    const xN = plan.hitLine ? 0.95 : 0.3;
    const R1 = 1.8;
    const Rc = 1.2;
    const WRONG_R = 1.6;
    const z1 = geo.z1;
    const Rt = geo.Rt;
    const Xt = Math.sqrt((ring - Rt) ** 2 - (z1 - Rt) ** 2);
    const aT = Math.atan2(z1 - Rt, Xt);
    const Rs = 2;
    const zS = -Math.sqrt((ring + Rs) ** 2 - Rs ** 2);
    const aL = Math.atan2(zS, Rs);
    this.follow(
      '전진 코스',
      () => {
        const p = new PathB(x0Fwd, zBox, 0).lineTo(xN - R1, zBox).arc(R1, -Math.PI / 2);
        // 틀린 판: 중앙에서 왼쪽(서쪽)으로 크게 돌아 선은 안 밟고 길만 틀림
        if (plan.wrongTurn) {
          // 세로 통로 왼쪽으로 옮겨 붙고 (뒤가 오른쪽으로 쓸리므로) 왼쪽으로 돎
          const sw = Math.acos(1 - 0.5 / (2 * 5));
          return p.lineTo(xN, 5).arc(5, -sw).arc(5, sw).lineTo(xN - 0.5, WRONG_R - 0.2).arc(WRONG_R, -Math.PI / 2).line(5);
        }
        return p
          .lineTo(xN, z1 + Rc)
          .arc(Rc, Math.PI / 2)
          .lineTo(Xt, z1)
          .arc(Rt, aT - Math.PI / 2)
          .arc(ring, aL - aT)
          .arc(Rs, -aL)
          .lineTo(0, std.z + S / 2 + m.a + 1.2);
      },
      1,
      plan.vmax,
      0.27,
      2 * deg,
    );
    if (plan.wrongTurn) return;
    this.mark('stubFront');

    // 5. 하차: 틸트 수평 먼저, 그다음 높이 → 표준 파렛트 위까지 → 내려놓기 → 후진
    this.fork('틸트 수평·높이', 0.3, 0);
    this.creep('표준 파렛트 위로', 1, 0.35, () => (this.rig.v.frontAxle.z - (std.z + S / 2 + m.a + mv.gap)) );
    this.fork('내려놓기', holeOnStd, null, 0.3);
    this.gear('R');
    const bz = -Math.sqrt(COURSE_D.RING_IN ** 2 - COURSE_D.LANE ** 2) * D;
    if (!plan.skipBackLine) {
      this.creep('후진선까지 후진', -1, 0.9, () => bz + this.rig.mast.geom.tipX - this.rig.v.frontAxle.z);
      // 6. 후진선 터치: 중립 → 앞으로 숙여 포크 끝을 내려 대고 2초 [강사 검토 2026-12-04: 정지 → 중립 → 틸트 앞 → 내림]
      this.gear('N');
      this.fork('앞으로 숙이기', null, -3 * deg);
      this.fork('후진선 터치', 'ground', null, 2);
      this.fork('포크 들기', holeOnStd, 0);
    } else {
      this.creep('조금 후진', -1, 0.6, () => std.z + S / 2 + m.a + 2.0 - this.rig.v.frontAxle.z);
    }
    this.mark('reloadReady');
    // 7. 다시 전진해 상차
    this.gear('F');
    this.creep('다시 꽂기', 1, 0.6, () => gapTo(mv.pose) - 0.005);
    this.fork('다시 들기', holeOnStd + 0.08, 4 * deg);
    this.gear('R');
    this.mark('revStart');

    // 8. 후진 코스: 세로 통로 남쪽 → 중앙에서 서쪽 → 9시 → 링 → 6시 → 개구부 → 박스 (진행 방향 기준 경로)
    const ringR = geo.ringR;
    const Rt2 = geo.Rt2;
    const z1r = geo.z1r;
    const Xt2 = Math.sqrt((ringR - Rt2) ** 2 - (z1r - Rt2) ** 2);
    const aT2 = Math.atan2(-(z1r - Rt2), -Xt2); // 9시 쪽 접점 (3시를 180° 돌린 자리)
    const Rs2 = 1.5;
    const zS2 = Math.sqrt((ringR + Rs2) ** 2 - Rs2 ** 2);
    const aL2 = Math.atan2(zS2, -Rs2);
    const Rb = 1.5;
    const sh = Math.acos(1 - 0.3 / (2 * 5));
    this.follow(
      '후진 코스',
      () => {
        const v = this.rig.v;
        return new PathB(v.frontAxle.x, v.frontAxle.z, Math.PI / 2)
          .lineTo(v.frontAxle.x, -9.6)
          .arc(5, sh)
          .arc(5, -sh)
          .lineTo(-0.3, -0.3 - Rc)
          .arc(Rc, Math.PI / 2)
          .lineTo(-Xt2, -z1r)
          .arc(Rt2, aT2 - Math.PI / 2 - Math.PI)
          .arc(ringR, aL2 - aT2)
          .arc(Rs2, Math.PI - aL2)
          .lineTo(0, zBox - Rb)
          .arc(Rb, Math.PI / 2);
      },
      -1,
      plan.vmax,
      0.27,
      2 * deg,
    );
    this.gear('F');
    this.mark('boxBack');
    // 9. 드럼 위에 내려놓기: 무릎 위~눈높이로 들고, 틸트는 미리 수평
    this.fork('드럼 높이로·틸트 수평', DRUM_H + 0.12, 0);
    this.creep('드럼 위로', 1, 0.5, () => drum.x - (this.rig.v.frontAxle.x + m.a + mv.gap + S / 2));
    this.fork('드럼에 내려놓기', holeOnDrum, null, 0.3);
    this.gear('R');
    this.creep('포크 빼기', -1, 0.5, () => this.rig.v.frontAxle.x - (drum.x - S / 2 - 0.3 - m.a - m.forkLen));
    this.fork('포크 25cm', 0.25, null);
    // 10. 주차보조선까지 후진 → 포크 내려놓기
    const home = c.startPose.frontAxle;
    this.creep('원위치로', -1, plan.vmax, () => this.rig.v.frontAxle.x - home.x);
    this.fork('포크 수평으로 내려놓기', 'ground', 0, 1);
    this.gear('N');
    this.add('주차브레이크 걸기', () => {
      this.rig.v.parking = true;
      return true;
    });
    this.mark('end');
  }
}
