/**
 * 이용권 상태 한 곳 (7단계): 구매 코드(entitlement) + 하루 무료 연습 시험(dailyPass) + 이번 접속의 무료 1판 표 + 테스트 결제 1판.
 * 판을 여는 문(ModeApp.begin)은 access()를 modes.gate에 넘겨 묻는다.
 *
 * 하루 무료판 [판단 2026-12-04, 7차 설계]:
 *  - 결제 창에서 '오늘 무료 1판 하기'를 눌러야 표를 받는다 (카드만 눌러선 안 씀, 굴착앱과 같음).
 *  - 표는 PassRun: 출발 신호 뒤 운전 10초를 넘기거나 결과가 나오면 그날 1판을 쓴다 (바로 나가면 안 셈).
 *  - 다시 하기: 아직 안 썼으면 같은 표로 열리고(운전 시간은 다시 하기를 넘어 이어서 셈), 썼으면 passLeft가 거짓이라 문이 잠김.
 *    새로 고침하면 표가 새로 생겨 시간이 0부터 — 손해는 무료 판 앞 10초뿐이라 둠 [검토 M4].
 *  - 표는 받은 날의 1판: 자정을 넘겨 끝나도 받은 날로 적음 [검토 M1].
 *  - 테스트 결제 1판은 그 모드 판의 결과가 나오면 끝 [검토 I1].
 */
import { hasPro, LIVE } from '../core/entitlement';
import { passLeft, PassRun } from '../core/dailyPass';
import { todayKey } from '../core/practiceLog';
import type { ModeKey } from '../core/ruleEngine';
import type { Access } from './modes';

export class Shop {
  private ticket: { day: string; run: PassRun } | null = null;
  private test: ModeKey | null = null;
  /** 지금 판이 무료 표로 연 판인가 (begin이 정함) */
  private freeNow = false;
  /** 지금 판의 모드 (opened) */
  private cur: ModeKey | null = null;

  /** live = 진짜 검로드 연결 (테스트에서 바꿔 넣음) */
  constructor(
    private now: () => Date = () => new Date(),
    private live = LIVE,
  ) {}

  private ticketOk(): boolean {
    const t = this.ticket;
    return !!t && t.day === todayKey(this.now()) && !t.run.used;
  }

  access(): Access {
    return { pro: hasPro(), passLeft: passLeft('course', this.now()), ticket: this.ticketOk(), test: this.test };
  }

  /** '오늘 무료 1판 하기': 남았을 때만 표를 줌 (이미 받은 안 쓴 표가 있으면 그대로) */
  takeFree(): boolean {
    if (!passLeft('course', this.now())) return false;
    if (!this.ticketOk()) {
      // 받은 날의 1판으로 적음 (자정을 넘겨 끝나도) [검토 M1]
      const at = this.now();
      this.ticket = { day: todayKey(at), run: new PassRun('course', () => at) };
    }
    this.freeNow = true;
    return true;
  }

  /** 공개판 + 검로드 미연결의 테스트 결제: 이번 접속에 그 모드 (코드 저장 없음) */
  grantTest(m: ModeKey): void {
    // 진짜 결제 판에선 아무 일도 안 함 (콘솔로 부를 수 없게) [최종 검토 I1]
    if (this.live) return;
    this.test = m;
  }

  /** 새 판을 열 때 (ModeApp.begin): 무료 표로 연 판인지 적어 둠 */
  opened(mode: ModeKey): void {
    const a = this.access();
    this.cur = mode;
    this.freeNow = mode === 'practice' && !a.pro && a.test !== mode && a.ticket;
  }

  /** 날짜는 안 봄: 판을 연 뒤 자정을 넘겨도 그 판은 무료 판 [검토 M1] */
  get freeRun(): boolean {
    return this.freeNow && !!this.ticket && !this.ticket.run.used;
  }

  /** 출발 신호 뒤 운전 중 (무료 표로 연 판만 셈) */
  tick(dt: number): void {
    if (this.freeRun) this.ticket!.run.tick(dt);
  }

  /** 결과가 나옴 */
  end(): void {
    if (this.freeRun) this.ticket!.run.end();
    this.freeNow = false;
    // 테스트 결제는 '이번 한 판' [검토 I1]
    if (this.test && this.test === this.cur) this.test = null;
  }
}
