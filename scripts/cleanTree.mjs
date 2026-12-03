// 배포 전 검사: 커밋 안 된 변경이 있거나 main 브랜치가 아니면 멈춘다.
// 굴착앱에서 일주일치 작업이 git에 없이 배포된 사고(2026-11-25) 때문에 넣음.
// main만: 단계 브랜치(p8-finish 등)를 합치기 전에 내보내거나, 합친 뒤 옛 브랜치에서 내보내는 일을 막음 [최종 검토 I3]
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** `git status --porcelain` 출력이 비었나 */
export function isClean(porcelain) {
  return porcelain.trim() === '';
}

/** `git rev-parse --abbrev-ref HEAD` 출력이 main인가 (떨어진 HEAD는 'HEAD'라 안 됨) */
export function onMain(branch) {
  return branch.trim() === 'main';
}

/** 배포를 막을 이유 한 줄 (없으면 null). deploy.mjs도 부름 */
export function blockReason(git = (c) => execSync(c).toString()) {
  const out = git('git status --porcelain');
  if (!isClean(out)) return '커밋 안 된 변경이 있어 배포를 멈춥니다\n' + out;
  const br = git('git rev-parse --abbrev-ref HEAD').trim();
  if (!onMain(br)) return `main 브랜치에서만 배포합니다 (지금: ${br}). 단계 브랜치는 main에 합친 뒤 main에서`;
  return null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const why = blockReason();
  if (why) {
    console.error(why);
    process.exit(1);
  }
}
