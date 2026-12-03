import { beforeEach, describe, expect, it } from 'vitest';
import { installFakeStorage } from './fakeStorage';
import { homeHtml, payHtml, settingsHtml, type HomeState, type PayState, type SettingsState } from '../src/ui/homeViews';
import { APP_NAME, PRICE } from '../src/config/shop';
import { LESSONS } from '../src/sim/lessons';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const lessons = (n: number) => LESSONS.map((l, i) => ({ id: l.id, title: l.title, done: i < n }));
const H = (o: Partial<HomeState> = {}): HomeState => ({ pro: false, buyer: null, passLeft: true, recent: null, lessons: lessons(0), ...o });
const P = (o: Partial<PayState> = {}): PayState => ({ mode: 'exam', step: 'offer', free: false, usedToday: false, runs: 0, live: false, test: 'dev', msg: null, key: '', busy: false, ...o });
const S = (o: Partial<SettingsState> = {}): SettingsState => ({ q: 'auto', aaLater: false, flip: false, sound: true, buzz: true, canBuzz: true, pro: false, buyer: null, resetArmed: false, ...o });
/** 홍보·안내 문구에서 빠져야 할 것 (§1·§9, 정답 하나) */
const BANNED = /배점|점수|학원마다|\d+\s*점|최고|완벽|대박|축하/;

describe('홈', () => {
  it('앱 이름, 네 모드, 설정', () => {
    const h = homeHtml(H());
    expect(text(h)).toContain(APP_NAME);
    for (const m of ['tutorial', 'free', 'practice', 'exam']) expect(h).toContain(`data-mode="${m}"`);
    expect(h).toContain('data-act="settings"');
    expect(text(h)).not.toMatch(BANNED);
  });

  it('무료·유료 표: 이용권 없을 때 배우기·자유 연습 무료, 연습 시험 오늘 무료 1판, 실제 시험 유료', () => {
    const h = homeHtml(H());
    const card = (m: string) => text(h.split(`data-mode="${m}"`)[1].split('</button>')[0]);
    expect(card('tutorial')).toContain('무료');
    expect(card('free')).toContain('무료');
    expect(card('practice')).toContain('오늘 무료 1판');
    expect(card('exam')).toContain('유료 · 한 번 사면 계속');
    expect(card('exam')).not.toMatch(/\d/);
    const used = homeHtml(H({ passLeft: false }));
    expect(text(used.split('data-mode="practice"')[1].split('</button>')[0])).toMatch(/유료.*오늘 무료판은 썼어요/);
  });

  it('이용권이 있으면 잠김 표시 없이, 구매자 표시', () => {
    const h = homeHtml(H({ pro: true, buyer: 'ab***@gmail.com' }));
    expect(text(h)).not.toMatch(/이용권 필요|오늘 무료/);
    expect(text(h)).toContain('ab***@gmail.com');
    expect(h).not.toContain('data-act="payCode"');
  });

  it('구매 코드 넣는 길은 홈에서 늘 보임 (이용권 없을 때)', () => {
    expect(homeHtml(H())).toContain('data-act="payCode"');
  });

  it('가격은 홈에 없음 (결제 버튼에만)', () => {
    expect(text(homeHtml(H()))).not.toContain(PRICE.toLocaleString('ko-KR'));
    expect(text(homeHtml(H()))).not.toMatch(/원/);
  });

  it('배우기 진행: 처음 · 이어서 다음 레슨 · 다 끝냄 (숫자 없이)', () => {
    expect(text(homeHtml(H()))).toContain('처음이면 여기부터');
    const mid = text(homeHtml(H({ lessons: lessons(2) })));
    expect(mid).toContain(`이어서: ${LESSONS[2].title}`);
    expect(text(homeHtml(H({ lessons: lessons(LESSONS.length) })))).toContain('다 끝냄');
    expect(homeHtml(H({ lessons: lessons(2) })).match(/class="dot on"/g)?.length).toBe(2);
  });

  it('최근 시험 한 줄과 그 레슨으로 가는 버튼', () => {
    const h = homeHtml(H({ recent: { text: '지난 판 불합격 · 고칠 것: 라인 터치', lesson: 'fwd' } }));
    expect(text(h)).toContain('지난 판 불합격');
    expect(h).toMatch(/data-act="lesson" data-id="fwd"/);
    expect(homeHtml(H())).not.toContain('home-recent');
  });

  it('숫자는 판 수만 (레슨 진행·상태 표는 말로)', () => {
    const h = homeHtml(H({ lessons: lessons(3) }));
    // '오늘 무료 1판'은 판 수 (측정값 아님)
    expect(text(h).replace(/오늘 무료 1판/g, '')).not.toMatch(/\d/);
  });

  it('글자는 이스케이프', () => {
    expect(homeHtml(H({ recent: { text: '<b>x</b>' } }))).toContain('&lt;b&gt;');
  });
});

describe('결제 창', () => {
  it('가격은 결제 버튼에만, 한 번 결제 · 구독 아님, 배점 이야기 없음', () => {
    const h = payHtml(P());
    const price = PRICE.toLocaleString('ko-KR');
    expect(h.split(price).length - 1).toBe(1);
    expect(h).toMatch(new RegExp(`data-act="payBuy"[^>]*>${price}원`));
    expect(text(h)).toContain('구독 아님');
    expect(text(h)).not.toMatch(BANNED);
  });

  it('제목은 어느 모드를 눌러도 같음 [초심자 검수 7차]', () => {
    for (const mode of ['exam', 'practice'] as const) {
      expect(text(payHtml(P({ mode })))).toContain('유료 모드 열기');
      expect(text(payHtml(P({ mode })))).toContain('연습 시험과 실제 시험이 열려요');
    }
  });

  it('무료판이 남았으면 오늘 무료 1판 하기, 썼으면 내일 다시', () => {
    expect(payHtml(P({ mode: 'practice', free: true }))).toContain('data-act="payFree"');
    expect(payHtml(P({ mode: 'practice' }))).not.toContain('data-act="payFree"');
    expect(text(payHtml(P({ mode: 'practice', usedToday: true })))).toContain('오늘 무료 1판을 썼어요 · 내일 다시 열려요');
  });

  it('가상 결제는 늘 테스트라고 밝힘, 진짜 연결이면 안 보임', () => {
    expect(text(payHtml(P({ test: 'dev' })))).toMatch(/테스트 결제.*실제 결제 아님/);
    expect(text(payHtml(P({ test: 'one' })))).toMatch(/테스트 결제.*실제 결제 아님/);
    expect(text(payHtml(P({ test: null, live: true })))).not.toContain('테스트');
  });

  it('코드 넣기: 입력칸, 열기, 오류 줄, 진짜 연결이면 결제 창 다시 열기', () => {
    const h = payHtml(P({ step: 'code', msg: '코드가 맞지 않아요', key: 'AB"CD', live: true }));
    expect(h).toContain('id="redeem-input"');
    expect(h).toContain('value="AB&quot;CD"');
    expect(h).toContain('data-act="redeem"');
    expect(h).toContain('role="alert"');
    expect(h).toContain('data-act="payReopen"');
    expect(payHtml(P({ step: 'code', live: false }))).not.toContain('payReopen');
    expect(payHtml(P({ step: 'code' }))).toContain('data-act="payBack"');
  });

  it('닫기 버튼이 늘 있음 (갇히지 않음)', () => {
    expect(payHtml(P())).toContain('data-act="payClose"');
    expect(payHtml(P({ step: 'code' }))).toContain('data-act="payClose"');
  });

  it('판 수는 셋 이상일 때만', () => {
    expect(text(payHtml(P({ runs: 2 })))).not.toContain('판 연습했어요');
    expect(text(payHtml(P({ runs: 5 })))).toContain('지금까지 5판 연습했어요');
  });
});

describe('설정', () => {
  it('화질 네 칸, 레버 방향, 소리, 진동, 기록 지우기, 닫기', () => {
    const h = settingsHtml(S());
    for (const w of ['자동', '부드럽게', '보통', '선명하게', '레버 방향', '소리', '진동', '배운 기록 지우기']) expect(text(h)).toContain(w);
    expect(h).toContain('data-act="setClose"');
    expect(text(h)).not.toMatch(/\d/);
  });

  it('고른 칸 표시', () => {
    const h = settingsHtml(S({ q: 1, flip: true, sound: false }));
    expect(h).toMatch(/data-act="setQ" data-v="2"[^>]*aria-pressed="true"/);
    expect(h).toMatch(/data-act="setFlip" data-v="1"[^>]*aria-pressed="true"/);
    expect(h).toMatch(/data-act="setSound" data-v="1"[^>]*aria-pressed="true"/);
  });

  it('기록 지우기는 창 안에서 한 번 더 확인 (지우기 · 그만두기)', () => {
    const h = settingsHtml(S({ resetArmed: true }));
    expect(text(h)).toContain('지울까요');
    expect(h).toContain('data-act="resetYes"');
    expect(h).toContain('data-act="resetNo"');
    expect(settingsHtml(S())).not.toContain('resetYes');
  });

  it('진동을 못 쓰는 기기면 한 줄', () => {
    expect(text(settingsHtml(S({ canBuzz: false })))).toContain('진동을 못 써요');
  });

  it('화질 안티에일리어싱은 다음에 켤 때', () => {
    expect(text(settingsHtml(S({ aaLater: true })))).toContain('앱을 다시 켜면 바뀌어요');
  });
});

describe('기록 지우기 · 소리 · 레버 방향', () => {
  beforeEach(() => {
    installFakeStorage();
  });
  it('끝낸 레슨·최근 판·판수만 지우고 이용권·하루 무료판은 그대로', async () => {
    const { resetProgress, markLessonDone, lessonsDone, bumpRuns, loadRuns } = await import('../src/core/practiceLog');
    const { pushRecent, recentLine } = await import('../src/core/recentLog');
    localStorage.setItem('fk-license', '{"key":"K","at":1}');
    localStorage.setItem('fk-daily-pass', '{"course":"2026-12-04"}');
    markLessonDone('load');
    bumpRuns('2026-12-04');
    pushRecent('course', { pass: false, issue: '라인 터치' });
    resetProgress();
    expect(lessonsDone().size).toBe(0);
    expect(loadRuns('2026-12-04').total).toBe(0);
    expect(recentLine('course')).toBeNull();
    expect(localStorage.getItem('fk-license')).not.toBeNull();
    expect(localStorage.getItem('fk-daily-pass')).not.toBeNull();
  });
  it('소리 끄기는 저장되고 다시 읽힘', async () => {
    const { setSound, soundOn } = await import('../src/ui/signal');
    setSound(false);
    expect(soundOn()).toBe(false);
    expect(localStorage.getItem('fk-sound')).toBe('0');
    setSound(true);
    expect(soundOn()).toBe(true);
  });
  it('레버 방향은 기억해 둔 값 (매 프레임 저장소를 읽지 않음)', async () => {
    const { leverFlip, setLeverFlip, LEVER_FLIP_KEY } = await import('../src/ui/prefs');
    setLeverFlip(true);
    expect(leverFlip()).toBe(true);
    expect(localStorage.getItem(LEVER_FLIP_KEY)).toBe('1');
    localStorage.setItem(LEVER_FLIP_KEY, '0');
    expect(leverFlip()).toBe(true);
    setLeverFlip(false);
    expect(leverFlip()).toBe(false);
  });
});

describe('초심자 최종 2026-12-04: 잠김·구매·복원·진행 이름', () => {
  it('잠긴 유료 카드는 유료라고, 누르면 사기·구매 코드 넣기라고 씀 (가격 없음)', () => {
    const h = homeHtml(H({ passLeft: false }));
    for (const m of ['practice', 'exam']) {
      const c = text(h.split(`data-mode="${m}"`)[1].split('</button>')[0]);
      expect(c).toContain('유료');
      expect(c).toContain('사기');
      expect(c).toContain('구매 코드 넣기');
      expect(c).not.toContain(PRICE.toLocaleString('ko-KR'));
    }
  });
  it('산 뒤엔 무엇이 열렸는지 말로', () => {
    expect(text(homeHtml(H({ pro: true })))).toContain('구매함 · 모든 모드 열림');
  });
  it('설정 구매 칸: 사기·구매 코드 넣기·복원 안내, 가격 없음', () => {
    const h = settingsHtml(S());
    expect(h).toContain('data-act="payOffer"');
    expect(h).toContain('data-act="payCode"');
    expect(text(h)).toContain('구매 복원');
    expect(text(h)).not.toContain(PRICE.toLocaleString('ko-KR'));
    expect(text(settingsHtml(S({ pro: true })))).toContain('구매함');
  });
  it('배우기 진행 점에 레슨 이름', () => {
    const t = text(homeHtml(H({ lessons: lessons(1) })));
    for (const w of ['레버', '직진·후진', '상차', '하차', '전진 코스', '후진 코스']) expect(t).toContain(w);
  });
});
