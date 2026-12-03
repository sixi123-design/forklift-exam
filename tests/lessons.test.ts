/**
 * 배우기 레슨 (6단계): 시범(자동 운전 + 단계 auto)이 레슨의 모든 단계를 끝까지 넘긴다
 * = 단계 끝 조건이 맞게 운전하면 닿는 조건이다 (맞게 했는데 레슨이 안 넘어가는 일 없음).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { TUTORIAL } from '../src/core/ruleEngine';
import { Autopilot } from '../src/dev/autopilot';
import { LESSONS, lessonTexts, type LessonCtx } from '../src/sim/lessons';
import { FastForward, makeRig, RIG_DT, stepRig } from '../src/sim/rig';
import { Tutor } from '../src/sim/tutorial';

function start(id: string) {
  const l = LESSONS.find((x) => x.id === id)!;
  const r = makeRig(TUTORIAL);
  if (l.from) expect(new FastForward(r, l.from).run()).toBe(true);
  else if (!l.noJudge) r.judge.signal();
  const ctx: LessonCtx = Object.assign(r, { lean: false, flip: false });
  return { l, ctx, tutor: new Tutor(l, ctx) };
}

describe('demo clears lesson', () => {
  for (const l of LESSONS)
    test(l.id, () => {
      const { ctx, tutor } = start(l.id);
      tutor.demo = true;
      const pilot = l.demoUntil ? new Autopilot(ctx, l.demoPlan, { from: l.from, until: l.demoUntil }) : null;
      const fails: string[] = [];
      let t = 0;
      for (; t < 240 && !tutor.cleared; t += RIG_DT) {
        for (const e of stepRig(ctx, RIG_DT, pilot)) if (e.t === 'fail') fails.push(`${e.v.id} ${e.v.detail}`);
        tutor.update(RIG_DT);
      }
      if (!tutor.cleared) console.log(`${l.id} stuck at step ${tutor.step}: ${tutor.text()} · pilot ${pilot?.task}`);
      expect(fails).toEqual([]);
      expect(tutor.cleared).toBe(true);
    });
});

test('a lesson does not clear by itself when nobody drives', () => {
  for (const l of LESSONS) {
    const { ctx, tutor } = start(l.id);
    for (let t = 0; t < 3; t += RIG_DT) {
      stepRig(ctx);
      tutor.update(RIG_DT);
    }
    expect(tutor.cleared, l.id).toBe(false);
  }
});

test('lesson text: no numbers, one answer, no inching, short', () => {
  const { ctx } = start('levers');
  const all = [...lessonTexts(ctx), ...lessonTexts({ ...ctx, flip: true })];
  // 코치 문구까지: 소스의 한글 문자열 전부
  const src = readFileSync('src/sim/lessons.ts', 'utf8');
  const strs = [...src.matchAll(/'([^'\n]*[가-힣][^'\n]*)'|`([^`\n]*[가-힣][^`\n]*)`/g)].map((m) => (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, ''));
  for (const s of [...all, ...strs]) {
    expect(s, s).not.toMatch(/\d/);
    expect(s).not.toMatch(/학원마다|다를 수|인칭/);
    expect(s).not.toMatch(/잘했|훌륭|완벽|최고|대단/);
  }
  for (const s of all) expect(s.length, s).toBeLessThanOrEqual(44);
});

test('lever words follow the flip setting', () => {
  const { ctx } = start('levers');
  const l = LESSONS[0];
  expect(l.steps[0].text(ctx)).toContain('당겨');
  expect(l.steps[0].text({ ...ctx, flip: true })).toContain('밀어');
});

test('instructor order [강사 검토 2026-12-04]: start order, turn order, finish with N and parking', () => {
  const { ctx } = start('levers');
  const texts = (id: string) => LESSONS.find((l) => l.id === id)!.steps.map((s) => s.text(ctx));
  const st = texts('straight');
  const at = (arr: string[], w: string) => arr.findIndex((x) => x.includes(w));
  expect(at(st, '주차브레이크')).toBe(0);
  expect(at(st, '정강이')).toBe(1);
  expect(at(st, '뒷바퀴')).toBe(2);
  expect(at(st, 'F')).toBe(3);
  const fwd = texts('fwd');
  expect(at(fwd, '붙여')).toBeLessThan(at(fwd, '감아요'));
  expect(at(fwd, '풀어요')).toBe(at(fwd, '감아요') + 1);
  const rev = texts('rev');
  expect(rev[1].indexOf('붙여')).toBeLessThan(rev[1].indexOf('감아요'));
  expect(at(rev, '백레스트')).toBeGreaterThan(0);
  expect(rev[rev.length - 1]).toContain('주차브레이크');
  expect(texts('unload').find((x) => x.includes('선에 대요'))).toMatch(/^기어 N/);
  expect(texts('load')[0]).toContain('구멍 가운데');
  expect(texts('load')[0]).not.toContain('살짝 위');
});

test('뒷바퀴 일자 step [강사 최종 2026-12-04 §5-2]: rear-wheel view, and the wheels must be straight', () => {
  const { ctx, tutor } = start('straight');
  // 앞 두 단계를 건너뜀
  tutor.step = 2;
  const st = tutor.current!;
  expect(st.rearLean).toBe(true);
  ctx.v.steer = 0.4;
  ctx.lean = true;
  for (let t = 0; t < 1; t += RIG_DT) tutor.update(RIG_DT);
  expect(tutor.step).toBe(2);
  expect(tutor.coach).toContain('뒷바퀴');
  ctx.v.steer = 0;
  for (let t = 0; t < 1; t += RIG_DT) tutor.update(RIG_DT);
  expect(tutor.step).toBe(3);
});
