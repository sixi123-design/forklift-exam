/**
 * 짐 시뮬: 옮길 파렛트(드럼 위)·표준 파렛트·드럼통을 차·마스트에 맞춰 한 스텝씩. 사건은 events에 모은다.
 *
 * 가볍게 (앱 주인 2026-12-03): 매 스텝 상자끼리 겹침을 재지 않는다.
 * 포크 끝과 물체 중심 거리 제곱이 GATE² 이하일 때만 접촉을 계산한다. 실은 파렛트는 따라가기·미끄러짐만.
 * 좌표: 월드 fwd = (cos h, sin h), left = (sin h, −cos h). 포크 기준 u 앞, w 왼쪽.
 */
import type { ForkliftSpec } from '../../config/forklift';
import type { Course, P } from '../course/courseGeo';
import type { Mast } from '../mast';
import { LOADED_BRAKE, type Vehicle } from '../vehicle';
import { Drum } from './drum';
import { CEIL, forkBottomAt, Pallet, toFork, TOUCH, type ForkCtx, type LoadEvent, type PalletPose, type SupportHit } from './pallet';
import { DRUM_H, DRUM_R, PALLET_DIM, PALLET_H } from './props';

/** 접촉을 계산하는 거리 (m): 포크 끝 ~ 물체 중심 [가정] 포크 1.07m + 파렛트 반 변보다 넉넉히. 포크를 바꾸면 'gate covers the farthest contact' 테스트가 지켜 봄 [아스트라 2026-12-03] */
export const GATE = 2;
const GATE2 = GATE * GATE;
/** 백레스트(포크 날 안쪽 면) 두께 (m) [가정]: 두 날 사이로 드럼통이 들어오면 여기에 닿음 */
export const BACKREST_T = 0.05;
/** 포크가 땅에 닿음 (m), Mast.onGround와 같은 값 */
const FORK_GROUND = 0.005;
/** 표준 파렛트를 한 스텝에 밀 수 있는 양 = 실린 파렛트가 이번 스텝 fwd로 나간 만큼 + 이 여유 (m) [가정] 부동소수 여유 */
const PUSH_SLACK = 0.001;
const S = PALLET_DIM.size;
const H = S / 2;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

interface Pen {
  pen: number;
  /** 원을 미는 방향 (사각형 로컬) */
  nu: number;
  nw: number;
  /** 사각형에서 원에 가장 가까운 점의 u */
  qu: number;
}

/** 사각형 [u0,u1]×[w0,w1]과 원(가운데 cu,cw, 반지름 r)의 2D 파고든 깊이 (로컬 좌표). 안 닿으면 null */
function rectCircle(cu: number, cw: number, u0: number, u1: number, w0: number, w1: number, r: number): Pen | null {
  const qu = clamp(cu, u0, u1);
  const qw = clamp(cw, w0, w1);
  const du = cu - qu;
  const dw = cw - qw;
  const d = Math.hypot(du, dw);
  if (d >= r) return null;
  if (d > 1e-9) return { pen: r - d, nu: du / d, nw: dw / d, qu };
  // 원 가운데가 사각형 안: 앞(+u)으로 밀린 것으로
  return { pen: r + Math.min(cu - u0, u1 - cu, cw - w0, w1 - cw), nu: 1, nw: 0, qu };
}

/** 정사각형(한 변 S, 방향 h)을 방향 d(단위)로 투영한 반 길이 */
const halfAlong = (h: number, d: P) => H * (Math.abs(Math.cos(h) * d.x + Math.sin(h) * d.z) + Math.abs(Math.sin(h) * d.x - Math.cos(h) * d.z));

export class LoadSim {
  readonly moving: Pallet;
  readonly std: Pallet;
  readonly drum: Drum;
  /** 판 전체 기록 (4단계가 읽음) */
  readonly events: LoadEvent[] = [];
  /** 실었을 때 차 제동 배율 (기본 LOADED_BRAKE = 1). 테스트·무거운 짐 모드가 바꿈 */
  loadedBrake = LOADED_BRAKE;
  /** 테스트용: 이번 스텝에 접촉 계산을 한 물체 수 */
  checked = 0;
  /** 지난 스텝 포크가 땅에 닿아 있었나 (null = 아직 모름: 출발 때 땅에 놓인 포크는 사건 아님) */
  private forkLow: boolean | null = null;
  /** 마지막 step의 포크 (carriedPose가 좌우 어긋남·방향 차를 읽기 위해) */
  private lastCtx: ForkCtx | null = null;

  constructor(
    c: Course,
    private readonly m: ForkliftSpec,
  ) {
    this.drum = new Drum({ ...c.drum.c }, c.drum.r);
    // 드럼 위 파렛트는 heading 0 (courseView와 같음)
    this.moving = new Pallet('moving', { x: c.drum.c.x, z: c.drum.c.z, heading: 0, y: DRUM_H }, 'drum');
    this.std = new Pallet('std', { x: c.stdPallet.c.x, z: c.stdPallet.c.z, heading: c.stdPallet.heading, y: 0 }, 'ground');
  }

  step(dt: number, v: Vehicle, mast: Mast, prev: { x: number; z: number; heading: number; speed: number }): void {
    this.checked = 0;
    const ev: LoadEvent[] = [];
    const m = this.m;
    const axle = v.frontAxle;
    const h = v.heading;
    const fwd = { x: Math.cos(h), z: Math.sin(h) };
    const g = mast.geom;
    const f: ForkCtx = { m, axle: { ...axle }, heading: h, g, tilt: mast.tilt };
    this.lastCtx = f;
    const moved = { dx: axle.x - prev.x, dz: axle.z - prev.z, dh: wrap(h - prev.heading) };
    const tip = { x: axle.x + fwd.x * (m.a + m.forkLen), z: axle.z + fwd.z * (m.a + m.forkLen) };
    const near = (p: P) => (p.x - tip.x) ** 2 + (p.z - tip.z) ** 2 <= GATE2;
    const mv = this.moving;
    const std = this.std;
    const wasCarried = mv.state === 'forks';
    const mv0 = { x: mv.pose.x, z: mv.pose.z };

    // 1. 옮길 파렛트: 실렸으면 따라가기 → 미끄러짐, 아니면 가까울 때만
    if (mv.state === 'forks') {
      const y0 = mv.pose.y;
      ev.push(...mv.step(f, moved, this.supportFor(mv)));
      ev.push(...mv.slide(dt, (v.speed - prev.speed) / dt, mast.tilt));
      ev.push(...this.offRim(mv, y0));
      this.checked++;
    } else if (mv.state === 'rest' && near(mv.pose)) {
      ev.push(...mv.step(f, moved, this.supportFor(mv)));
      ev.push(...this.offDrum(mv));
      this.checked++;
    }

    // 2. 표준 파렛트: 실린 파렛트가 표준 파렛트 윗면보다 낮으면 fwd 방향 겹친 만큼 밀고, 포크 날과도 본다
    // [5차 2026-12-04] 표준 파렛트 위에 놓인 파렛트에 포크가 꽂혀 있으면 포크는 위 파렛트 아랫판에 막혀 표준 파렛트에 안 닿음
    // (너무 내린 채 앞으로 가도 표준 파렛트가 밀리지 않음. 3차 최종 검토에서 넘긴 것)
    const shielded = mv.state === 'rest' && mv.support === 'std' && mv.forksIn();
    if (std.state !== 'fallen' && near(std.pose)) {
      const s0 = { x: std.pose.x, z: std.pose.z };
      if (mv.state === 'forks' && mv.pose.y < std.pose.y + PALLET_H) {
        // 실린 파렛트가 이번 스텝 fwd로 나간 거리 (차 이동 + 미끄러짐)
        const adv = (mv.pose.x - mv0.x) * fwd.x + (mv.pose.z - mv0.z) * fwd.z;
        ev.push(...this.pushStd(fwd, axle, adv));
      }
      if (!shielded) ev.push(...std.step(f, moved, this.supportFor(std)));
      ev.push(...this.offDrum(std));
      this.checked++;
      // [아스트라 2026-12-03] 표준 파렛트가 밀리면 그 위에 놓인 파렛트도 같이 (받침이 빠져 공중에 남지 않게)
      if (mv.state === 'rest' && mv.support === 'std') {
        mv.pose.x += std.pose.x - s0.x;
        mv.pose.z += std.pose.z - s0.z;
      }
    }

    // 3. 드럼통: 포크 날·백레스트·실린 파렛트가 드럼 높이 아래로 원기둥에 파고든 깊이 (위에 놓인 파렛트는 받침이라 접촉 아님)
    const drum = this.drum;
    if (!drum.toppled && near(drum.c)) {
      this.checked++;
      const hit = this.drumPen(f, fwd);
      ev.push(...drum.hit(hit.pen, hit.along));
      if (drum.toppled) for (const p of [mv, std]) if (p.state === 'rest' && p.support === 'drum') ev.push(...p.fall());
    }
    if (drum.active) drum.step(dt);

    // 4. 땅에 닿음
    // [최종 리뷰 2026-12-03] 놓인 파렛트 구멍에 꽂힌 포크는 아랫판에 얹혀 멈춤 (sim 포크는 판을 지나 내려가도 땅에 닿은 것 아님).
    // 그 채로 빼면 그때 땅에 떨어짐 → 그 순간 forkGround
    const inside = [mv, std].some((p) => p.state === 'rest' && p.forksIn());
    const low = g.lowY <= FORK_GROUND && !inside;
    if (low && this.forkLow === false) ev.push({ t: 'forkGround' });
    this.forkLow = low;
    if (wasCarried && mv.state === 'rest' && mv.pose.y <= 0) ev.push({ t: 'palletGround' });

    v.brakeScale = mv.state === 'forks' ? this.loadedBrake : 1;
    this.events.push(...ev);
  }

  /**
   * 렌더용: 보간한 차·마스트 값으로 실린 파렛트 자세. 화면에서는 바닥 가운데를 축으로 마스트 틸트만큼 기울이므로
   * [최종 리뷰 2026-12-03] 윗판 밑면이 포크 윗면 선(마스트 축 기준으로 기운 날)에 얹히게 놓는다:
   * 파렛트 가운데 u의 포크 윗면 높이 − CEIL·cos t, 앞으로 CEIL·sin t. 틸트 0이면 sim 자세와 같음 (판정 y는 sim 그대로, 보수적)
   */
  carriedPose(axle: P, heading: number, lift: number, tilt: number): PalletPose | null {
    const mv = this.moving;
    if (mv.state !== 'forks') return null;
    const m = this.m;
    // 실린 동안 좌우 어긋남·방향 차는 그대로 (차와 같이 움직임). 지난 sim 자세에서 읽음
    const last = this.lastCtx;
    if (!last) return null;
    const rel = toFork(mv.pose, last);
    const fx = Math.cos(heading);
    const fz = Math.sin(heading);
    const uc = m.a + mv.gap + H;
    // 포크 윗면 선: 마스트 축(px, py) 기준 로컬 (X, Y) → u = px + X·c − Y·s, y = py + X·s + Y·c (forkGeom·forkliftView와 같음)
    const { x: px, y: py } = m.mastPivot;
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    const Y = lift - py + m.forkT;
    const X = (uc - px + Y * s) / c;
    const top = py + X * s + Y * c;
    const u = uc + CEIL * s;
    return {
      x: axle.x + fx * u + fz * rel.w,
      z: axle.z + fz * u - fx * rel.w,
      heading: wrap(heading + rel.yaw),
      y: top - CEIL * c,
    };
  }

  /**
   * 받침 조회 (자기 자신은 뺌). 우선순위: 드럼 → 표준 파렛트 → 땅.
   * 드럼: 놓인 파렛트는 발자국이 드럼 윗면에 걸쳐 있으면 드럼 (중심이 반지름 밖이면 떨어뜨림), 실린 파렛트는 중심이 반지름 안일 때만.
   * 실린 파렛트가 받침 윗면보다 낮으면 받침이 아니라 옆에서 닿은 것 → 건너뜀 (드럼·표준 파렛트로 뛰어오르지 않음)
   */
  private supportFor(self: Pallet): (x: number, z: number) => SupportHit {
    const below = (top: number) => self.state === 'forks' && self.pose.y < top - TOUCH;
    return (x, z) => {
      const d = this.drum;
      // [최종 리뷰 2026-12-03] 실린 파렛트는 가운데가 드럼 반지름 안일 때만 얹힘 (밖이면 옆 접촉: drumPen). 놓인 파렛트는 발자국 (밀려 가운데가 나가면 떨어짐)
      const reach = self.state === 'forks' ? DRUM_R : DRUM_R + H;
      if (!d.toppled && !below(DRUM_H) && Math.hypot(x - d.c.x, z - d.c.z) < reach)
        return { top: DRUM_H, kind: 'drum', c: d.c, heading: 0 };
      const s = this.std;
      if (self !== s && s.state === 'rest' && !below(s.pose.y + PALLET_H)) {
        const dx = x - s.pose.x;
        const dz = z - s.pose.z;
        const c = Math.cos(s.pose.heading);
        const sn = Math.sin(s.pose.heading);
        if (Math.abs(dx * c + dz * sn) < H && Math.abs(dx * sn - dz * c) < H)
          // [아스트라 2026-12-03] 하차 어긋남은 지금 표준 파렛트 기준 (밀렸으면 밀린 자리). c는 살아 있는 자세라 포크를 뺄 때 값으로 잼
          return { top: s.pose.y + PALLET_H, kind: 'std', c: s.pose, heading: s.pose.heading };
      }
      return { top: 0, kind: 'ground' };
    };
  }

  /** 지금 포크가 땅에 닿아 있나 (놓인 파렛트 구멍 속 아랫판에 얹힌 것은 아님). 판정이 매 스텝 읽음 */
  get forkOnGround(): boolean {
    return this.forkLow === true;
  }

  /**
   * [5차 2026-12-04] 실린 파렛트를 가운데가 드럼 반지름 밖인 채 위에서 내리면 테두리에 걸쳤다가 기울어 떨어짐.
   * 지난 스텝에 드럼 윗면 이상이었고 이번에 아래로 내려왔는데 (drumPen과 같은 경계 DRUM_H) 발자국이 드럼 원과 겹치면 fall (옆을 들이받은 drumTouch·drumTopple이 아님)
   */
  private offRim(p: Pallet, y0: number): LoadEvent[] {
    const d = this.drum;
    if (p.state !== 'forks' || d.toppled || y0 < DRUM_H || p.pose.y >= DRUM_H) return [];
    const ph = p.pose.heading;
    const px = d.c.x - p.pose.x;
    const pz = d.c.z - p.pose.z;
    const cu = px * Math.cos(ph) + pz * Math.sin(ph);
    const cw = px * Math.sin(ph) - pz * Math.cos(ph);
    return rectCircle(cu, cw, -H, H, -H, H, d.r) ? p.fall() : [];
  }

  /** 드럼 위에 놓인 채 밀려 중심이 드럼 반지름 밖으로 나가면 떨어짐 */
  private offDrum(p: Pallet): LoadEvent[] {
    if (p.state !== 'rest' || p.support !== 'drum') return [];
    const d = this.drum;
    return Math.hypot(p.pose.x - d.c.x, p.pose.z - d.c.z) > DRUM_R ? p.fall() : [];
  }

  /**
   * 실린 파렛트가 표준 파렛트에 fwd 방향으로 파고든 만큼 표준 파렛트를 민다.
   * 정면으로 부딪칠 때만 (fwd 깊이가 옆 겹침보다 작음): 옆에서 미끄러져 들어오면 밀지 않는다.
   * 한 스텝에 미는 양은 실린 파렛트가 이번 스텝 fwd로 나간 만큼까지 (adv + PUSH_SLACK), 안 나갔으면(adv ≤ 0) 안 밂
   */
  private pushStd(fwd: P, axle: P, adv: number): LoadEvent[] {
    const a = this.moving.pose;
    const b = this.std.pose;
    const left = { x: fwd.z, z: -fwd.x };
    const along = (p: PalletPose) => (p.x - axle.x) * fwd.x + (p.z - axle.z) * fwd.z;
    const side = (p: PalletPose) => (p.x - axle.x) * left.x + (p.z - axle.z) * left.z;
    const ua = along(a);
    const ub = along(b);
    if (ua >= ub) return [];
    const lat = halfAlong(a.heading, left) + halfAlong(b.heading, left) - Math.abs(side(a) - side(b));
    if (lat <= 0) return [];
    const depth = ua + halfAlong(a.heading, fwd) - (ub - halfAlong(b.heading, fwd));
    if (depth <= 0 || depth > lat) return [];
    // [아스트라 2026-12-03] 앞으로 나가지 않았으면 밀지 않음 (서 있는데 매 스텝 PUSH_SLACK이 쌓이던 것)
    if (adv <= 0) return [];
    const pen = Math.min(depth, adv + PUSH_SLACK);
    b.x += fwd.x * pen;
    b.z += fwd.z * pen;
    return [{ t: 'pushed', who: 'std', dist: pen }];
  }

  /** 드럼통에 파고든 깊이 (가장 깊은 것)와 민 방향 */
  private drumPen(f: ForkCtx, fwd: P): { pen: number; along: P } {
    const { m, g, axle } = f;
    const d = this.drum;
    const left = { x: fwd.z, z: -fwd.x };
    const rx = d.c.x - axle.x;
    const rz = d.c.z - axle.z;
    const cu = rx * fwd.x + rz * fwd.z;
    const cw = rx * left.x + rz * left.z;
    let best = { pen: 0, along: { ...fwd } };
    const take = (p: Pen | null, ax: P, aw: P) => {
      if (p && p.pen > best.pen) best = { pen: p.pen, along: { x: ax.x * p.nu + aw.x * p.nw, z: ax.z * p.nu + aw.z * p.nw } };
    };
    // 포크 날 두 개: 드럼에 가장 가까운 곳의 날 아랫면이 드럼 높이 아래일 때
    // [강사 검토 2026-12-03] 드럼 위에 놓인 파렛트 구멍에 꽂힌 날은 아랫판이 막아 드럼에 안 닿음 (forkZ 0.28이면 날이 드럼 반지름과 겹침)
    const hw = m.forkW / 2;
    const shielded = [this.moving, this.std].some((p) => p.state === 'rest' && p.support === 'drum' && p.forksIn());
    if (!shielded) for (const s of [1, -1]) {
      const p = rectCircle(cu, cw, m.a, m.a + m.forkLen, s * m.forkZ - hw, s * m.forkZ + hw, d.r);
      if (p && forkBottomAt(g, m, p.qu) < DRUM_H) take(p, fwd, left);
    }
    // 백레스트: 두 날 바깥 폭 [가정]. forkZ 0.28이면 정면에서는 날이 먼저 닿아 여기까지 안 옴 (다른 사양용으로 남김)
    if (g.heelY < DRUM_H) take(rectCircle(cu, cw, m.a - BACKREST_T, m.a, -(m.forkZ + hw), m.forkZ + hw, d.r), fwd, left);
    // 실린 파렛트 (바닥이 드럼 높이 아래)
    const mv = this.moving;
    if (mv.state === 'forks' && mv.pose.y < DRUM_H) {
      const ph = mv.pose.heading;
      const pf = { x: Math.cos(ph), z: Math.sin(ph) };
      const pl = { x: Math.sin(ph), z: -Math.cos(ph) };
      const px = d.c.x - mv.pose.x;
      const pz = d.c.z - mv.pose.z;
      take(rectCircle(px * pf.x + pz * pf.z, px * pl.x + pz * pl.z, -H, H, -H, H, d.r), pf, pl);
    }
    return best;
  }
}
