import { expect, test } from 'vitest';
import { menu, type Phase } from '../src/app/flow';
import { canStart, MODE_ORDER, MODE_SPECS, SECTIONS } from '../src/app/modes';
import { CHECK_ITEMS, SIGNAL_DELAY, StartCheck } from '../src/sim/startCheck';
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

test('운전·시범 메뉴에 설정 (레버 방향·소리), 홈·결과·준비 중·점검엔 없음 [8차]', () => {
  for (const m of MODE_ORDER) {
    for (const p of ['drive', 'demo'] as Phase[]) if (p !== 'demo' || m === 'tutorial') expect(menu(p, m), `${m} ${p}`).toContain('settings');
    // 시작 점검은 조작부(메뉴 버튼)가 가려진 카드 화면: 운전으로 들어가면 메뉴에서
    for (const p of ['pick', 'lessons', 'prep', 'check', 'result'] as Phase[]) expect(menu(p, m), `${m} ${p}`).not.toContain('settings');
  }
});

test('modes: timing only in exam modes, examiner only in the real exam, one gate function', () => {
  expect(MODE_SPECS.free.flags.timeLimit).toBe(false);
  expect(MODE_SPECS.tutorial.flags.timeLimit).toBe(false);
  expect(MODE_SPECS.practice.flags.timeLimit && MODE_SPECS.practice.check && MODE_SPECS.practice.startLimit).toBe(true);
  expect(MODE_SPECS.exam.flags.failEnds).toBe(true);
  expect(MODE_SPECS.practice.flags.failEnds).toBe(false);
  expect(MODE_SPECS.free.flags.failEnds).toBe(false);
  expect(MODE_ORDER.filter((m) => MODE_SPECS[m].examiner)).toEqual(['exam']);
  for (const m of MODE_ORDER) expect(canStart(m, { pro: true, passLeft: false, ticket: false, test: null })).toBe(true);
  for (const s of SECTIONS) if (s.from) expect(MARKS).toContain(s.from);
});

test('start check: items start unchecked, the user ticks each, ready only after all, signal after the hand goes up', () => {
  const c = new StartCheck();
  // 저절로 켜지지 않음 [초심자 검수 2026-12-04]
  for (let t = 0; t < 5; t += 1 / 60) c.step(1 / 60);
  expect(c.done).toEqual([]);
  expect(c.ready()).toBe(false);
  for (const i of CHECK_ITEMS.slice(0, -1)) expect(c.tick(i.key)).toBe(true);
  expect(c.tick(CHECK_ITEMS[0].key)).toBe(false);
  expect(c.ready()).toBe(false);
  c.tick(CHECK_ITEMS[CHECK_ITEMS.length - 1].key);
  expect(c.done).toEqual(CHECK_ITEMS.map((i) => i.key));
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
  // [강사 검토 2026-12-04] 작업복장 품목
  expect(CHECK_ITEMS[0].note).toContain('긴바지');
});
