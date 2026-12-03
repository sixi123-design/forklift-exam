/**
 * 결과표 객체 (설계 §9: 합격/불합격 + 몫별 한마디 + 제일 고칠 것 하나). judge.result()와 첫 실격 때·끝날 때 단계에서 만든다.
 * [강사 검토 2026-12-04] 숫자 없음: 화물상차·화물하차 몫마다 '깔끔 / 고칠 점 있음 / 실격' (못 간 몫은 '안 함'), 합계 줄 없음 (도장이 대신).
 * 공단 감점표는 비공개라 점수는 앱이 지은 값 → 숫자로 보이면 "95점이면 안전"으로 믿음. 배점 45·55는 공개문제라 아래 안내 줄에만.
 * 시간은 '시간 안 / 시간 초과' 말로. 자유 연습·배우기는 채점하지 않는다.
 * 기록: 연습 판수(practiceLog), 시험 모드는 최근 판(recentLog). 중간에 그만둔 판은 최근 판에 안 넣음 [최종 검토 M4].
 */
import { bumpRuns, todayKey } from '../core/practiceLog';
import { pushRecent } from '../core/recentLog';
import type { ModeKey } from '../core/ruleEngine';
import { failTip, FIX_TIPS, type FixTip } from './fixTips';
import type { Stage } from './judge/judge';
import { JUDGE } from './judge/rules';
import { LOAD_MAX, UNLOAD_MAX, type JudgeResult } from './judge/score';
import type { FixGroup } from './judge/rules';

export type PartWord = '깔끔' | '고칠 점 있음' | '실격' | '안 함';

export interface ResultReport {
  graded: boolean;
  /** 합격·불합격 (채점하는 모드만) */
  stamp: '합격' | '불합격' | null;
  /** 실격 한 줄: '라인 터치 · 실격' (채점 안 하는 모드는 '시험이면 실격 · 라인 터치') */
  dqLine: string | null;
  /** 판이 어떻게 끝났나 한 줄 */
  head: string;
  /** 시간 (말로): 시간 안 · 시간 초과 · null(출발 전·그만둠·채점 안 함) */
  time: '시간 안' | '시간 초과' | null;
  /** 몫별 한마디 (채점 모드) */
  parts: { load: PartWord; unload: PartWord } | null;
  /** 제일 고칠 것 하나 */
  main: (FixTip & { name: string }) | null;
  /** 그 밖에 고칠 것 */
  others: { name: string; what: string }[];
  /** 제일 고칠 것이 없을 때 한 줄 */
  empty: string;
  /** 배점 안내 (숫자는 여기만, 채점 모드) */
  guide: string | null;
  /** 아래 작은 안내 */
  note: string;
  /** 실격 없이 중간에 그만둠 */
  abandoned: boolean;
}

/** 상차 몫 단계 (출발 ~ 전진 코스). 그 뒤는 하차 몫 (하차 ~ 드럼 하차·주차) [공개문제 작업 구분] */
const LOAD_STAGES: readonly Stage[] = ['toStart', 'load1', 'courseFwd'];
const groupOf = (s: Stage | null): FixGroup => (s === null || LOAD_STAGES.includes(s) ? 'load' : 'unload');

export function makeReport(r: JudgeResult, graded: boolean, failStage: Stage | null, endStage: Stage | null = null): ResultReport {
  const fixes = r.fixes.map((f) => ({ name: f.title, group: f.group, tip: FIX_TIPS[f.code] ?? { what: f.title, tip: null, lesson: null } }));
  let main: ResultReport['main'] = null;
  let rest = fixes;
  if (r.fail) main = { name: r.fail.title, ...failTip(r.fail.code, r.fail.detail, failStage) };
  else if (fixes.length) {
    main = { name: fixes[0].name, ...fixes[0].tip };
    rest = fixes.slice(1);
  }
  const abandoned = !r.finished && !r.fail;
  const head = graded
    ? r.fail
      ? r.finished
        ? '끝까지 갔지만 실격이 있어요'
        : '실격으로 멈췄어요'
      : r.finished
        ? '과제를 끝냈어요'
        : '끝까지 가지 않았어요'
    : r.finished
      ? '끝까지 갔어요'
      : '끝까지 가지 않았어요';
  const time = !graded || abandoned || r.taskTime === null ? null : r.taskTime > JUDGE.timeLimit ? '시간 초과' : '시간 안';
  // 몫별 한마디: 실격 난 몫은 실격, 끝까지 안 간 뒤쪽 몫은 '안 함'
  const reachedUnload = r.finished || groupOf(endStage) === 'unload';
  const word = (g: FixGroup): PartWord => {
    if (r.fail && groupOf(failStage) === g) return '실격';
    if (g === 'unload' && !reachedUnload) return '안 함';
    return fixes.some((f) => f.group === g) ? '고칠 점 있음' : '깔끔';
  };
  return {
    graded,
    stamp: graded ? (r.pass ? '합격' : '불합격') : null,
    dqLine: r.fail ? (graded ? `${r.fail.title} · 실격` : `시험이면 실격 · ${r.fail.title}`) : null,
    head,
    time,
    parts: graded ? { load: word('load'), unload: word('unload') } : null,
    main,
    others: rest.map((f) => ({ name: f.name, what: f.tip.what })),
    // 중간에 그만둔 판을 '고칠 것 없음'으로 말하지 않음. 칭찬 없이 사실만
    empty: r.finished ? '실격 없음 · 고칠 점 없음' : '끝까지 가지 않아 다 보지 못했어요',
    guide: graded ? `배점: 상차 ${LOAD_MAX} · 하차 ${UNLOAD_MAX}` : null,
    note: graded ? '고칠 점은 앱 기준이에요. 공단 감점표는 비공개' : '자유 연습은 점수를 매기지 않아요. 시험이면 어떤지만 알려 줘요',
    abandoned,
  };
}

/** 결과가 나왔을 때 한 번: 연습 판수, 시험 모드는 최근 판 (그만둔 판은 빼고) */
export function recordResult(rep: ResultReport, mode: ModeKey, d = new Date()): void {
  bumpRuns(todayKey(d));
  if ((mode === 'practice' || mode === 'exam') && !rep.abandoned) pushRecent('course', { pass: rep.stamp === '합격', issue: rep.main?.name ?? null, lesson: rep.main?.lesson ?? undefined });
}
