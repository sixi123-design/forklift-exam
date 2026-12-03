// 포크 직접 해 보기: node scripts/review/fork.mjs [port]  (dev 서버가 떠 있어야 함)
import { launch } from './cdp.mjs';
const port = process.argv[2] ?? '5199';
const url = `http://localhost:${port}/?debug&mode=free`; // 7차부터 첫 화면이 홈: 자유 연습으로 바로 운전 (8차)
const out = [];
const metrics = (b, w, h) => b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
const mouse = (b, type, x, y) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
const center = (b, sel) => b.js(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2, h:r.height}})()`);
const state = (b) => b.js(`JSON.stringify({lift:+__fk.mast.lift.toFixed(3), tilt:+(__fk.mast.tilt*57.3).toFixed(1), inL:+__fk.mast.input.lift.toFixed(2), inT:+__fk.mast.input.tilt.toFixed(2), ground:__fk.mast.onGround, end:__fk.mast.atEnd})`);
/** 레버를 dy비율(트랙 높이 대비, 아래 +)만큼 끌고 ms 동안 잡고 있다가 놓음 */
async function drag(b, sel, frac, ms, releaseAt) {
  const c = await center(b, `${sel} .lv-track`);
  await mouse(b, 'mousePressed', c.x, c.y);
  for (let i = 1; i <= 5; i++) await mouse(b, 'mouseMoved', c.x, c.y + (c.h * frac * i) / 5);
  await b.sleep(ms);
  if (releaseAt) {
    await mouse(b, 'mouseMoved', releaseAt.x, releaseAt.y);
    await mouse(b, 'mouseReleased', releaseAt.x, releaseAt.y);
  } else await mouse(b, 'mouseReleased', c.x, c.y + c.h * frac);
}

const b = await launch({ w: 844, h: 390 });
await metrics(b, 844, 390);
await b.open(url);
await b.sleep(1500);
out.push('1 start ' + (await state(b)));
out.push(await b.shot('fork-start'));
// 2 리프트 당기기 1초 (공회전)
await drag(b, '#lever-lift', 0.42, 1000);
out.push('2 raised ' + (await state(b)));
out.push(await b.shot('fork-raised'));
// 3 손 뗀 뒤 그대로
const h1 = await b.js('__fk.mast.lift');
await b.sleep(500);
out.push('3 hold ' + (await state(b)) + ' moved=' + Math.abs((await b.js('__fk.mast.lift')) - h1).toFixed(4));
// 4 드럼통 앞, 파렛트 높이
await b.js(`(()=>{const v=__fk.v; v.speed=0; v.setGear('F'); const c=__fk.c; v.frontAxle={x:c.drum.c.x-2.2, z:c.drum.c.z}; v.heading=0; __fk.mast.lift=0.95; __fk.mast.tilt=0;})()`);
await b.sleep(900);
out.push('4 drum ' + (await state(b)));
out.push(await b.shot('fork-drum'));
// 5 몸 내밀기
await b.tap('#btn-lean');
await b.sleep(900);
out.push(await b.shot('fork-drum-lean'));
await b.tap('#btn-lean');
// 6 틸트 끝까지 뒤로 (당김)
await drag(b, '#lever-tilt', 0.42, 5000);
out.push('6 tilt back ' + (await state(b)));
out.push(await b.shot('fork-tilt-back'));
await b.tap('#btn-view');
await b.sleep(700);
out.push(await b.shot('fork-tilt-back-chase'));
// 7 끝까지 올리기 (가속 밟은 채) → 시점 바깥에서 봄
await b.js(`(()=>{__fk.mast.lift=2.9;})()`);
await drag(b, '#lever-lift', 0.42, 1500);
out.push('7 top ' + (await state(b)));
await b.sleep(400);
out.push(await b.shot('fork-top-chase'));
await b.tap('#btn-view');
await b.sleep(700);
out.push(await b.shot('fork-top-cab'));
// 8 레버를 잡은 채 화면 밖으로 나가서 놓기
await b.js(`(()=>{__fk.mast.lift=1.0;})()`);
await drag(b, '#lever-lift', -0.42, 400, { x: 843, y: 389 });
await b.sleep(300);
const a8 = await b.js('__fk.mast.lift');
await b.sleep(500);
out.push('8 off-screen release ' + (await state(b)) + ' moved=' + Math.abs((await b.js('__fk.mast.lift')) - a8).toFixed(4));
// 3D 레버 방향: 리프트 당김 중 레버 회전
await b.js(`(()=>{__fk.mast.lift=0.3;})()`);
out.push('lint landscape ' + (await b.js(await import('node:fs').then((f) => f.readFileSync('tools/layout-lint.js', 'utf8')))));
// 9 세로
for (const [w, h] of [[390, 844], [360, 740]]) {
  await metrics(b, w, h);
  await b.js(`(()=>{const v=__fk.v; v.speed=0; v.setGear('N'); v.frontAxle={...__fk.c.startPose.frontAxle}; v.heading=__fk.c.startPose.heading; __fk.mast.lift=0.25; __fk.mast.tilt=0;})()`);
  await b.sleep(900);
  out.push(await b.shot(`fork-portrait-${w}`));
  out.push(`lint ${w} ` + (await b.js(await import('node:fs').then((f) => f.readFileSync('tools/layout-lint.js', 'utf8')))));
}
out.push('debug ' + (await b.js(`document.getElementById('debug').textContent`)));
await b.close();
console.log(out.join('\n'));
