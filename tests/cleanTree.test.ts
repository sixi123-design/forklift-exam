import { expect, test } from 'vitest';
import { isClean } from '../scripts/cleanTree.mjs';

test('clean porcelain', () => expect(isClean('')).toBe(true));
test('modified file blocks', () => expect(isClean(' M src/main.ts\n')).toBe(false));
test('untracked file blocks', () => expect(isClean('?? src/new.ts\n')).toBe(false));
