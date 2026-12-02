// 배포 전 검사: 커밋 안 된 변경이 있으면 멈춘다.
// 굴착앱에서 일주일치 작업이 git에 없이 배포된 사고(2026-11-25) 때문에 넣음.
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** `git status --porcelain` 출력이 비었나 */
export function isClean(porcelain) {
  return porcelain.trim() === '';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = execSync('git status --porcelain').toString();
  if (!isClean(out)) {
    console.error('커밋 안 된 변경이 있어 배포를 멈춥니다\n' + out);
    process.exit(1);
  }
}
