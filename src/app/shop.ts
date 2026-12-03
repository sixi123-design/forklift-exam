/**
 * 이용권 상태 한 곳 (7단계): 구매 코드(entitlement) + 하루 무료 연습 시험(dailyPass) + 이번 접속의 무료 1판 표 + 테스트 결제 1판.
 * 판을 여는 문(ModeApp.begin)은 access()를 modes.gate에 넘겨 묻는다.
 *
 * 하루 무료판 [판단 2026-12-04, 7차 설계]:
 *  - 결제 창에서 '오늘 무료 1판 하기'를 눌러야 표를 받는다 (카드만 눌러선 안 씀, 굴착앱과 같음).
 *  - 표는 PassRun: 출발 신호 뒤 운전 10초를 넘기거나 결과가 나오면 그날 1판을 쓴다 (바로 나가면 안 셈).
 *  - 다시 하기: 아직 안 썼으면 같은 표로 열리고, 썼으면 passLeft가 거짓이라 문이 잠김 → 하루 한 판을 넘지 않음.
 */
import { hasPro } from '../core/entitlement';
import { passLeft, PassRun } from '../core/dailyPass';
import { todayKey } from '../core/practiceLog';
import type { ModeKey } from '../core/ruleEngine';
import type { Access } from './modes';

export class Shop {
  private ticket: { day: string; run: PassRun } | null = null;
  private test: ModeKey | null = null;
  /** 지금 판이 무료 표로 연 판인가 (begin이 정함) */
  private freeNow = false;

  constructor(private now: () => Date = () => new Date()) {}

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
    if (!this.ticketOk()) this.ticket = { day: todayKey(this.now()), run: new PassRun('course', this.now) };
    this.freeNow = true;
    return true;
  }

  /** 공개판 + 검로드 미연결의 테스트 결제: 이번 접속에 그 모드 (코드 저장 없음) */
  grantTest(m: ModeKey): void {
    this.test = m;
  }

  /** 새 판을 열 때 (ModeApp.begin): 무료 표로 연 판인지 적어 둠 */
  opened(mode: ModeKey): void {
    const a = this.access();
    this.freeNow = mode === 'practice' && !a.pro && a.test !== mode && a.ticket;
  }

  get freeRun(): boolean {
    return this.freeNow && this.ticketOk();
  }

  /** 출발 신호 뒤 운전 중 (무료 표로 연 판만 셈) */
  tick(dt: number): void {
    if (this.freeRun) this.ticket!.run.tick(dt);
  }

  /** 결과가 나옴 */
  end(): void {
    if (this.freeRun) this.ticket!.run.end();
    this.freeNow = false;
  }
}
