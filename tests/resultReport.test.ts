import { beforeEach, expect, test } from 'vitest';
import { failTip, FIX_TIPS } from '../src/sim/fixTips';
import { JUDGE_RULES } from '../src/sim/judge/rules';
import type { JudgeResult } from '../src/sim/judge/score';
import { makeReport, recordResult } from '../src/sim/resultReport';
import { LESSONS } from '../src/sim/lessons';
import { resultHtml } from '../src/ui/resultView';
import { installFakeStorage } from './fakeStorage';

beforeEach(() => installFakeStorage());

const base: JudgeResult = { pass: true, finished: true, score: 100, load: 45, unload: 55, taskTime: 200, fail: null, fixes: [] };
const text = (html: string) => html.replace(/<[^>]+>/g, ' ');

test('pass: stamp, score sheet, no fail line, nothing to fix', () => {
  const r = makeReport(base, true, null);
  expect(r.stamp).toBe('합격');
  expect(r.dqLine).toBeNull();
  expect(r.sheet!.total).toBe(100);
  expect(r.time).toBe('시간 안');
  expect(r.main).toBeNull();
});

test('fail: one fail line, the main fix is the fail with a lesson, fixes go to others', () => {
  const res: JudgeResult = { ...base, pass: false, score: 0, fail: { code: 'D-LINE', clause: 7, title: '라인 터치', detail: '링 바깥 선' }, fixes: [{ code: 'W-HEIGHT', title: '주행 때 포크 높이를 무릎 아래로 유지', group: 'load' }] };
  const r = makeReport(res, true, 'courseRev');
  expect(r.stamp).toBe('불합격');
  expect(r.dqLine).toBe('라인 터치 · 실격');
  expect(r.main!.lesson).toBe('rev');
  expect(r.main!.what).toContain('링 바깥 선');
  expect(r.others).toHaveLength(1);
  expect(r.sheet!.dq).toBe(true);
  const h = text(resultHtml(r));
  expect(h).toContain('불합격');
  expect(h).not.toMatch(/(^|[^불])합격/);
});

test('no fail: the first fix is the main one', () => {
  const res: JudgeResult = { ...base, score: 95, load: 40, fixes: [{ code: 'W-INSERT', title: '포크를 끝까지 꽂기', group: 'load' }] };
  const r = makeReport(res, true, null);
  expect(r.main!.name).toBe('포크를 끝까지 꽂기');
  expect(r.main!.lesson).toBe('load');
  expect(r.others).toEqual([]);
});

test('free practice: no stamp, no score sheet', () => {
  const r = makeReport({ ...base, pass: false, finished: false, score: 0, taskTime: null }, false, null);
  expect(r.stamp).toBeNull();
  expect(r.sheet).toBeNull();
  expect(r.time).toBeNull();
  expect(text(resultHtml(r))).not.toMatch(/합격/);
  // 중간에 그만둔 판: '고칠 것 없음'이라 하지 않음
  expect(text(resultHtml(r))).toContain('끝까지 가지 않아');
  expect(text(resultHtml(r))).not.toContain('고칠 점도 없었어요');
});

test('every fail and fix code has a fact, an existing lesson, and no digits in the words', () => {
  const ids = new Set(LESSONS.map((l) => l.id));
  const stages = ['toStart', 'load1', 'courseFwd', 'unload', 'backLine', 'reload', 'courseRev', 'place', 'home', 'park'] as const;
  for (const r of JUDGE_RULES) {
    const tips = r.kind === 'warning' ? [FIX_TIPS[r.id]] : stages.flatMap((s) => [failTip(r.id, '링 바깥 선', s), failTip(r.id, '작업구역②', s), failTip(r.id, '출발선', s)]);
    for (const t of tips) {
      expect(t, r.id).toBeTruthy();
      expect(t.what.length).toBeGreaterThan(0);
      if (t.lesson) expect(ids.has(t.lesson), `${r.id} ${t.lesson}`).toBe(true);
      expect(t.what + (t.tip ?? '')).not.toMatch(/\d|학원마다|인칭/);
    }
  }
});

test('result words: only the score sheet carries numbers', () => {
  const res: JudgeResult = { ...base, pass: false, score: 0, fail: { code: 'D-TIME', clause: 2, title: '제한 시간 넘음', detail: '4분' }, taskTime: 250, fixes: [{ code: 'W-PUSH', title: '꽂을 때 파렛트를 많이 밂', group: 'load' }] };
  const h = resultHtml(makeReport(res, true, 'courseRev'));
  const noSheet = text(h.replace(/<table[\s\S]*<\/table>/, ''));
  expect(noSheet).not.toMatch(/\d/);
  expect(h).toContain('시간 초과');
});

test('records: runs always, recent only for exam modes', async () => {
  const r = makeReport(base, true, null);
  recordResult(r, 'free');
  recordResult(r, 'exam');
  const { loadRuns, todayKey } = await import('../src/core/practiceLog');
  const { recentLine } = await import('../src/core/recentLog');
  expect(loadRuns(todayKey()).total).toBe(2);
  expect(recentLine('course')!.text).toBe('지난 판 합격');
});
