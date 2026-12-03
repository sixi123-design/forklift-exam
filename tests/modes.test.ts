import { expect, test } from 'vitest';
import { menu, type Phase } from '../src/app/flow';
import { canStart, MODE_ORDER, MODE_SPECS, SECTIONS } from '../src/app/modes';
import { CHECK_ITEMS, CHECK_TOTAL, SIGNAL_DELAY, StartCheck } from '../src/sim/startCheck';
import { MARKS } from '../src/dev/autopilot';

const PHASES: Phase[] = ['pick', 'lessons', 'prep', 'check', 'drive', 'demo', 'result'];

test('flow has retry and pick from every state (no dead ends)', () => {
  for (const m of MODE_ORDER)
    for (const p of PHASES) {
      if (p === 'pick') continue;
      const a = menu(p, m);
      expect(a, `${m} ${p}`).toContain('pick');
      if (p !== 'lessons') expect(a, `${m} ${p}`).toContain('retry');
    }
  expect(menu('drive', 'free')).toContain('section');
  expect(menu('drive', 'exam')).not.toContain('finish');
  expect(menu('drive', 'tutorial')).toContain('demo');
});

test('modes: timing only in exam modes, examiner only in the real exam, one gate function', () => {
  expect(MODE_SPECS.free.flags.timeLimit).toBe(false);
  expect(MODE_SPECS.tutorial.flags.timeLimit).toBe(false);
  expect(MODE_SPECS.practice.flags.timeLimit && MODE_SPECS.practice.check && MODE_SPECS.practice.startLimit).toBe(true);
  expect(MODE_SPECS.exam.flags.failEnds).toBe(true);
  expect(MODE_SPECS.practice.flags.failEnds).toBe(false);
  expect(MODE_SPECS.free.flags.failEnds).toBe(false);
  expect(MODE_ORDER.filter((m) => MODE_SPECS[m].examiner)).toEqual(['exam']);
  for (const m of MODE_ORDER) expect(canStart(m)).toBe(true);
  for (const s of SECTIONS) if (s.from) expect(MARKS).toContain(s.from);
});

test('start check: items in order, ready only after the check, signal after the hand goes up', () => {
  const c = new StartCheck();
  expect(c.ready()).toBe(false);
  const seen: string[] = [];
  let signal = false;
  for (let t = 0; t < CHECK_TOTAL + 0.05; t += 1 / 60) for (const e of c.step(1 / 60)) e.t === 'item' ? seen.push(e.key) : e.t === 'signal' && (signal = true);
  expect(seen).toEqual(CHECK_ITEMS.map((i) => i.key));
  expect(signal).toBe(false);
  // 기다려도 신호 없음: 수험자가 준비를 알려야 함
  for (let t = 0; t < 5; t += 1 / 60) c.step(1 / 60);
  expect(c.signaled).toBe(false);
  expect(c.ready()).toBe(true);
  expect(c.ready()).toBe(false);
  let at = 0;
  for (let t = 0; t < 3 && !c.signaled; t += 1 / 60) {
    c.step(1 / 60);
    at = t;
  }
  expect(c.signaled).toBe(true);
  expect(at).toBeGreaterThanOrEqual(SIGNAL_DELAY - 0.05);
  for (const i of CHECK_ITEMS) expect(i.label + i.note).not.toMatch(/\d/);
});
