import { describe, expect, it } from 'vitest';
import { cleanKey, isMockKey, LIVE, mockKey, verifyWith } from '../src/core/entitlement';

const CFG = { productId: 'prod123', url: 'https://x.gumroad.com/l/y', verifyUrl: 'https://api.gumroad.com/v2/licenses/verify' };
const res = (status: number, body: unknown) => async () => ({ ok: status < 400, status, json: async () => body });

describe('이용권 (검로드)', () => {
  it('설정이 없으면 가상 결제', () => expect(LIVE).toBe(false));

  it('가상 코드: 발급한 코드는 통과, 한 글자 바꾸면 거절, 공백·소문자는 정리', async () => {
    let i = 0;
    const k = mockKey(() => (i++ * 0.137) % 1);
    expect(isMockKey(k)).toBe(true);
    expect(isMockKey(k.slice(0, -1) + (k.endsWith('A') ? 'B' : 'A'))).toBe(false);
    expect((await verifyWith(null, ` ${k.toLowerCase()}\n`)).ok).toBe(true);
    expect(await verifyWith(null, 'ABCD-1234')).toEqual({ ok: false, why: 'invalid' });
    expect(await verifyWith(null, '  ')).toEqual({ ok: false, why: 'empty' });
  });

  it('검로드: 맞는 코드 통과 · 요청에 상품 ID와 사용 횟수 안 늘림', async () => {
    let sent = '';
    const f = async (_u: string, init: { body: string }) => {
      sent = init.body;
      return { ok: true, status: 200, json: async () => ({ success: true, purchase: { refunded: false } }) };
    };
    expect(await verifyWith(CFG, cleanKey(' AAAA-BBBB '), f)).toEqual({ ok: true });
    expect(sent).toContain('product_id=prod123');
    expect(sent).toContain('license_key=AAAA-BBBB');
    expect(sent).toContain('increment_uses_count=false');
  });

  it('검로드: 없는 코드 · 환불 · 지불 거절 · 오프라인', async () => {
    expect(await verifyWith(CFG, 'X', res(404, { success: false, message: 'That license does not exist' }))).toEqual({ ok: false, why: 'invalid' });
    expect(await verifyWith(CFG, 'X', res(200, { success: true, purchase: { refunded: true } }))).toEqual({ ok: false, why: 'refunded' });
    expect(await verifyWith(CFG, 'X', res(200, { success: true, purchase: { chargebacked: true } }))).toEqual({ ok: false, why: 'refunded' });
    expect(await verifyWith(CFG, 'X', async () => Promise.reject(new Error('net')))).toEqual({ ok: false, why: 'offline' });
    expect(await verifyWith(CFG, 'X', res(502, null))).toEqual({ ok: false, why: 'offline' });
  });

  it('새 기기에서 코드를 넣을 때만 사용 횟수를 센다 · 퍼진 코드(10대 넘음)는 거절', async () => {
    let sent = '';
    const f = (uses: number) => async (_u: string, init: { body: string }) => {
      sent = init.body;
      return { ok: true, status: 200, json: async () => ({ success: true, uses, purchase: {} }) };
    };
    expect(await verifyWith(CFG, 'K', f(1), true)).toEqual({ ok: true });
    expect(sent).toContain('increment_uses_count=true');
    expect(await verifyWith(CFG, 'K', f(10), true)).toEqual({ ok: true });
    expect(await verifyWith(CFG, 'K', f(11), true)).toEqual({ ok: false, why: 'limit' });
    // 앱을 열 때 다시 확인: 안 세고, 횟수가 많아도 이미 연 기기는 그대로
    expect(await verifyWith(CFG, 'K', f(40))).toEqual({ ok: true });
    expect(sent).toContain('increment_uses_count=false');
  });

  it('서버가 늦으면 기다리지 않고 오프라인으로', async () => {
    const slow = () => new Promise<never>(() => {});
    expect(await verifyWith(CFG, 'K', slow, false, 20)).toEqual({ ok: false, why: 'offline' });
  });

  it('가상 코드는 진짜 검로드에서 안 통함', async () => {
    const k = mockKey();
    expect(await verifyWith(CFG, k, res(404, { success: false }))).toEqual({ ok: false, why: 'invalid' });
  });
});
