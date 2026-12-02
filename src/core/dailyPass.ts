/**
 * 매일 무료 체험: 연습 시험을 (2026-11-23 토스 검토로 실제 시험 → 연습 시험) 종목(굴착·주행)마다 하루 1판 (앱 주인 2026-11-22, 냉정한 유저 검토).
 * 여러 판 해 보며 '진짜 시험이랑 비슷하다'는 믿음이 생긴 뒤에 결제하게 하는 장치.
 *
 * - 날짜는 기기 날짜(todayKey). 폰 날짜를 바꾸거나 저장소를 지우면 더 받을 수 있다 — 서버 없이 못 막고, 손해는 무료 판뿐이라 둔다.
 * - 한 판으로 치는 때: 실제로 10초 넘게 했거나 결과가 나왔을 때. 시작 직후 앱이 꺼지거나(전화 등) 점검에서 나가면 안 친다.
 */
import { todayKey } from './practiceLog';

export type PassKind = 'course';
const KEY = 'fk-daily-pass';
/** 이만큼 하면 한 판으로 친다 (초) */
export const PASS_COUNT_AFTER = 10;

type Saved = Partial<Record<PassKind, string>>;
function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
function save(v: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* 저장 못 하는 창: 이번 접속 동안만 */
  }
}

/** 오늘 무료 1판이 남았나 */
export function passLeft(kind: PassKind, d = new Date()): boolean {
  return load()[kind] !== todayKey(d);
}
/** 오늘 무료 1판을 썼다고 적는다 */
export function usePass(kind: PassKind, d = new Date()): void {
  save({ ...load(), [kind]: todayKey(d) });
}

/**
 * 무료 판 하나의 진행: 시작하면 begin, 매 프레임 tick(조작 중인 시간), 결과가 나오면 end.
 * 10초를 넘기거나 결과가 나오면 그때 한 번 차감한다
 */
export class PassRun {
  private t = 0;
  private counted = false;
  constructor(
    readonly kind: PassKind,
    private now: () => Date = () => new Date(),
  ) {}
  tick(dt: number) {
    if (this.counted) return;
    this.t += dt;
    if (this.t >= PASS_COUNT_AFTER) this.count();
  }
  end() {
    this.count();
  }
  get used() {
    return this.counted;
  }
  private count() {
    if (this.counted) return;
    this.counted = true;
    usePass(this.kind, this.now());
  }
}
