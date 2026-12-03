/**
 * 마스트: 포크 높이(리프트)와 경사(틸트). 순수 코드, 고정 스텝.
 *
 * - 유압 펌프는 엔진이 돌리므로 올림·틸트 속도는 rpm에 비례한다 (공회전이면 느림).
 * - 펌프 유량이 rpm에 묶여서, 공회전이면 레버를 반쯤만 당겨도 이미 최고 속도다 (스풀밸브 + 펌프 한계).
 * - 내림은 자중으로 내려가서 rpm과 상관없다.
 * - 포크는 땅을 뚫지 않는다: 땅에 닿은 채 앞으로 기울이면 뒤꿈치가 들린다.
 *
 * 좌표: 앞차축 가운데 바닥 기준 로컬, x 앞, y 위. tilt +는 후경(포크 끝이 올라감).
 * 형상은 forkliftView와 같은 식이다 (판정 모양 = 화면 모양).
 */
import type { ForkliftSpec } from '../config/forklift';

export interface MastParams {
  /** 정격 rpm에서 레버 끝까지 올릴 때 (m/s) */
  vLift: number;
  /** 내릴 때 (m/s, 자중 하강이라 rpm 무관) */
  vLower: number;
  /** 정격 rpm에서 틸트 (rad/s) */
  tiltRate: number;
  /** 출발 때 마스트 경사 (rad, −전경). 포크 끝은 땅에, 뒤꿈치는 살짝 들림 */
  startTilt: number;
}

const deg = Math.PI / 180;
export const MAST_PARAMS: MastParams = {
  // [가정: 2.5톤급 카탈로그 무부하 0.55~0.62m/s] 공회전 약 0.17m/s [강사 검토 2026-12-03: 0.15~0.20 적당]
  vLift: 0.58,
  // [강사 검토 2026-12-03] 빈 포크는 자중이 작아 무부하 하강이 느림 0.35~0.45 → 0.4
  vLower: 0.4,
  // [강사 검토 2026-12-03] 정격 6~8°/s, 공회전 2~3°/s → 7 (공회전 약 2.1°/s)
  tiltRate: 7 * deg,
  // [강사 검토 2026-12-03] 앞 사람이 내려놓은 그대로라 대개 살짝 전경 → 출발 순서의 '틸트 수평'이 할 일이 됨
  startTilt: -2 * deg,
};

export interface ForkGeom {
  /** 포크 뒤꿈치 아랫면 높이 */
  heelY: number;
  /** 포크 끝 아랫면 높이 */
  tipY: number;
  /** 가장 낮은 곳 */
  lowY: number;
  /** 포크 끝 앞뒤 위치 */
  tipX: number;
}

export function forkGeom(m: ForkliftSpec, lift: number, tilt: number): ForkGeom {
  const { x: px, y: py } = m.mastPivot;
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const y = lift - py;
  // 뒤꿈치 = 날 안쪽 면 a (forkliftView 판정 상자와 같음. 세로대 아랫면과는 기울여도 1cm 미만 차이)
  const heelX = m.a - px;
  const tipX = m.a + m.forkLen - px;
  const heelY = py + heelX * s + y * c;
  const tipY = py + tipX * s + y * c;
  return { heelY, tipY, lowY: Math.min(heelY, tipY), tipX: px + tipX * c - y * s };
}

/** 레버 곡선: 가운데 근처를 세밀하게 */
export function leverCurve(v: number): number {
  const x = Math.max(-1, Math.min(1, v));
  return x * Math.abs(x);
}

/** 포크 가장 낮은 곳이 땅(0)에 닿는 리프트 값 (lowY는 lift에 cos(tilt)로 비례) */
export function groundLift(m: ForkliftSpec, tilt: number): number {
  return -forkGeom(m, 0, tilt).lowY / Math.cos(tilt);
}

export class Mast {
  readonly p: MastParams;
  /**
   * 리프트 실린더가 받치는 높이. 레버로만 바뀐다.
   * 포크가 땅에 얹히면 캐리지는 이보다 위에 있고 체인이 느슨하다 → 다시 기울이면 그만큼 도로 내려온다.
   */
  cyl = 0;
  /** 실제 포크 높이 = max(실린더, 땅에 닿는 높이) */
  private h = 0;
  tilt = 0;
  input = { lift: 0, tilt: 0 };
  atEnd = false;
  onGround = true;
  /** 실린더가 가장 내려간 곳: 후경 끝에서 뒤꿈치가 땅에 닿는 높이 */
  private readonly cylMin: number;

  constructor(
    readonly m: ForkliftSpec,
    params: Partial<MastParams> = {},
  ) {
    this.p = { ...MAST_PARAMS, ...params };
    this.cylMin = groundLift(m, m.tiltBack);
    // 출발 전엔 끝까지 내려 땅에 놓아 둠 (공개문제: 주차보조선에 포크를 내려놓음)
    this.cyl = this.cylMin;
    this.tilt = this.p.startTilt;
    this.settle();
  }

  /** 포크 아랫면 높이 (캐리지 기준, 기울기 전) */
  get lift(): number {
    return this.h;
  }
  /** 바깥(시험·연출)에서 높이를 바로 정할 때: 실린더를 그 높이로 */
  set lift(v: number) {
    this.cyl = Math.max(this.cylMin, Math.min(this.m.liftMax, v));
    this.settle();
  }

  private settle() {
    this.h = Math.min(this.m.liftMax, Math.max(this.cyl, groundLift(this.m, this.tilt)));
    this.onGround = this.geom.lowY <= 0.005;
  }

  get geom(): ForkGeom {
    return forkGeom(this.m, this.lift, this.tilt);
  }

  step(dt: number, rpm: number) {
    const m = this.m;
    const p = this.p;
    const lv = leverCurve(this.input.lift);
    const tv = leverCurve(this.input.tilt);
    let end = false;
    // 리프트
    // 밸브가 여는 만큼(곡선) 흐르되, 올림·틸트는 펌프 유량(rpm)을 넘지 못함
    const dl = (lv > 0 ? Math.min(p.vLift * lv, p.vLift * rpm) : p.vLower * lv) * dt;
    let cyl = this.cyl + dl;
    if (cyl >= m.liftMax) {
      if (lv > 0) end = true;
      cyl = m.liftMax;
    } else if (cyl <= this.cylMin) cyl = this.cylMin;
    // 틸트
    let tilt = this.tilt + Math.sign(tv) * Math.min(p.tiltRate * Math.abs(tv), p.tiltRate * rpm) * dt;
    if (tilt >= m.tiltBack) {
      if (tv > 0) end = true;
      tilt = m.tiltBack;
    } else if (tilt <= -m.tiltFwd) {
      if (tv < 0) end = true;
      tilt = -m.tiltFwd;
    }
    this.cyl = cyl;
    this.tilt = tilt;
    this.atEnd = end;
    this.settle();
  }
}
