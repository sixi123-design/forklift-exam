/**
 * 파렛트 한 장과 포크: 꽂기·막힘·들기·내려놓기·끌림. 순수 코드, 고정 스텝.
 *
 * 가볍게: 상자끼리 겹침을 재지 않고, 파렛트를 포크 기준 숫자 몇 개(depth·gap·w·yaw)로 바꿔서 판정한다.
 * 좌표: 월드 fwd = (cos h, sin h), left = (sin h, −cos h) (Vehicle과 같음).
 * 포크 기준: u = 앞차축에서 앞으로, w = 왼쪽, y = 위. 날 안쪽 면(백레스트) u = a, 끝 u = a + forkLen.
 * 파렛트 자세: heading = 포크가 들어가는 방향, y = 파렛트 바닥면 높이.
 */
import type { ForkliftSpec } from '../../config/forklift';
import type { P } from '../course/courseGeo';
import type { ForkGeom } from '../mast';
import { DRUM_R, holeSlack, PALLET_DIM, PALLET_H } from './props';

export type Support = 'drum' | 'std' | 'ground';
export type PalletState = 'rest' | 'forks' | 'fallen';
export interface PalletPose {
  x: number;
  z: number;
  heading: number;
  y: number;
}
export interface ForkCtx {
  m: ForkliftSpec;
  axle: P;
  heading: number;
  g: ForkGeom;
  tilt: number;
}
/**
 * 받침 조회 결과: 파렛트 가운데가 (x, z)일 때 밑에 있는 받침.
 * c·heading = 받침 중심·방향 (place 어긋남과 드럼 낙하 판정용, 땅이면 없음)
 */
export interface SupportHit {
  top: number;
  kind: Support;
  c?: P;
  heading?: number;
}
export type LoadEvent =
  | { t: 'pickup'; shortfall: number } // 들리는 순간 백레스트~앞면 (덜 삽입)
  | { t: 'place'; on: Support; dx: number; dz: number; dYaw: number } // 포크가 완전히 빠진 순간, 받침 중심 기준 어긋남
  | { t: 'pushed'; who: 'moving' | 'std'; dist: number } // 이번 스텝에 밀린 거리 (막힌 포크·백레스트·실린 파렛트가 민 것)
  | { t: 'fall' }
  | { t: 'forkGround' } // 포크 아랫면이 땅에 닿은 순간 (LoadSim이 냄, Task 3)
  | { t: 'palletGround' }
  | { t: 'drumTouch' }
  | { t: 'drumTopple' };

const deg = Math.PI / 180;
/** 구멍에 들어갈 수 있는 방향 차 [가정] */
const MAX_YAW = 10 * deg;
/** 닿음 여유 (m) */
export const TOUCH = 0.005;
const S = PALLET_DIM.size;
/** 실은 파렛트 미끄러짐: 나무-강철 마찰 [가정] [강사 검토 2026-12-03] 0.35 유지 (전경 급제동이면 빠지고, 수평은 조금, 후경은 안 밀림) */
export const SLIDE = { mu: 0.35, g: 9.81 };
/** 구멍 바닥·천장 (파렛트 바닥면 기준) */
const FLOOR = PALLET_DIM.bottom;
export const CEIL = PALLET_DIM.bottom + PALLET_DIM.gap;
/** 백레스트 밀림으로 치는 최소 거리 (m): 부동소수 잡음 */
const PUSH_EPS = 1e-6;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** 파렛트를 포크 기준으로: depth = 포크 끝이 파렛트 앞면을 지난 거리, gap = 백레스트~앞면, w = 좌우 어긋남, yaw = 방향 차 */
export function toFork(p: PalletPose, f: ForkCtx): { depth: number; gap: number; w: number; yaw: number } {
  const fx = Math.cos(f.heading);
  const fz = Math.sin(f.heading);
  const dx = p.x - f.axle.x;
  const dz = p.z - f.axle.z;
  const uc = dx * fx + dz * fz;
  const w = dx * fz - dz * fx; // left = (sin h, −cos h)
  // 앞면은 가운데에서 반 변 앞 (방향 차는 10° 안에서만 들어가므로 무시 [가정])
  const front = uc - S / 2;
  return { depth: f.m.a + f.m.forkLen - front, gap: front - f.m.a, w, yaw: wrap(p.heading - f.heading) };
}

/** 포크 아랫면 높이 (u에서). 윗면은 + forkT (끝 0.16m는 얇아지지만 무시 [가정]) */
export function forkBottomAt(g: ForkGeom, m: ForkliftSpec, u: number): number {
  return g.heelY + ((g.tipY - g.heelY) * (u - m.a)) / m.forkLen;
}

/** 포크가 들어간 구간 양 끝 u: 파렛트 앞면(백레스트~앞면 gap) ~ min(포크 끝, 파렛트 뒷면) */
function spanAt(m: ForkliftSpec, gap: number): [number, number] {
  const front = m.a + gap;
  return [Math.max(front, m.a), Math.min(m.a + m.forkLen, front + S)];
}

/** 들어간 구간에서 포크 윗면 최댓값 (곧은 날이라 양 끝 중 하나). 실린 파렛트 바닥 = 이 값 − CEIL */
export function forkTopOver(g: ForkGeom, m: ForkliftSpec, gap: number): number {
  const [u0, u1] = spanAt(m, gap);
  return Math.max(forkBottomAt(g, m, u0), forkBottomAt(g, m, u1)) + m.forkT;
}

interface Pending {
  on: Support;
  c?: P;
  heading?: number;
}

export class Pallet {
  pose: PalletPose;
  state: PalletState = 'rest';
  /** rest일 때 받침 */
  support: Support | null;
  /** 실렸을 때만: 백레스트~앞면 거리 (미끄러지면 늘어남, Task 2) */
  gap = 0;
  /** 포크가 구멍으로 들어와 있음 (막혀서 민 포크는 아님). 완전히 빠지면 풀림 */
  private inserted = false;
  /** 포크에서 내려놓았고 포크가 아직 안 빠짐: 빠지는 순간 place */
  private pending: Pending | null = null;
  /** 포크를 따라 앞으로 미끄러지는 속도 (m/s), 실린 동안만 */
  private sv = 0;
  /** 마지막 step의 포크 (slide가 포크 길이·방향을 알기 위해) */
  private fork: ForkCtx | null = null;

  constructor(
    readonly id: 'moving' | 'std',
    pose: PalletPose,
    support: Support,
  ) {
    this.pose = { ...pose };
    this.support = support;
  }

  /** 받침 높이를 아는 쪽(LoadSim)이 supportAt(x, z) → {top, kind}를 넘김. 사건을 돌려줌 */
  step(f: ForkCtx, moved: { dx: number; dz: number; dh: number }, supportAt: (x: number, z: number) => SupportHit): LoadEvent[] {
    if (this.state === 'fallen') return [];
    this.fork = f;
    const ev: LoadEvent[] = [];
    const fx = Math.cos(f.heading);
    const fz = Math.sin(f.heading);
    let tf = toFork(this.pose, f);

    if (this.state === 'forks') {
      this.follow(f, moved);
    } else {
      if (tf.depth <= 0) {
        // 포크가 완전히 빠짐
        this.inserted = false;
        if (this.pending) ev.push(this.placeEvent(this.pending));
        this.pending = null;
        return ev;
      }
      const fits = this.fits(tf, f);
      const adv = moved.dx * fx + moved.dz * fz;
      const prev = tf.depth - adv;
      // [최종 리뷰 2026-12-03] 구멍에는 앞에서만 들어온다 (지난 스텝에 아직 안 들어왔거나 이번 스텝에 더 들어감).
      // 위 파렛트에 꽂힌 포크를 넘치게 내려 아랫판을 지나 이 구멍 높이로 와도 꽂힌 것이 아님 (백레스트가 밀지 않음)
      if (fits && (prev <= 0 || adv > 0)) this.inserted = true;
      // 막힘: 구멍에 못 들어가는데 더 들이밀면 그만큼 민다 (포크는 파렛트를 통과하지 않음).
      // 이미 구멍에 들어온 포크는 막힘이 아니다 (빠르게 올리거나 기울여 잠깐 천장·바닥을 넘어도 얹힘·백레스트가 맡음)
      const push = tf.depth - Math.max(prev, 0);
      // [5차 2026-12-04] 막힘 밀기에도 부동소수 잡음 문턱 (백레스트 밀림과 같은 PUSH_EPS)
      if (!this.inserted && !fits && push > PUSH_EPS && this.meetsY(tf, f)) {
        this.shove(fx, fz, push);
        ev.push({ t: 'pushed', who: this.id, dist: push });
        tf = toFork(this.pose, f);
      }
      // 백레스트: 앞면이 백레스트를 넘으면 앞으로 민다 (3~5cm 밀림이 정상)
      // 부동소수 잡음(0 거리 밀림 사건)은 무시
      if (this.inserted && -tf.gap > PUSH_EPS) {
        this.shove(fx, fz, -tf.gap);
        // [아스트라 2026-12-03] 백레스트로 민 것도 밀림 (표준 파렛트 밀림 판정이 읽음)
        ev.push({ t: 'pushed', who: this.id, dist: -tf.gap });
        tf = toFork(this.pose, f);
      }
      // 얹힘·끌림: 구멍 속 포크 윗면이 윗판 밑면에 닿아 있으면 포크와 같이 움직인다
      if (this.inserted && tf.depth > 0 && this.forkTop(tf, f) >= this.pose.y + CEIL) this.follow(f, moved);
      else {
        if (this.inserted) this.gap = tf.gap;
        return ev;
      }
    }

    // 높이: 포크 위에 얹혀 있거나 받침 위
    tf = toFork(this.pose, f);
    this.gap = tf.gap;
    const sup = supportAt(this.pose.x, this.pose.z);
    this.pose.y = Math.max(sup.top, this.forkTop(tf, f) - CEIL);
    if (this.pose.y > sup.top + TOUCH) {
      if (this.state === 'rest') {
        this.state = 'forks';
        this.support = null;
        this.pending = null;
        this.sv = 0;
        ev.push({ t: 'pickup', shortfall: tf.gap });
      }
    } else if (this.state === 'forks') {
      // 내려놓음
      this.pose.y = sup.top;
      // 받침이 발자국으로 드럼을 알려 주면(단위 테스트) 가운데가 반지름 밖일 때 떨어짐.
      // LoadSim은 실린 파렛트에 가운데가 반지름 안일 때만 드럼을 알려 주고, 테두리에 걸친 내려놓기는 LoadSim.offRim이 먼저 떨어뜨림 [5차 2026-12-04]
      if (sup.kind === 'drum' && sup.c && Math.hypot(this.pose.x - sup.c.x, this.pose.z - sup.c.z) > DRUM_R) {
        ev.push(this.drop());
        return ev;
      }
      this.state = 'rest';
      this.support = sup.kind;
      this.pending = { on: sup.kind, c: sup.c, heading: sup.heading };
    }
    return ev;
  }

  /**
   * 실린 동안만: 차 가속도 accel(m/s², 앞 +)과 마스트 tilt(+후경)로 gap 갱신.
   * 포크 끝 너머로 중심이 나가면 fall. 포크 위에서만 부를 것 (LoadSim)
   */
  slide(dt: number, accel: number, tilt: number): LoadEvent[] {
    if (this.state !== 'forks' || !this.fork) return [];
    const { mu, g } = SLIDE;
    const aIn = -accel; // 포크를 따라 앞으로 미는 힘 (감속하면 +)
    const lim = g * (mu * Math.cos(tilt) + Math.sin(tilt)); // 버티는 힘 (후경이면 커짐)
    if (aIn > lim) this.sv += (aIn - lim) * dt;
    else this.sv = Math.max(0, this.sv - g * mu * dt);
    const d = this.sv * dt;
    if (d <= 0) return [];
    // 뒤쪽은 백레스트가 막으므로 gap은 줄지 않음 (sv ≥ 0). 자세도 포크를 따라 같이 옮겨 step과 맞춘다
    this.gap += d;
    this.shove(Math.cos(this.fork.heading), Math.sin(this.fork.heading), d);
    if (this.gap + S / 2 > this.fork.m.forkLen) return [this.drop()];
    return [];
  }

  /** 포크가 구멍에 들어와 있음 (LoadSim이 드럼 접촉에서 읽음) */
  forksIn(): boolean {
    return this.inserted;
  }

  /** 바깥(LoadSim)이 떨어뜨림: 드럼에서 밀려남·드럼이 넘어짐. 이미 떨어졌으면 없음 */
  fall(): LoadEvent[] {
    return this.state === 'fallen' ? [] : [this.drop()];
  }

  /** 떨어짐: 포크·받침에서 풀림 */
  private drop(): LoadEvent {
    this.state = 'fallen';
    this.support = null;
    this.inserted = false;
    // [아스트라 2026-12-03] 떨어진 파렛트는 땅에 놓인 것으로 (화면 y 0과 같게: 판정 모양 = 화면 모양)
    this.pose.y = 0;
    return { t: 'fall' };
  }

  /** 들어갈 수 있나: 방향·좌우·높이 (들어간 구간 양 끝에서 포크가 구멍 바닥~천장 사이) */
  private fits(tf: { depth: number; gap: number; w: number; yaw: number }, f: ForkCtx): boolean {
    if (Math.abs(tf.yaw) > MAX_YAW) return false;
    const sl = holeSlack(f.m);
    if (tf.w < sl.min || tf.w > sl.max) return false;
    const floor = this.pose.y + FLOOR;
    const ceil = this.pose.y + CEIL + TOUCH;
    for (const u of this.span(tf, f)) {
      const b = forkBottomAt(f.g, f.m, u);
      if (b < floor || b + f.m.forkT > ceil) return false;
    }
    return true;
  }

  /** 들어간 구간 양 끝 u: 파렛트 앞면 ~ min(포크 끝, 파렛트 뒷면) */
  private span(tf: { gap: number }, f: ForkCtx): [number, number] {
    return spanAt(f.m, tf.gap);
  }

  /** 들어간 구간에서 포크가 파렛트 높이 [y, y + PALLET_H]에 걸리나 (밑·위로 지나가는 포크는 밀지 않음: 드럼 위 파렛트 밑으로 드럼을 찌를 때) */
  private meetsY(tf: { gap: number }, f: ForkCtx): boolean {
    const [u0, u1] = this.span(tf, f);
    const b0 = forkBottomAt(f.g, f.m, u0);
    const b1 = forkBottomAt(f.g, f.m, u1);
    return Math.min(b0, b1) < this.pose.y + PALLET_H && Math.max(b0, b1) + f.m.forkT > this.pose.y;
  }

  /** 들어간 구간에서 포크 윗면 최댓값 */
  private forkTop(tf: { gap: number }, f: ForkCtx): number {
    return forkTopOver(f.g, f.m, tf.gap);
  }

  private shove(fx: number, fz: number, d: number) {
    this.pose.x += fx * d;
    this.pose.z += fz * d;
  }

  /** 차 이동을 그대로 따라감 (앞차축 기준 강체: 옮기고 dh만큼 돌림) */
  private follow(f: ForkCtx, moved: { dx: number; dz: number; dh: number }) {
    const ox = f.axle.x - moved.dx;
    const oz = f.axle.z - moved.dz;
    const rx = this.pose.x - ox;
    const rz = this.pose.z - oz;
    const c = Math.cos(moved.dh);
    const s = Math.sin(moved.dh);
    this.pose.x = f.axle.x + rx * c - rz * s;
    this.pose.z = f.axle.z + rx * s + rz * c;
    this.pose.heading = wrap(this.pose.heading + moved.dh);
  }

  private placeEvent(p: Pending): LoadEvent {
    return {
      t: 'place',
      on: p.on,
      dx: p.c ? this.pose.x - p.c.x : 0,
      dz: p.c ? this.pose.z - p.c.z : 0,
      dYaw: p.heading === undefined ? 0 : wrap(this.pose.heading - p.heading),
    };
  }
}
