// 모델 확인 스크린샷: node scripts/review/modelShots.mjs [port]  (npm run dev -- --port 5199 이 떠 있어야 함)
import { launch, SHOTS } from './cdp.mjs';
const port = process.argv[2] ?? '5199';
const shots = (process.argv[3] ?? 'side,front,rear,cab,cabDown,cabBack').split(',');
const b = await launch({ w: 844, h: 390 });
for (const v of shots) {
  const [view, extra] = v.split('@');
  await b.open(`http://localhost:${port}/model.html?view=${view}${extra ? '&' + extra : ''}`);
  await b.sleep(800);
  console.log(await b.shot('model-' + v.replace(/[@=&.]/g, '_')));
}
await b.close();
console.log('shots in', SHOTS);
