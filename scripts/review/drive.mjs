// 자유 운전 직접 해 보기: node scripts/review/drive.mjs [port]  (dev 서버가 떠 있어야 함)
import { launch } from './cdp.mjs';
const port = process.argv[2] ?? '5199';
const url = `http://localhost:${port}/?debug&mode=free`; // 7차부터 첫 화면이 홈: 자유 연습으로 바로 운전 (8차)
const out = [];
const metrics = (b, w, h) => b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });

const b = await launch({ w: 844, h: 390 });
await metrics(b, 844, 390);
await b.open(url);
await b.sleep(1500);
out.push(await b.shot('drive-start'));
// 실제 조작: 주차브레이크 풀기 → F → 가속 (키보드)
await b.tap('#btn-park');
await b.tap('#gear-box [data-gear="F"]');
await b.hold('KeyW', 2500);
const s1 = await b.js(`JSON.stringify({x:__fk.v.frontAxle.x.toFixed(2), sp:__fk.v.speed.toFixed(2), gear:__fk.v.gear, park:__fk.v.parking})`);
out.push('after accel ' + s1);
out.push(await b.shot('drive-moving'));
// 왼쪽으로 꺾으며 (A)
await b.js(`(async()=>{})()`);
await b.hold('KeyA', 900);
await b.hold('KeyW', 1500);
out.push('after turn ' + (await b.js(`JSON.stringify({x:__fk.v.frontAxle.x.toFixed(2), z:__fk.v.frontAxle.z.toFixed(2), h:(__fk.v.heading*57.3).toFixed(0), st:(__fk.v.steer*57.3).toFixed(0)})`)));
out.push(await b.shot('drive-turning'));
// 세로 통로에 세워 북쪽을 보게 (순간이동) → 운전석 앞, 후진 시선
await b.js(`(()=>{const v=__fk.v; v.speed=0; v.frontAxle={x:0,z:2}; v.heading=-Math.PI/2; v.steer=0; v.setGear('F');})()`);
await b.sleep(800);
out.push(await b.shot('drive-channel'));
await b.js(`(()=>{const v=__fk.v; v.parking=true; v.speed=0; v.setGear('R');})()`);
await b.sleep(1200);
out.push(await b.shot('drive-reverse'));
// 라인 터치: 링 바깥선에 바퀴를 붙임
await b.js(`(()=>{const v=__fk.v; v.setGear('F'); const D=__fk.c.D; v.frontAxle={x:9.4*D-0.45, z:0.5}; v.heading=-Math.PI/2; v.speed=0.5;})()`);
await b.sleep(600);
out.push('toast ' + (await b.js(`document.getElementById('toast').hidden ? '(숨김)' : document.getElementById('toast').textContent`)));
out.push(await b.shot('drive-linetouch'));
// 몸 내밀기 (드럼통 앞)
await b.js(`(()=>{const v=__fk.v; v.speed=0; v.setGear('F'); const c=__fk.c; v.frontAxle={x:c.drum.c.x-2.2, z:c.drum.c.z}; v.heading=0;})()`);
await b.tap('#btn-lean');
await b.sleep(900);
out.push(await b.shot('drive-lean'));
await b.tap('#btn-lean');
await b.tap('#btn-view');
await b.sleep(600);
out.push(await b.shot('drive-chase'));
await b.tap('#btn-view');
// 세로
for (const [w, h] of [[390, 844], [360, 740]]) {
  await metrics(b, w, h);
  await b.js(`(()=>{const v=__fk.v; v.speed=0; v.setGear('N'); v.frontAxle={...__fk.c.startPose.frontAxle}; v.heading=0;})()`);
  await b.sleep(900);
  out.push(await b.shot(`drive-portrait-${w}`));
}
out.push('debug ' + (await b.js(`document.getElementById('debug').textContent`)));
await b.close();
console.log(out.join('\n'));
