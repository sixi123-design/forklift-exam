/**
 * 모드 흐름 화면 조각 (HTML 문자열): 임시 모드 고르기 · 레슨 목록 · 준비 중 · 시작 점검 · 메뉴 · 구간 · 레슨 판.
 * 버튼은 data-act로 표시하고 src/app/modeApp.ts가 한 곳에서 받는다. 숫자 없이 짧은 한국어. 강사·초심자 검수 대상 문구 파일입니다.
 * 진짜 홈 화면(세로 포함)·결제는 7단계.
 */
import { ACTION_LABEL, type Action } from '../app/flow';
import { MODE_ORDER, MODE_SPECS, SECTIONS } from '../app/modes';
import type { ModeKey } from '../core/ruleEngine';
import type { Stage } from '../sim/judge/judge';
import { CHECK_ITEMS, type StartCheck } from '../sim/startCheck';

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function pickHtml(): string {
  const rows = MODE_ORDER.map((k) => {
    const s = MODE_SPECS[k];
    return `<button class="pick-row" data-act="mode" data-mode="${k}"><b>${esc(s.title)}</b><span>${esc(s.sub)}</span></button>`;
  }).join('');
  return `<div class="card pick"><p class="card-title">무엇을 할까요</p><div class="pick-list">${rows}</div></div>`;
}

export function lessonsHtml(lessons: readonly { id: string; title: string; sub: string }[]): string {
  const rows = lessons.map((l) => `<button class="pick-row" data-act="lesson" data-id="${esc(l.id)}"><b>${esc(l.title)}</b><span>${esc(l.sub)}</span></button>`).join('');
  return `<div class="card pick"><p class="card-title">배우기</p><div class="pick-list">${rows}</div><div class="actions"><button class="btn" data-act="pick">${ACTION_LABEL.pick}</button></div></div>`;
}

export function prepHtml(what: string): string {
  return `<div class="card small"><p class="card-title">${esc(what)}</p><p class="card-sub">자리를 만드는 중이에요</p><div class="actions"><button class="btn" data-act="pick">${ACTION_LABEL.pick}</button></div></div>`;
}

/** 시작 점검 판. ready = 손을 들었음 (신호 기다림) */
export function checkHtml(c: StartCheck, mode: ModeKey): string {
  const done = new Set(c.done);
  const rows = CHECK_ITEMS.map((i) => `<li class="${done.has(i.key) ? 'on' : ''}"><i></i><b>${esc(i.label)}</b><span>${esc(i.note)}</span></li>`).join('');
  const waiting = c.readyAt >= 0;
  const btn = waiting
    ? '<p class="card-sub wait">감독관 신호를 기다려요</p>'
    : `<button class="btn go" data-act="ready"${c.canReady ? '' : ' disabled'}>준비 끝 · 손 들기</button>`;
  return `<div class="card check"><p class="card-title">${esc(MODE_SPECS[mode].title)} · 시작 점검</p><ul class="check-list">${rows}</ul><div class="actions">${btn}<button class="btn" data-act="pick">${ACTION_LABEL.pick}</button></div></div>`;
}

export function sheetHtml(actions: Action[]): string {
  const b = actions.map((a) => `<button class="btn${a === 'retry' ? ' go' : ''}" data-act="${a}">${ACTION_LABEL[a]}</button>`).join('');
  return `<div class="card sheet-card">${b}<button class="btn ghost" data-act="close">닫기</button></div>`;
}

export function sectionsHtml(): string {
  const b = SECTIONS.map((s, i) => `<button class="btn" data-act="from" data-i="${i}">${esc(s.title)}</button>`).join('');
  return `<div class="card sheet-card"><p class="card-title">구간 다시 하기</p>${b}<button class="btn ghost" data-act="close">닫기</button></div>`;
}

/** 연습 시험 길잡이: 지금 할 일 (공개문제 작업 순서) */
export const STAGE_GUIDE: Partial<Record<Stage, string>> = {
  toStart: '포크를 들고 출발선을 넘어요',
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

export interface LessonPanel {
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
  const tag = p.demo ? '<span class="ls-tag">시범</span>' : '';
  let btns: string;
  if (p.demo) btns = `<button class="btn" data-act="stopDemo">${ACTION_LABEL.stopDemo}</button>`;
  else if (p.cleared) btns = `${p.hasNext ? '<button class="btn go" data-act="next">다음 레슨</button>' : ''}<button class="btn" data-act="retry">${ACTION_LABEL.retry}</button><button class="btn" data-act="lessons">${ACTION_LABEL.lessons}</button>`;
  else btns = `${p.canDemo ? `<button class="btn" data-act="demo">${ACTION_LABEL.demo}</button>` : ''}`;
  const slow = `<button class="btn${p.slow ? ' on' : ''}" data-act="slow">천천히</button>`;
  return `<p class="ls-title">${tag}${esc(p.title)}</p><p class="ls-text">${esc(p.text)}</p>${note}<div class="ls-btns">${btns}${slow}</div>`;
}
