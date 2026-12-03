/**
 * 모드 흐름 화면 조각 (HTML 문자열): 레슨 목록 · 준비 중 · 시작 점검 · 메뉴 · 구간 · 레슨 판.
 * 버튼은 data-act로 표시하고 src/app/modeApp.ts가 한 곳에서 받는다. 숫자 없이 짧은 한국어. 강사·초심자 검수 대상 문구 파일입니다.
 * 홈·결제 창·설정은 homeViews.ts (7단계).
 */
import { ACTION_LABEL, type Action } from '../app/flow';
import { MODE_SPECS, SECTIONS } from '../app/modes';
import type { ModeKey } from '../core/ruleEngine';
import type { Stage } from '../sim/judge/judge';
import { CHECK_ITEMS, type StartCheck } from '../sim/startCheck';

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** 레슨 목록: 차례 번호(1부터)와 직접 끝낸 레슨 표시 (practiceLog) [초심자 검수 2026-12-04] */
export function lessonsHtml(lessons: readonly { id: string; title: string; sub: string }[], done: ReadonlySet<string> = new Set()): string {
  const rows = lessons
    .map((l, i) => `<button class="pick-row" data-act="lesson" data-id="${esc(l.id)}"><b><i class="no">${i + 1}</i>${esc(l.title)}${done.has(l.id) ? '<span class="tag">끝냄</span>' : ''}</b><span>${esc(l.sub)}</span></button>`)
    .join('');
  return `<div class="card pick"><p class="card-title">배우기</p><p class="card-sub">위에서부터 차례로 해요</p><div class="pick-list">${rows}</div><div class="actions"><button class="btn" data-act="pick">${ACTION_LABEL.pick}</button></div></div>`;
}

export function prepHtml(what: string): string {
  return `<div class="card small"><p class="card-title">${esc(what)}</p><p class="card-sub">그 자리까지 차를 옮기는 중이에요. 곧 시작해요</p><div class="actions"><button class="btn" data-act="pick">${ACTION_LABEL.pick}</button></div></div>`;
}

/**
 * 시작 점검 판: 항목을 하나씩 눌러 확인 → 손 들기 (감독관에게 준비됐다고 알림) → 신호 기다림.
 * [초심자 검수 2026-12-04] 저절로 켜지지 않음, 기다리는 동안 무슨 일인지 한 줄.
 */
export function checkHtml(c: StartCheck, mode: ModeKey): string {
  const done = new Set(c.done);
  const waiting = c.readyAt >= 0;
  const rows = CHECK_ITEMS.map((i) => `<li><button class="ck${done.has(i.key) ? ' on' : ''}" data-act="tick" data-key="${i.key}"${waiting ? ' disabled' : ''}><i></i><b>${esc(i.label)}</b><span>${esc(i.note)}</span></button></li>`).join('');
  const sub = waiting
    ? '손을 들었어요. 감독관이 보고 곧 출발 신호를 줘요'
    : c.canReady
      ? '다 됐으면 손을 들어 감독관에게 알려요'
      : '타기 전에 하나씩 눌러 확인해요 · 넷 다 누르면 손 들기가 켜져요';
  const btn = waiting
    ? '<p class="card-sub wait">신호가 나면 주차브레이크부터 풀어요</p>'
    : `<button class="btn go" data-act="ready"${c.canReady ? '' : ' disabled'}>준비 끝 · 손 들기</button>`;
  return `<div class="card check"><p class="card-title">${esc(MODE_SPECS[mode].title)} · 시작 점검</p><p class="card-sub">${sub}</p><ul class="check-list">${rows}</ul><div class="actions">${btn}<button class="btn" data-act="pick">${ACTION_LABEL.pick}</button></div></div>`;
}

/** 메뉴: 제일 흔한 '계속하기'가 맨 위·진하게, 다시 하기는 그 아래 보통 버튼 [초심자 최종 2026-12-04: 실수로 처음부터] */
export function sheetHtml(actions: Action[]): string {
  const b = actions.map((a) => `<button class="btn" data-act="${a}">${ACTION_LABEL[a]}</button>`).join('');
  return `<div class="card sheet-card"><button class="btn go" data-act="close">계속하기</button>${b}</div>`;
}

export function sectionsHtml(): string {
  const b = SECTIONS.map((s, i) => `<button class="btn" data-act="from" data-i="${i}">${esc(s.title)}</button>`).join('');
  return `<div class="card sheet-card sections"><p class="card-title">구간 다시 하기</p><p class="card-sub">고른 곳까지 차를 옮겨 놓고 거기서부터 해요</p>${b}<button class="btn line" data-act="close">닫기</button></div>`;
}

/** 연습 시험 길잡이: 지금 할 일 (공개문제 작업 순서) */
export const STAGE_GUIDE: Partial<Record<Stage, string>> = {
  // [초심자 검수 2026-12-04] 첫 행동 순서 (강사 검토 출발 순서와 같게)
  toStart: '주차브레이크 풀기 → 포크 정강이 높이 → F → 출발',
  load1: '드럼통 위 파렛트 상차',
  courseFwd: '전진 코스로 하차 통로까지',
  unload: '표준 파렛트 위에 하차',
  backLine: '후진하며 후진선 터치',
  reload: '다시 꽂아 상차',
  courseRev: '후진 코스로 출발 구역까지',
  place: '드럼통 위에 내려놓기',
  home: '도착선까지 후진',
  park: '주차보조선에 포크 내려놓기',
};

/**
 * 코스 진행 말 띠 [초심자 최종 2026-12-04: 4분 코스에서 지금 어디인지 모름]: 공개문제 작업 순서를 다섯 말로, 지금 것만 굵게. 숫자 없음.
 * 판정 단계 → 띠 칸: 출발·상차 / 전진 코스 / 하차(후진선 터치·다시 상차 포함) / 후진 코스 / 드럼 위 내려놓고 주차
 */
export const COURSE_WORDS = ['상차', '전진 코스', '하차', '후진 코스', '내려놓고 주차'] as const;
const STAGE_STEP: Record<Stage, number> = { ready: 0, toStart: 0, load1: 0, courseFwd: 1, unload: 2, backLine: 2, reload: 2, courseRev: 3, place: 4, home: 4, park: 4, done: 4 };
export function courseStep(s: Stage): number {
  return STAGE_STEP[s];
}
function strip(words: readonly string[], at: number): string {
  return `<span class="strip">${words.map((w, i) => (i === at ? `<b>${esc(w)}</b>` : `<i>${esc(w)}</i>`)).join('<span class="sep">›</span>')}</span>`;
}
/** 연습 시험·실제 시험 위 띠 (+ 연습 시험은 지금 할 일 한 줄) */
export function courseGuideHtml(step: number, line: string): string {
  return `${strip(COURSE_WORDS, step)}${line ? `<span class="g-line">${esc(line)}</span>` : ''}`;
}
/** 레슨 띠에 쓸 짧은 이름 (레슨 순서대로) */
const LESSON_WORDS: Record<string, string> = { levers: '레버', straight: '직진·후진', load: '상차', unload: '하차', fwd: '전진 코스', rev: '후진 코스' };

export interface LessonPanel {
  /** 레슨 차례 (띠에서 굵게) */
  ids: readonly string[];
  at: number;
  title: string;
  text: string;
  note: string | null;
  demo: boolean;
  cleared: boolean;
  slow: boolean;
  canDemo: boolean;
  hasNext: boolean;
}
export function lessonPanelHtml(p: LessonPanel): string {
  const note = p.note ? `<p class="ls-note">${esc(p.note)}</p>` : '';
  const tag = p.demo ? '<span class="ls-tag">시범 · 보기만 해요</span>' : '';
  let btns: string;
  if (p.demo) btns = `<button class="btn" data-act="stopDemo">${ACTION_LABEL.stopDemo}</button>`;
  else if (p.cleared) btns = `${p.hasNext ? '<button class="btn go" data-act="next">다음 레슨</button>' : ''}<button class="btn" data-act="retry">${ACTION_LABEL.retry}</button><button class="btn" data-act="lessons">${ACTION_LABEL.lessons}</button>`;
  else btns = `${p.canDemo ? `<button class="btn" data-act="demo">${ACTION_LABEL.demo}</button>` : ''}`;
  // [초심자 검수 2026-12-04] '천천히'만으로는 무엇이 느려지는지 모름
  const slow = `<button class="btn${p.slow ? ' on' : ''}" data-act="slow">${p.slow ? '보통 속도로' : '느리게 보기'}</button>`;
  // 레슨 제목 대신 여섯 레슨 띠 (지금 레슨 굵게) [초심자 최종 2026-12-04]
  const head = p.ids.length ? strip(p.ids.map((id) => LESSON_WORDS[id] ?? id), p.at) : esc(p.title);
  return `<p class="ls-title">${tag}${head}</p><p class="ls-text">${esc(p.text)}</p>${note}<div class="ls-btns">${btns}${slow}</div>`;
}
