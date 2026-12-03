// 배포 전 검사: 검로드 결제 환경 변수가 비면 멈춘다 (7차 고치기, 검토 I2).
// 비어 있으면 앱이 가상(테스트) 결제로 돌아 공개판에서 유료 모드가 공짜로 열린다.
// Vite와 같은 방식으로 읽는다: 셸 환경 변수 > .env.production.local > .env.production > .env.local > .env
import { fileURLToPath } from 'node:url';

export const PAY_KEYS = ['VITE_GUMROAD_PRODUCT_ID', 'VITE_GUMROAD_URL'];

/** 빈 결제 변수 이름들 (공백만 있어도 빈 것) */
export function missingPay(env) {
  return PAY_KEYS.filter((k) => typeof env[k] !== 'string' || env[k].trim() === '');
}

/**
 * 앱 주인이 결제 없이 가상(테스트) 결제로 내보내기로 한 배포인가 (굴착앱처럼, 2026-12-04).
 * 명령에 --test-pay를 붙여야만 통과 — 실수로 빈 값으로 나가는 일은 그대로 막음
 */
export function testPayAllowed(argv = process.argv) {
  return argv.includes('--test-pay');
}

/** 배포 빌드(production)가 볼 값 */
export async function buildEnv(cwd = process.cwd()) {
  const { loadEnv } = await import('vite');
  return loadEnv('production', cwd, 'VITE_');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const miss = missingPay(await buildEnv());
  if (miss.length && testPayAllowed()) {
    console.warn(`검로드 결제 설정 없음(${miss.join(', ')}): --test-pay라 가상(테스트) 결제로 배포합니다`);
  } else if (miss.length) {
    console.error(
      `검로드 결제 설정이 비어 있어 배포를 멈춥니다: ${miss.join(', ')}\n` +
        '비어 있으면 공개판이 테스트 결제로 돌아 유료 모드가 공짜로 열립니다.\n' +
        '.env.production(커밋 안 함) 또는 셸 환경 변수에 두 값을 넣고 다시 배포하세요 (.env.example 참고).',
    );
    process.exit(1);
  }
}
