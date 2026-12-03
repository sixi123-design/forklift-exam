import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { buildEnv, missingPay, testPayAllowed } from '../scripts/payEnv.mjs';

const ID = 'VITE_GUMROAD_PRODUCT_ID';
const URL = 'VITE_GUMROAD_URL';

test('both set: deploy may go on', () => expect(missingPay({ [ID]: 'abc', [URL]: 'https://x.gumroad.com/l/y' })).toEqual([]));
test('nothing set blocks with both names', () => expect(missingPay({})).toEqual([ID, URL]));
test('only one set blocks (half-configured)', () => expect(missingPay({ [ID]: 'abc' })).toEqual([URL]));
test('blank or spaces count as empty', () => expect(missingPay({ [ID]: '  ', [URL]: '' })).toEqual([ID, URL]));
test('reads .env files the way the production build does', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fk-payenv-'));
  writeFileSync(join(dir, '.env'), `${ID}=\n${URL}=\n`);
  writeFileSync(join(dir, '.env.production'), `${ID}=prod123\n${URL}=https://x.gumroad.com/l/y\n`);
  const saved = [process.env[ID], process.env[URL]];
  delete process.env[ID];
  delete process.env[URL];
  try {
    expect(missingPay(await buildEnv(dir))).toEqual([]);
  } finally {
    if (saved[0] !== undefined) process.env[ID] = saved[0];
    if (saved[1] !== undefined) process.env[URL] = saved[1];
  }
});
test('test payment only with an explicit --test-pay flag', () => {
  expect(testPayAllowed(['node', 'deploy.mjs'])).toBe(false);
  expect(testPayAllowed(['node', 'deploy.mjs', '--test-pay'])).toBe(true);
});
