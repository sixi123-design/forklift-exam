import { beforeEach, expect, it } from 'vitest';
import { installFakeStorage } from './fakeStorage';
import { FIRST_HINT, firstHint } from '../src/ui/firstHint';

installFakeStorage();
beforeEach(() => localStorage.clear());

it('몸 내밀기·시점: 처음 한 번만 한 줄, 서로 따로 [8차]', () => {
  expect(firstHint('lean')).toBe(FIRST_HINT.lean);
  expect(firstHint('lean')).toBeNull();
  expect(firstHint('view')).toBe(FIRST_HINT.view);
  expect(firstHint('view')).toBeNull();
  expect(localStorage.getItem('fk-hint-lean')).toBe('1');
});
it('한 줄은 짧고 숫자·학원 말 없음', () => {
  for (const t of Object.values(FIRST_HINT)) {
    expect(t.length).toBeLessThanOrEqual(32);
    expect(t).not.toMatch(/\d|학원/);
  }
});
