import { beforeEach, describe, expect, it } from 'vitest';

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  } as Storage;
});
const load = () => import('../src/core/recentLog');

describe('최근 시험 한 줄', () => {
  it('판이 없으면 null', async () => {
    const { recentLine } = await load();
    expect(recentLine('course')).toBeNull();
  });
  it('한 판 불합격: 지난 판 불합격 · 고칠 것', async () => {
    const { pushRecent, recentLine } = await load();
    pushRecent('course', { pass: false, issue: '평탄', lesson: 'flat' });
    expect(recentLine('course')).toEqual({ text: '지난 판 불합격 · 고칠 것: 평탄', weak: '평탄', lesson: 'flat' });
  });
  it('두 번 이상 나온 약점은 자꾸 걸리는 것, 최근 3판만', async () => {
    const { pushRecent, recentLine } = await load();
    pushRecent('course', { pass: true, issue: null });
    pushRecent('course', { pass: false, issue: '평탄', lesson: 'flat' });
    pushRecent('course', { pass: true, issue: '평탄', lesson: 'flat' });
    pushRecent('course', { pass: false, issue: '위치' });
    const l = recentLine('course')!;
    expect(l.text).toBe('최근 3판 중 1번 합격 · 자꾸 걸리는 것: 평탄');
    expect(l.lesson).toBe('flat');
  });
  it('모두 합격이고 고칠 것이 없으면 머리말만', async () => {
    const { pushRecent, recentLine } = await load();
    pushRecent('course', { pass: true, issue: null });
    pushRecent('course', { pass: true, issue: null });
    expect(recentLine('course')!.text).toBe('최근 2판 중 2번 합격');
  });
});
