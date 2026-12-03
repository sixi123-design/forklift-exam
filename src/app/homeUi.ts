/**
 * 홈 · 결제 창 · 설정 (7단계). 화면 조각은 src/ui/homeViews.ts, 이용권 상태는 Shop, 판을 여는 문은 ModeApp.begin.
 * 결제는 검로드 구매 코드 (src/core/entitlement.ts, 굴착앱과 같은 방식):
 *  - 진짜 연결(LIVE): 결제 버튼 → 검로드 창 → 받은 코드를 넣으면 열림. '구매 코드가 있어요'로 복원.
 *  - 미연결 + 개발 서버: 가상 결제 = 테스트 코드(MOCK-…)를 발급해 바로 넣음 (개발 서버에서만 받는 코드).
 *  - 미연결 + 공개 빌드: 테스트 결제 = 이번 접속에 그 모드 1판만 (코드 저장 없음, 굴착앱 앱 주인 2026-11-22).
 * 모달은 #modal 하나: 결제 창과 설정이 번갈아 씀. 숫자는 결제 버튼 가격·판 수만.
 */
import { buyerTag, GUMROAD, hasPro, LIVE, mockKey, redeem, type Verify } from '../core/entitlement';
import { passLeft } from '../core/dailyPass';
import { lessonsDone, loadRuns, resetProgress, todayKey } from '../core/practiceLog';
import { recentLine } from '../core/recentLog';
import type { ModeKey } from '../core/ruleEngine';
import { LESSONS } from '../sim/lessons';
import { buzz, buzzOn, setBuzz } from '../ui/buzz';
import { homeHtml, payHtml, settingsHtml, type HomeState, type PayState } from '../ui/homeViews';
import { leverFlip, setLeverFlip } from '../ui/prefs';
import { current, pick, type QLevel } from '../ui/quality';
import { setSound, soundOn } from '../ui/signal';
import { stat } from '../ui/stats';
import type { ModeApp } from './modeApp';
import { gate } from './modes';

const env = (import.meta as unknown as { env?: Record<string, unknown> }).env ?? {};
/** 가상 결제 종류: 개발 서버면 테스트 코드, 공개 빌드면 이번 접속 1판 */
const TEST: PayState['test'] = LIVE ? null : env.DEV ? 'dev' : 'one';

export const REDEEM_MSG: Record<Exclude<Verify, { ok: true }>['why'], string> = {
  empty: '구매 코드를 넣어 주세요',
  invalid: '코드가 맞지 않아요 · 받은 코드를 그대로 붙여 넣어 주세요',
  refunded: '환불된 코드라 열 수 없어요',
  offline: '인터넷이 끊겼어요 · 연결되면 다시 눌러 주세요',
  limit: '여러 기기에서 쓴 코드예요 · 문의해 주세요',
};

const $ = (id: string) => document.getElementById(id) as HTMLElement;
/** 검로드 확인 중 (창을 닫고 다시 열어도 두 번 보내지 않음: 보낼 때마다 검로드 사용 횟수가 오름) [검토 M2] */
let inflight = false;

export class HomeUi {
  /** 열린 결제 창 (want: 결제가 끝나면 열 모드, 홈의 '구매 코드가 있어요'면 null) */
  private pay: (PayState & { want: ModeKey | null }) | null = null;
  private settings = false;
  private resetArmed = false;
  private resetDone = false;
  /** 화질을 바꿨을 때 (main.ts가 해상도를 바로 바꿈) */
  onQuality: ((lv: QLevel) => void) | null = null;

  constructor(private app: ModeApp) {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.target as HTMLElement)?.id === 'redeem-input') void this.activate();
    });
  }

  get open(): boolean {
    return !!this.pay || this.settings;
  }

  state(): HomeState {
    const done = lessonsDone();
    const rl = recentLine('course');
    return {
      pro: hasPro(),
      buyer: buyerTag(),
      passLeft: passLeft('course'),
      recent: rl ? { text: rl.text, lesson: rl.lesson } : null,
      lessons: LESSONS.map((l) => ({ id: l.id, title: l.title, done: done.has(l.id) })),
    };
  }
  html(): string {
    return homeHtml(this.state());
  }

  private modal(html: string | null) {
    const m = $('modal');
    m.hidden = html === null;
    m.innerHTML = html ?? '';
  }
  close() {
    this.pay = null;
    this.settings = false;
    this.resetArmed = false;
    this.modal(null);
    // 운전 중 설정에서 코드를 넣어 열렸으면 비동기로 여기 옴: 운전도 다시 감 [최종 검토 I2]
    this.app.modalClosed();
  }

  // ---------- 결제 창 ----------
  /** 막힌 모드를 눌렀을 때 (ModeApp.begin) 또는 '구매 코드가 있어요'(want null, 코드 단계) */
  openPay(want: ModeKey | null, step: PayState['step'] = 'offer') {
    const mode = want ?? 'exam';
    const g = gate(mode, this.app.shop.access());
    this.settings = false;
    this.pay = {
      want,
      mode,
      step,
      free: mode === 'practice' && g === 'offer',
      usedToday: mode === 'practice' && g === 'locked' && !passLeft('course'),
      runs: loadRuns(todayKey()).total,
      live: LIVE,
      test: TEST,
      msg: null,
      key: '',
      busy: false,
    };
    if (step === 'offer') stat('paywall-open', { mode });
    this.renderPay();
  }
  private renderPay() {
    const p = this.pay;
    if (!p) return;
    this.modal(payHtml(p));
    if (p.step === 'code' && !p.key && !p.busy) ($('redeem-input') as HTMLInputElement | null)?.focus();
  }
  private input(): string {
    return (document.getElementById('redeem-input') as HTMLInputElement | null)?.value ?? '';
  }

  /** 코드로 열기: 성공하면 창을 닫고 누른 모드로 바로 (없으면 홈) */
  private async activate(raw = this.input()) {
    const p = this.pay;
    if (!p || p.busy) return;
    if (inflight) {
      p.msg = '확인 중이에요 · 잠시 뒤에 다시 눌러 주세요';
      return this.renderPay();
    }
    p.key = raw;
    p.busy = true;
    p.msg = null;
    this.renderPay();
    inflight = true;
    const v = await redeem(raw).finally(() => (inflight = false));
    // 확인 중에 창을 닫았어도 열렸으면 홈 글자를 바로 맞춤 [검토 M2]
    if (this.pay !== p) {
      if (v.ok) this.app.refreshHome();
      return;
    }
    p.busy = false;
    if (!v.ok) {
      stat('redeem-fail', { why: v.why });
      p.msg = REDEEM_MSG[v.why];
      this.renderPay();
      return;
    }
    stat('redeem-ok', { mode: p.want ?? '' });
    const want = p.want;
    this.close();
    if (want) this.app.begin(want);
  }

  private buy() {
    const p = this.pay;
    if (!p) return;
    stat('buy-click', { mode: p.mode });
    if (LIVE) {
      // 검로드 결제 페이지 (새 창). 결제하면 화면·메일에 구매 코드가 나온다 → 돌아와서 넣기
      window.open(GUMROAD.url, '_blank', 'noopener');
      p.step = 'code';
      p.msg = null;
      return this.renderPay();
    }
    if (TEST === 'one') {
      // 공개 빌드 + 미연결: 이번 접속 1판만 (돈도 코드도 없음)
      const m = p.want ?? p.mode;
      this.app.shop.grantTest(m);
      this.close();
      this.app.begin(m);
      return;
    }
    // 개발 서버 가상 결제: 테스트 코드 발급 → 칸에 넣고 바로 확인 (실제 결제 아님)
    p.step = 'code';
    void this.activate(mockKey());
  }

  // ---------- 설정 ----------
  openSettings() {
    this.pay = null;
    this.settings = true;
    this.resetArmed = false;
    this.resetDone = false;
    this.renderSettings();
  }
  private renderSettings() {
    const c = current();
    // 다시 그려도 스크롤 자리를 지킴: 가로 낮은 화면에서 아래 '배운 기록 지우기'를 누르면 확인 줄이 위로 사라졌다 [초심자 최종 2026-12-04]
    const m = $('modal');
    const top = m.querySelector<HTMLElement>('.card')?.scrollTop ?? 0;
    this.modal(
      settingsHtml({
        q: c.pref,
        aaLater: c.aaChanged,
        flip: leverFlip(),
        sound: soundOn(),
        buzz: buzzOn(),
        canBuzz: typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function',
        pro: hasPro(),
        buyer: buyerTag(),
        resetArmed: this.resetArmed,
        resetDone: this.resetDone,
      }),
    );
    const card = m.querySelector<HTMLElement>('.card');
    if (card) card.scrollTop = top;
    if (this.resetArmed) m.querySelector<HTMLElement>('.set-confirm')?.scrollIntoView?.({ block: 'nearest' });
  }

  /** data-act 누름. 내 것이면 true */
  act(a: string, d: DOMStringMap): boolean {
    const v = Number(d.v);
    switch (a) {
      case 'settings':
        this.openSettings();
        return true;
      case 'payOffer':
        // 설정의 '사기' [초심자 최종 2026-12-04]: 결제 창 (가격은 결제 버튼에)
        this.openPay(null, 'offer');
        return true;
      case 'payCode':
        if (this.pay) {
          this.pay.step = 'code';
          this.pay.msg = null;
          this.renderPay();
        } else this.openPay(null, 'code');
        return true;
      case 'payBack':
        if (!this.pay) return true;
        // 홈에서 바로 코드 넣기로 왔으면 뒤로 = 닫기
        if (!this.pay.want) {
          this.close();
          return true;
        }
        this.pay.step = 'offer';
        this.pay.msg = null;
        this.renderPay();
        return true;
      case 'payClose':
      case 'setClose':
        this.close();
        return true;
      case 'payFree': {
        // 다른 탭에서 이미 썼으면: 창을 새로 그려 '오늘 무료 1판을 썼어요'를 보임 [검토 M5]
        if (!this.app.shop.takeFree()) {
          this.openPay(this.pay?.want ?? 'practice');
          return true;
        }
        stat('free-run');
        this.close();
        this.app.begin('practice');
        return true;
      }
      case 'payBuy':
        this.buy();
        return true;
      case 'payReopen':
        window.open(GUMROAD.url, '_blank', 'noopener');
        return true;
      case 'redeem':
        void this.activate();
        return true;
      case 'setQ': {
        const lv = pick(v);
        this.onQuality?.(lv);
        this.renderSettings();
        return true;
      }
      case 'setFlip':
        setLeverFlip(v === 1);
        this.renderSettings();
        return true;
      case 'setSound':
        setSound(v === 0);
        this.renderSettings();
        return true;
      case 'setBuzz':
        setBuzz(v === 0);
        if (v === 0) buzz(30);
        this.renderSettings();
        return true;
      case 'reset':
        // 같은 창 안에서 확인 한 번 (브라우저 확인 창 안 씀) [초심자 검수 7차]
        this.resetArmed = true;
        this.resetDone = false;
        this.renderSettings();
        return true;
      case 'resetYes':
        resetProgress();
        this.resetArmed = false;
        this.resetDone = true;
        this.app.refreshHome();
        this.renderSettings();
        return true;
      case 'resetNo':
        this.resetArmed = false;
        this.renderSettings();
        return true;
    }
    return false;
  }
}
