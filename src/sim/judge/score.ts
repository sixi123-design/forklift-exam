/**
 * 점수·결과 객체. 배점 [공개문제]: 화물상차작업 45 + 화물하차작업 55.
 * 실격이 있거나 끝까지 못 가면 0점 불합격. 실격 없이 끝내면 합격이고, [해석] 고칠 점은 점수를 60 아래로 내리지 않음 (설계 §10-1).
 */
import type { Violation } from '../../core/ruleEngine';
import { JUDGE, ruleById, type FixGroup } from './rules';

export interface JudgeResult {
  pass: boolean;
  /** 도착선을 지나 포크를 내려놓고 섬 (done) */
  finished: boolean;
  score: number;
  /** 상차 몫 (45 만점), 하차 몫 (55 만점). 고칠 점만 깎음 */
  load: number;
  unload: number;
  /** 출발선 ~ 도착선 (s). 출발 전이면 null */
  taskTime: number | null;
  /** 첫 실격 */
  fail: { code: string; clause: number; title: string; detail: string } | null;
  /** 고칠 점 (코드마다 한 번) */
  fixes: { code: string; title: string; group: FixGroup }[];
}

export const LOAD_MAX = 45;
export const UNLOAD_MAX = 55;

export function makeResult(violations: readonly Violation[], finished: boolean, taskTime: number | null): JudgeResult {
  const first = violations.find((v) => v.kind === 'disqualify') ?? null;
  const fixes: JudgeResult['fixes'] = [];
  for (const v of violations) {
    if (v.kind !== 'warning' || fixes.some((f) => f.code === v.id)) continue;
    const r = ruleById.get(v.id);
    fixes.push({ code: v.id, title: v.title, group: r?.group ?? 'load' });
  }
  const cost = (g: FixGroup) => fixes.filter((f) => f.group === g).length * JUDGE.fixCost;
  const load = Math.max(0, LOAD_MAX - cost('load'));
  const unload = Math.max(0, UNLOAD_MAX - cost('unload'));
  const pass = finished && !first;
  return {
    pass,
    finished,
    score: pass ? Math.max(JUDGE.passFloor, load + unload) : 0,
    load,
    unload,
    taskTime,
    fail: first ? { code: first.id, clause: ruleById.get(first.id)?.clause ?? 0, title: first.title, detail: first.detail } : null,
    fixes,
  };
}
