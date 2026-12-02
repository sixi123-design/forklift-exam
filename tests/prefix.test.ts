import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';

test('no exc- storage keys (굴착앱 키가 남아 있지 않다)', () => {
  for (const d of ['src/core', 'src/ui', 'src/render', 'src/sim'])
    for (const f of readdirSync(d).filter((f) => f.endsWith('.ts'))) expect(readFileSync(`${d}/${f}`, 'utf8')).not.toMatch(/['`]exc-/);
});
