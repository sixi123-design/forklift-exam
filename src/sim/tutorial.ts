/**
 * 배우기(레슨) 제네릭 틀: Step · Lesson · Tutor. 굴착앱 src/sim/tutorial.ts의 범용 부분만 옮김 (6단계).
 * 순수 로직 — 화면은 src/app/modeApp.ts가 그린다. 지게차 레슨 내용은 src/sim/lessons.ts.
 *
 * 한 단계 = 화면에 한 줄 지시 + 끝 조건. 끝 조건은 매 sim 스텝 비교 몇 개 (가볍게).
 * 시범(demo) 중에는 단계의 auto가 손 대신 움직이고, 바로잡기 안내는 띄우지 않는다.
 */
import type { Mark, PilotPlan } from '../dev/autopilot';

/** 단계 메모 (단계마다 초기화) */
export type Mem = Record<string, number>;

export interface Step<S> {
  /** 화면 한 줄 지시 (숫자 없이 몸 기준 말) */
  text: (s: S) => string;
  /** 깜빡여 줄 조작부 이름 (화면 라벨 글자와 같게: 리프트·틸트·브레이크·가속·주차·몸 내밀기·F·N·R·핸들) */
  labels?: string[];
  begin?: (s: S, mem: Mem) => void;
  done: (s: S, mem: Mem, dt: number) => boolean;
  /** 그 자리에서 바로잡을 것 한 줄 (없으면 null) */
  coach?: (s: S, mem: Mem) => string | null;
  /** 시범 중 손 대신: 자동 운전이 안 하는 것(몸 내밀기·레버 익히기)만 */
  auto?: (s: S, mem: Mem) => void;
  /** 이 단계의 몸 내밀기는 왼쪽 뒷바퀴를 봄 (기어가 F·N이어도) [강사 최종 2026-12-04 §5-2] */
  rearLean?: boolean;
}

export interface Lesson<S> {
  id: string;
  title: string;
  /** 목록에 보일 한 줄 */
  sub: string;
  /** 시작 자리: 자동 운전 표시까지 빨리 감음 (없으면 출발 원위치) */
  from?: Mark;
  /** 시범: 자동 운전이 from에서 이 표시까지 몬다. null이면 단계 auto로만 시범 */
  demoUntil: Mark | null;
  /** 시범 자동 운전 변형 */
  demoPlan?: Partial<PilotPlan>;
  /** 판정 끔 (레버만 익힘) */
  noJudge?: boolean;
  steps: Step<S>[];
  /** 끝났을 때 사실 한 줄 (칭찬 없음) */
  end: string;
}

/** 조건이 이만큼(s) 이어지면 참 */
export function hold(mem: Mem, ok: boolean, dt: number, sec = 0.3): boolean {
  mem.h = ok ? (mem.h ?? 0) + dt : 0;
  return mem.h >= sec;
}

export class Tutor<S> {
  step = 0;
  cleared = false;
  /** 처음부터 다시 할 때 이유 한 줄 (다음 단계로 넘어가면 지움) */
  notice: string | null = null;
  /** 지금 바로잡을 것 (잠깐 사라져도 0.5초는 유지해 깜빡이지 않게) */
  coach: string | null = null;
  /** 시범 중 (앱이 몬다) */
  demo = false;
  private coachHold = 0;
  private mem: Mem = {};
  constructor(
    readonly lesson: Lesson<S>,
    readonly s: S,
  ) {
    this.enter();
  }
  private enter() {
    this.mem = {};
    this.coach = null;
    this.coachHold = 0;
    this.current?.begin?.(this.s, this.mem);
  }
  get current(): Step<S> | null {
    return this.lesson.steps[this.step] ?? null;
  }
  /** 화면에 보일 지시 한 줄 */
  text(): string {
    if (this.cleared) return this.lesson.end;
    return this.current?.text(this.s) ?? '';
  }
  /** 처음부터 (실격·다시 하기·시범 뒤). 리그는 부르는 쪽이 새로 만든다 */
  restart(notice: string | null = null): void {
    this.step = 0;
    this.cleared = false;
    this.notice = notice;
    this.enter();
  }
  /** 매 sim 스텝 뒤. 단계가 넘어갔으면 true */
  update(dt: number): boolean {
    if (this.cleared) return false;
    const st = this.current;
    if (!st) return false;
    if (this.demo) st.auto?.(this.s, this.mem);
    const c = this.demo ? null : (st.coach?.(this.s, this.mem) ?? null);
    if (c) {
      this.coach = c;
      this.coachHold = 0.5;
    } else if (this.coachHold > 0 && (this.coachHold -= dt) <= 0) this.coach = null;
    if (!st.done(this.s, this.mem, dt)) return false;
    this.step++;
    this.notice = null;
    if (this.step >= this.lesson.steps.length) this.cleared = true;
    else this.enter();
    return true;
  }
}
