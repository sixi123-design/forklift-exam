/**
 * 마스트: 포크 높이(리프트)와 경사(틸트). 순수 코드, 고정 스텝.
 *
 * - 유압 펌프는 엔진이 돌리므로 올림·틸트 속도는 rpm에 비례한다 (공회전이면 느림).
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
}

const deg = Math.PI / 180;
export const MAST_PARAMS: MastParams = {
  // [가정: 2.5톤급 카탈로그 무부하 0.55~0.62m/s]
  vLift: 0.58,
  // [가정: 0.45~0.55m/s]
  vLower: 0.5,
  // [가정, 강사 검토 대상]
  tiltRate: 10 * deg,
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

export class Mast {
  readonly p: MastParams;
  lift = 0;
  tilt = 0;
  input = { lift: 0, tilt: 0 };
  atEnd = false;
  onGround = true;

  constructor(
    readonly m: ForkliftSpec,
    params: Partial<MastParams> = {},
  ) {
    this.p = { ...MAST_PARAMS, ...params };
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
    const dl = (lv > 0 ? p.vLift * rpm : p.vLower) * lv * dt;
    let lift = this.lift + dl;
    if (lift >= m.liftMax) {
      if (lv > 0) end = true;
      lift = m.liftMax;
    }
    // 틸트
    let tilt = this.tilt + p.tiltRate * rpm * tv * dt;
    if (tilt >= m.tiltBack) {
      if (tv > 0) end = true;
      tilt = m.tiltBack;
    } else if (tilt <= -m.tiltFwd) {
      if (tv < 0) end = true;
      tilt = -m.tiltFwd;
    }
    // 땅: 가장 낮은 곳이 0 아래면 들어 올림 (lowY는 lift에 cos(tilt)로 비례)
    const low = forkGeom(m, lift, tilt).lowY;
    if (low < 0) lift = Math.min(m.liftMax, lift - low / Math.cos(tilt));
    this.lift = lift;
    this.tilt = tilt;
    this.atEnd = end;
    this.onGround = this.geom.lowY <= 0.005;
  }
}
