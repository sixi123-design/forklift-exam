/**
 * 드럼통: 포크·실린 파렛트에 밀리면 흔들리고, 깊이 밀리면 넘어진다. 순수 코드, 고정 스텝.
 *
 * 가볍게: 흔들림은 감쇠 진동 식 하나 (lean = A·e^(−damp·t)·|cos(2π·freq·t)|).
 * 다 잦아들면 active = false → step이 바로 끝나고 LoadSim도 부르지 않는다.
 */
import type { P } from '../course/courseGeo';
import type { LoadEvent } from './pallet';

/**
 * [가정] 3Hz로 흔들리다 1~2초에 잦아듦.
 * [강사 검토 2026-12-03] k 1.05: 1cm 파고들면 약 0.6° (닿은 게 눈에 보이게, 3.5cm면 약 2.1°). topplePen 0.08 유지 (8cm 넘게 밀면 넘어짐)
 */
export const DRUM_WOBBLE = { k: 1.05 /* rad/m */, freq: 3 /* Hz */, damp: 2.5 /* /s */, topplePen: 0.08 /* m */ };
/** 흔들림 최대 각 (rad) [가정] 이보다 크면 넘어진 것으로 봄 (topplePen에서 갈림) */
const MAX_LEAN = 0.12;
/** 이보다 작으면 멈춘 것 (rad) [가정] 화면에서 안 보이는 크기 */
const STILL = 0.002;

export class Drum {
  /** 기운 각 (rad)과 그 방향 (월드 xz 단위벡터). 흔들림이 다 잦아들면 active=false → step이 바로 끝 */
  lean = 0;
  dir: P = { x: 1, z: 0 };
  active = false;
  toppled = false;
  /** 흔들림 진폭과 그 뒤로 흐른 시간 */
  private amp = 0;
  private t = 0;
  /** 지난 hit에 닿아 있었음: 닿기 시작할 때만 drumTouch */
  private touching = false;

  constructor(
    readonly c: P,
    readonly r: number,
  ) {}

  /** pen = 이번 스텝 수평 파고든 깊이(m), along = 민 방향. pen ≤ 0이면 접촉이 끝난 것 */
  hit(pen: number, along: P): LoadEvent[] {
    if (pen <= 0) {
      this.touching = false;
      return [];
    }
    if (this.toppled) return [];
    const ev: LoadEvent[] = [];
    if (!this.touching) ev.push({ t: 'drumTouch' });
    this.touching = true;
    const W = DRUM_WOBBLE;
    if (pen >= W.topplePen) {
      this.toppled = true;
      this.active = false;
      this.lean = Math.PI / 2;
      this.dir = { ...along };
      ev.push({ t: 'drumTopple' });
      return ev;
    }
    // 지금 남은 흔들림보다 세게 밀렸을 때만 새로 시작 (날을 드럼에 박아 두면 매 스텝 다시 걸려 기운 채로 있음)
    const a = Math.min(W.k * pen, MAX_LEAN);
    const env = this.active ? this.amp * Math.exp(-W.damp * this.t) : 0;
    if (a > env && a >= STILL) {
      this.amp = a;
      this.t = 0;
      this.dir = { ...along };
      this.active = true;
    }
    return ev;
  }

  step(dt: number): void {
    if (!this.active) return;
    const W = DRUM_WOBBLE;
    this.t += dt;
    const env = this.amp * Math.exp(-W.damp * this.t);
    if (env < STILL) {
      this.active = false;
      this.lean = 0;
      return;
    }
    this.lean = env * Math.abs(Math.cos(2 * Math.PI * W.freq * this.t));
  }
}
