import { expect, test } from 'vitest';
import { blockReason, isClean, onMain } from '../scripts/cleanTree.mjs';

test('clean porcelain', () => expect(isClean('')).toBe(true));
test('modified file blocks', () => expect(isClean(' M src/main.ts\n')).toBe(false));
test('untracked file blocks', () => expect(isClean('?? src/new.ts\n')).toBe(false));
test('only main deploys [최종 검토 I3]', () => {
  expect(onMain('main\n')).toBe(true);
  expect(onMain('p8-finish\n')).toBe(false);
  expect(onMain('HEAD\n')).toBe(false);
  expect(onMain('master')).toBe(false);
});
test('blockReason: dirty first, then branch, else null', () => {
  const git = (st: string, br: string) => (c: string) => (c.includes('status') ? st : br);
  expect(blockReason(git(' M a.ts\n', 'main\n'))).toMatch(/커밋 안 된/);
  expect(blockReason(git('', 'p8-finish\n'))).toMatch(/main 브랜치에서만.*p8-finish/);
  expect(blockReason(git('', 'main\n'))).toBeNull();
});
