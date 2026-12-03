/**
 * 리그·빨리 감기 (6단계): 자동 운전 표시까지 감아 레슨 시작 자리·구간 다시 하기를 만든다.
 */
import { expect, test } from 'vitest';
import { PRACTICE, TUTORIAL } from '../src/core/ruleEngine';
import { Autopilot, MARKS } from '../src/dev/autopilot';
import { cellOf } from '../src/sim/judge/area';
import { FastForward, makeRig, RIG_DT, stepRig } from '../src/sim/rig';

test('fast-forward to stubFront: loaded at the unload stub, judge in courseFwd, no fixes', () => {
  const r = makeRig(TUTORIAL);
  const ff = new FastForward(r, 'stubFront');
  expect(ff.run()).toBe(true);
  expect(ff.ok).toBe(true);
  expect(r.judge.stage).toBe('courseFwd');
  expect(r.load.moving.state).toBe('forks');
  expect(cellOf(r.c, r.v.frontAxle)).toBe('stub');
  expect(Math.abs(r.v.speed)).toBeLessThan(0.01);
  expect(r.judge.result().fixes).toEqual([]);
  expect(r.judge.engine.disqualifications()).toEqual([]);
});

test('budgeted run returns early and resumes to the same place', () => {
  const r = makeRig(TUTORIAL);
  let clock = 0;
  // 가짜 시계: 부를 때마다 1ms → 예산 5ms면 몇 번에 나눠 돎
  const ff = new FastForward(r, 'loaded', () => (clock += 1));
  let calls = 0;
  while (!ff.run(5)) calls++;
  expect(calls).toBeGreaterThan(0);
  expect(ff.ok).toBe(true);
  expect(r.load.moving.state).toBe('forks');
});

test('marks chain: from each mark the pilot reaches the next, and the whole run still passes', () => {
  const r = makeRig(PRACTICE);
  r.judge.signal();
  let from: (typeof MARKS)[number] | undefined;
  for (const m of MARKS) {
    const p = new Autopilot(r, {}, { from, until: m });
    let t = 0;
    while (!p.done && t < 200) {
      stepRig(r, RIG_DT, p);
      t += RIG_DT;
    }
    expect(p.done, `reach ${m}`).toBe(true);
    from = m;
  }
  // 끝 표시 뒤: 포크를 내린 채 서 있으면 끝
  for (let t = 0; t < 3 && r.judge.stage !== 'done'; t += RIG_DT) stepRig(r);
  const res = r.judge.result();
  expect(res.fail).toBeNull();
  expect(res.pass).toBe(true);
});
