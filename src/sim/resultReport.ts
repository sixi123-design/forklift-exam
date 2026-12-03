/**
 * 결과표 객체 (설계 §9: 합격/불합격 + 점수표 + 제일 고칠 것 하나). judge.result()와 첫 실격 때 단계에서 만든다.
 * 숫자는 점수표 점수만 (시간은 '시간 안 / 시간 초과' 말로). 자유 연습·배우기는 채점하지 않는다.
 * 기록: 연습 판수(practiceLog), 시험 모드는 최근 판(recentLog).
 */
import { bumpRuns, todayKey } from '../core/practiceLog';
import { pushRecent } from '../core/recentLog';
import type { ModeKey } from '../core/ruleEngine';
import { failTip, FIX_TIPS, type FixTip } from './fixTips';
import type { Stage } from './judge/judge';
import { JUDGE } from './judge/rules';
import { LOAD_MAX, UNLOAD_MAX, type JudgeResult } from './judge/score';

export interface ResultReport {
  graded: boolean;
  /** 합격·불합격 (채점하는 모드만) */
  stamp: '합격' | '불합격' | null;
  /** 실격 한 줄: '라인 터치 · 실격' */
  dqLine: string | null;
  /** 판이 어떻게 끝났나 한 줄 */
  head: string;
  /** 시간 (말로): 시간 안 · 시간 초과 · null(출발 전) */
  time: '시간 안' | '시간 초과' | null;
  /** 점수표 (채점 모드). 실격이면 dq */
  sheet: { load: number; unload: number; total: number; loadMax: number; unloadMax: number; dq: boolean } | null;
  /** 제일 고칠 것 하나 */
  main: (FixTip & { name: string }) | null;
  /** 그 밖에 고칠 것 */
  others: { name: string; what: string }[];
  /** 제일 고칠 것이 없을 때 한 줄 */
  empty: string;
  /** 아래 작은 안내 */
  note: string;
}

export function makeReport(r: JudgeResult, graded: boolean, failStage: Stage | null): ResultReport {
  const fixes = r.fixes.map((f) => ({ name: f.title, tip: FIX_TIPS[f.code] ?? { what: f.title, tip: null, lesson: null } }));
  let main: ResultReport['main'] = null;
  let rest = fixes;
  if (r.fail) main = { name: r.fail.title, ...failTip(r.fail.code, r.fail.detail, failStage) };
  else if (fixes.length) {
    main = { name: fixes[0].name, ...fixes[0].tip };
    rest = fixes.slice(1);
  }
  const head = r.fail ? (r.finished ? '끝까지 갔지만 실격이 있어요' : '실격으로 멈췄어요') : r.finished ? '과제를 끝냈어요' : '끝까지 가지 않았어요';
  const time = !graded || r.taskTime === null ? null : r.taskTime > JUDGE.timeLimit ? '시간 초과' : '시간 안';
  return {
    graded,
    stamp: graded ? (r.pass ? '합격' : '불합격') : null,
    dqLine: r.fail ? `${r.fail.title} · 실격` : null,
    head,
    time,
    sheet: graded ? { load: r.load, unload: r.unload, total: r.pass ? r.score : 0, loadMax: LOAD_MAX, unloadMax: UNLOAD_MAX, dq: !!r.fail || !r.finished } : null,
    main,
    others: rest.map((f) => ({ name: f.name, what: f.tip.what })),
    // 중간에 그만둔 판을 '고칠 것 없음'으로 말하지 않음
    empty: r.finished ? '실격도 고칠 점도 없었어요' : '끝까지 가지 않아 다 보지 못했어요',
    note: graded ? '앱 채점 · 공단 세부 배점은 비공개라 고칠 점 감점은 앱 기준' : '이 모드는 채점하지 않아요. 채점은 연습 시험에서 해요',
  };
}

/** 결과가 나왔을 때 한 번: 연습 판수, 시험 모드는 최근 판 */
export function recordResult(rep: ResultReport, mode: ModeKey, d = new Date()): void {
  bumpRuns(todayKey(d));
  if (mode === 'practice' || mode === 'exam') pushRecent('course', { pass: rep.stamp === '합격', issue: rep.main?.name ?? null, lesson: rep.main?.lesson ?? undefined });
}
