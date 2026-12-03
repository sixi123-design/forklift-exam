// 새로 빌드한 dist/ 를 gh-pages 브랜치로 강제 푸시 (GitHub Pages: gh-pages 브랜치 / 루트)
// 직접 불러도 같은 검사(커밋 안 된 변경·main 아님·결제 설정 빔)를 하고, 있던 dist를 믿지 않고 여기서 빌드함 [최종 검토 M·아스트라 5]
import { execSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { blockReason } from './cleanTree.mjs';
import { buildEnv, missingPay, testPayAllowed } from './payEnv.mjs';
const why = blockReason();
if (why) {
  console.error(why);
  process.exit(1);
}
// 직접 불러도 결제 설정이 비면 멈춤 (npm run deploy는 빌드 전에도 검사함)
const miss = missingPay(await buildEnv());
if (miss.length && testPayAllowed()) {
  console.warn(`검로드 결제 설정 없음(${miss.join(', ')}): --test-pay라 가상(테스트) 결제로 배포합니다`);
} else if (miss.length) {
  console.error(`검로드 결제 설정이 비어 있어 배포를 멈춥니다: ${miss.join(', ')}`);
  process.exit(1);
}
execSync('npm run build', { stdio: 'inherit' });
const remote = execSync('git remote get-url origin').toString().trim();
const run = (c) => execSync(c, { cwd: 'dist', stdio: 'inherit' });
rmSync('dist/.git', { recursive: true, force: true }); // 이전 배포 기록 제거
writeFileSync('dist/.nojekyll', '');
run('git init -q -b gh-pages');
run('git add -A');
run('git -c user.name="deploy" -c user.email="deploy@users.noreply.github.com" commit -q --allow-empty -m "deploy"');
run(`git push -f ${remote} gh-pages`);
console.log('gh-pages 배포 완료');
