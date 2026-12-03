/**
 * 홈 · 결제 창 · 설정 화면 조각 (HTML 문자열, 7단계). 누름은 data-act로 표시하고 src/app/homeUi.ts·modeApp.ts가 받는다.
 * 숫자 없이 짧은 한국어. 숫자는 결제 버튼 가격과 판 수(최근 시험 한 줄·'지금까지 N판')만 (설계 §1·§9).
 * 가격은 결제 버튼에만, 홍보 문구에 배점 이야기 없음 (§9). 강사·초심자·앱 주인 검수 대상 문구 파일입니다.
 */
import { MODE_ORDER, MODE_SPECS } from '../app/modes';
import { APP_NAME, PRICE } from '../config/shop';
import type { ModeKey } from '../core/ruleEngine';

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface HomeState {
  /** 이용권 있음 */
  pro: boolean;
  /** 가린 구매자 이메일 (entitlement.buyerTag) */
  buyer: string | null;
  /** 오늘 무료 연습 시험 1판 남음 */
  passLeft: boolean;
  /** 최근 시험 한 줄 (recentLog.recentLine) */
  recent: { text: string; lesson?: string } | null;
  /** 레슨 차례대로, 직접 끝냈는지 */
  lessons: { id: string; title: string; done: boolean }[];
}

/** 모드 카드의 상태 표: [글자, 꾸밈] */
function tags(k: ModeKey, s: HomeState): [string, string][] {
  const t: [string, string][] = [];
  if (k === 'tutorial' && !s.lessons.some((l) => l.done)) t.push(['처음이면 여기부터', 'rec']);
  if (s.pro) return t;
  if (k === 'tutorial' || k === 'free') t.push(['무료', 'free']);
  else if (k === 'practice' && s.passLeft) t.push(['오늘 무료 1판', 'pass']);
  // [초심자 검수 7차] '이용권'만으로는 유료인지 모름. 가격은 결제 버튼에만 (§9)
  else t.push(['유료 · 한 번 사면 계속', 'lock']);
  return t;
}

/** 진행 칸의 짧은 레슨 이름 (레슨 제목의 앞말) [초심자 최종 2026-12-04: 점 6개가 무엇인지 모름] */
export const LESSON_SHORT: Record<string, string> = { levers: '레버', straight: '직진·후진', load: '상차', unload: '하차', fwd: '전진 코스', rev: '후진 코스' };

/** 배우기 진행: 레슨 이름 칸(끝낸 레슨은 채움) + 다음 레슨 이름. 숫자 없이 */
function lessonLine(s: HomeState): string {
  const ls = s.lessons;
  const dots = ls.map((l) => `<i class="dot${l.done ? ' on' : ''}">${esc(LESSON_SHORT[l.id] ?? l.title)}</i>`).join('');
  const next = ls.find((l) => !l.done);
  const any = ls.some((l) => l.done);
  const say = !any ? '' : next ? `이어서: ${next.title}` : '다 끝냄 · 복습하기';
  return `<span class="mc-prog"><span class="mc-k">진행</span><span class="dots">${dots}</span>${say ? `<em>${esc(say)}</em>` : ''}</span>`;
}

export function homeHtml(s: HomeState): string {
  const cards = MODE_ORDER.map((k) => {
    const m = MODE_SPECS[k];
    const tg = tags(k, s)
      .map(([w, c]) => `<span class="tag ${c}">${esc(w)}</span>`)
      .join('');
    let extra = '';
    if (k === 'tutorial') extra = lessonLine(s);
    if (k === 'practice' && !s.pro && !s.passLeft) extra = '<span class="mc-note">오늘 무료판은 썼어요 · 내일 다시 열려요 · 눌러서 사기·구매 코드 넣기</span>';
    // [초심자 최종 2026-12-04] 잠긴 유료 카드: 누르면 무엇이 나오는지 (가격은 결제 버튼에만)
    else if (k === 'exam' && !s.pro) extra = '<span class="mc-note">눌러서 사기 · 구매 코드 넣기</span>';
    return `<button class="pick-row mode-card" data-act="mode" data-mode="${k}"><b>${esc(m.title)}${tg}</b><span>${esc(m.sub)}</span>${extra}</button>`;
  }).join('');
  const recent = s.recent
    ? `<div class="home-recent"><p>${esc(s.recent.text)}</p>${s.recent.lesson ? `<button class="btn" data-act="lesson" data-id="${esc(s.recent.lesson)}">이 부분 연습</button>` : ''}</div>`
    : '';
  const buy = s.pro
    ? `<p class="home-buyer"><span class="status">구매함 · 모든 모드 열림</span>${s.buyer ? ` 구매자 ${esc(s.buyer)}` : ''}</p>`
    : '<button class="btn line" data-act="payCode">구매 코드가 있어요</button>';
  return (
    `<div class="card home">` +
    `<div class="home-top"><div class="home-name"><h1>${esc(APP_NAME)}</h1><p>지게차운전기능사 실기 · 코스운전 및 작업</p></div>` +
    `<div class="home-btns">${buy}<button class="btn" data-act="settings">설정</button></div></div>` +
    recent +
    `<div class="pick-list home-modes">${cards}</div>` +
    `</div>`
  );
}

export interface PayState {
  /** 누른 모드 (제목 앞에) */
  mode: ModeKey;
  step: 'offer' | 'code';
  /** '오늘 무료 1판 하기'를 보일지 (연습 시험 + 남음) */
  free: boolean;
  /** 연습 시험 무료판을 오늘 이미 씀 */
  usedToday: boolean;
  /** 지금까지 판수 (practiceLog) */
  runs: number;
  /** 진짜 검로드 연결 */
  live: boolean;
  /** 가상 결제: dev 개발 서버(테스트 코드 발급) · one 공개판(이번 접속 1판) · null 진짜 */
  test: 'dev' | 'one' | null;
  /** 코드 넣기 오류 한 줄 */
  msg: string | null;
  /** 입력칸에 미리 넣을 코드 */
  key: string;
  /** 검로드 확인 중 */
  busy: boolean;
}


export function payHtml(s: PayState): string {
  const x = '<button class="btn ghost pw-x" data-act="payClose">닫기</button>';
  if (s.step === 'code') {
    const err = s.msg ? `<p class="pw-err" role="alert">${esc(s.msg)}</p>` : '';
    const reopen = s.live ? '<button class="btn" data-act="payReopen">결제 창 다시 열기</button>' : '';
    return (
      `<div class="card pay" data-step="code">${x}<p class="card-title">구매 코드 넣기</p>` +
      `<p class="card-sub">결제 화면이나 메일에 있어요 · 기기를 바꿔도 같은 코드로 열려요</p>` +
      `<div class="pw-code-row"><input id="redeem-input" type="text" inputmode="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="구매 코드" value="${esc(s.key)}" />` +
      `<button class="btn go" data-act="redeem"${s.busy ? ' disabled' : ''}>${s.busy ? '확인 중' : '열기'}</button></div>${err}` +
      `<div class="actions"><button class="btn" data-act="payBack">뒤로</button>${reopen}</div></div>`
    );
  }
  const runs = s.usedToday
    ? '<p class="pw-runs">오늘 무료 1판을 썼어요 · 내일 다시 열려요</p>'
    : !s.free && s.runs >= 3
      ? `<p class="pw-runs">지금까지 ${s.runs}판 연습했어요</p>`
      : '';
  const perks = ['큐넷 공개문제 코스와 순서 그대로', '실제 시험은 감독관 앞에서, 실격이면 그 자리에서 끝', '끝나면 합격·불합격과 제일 고칠 것 하나']
    .map((t) => `<li>${esc(t)}</li>`)
    .join('');
  const how = s.test ? '' : '<p class="pw-how">결제 창이 새로 열려요 · 받은 구매 코드를 넣으면 열려요</p>';
  const test = s.test
    ? `<p class="pw-test">개발용 테스트 결제 · 실제 결제 아님${s.test === 'one' ? ' · 이번 한 판만' : ''}</p>`
    : '';
  const free = s.free ? '<button class="btn" data-act="payFree">오늘 무료 1판 하기</button>' : '';
  return (
    `<div class="card pay" data-step="offer">${x}<p class="card-title">유료 모드 열기</p><p class="card-sub pw-what">연습 시험과 실제 시험이 열려요</p>${runs}` +
    `<ul class="pw-perks">${perks}</ul><p class="pw-once">한 번 결제 · 구독 아님 · 로그인 없음</p>${how}${test}` +
    `<div class="actions">${free}<button class="btn go pw-buy" data-act="payBuy">${PRICE.toLocaleString('ko-KR')}원 결제하기</button></div>` +
    `<button class="btn line pw-link" data-act="payCode">구매 코드가 있어요</button></div>`
  );
}

export interface SettingsState {
  q: 'auto' | 0 | 1 | 2;
  /** 안티에일리어싱이 바뀌어 다음에 켤 때 다 적용 */
  aaLater: boolean;
  flip: boolean;
  sound: boolean;
  buzz: boolean;
  /** 이 기기가 진동을 쓸 수 있나 (아이폰 사파리는 못 씀) */
  canBuzz: boolean;
  pro: boolean;
  buyer: string | null;
  /** 기록 지우기를 한 번 누름 (한 번 더 누르면 지움) */
  resetArmed: boolean;
  /** 방금 지움 */
  resetDone?: boolean;
}

/** 칸 고르기 한 줄 */
function seg(act: string, opts: readonly string[], on: number): string {
  return `<div class="seg">${opts.map((o, i) => `<button class="btn${i === on ? ' on' : ''}" data-act="${act}" data-v="${i}" aria-pressed="${i === on}">${esc(o)}</button>`).join('')}</div>`;
}
function group(head: string, body: string, note = ''): string {
  return `<div class="set-group"><p class="set-h">${esc(head)}${note ? ` <small>${esc(note)}</small>` : ''}</p>${body}</div>`;
}

export function settingsHtml(s: SettingsState): string {
  const qi = s.q === 'auto' ? 0 : s.q + 1;
  // [초심자 최종 2026-12-04] 구매 상태·사기·복원 길을 한 칸에. 가격은 결제 버튼에만 (§9)
  const buy = s.pro
    ? `<p class="set-v"><span class="status">구매함 · 모든 모드 열림</span>${s.buyer ? ` 구매자 ${esc(s.buyer)}` : ''}</p>`
    : '<p class="set-v">지금은 무료 모드만 (배우기·자유 연습·연습 시험 하루 한 판)</p><div class="set-buy"><button class="btn go" data-act="payOffer">사기</button><button class="btn" data-act="payCode">구매 코드 넣기</button></div>';
  return (
    `<div class="card settings"><button class="btn ghost pw-x" data-act="setClose">닫기</button><p class="card-title">설정</p><div class="set-grid">` +
    group('화질', seg('setQ', ['자동', '부드럽게', '보통', '선명하게'], qi), s.aaLater ? '일부는 앱을 다시 켜면 바뀌어요' : '느리면 부드럽게') +
    group('레버 방향', seg('setFlip', ['당기면 올림', '밀면 올림'], s.flip ? 1 : 0), '리프트는 올림, 틸트는 뒤로 기울기') +
    group('소리', seg('setSound', ['켬', '끔'], s.sound ? 0 : 1), '엔진·유압·출발 호각') +
    group('진동', seg('setBuzz', ['켬', '끔'], s.buzz ? 0 : 1), s.canBuzz ? '' : '이 기기는 진동을 못 써요') +
    group('구매', buy, '구매 복원: 산 구매 코드를 다시 넣으면 열려요 (다른 기기도)') +
    group(
      '배운 기록',
      s.resetArmed
        ? '<div class="set-confirm"><p>끝낸 레슨과 최근 시험 기록을 지울까요? 유료 모드는 그대로예요</p><div class="set-confirm-btns"><button class="btn warn" data-act="resetYes">지우기</button><button class="btn" data-act="resetNo">그만두기</button></div></div>'
        : '<button class="btn" data-act="reset">배운 기록 지우기</button>',
      s.resetDone ? '지웠어요' : '끝낸 레슨과 최근 시험 기록을 지워요',
    ) +
    `</div></div>`
  );
}
