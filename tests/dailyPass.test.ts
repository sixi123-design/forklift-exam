import { beforeEach, describe, expect, it } from 'vitest';
import { installFakeStorage } from './fakeStorage';
import { PASS_COUNT_AFTER, passLeft, PassRun } from '../src/core/dailyPass';

describe('매일 무료 체험 (실제 시험 종목마다 하루 1판)', () => {
  beforeEach(() => installFakeStorage());
  const day1 = new Date(2026, 10, 22, 9);
  const day1late = new Date(2026, 10, 22, 23, 59);
  const day2 = new Date(2026, 10, 23, 0, 1);
  it('처음엔 남아 있고, 10초 넘게 하면 그날은 끝 · 다음 날 다시', () => {
    expect(passLeft('course', day1)).toBe(true);
    const r = new PassRun('course', () => day1);
    r.tick(PASS_COUNT_AFTER - 1);
    expect(passLeft('course', day1)).toBe(true);
    r.tick(2);
    expect(passLeft('course', day1late)).toBe(false);
    expect(passLeft('course', day2)).toBe(true);
  });
  it('10초 안에 나가면(전화 등) 안 치고, 결과가 나오면 10초 전이어도 친다', () => {
    const r = new PassRun('course', () => day1);
    r.tick(3);
    expect(passLeft('course', day1)).toBe(true);
    r.end();
    expect(passLeft('course', day1)).toBe(false);
  });
});
