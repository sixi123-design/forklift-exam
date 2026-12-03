import type { ModeKey } from './ruleEngine';

/**
 * 이용권: 자유 연습(·배우기)은 무료, 연습 시험·실제 시험은 유료.
 *
 * 결제는 검로드(Gumroad). 계정·로그인 없이 **구매 코드(검로드 라이선스 키)** 하나로 열고 되살린다.
 *  - 검로드에서 결제하면 메일·영수증 화면에 라이선스 키가 나온다 → 앱에 넣으면 검로드에 확인 → 이 기기에 저장
 *  - 폰을 바꾸거나 데이터를 지워도 같은 코드로 다시 열림
 *  - 환불·지불 거절된 코드는 다음에 앱을 열 때(온라인) 확인해서 잠금
 *
 * 설정 (.env 또는 배포 환경 변수). 비어 있으면 **가상(테스트) 결제**로 돈다:
 *  - VITE_GUMROAD_PRODUCT_ID  검로드 상품 ID (상품 편집 화면 > License key 항목에 나옴)
 *  - VITE_GUMROAD_URL         결제 페이지 주소 (예: https://이름.gumroad.com/l/상품)
 *  - VITE_LICENSE_VERIFY_URL  (선택) 확인 주소. 비우면 검로드 공개 API를 바로 부른다.
 *                              브라우저에서 막히면(CORS) 같은 요청을 넘겨주는 작은 서버리스 함수 주소를 넣는다.
 */
export const PAID_MODES: readonly ModeKey[] = ['practice', 'exam'];

const env = (import.meta as unknown as { env?: Record<string, string | boolean | undefined> }).env ?? {};
const str = (k: string) => (typeof env[k] === 'string' ? (env[k] as string).trim() : '');
export const GUMROAD = {
  productId: str('VITE_GUMROAD_PRODUCT_ID'),
  url: str('VITE_GUMROAD_URL'),
  verifyUrl: str('VITE_LICENSE_VERIFY_URL') || 'https://api.gumroad.com/v2/licenses/verify',
};
/** 진짜 검로드에 연결됐나. 아니면 가상 결제 (테스트 코드만 받음) */
export const LIVE = !!(GUMROAD.productId && GUMROAD.url);

const KEY = 'fk-license';
type Saved = { key: string; at: number; mock?: boolean; email?: string };

function load(): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return v && typeof v.key === 'string' ? v : null;
  } catch {
    return null;
  }
}
function store(v: Saved | null) {
  try {
    if (v) localStorage.setItem(KEY, JSON.stringify(v));
    else localStorage.removeItem(KEY);
  } catch {
    /* 저장 못 하는 창(시크릿 등): 이번 접속 동안만 */
  }
  mem = v;
}
let mem: Saved | null = null;

export function hasPro(): boolean {
  return !!mem;
}
export const isLocked = (m: ModeKey) => PAID_MODES.includes(m) && !hasPro();
/**
 * 구매자 표시 (가린 이메일, 예: ab***@gmail.com). 화면 구석에 늘 보여 코드를 남에게 주면 내 이메일이 남의 폰에 뜬다 —
 * 친구끼리 공유를 꺼리게 하는 장치. 이메일을 모르면(예전 구매·가상 결제) null
 */
export function buyerTag(): string | null {
  const e = mem?.email;
  if (!e) return null;
  const [id, dom] = e.split('@');
  if (!dom) return null;
  return `${id.slice(0, 2)}***@${dom}`;
}
/** 지금 열려 있는 코드 (설정 화면에 보여 주기용) */
export const licenseKey = () => mem?.key ?? null;

// ---------- 가상(테스트) 코드: MOCK-XXXX-XXXX-CCCC (마지막 네 자리 = 앞 여덟 자리 검사값) ----------
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function check4(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  let out = '';
  for (let i = 0; i < 4; i++) out += ALPHA[(h >>> (i * 5)) & 31];
  return out;
}
export function mockKey(rand = Math.random) {
  let body = '';
  for (let i = 0; i < 8; i++) body += ALPHA[Math.floor(rand() * ALPHA.length)];
  return `MOCK-${body.slice(0, 4)}-${body.slice(4)}-${check4(body)}`;
}
export function isMockKey(k: string) {
  const m = /^MOCK-([A-Z2-9]{4})-([A-Z2-9]{4})-([A-Z2-9]{4})$/.exec(k.trim().toUpperCase());
  return !!m && check4(m[1] + m[2]) === m[3];
}

/** 사람이 붙여 넣은 코드 정리: 앞뒤 공백·줄바꿈 제거 */
export const cleanKey = (k: string) => k.replace(/\s+/g, '').trim();

export type Verify = { ok: true; email?: string } | { ok: false; why: 'empty' | 'invalid' | 'refunded' | 'offline' | 'limit' };
/**
 * 구매 코드 하나로 열 수 있는 기기 수: 인터넷에 퍼진 코드만 막는 상한 (앱 주인 2026-11-22).
 * 새 기기·새 브라우저에서 코드를 넣을 때마다 검로드 서버의 사용 횟수(uses)가 1 오른다 — 사용자가 지울 수 없는 기록.
 * 3대처럼 낮게 잡으면 저장소 지우기·시크릿 창·폰 교체로 정상 구매자가 막혀 '초기화해 주세요' 문의가 쏟아진다 → 정상 사용으로는 안 닿을 10.
 * 친구 한두 명 공유는 구매자 이메일 표시(buyer)로 꺼리게 하고, 퍼진 코드는 검로드에서 비활성화하면 다음 실행 때 모두 잠긴다(recheck).
 * 이 횟수는 환불 기준도 겸한다: 0이면 코드를 한 번도 안 넣은 것(환불 가능)
 */
export const MAX_DEVICES = 10;
/** 서버 답을 이만큼만 기다린다 (ms). 느린 통신에서 버튼이 하염없이 묶이지 않게 */
export const VERIFY_TIMEOUT = 5000;
type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** 검로드에 코드 확인. count면 이 기기를 한 대로 센다(새 기기에서 코드를 넣을 때만 — 앱을 열 때 다시 확인할 때는 안 센다) */
export function verifyKey(raw: string, f?: Fetch, count = false): Promise<Verify> {
  return verifyWith(LIVE ? GUMROAD : null, raw, f, count);
}
/** cfg가 null이면 가상 결제 (테스트 코드만) */
export async function verifyWith(cfg: typeof GUMROAD | null, raw: string, f: Fetch = (u, i) => fetch(u, i), count = false, timeout = VERIFY_TIMEOUT): Promise<Verify> {
  const key = cleanKey(raw);
  if (!key) return { ok: false, why: 'empty' };
  // 가상 코드는 개발 서버에서만 받는다 (공개판에서 영구로 열리지 않게 — 공개판 테스트 결제는 1판만, main.ts)
  if (!cfg) return isMockKey(key) && env.DEV ? { ok: true } : { ok: false, why: 'invalid' };
  try {
    const call = f(cfg.verifyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ product_id: cfg.productId, license_key: key, increment_uses_count: count ? 'true' : 'false' }).toString(),
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((res) => (timer = setTimeout(() => res(null), timeout)));
    const r = await Promise.race([call, late]);
    clearTimeout(timer);
    if (!r) return { ok: false, why: 'offline' };
    // 검로드는 없는 코드면 404 + success:false
    const j = (await r.json().catch(() => null)) as { success?: boolean; uses?: number; purchase?: { refunded?: boolean; chargebacked?: boolean; disputed?: boolean; email?: string } } | null;
    if (!j) return { ok: false, why: r.ok ? 'invalid' : 'offline' };
    if (!j.success) return { ok: false, why: 'invalid' };
    const p = j.purchase ?? {};
    if (p.refunded || p.chargebacked || p.disputed) return { ok: false, why: 'refunded' };
    // 방금 센 이 기기까지 포함한 횟수
    if (count && typeof j.uses === 'number' && j.uses > MAX_DEVICES) return { ok: false, why: 'limit' };
    return typeof p.email === 'string' && p.email ? { ok: true, email: p.email } : { ok: true };
  } catch {
    return { ok: false, why: 'offline' };
  }
}

/** 구매 코드로 이용권 열기 (결제 직후 · 구매 복원 같은 길) */
export async function redeem(raw: string, f?: Fetch): Promise<Verify> {
  // 이 기기에 이미 같은 코드가 열려 있으면 다시 세지 않는다 (같은 기기에서 복원을 여러 번 눌러도 한 대)
  const again = !!mem && mem.key === cleanKey(raw);
  const v = await verifyKey(raw, f, !again);
  if (v.ok) store({ key: cleanKey(raw), at: Date.now(), mock: !LIVE || undefined, email: v.email });
  return v;
}

/** 앱을 열 때 한 번: 저장된 코드가 환불됐는지 다시 확인 (오프라인·서버 오류면 그대로 둠) */
export async function recheck(f?: Fetch): Promise<void> {
  if (!mem || !LIVE) return;
  const key = mem.key;
  const v = await verifyKey(key, f);
  // 확인하는 동안 새 코드를 넣었으면 그 코드는 건드리지 않음 [7차 검토 M3]
  if (mem?.key !== key) return;
  if (!v.ok && (v.why === 'invalid' || v.why === 'refunded')) store(null);
  else if (v.ok && v.email && mem && v.email !== mem.email) store({ ...mem, email: v.email });
}

/** 이 기기에서 이용권 지우기 (설정 > 이 기기에서 로그아웃 같은 용도·테스트) */
export const forget = () => store(null);

// ---------- 시작할 때 (가상 코드 함수가 위에서 정의된 뒤) ----------
mem = load();
// 예전 임시 표시(fk-pro) 정리. 개발 서버에서만 ?pro=1 / ?pro=0 으로 잠금 풀기·되돌리기
try {
  localStorage.removeItem('fk-pro');
  if (env.DEV) {
    const q = new URLSearchParams(location.search).get('pro');
    if (q === '1') store({ key: mockKey(), at: Date.now(), mock: true });
    if (q === '0') store(null);
  }
} catch {
  /* 무시 */
}
// 가상 코드는 진짜 검로드 연결판·공개판에서는 안 받는다 (테스트 때 넣은 코드로 열린 채 배포되지 않게)
if (mem?.mock && (LIVE || !env.DEV)) store(null);
