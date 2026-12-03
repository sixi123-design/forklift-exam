// 몸 내밀기 화면만 (헤드리스 Edge): node scripts/review/lean.mjs [port]
// 상차 레슨 시범을 꽂기 직전·꽂은 뒤에 멈춰 조작부를 숨긴 화면을 찍음 (가로·세로). 후진 몸 내밀기(뒷바퀴)는 조작부를 둔 채. 끝나면 브라우저·서버 끔.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, SHOTS } from './cdp.mjs';

const port = process.argv[2] ?? '5197';
const DIR = join(SHOTS, 'p6');
mkdirSync(DIR, { recursive: true });
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', port, '--strictPort'], { stdio: 'ignore' });
let b = null;
try {
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(`http://localhost:${port}/`)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  b = await launch({ w: 844, h: 390 });
  const shot = async (name) => {
    await b.sleep(700);
    const r = await b.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(DIR, `${name}.png`), Buffer.from(r.data, 'base64'));
    console.log('shot', join(DIR, `${name}.png`));
  };
  for (const [w, h, tag] of [
    [844, 390, 'land'],
    [390, 844, 'port'],
  ]) {
    await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
    await b.open(`http://localhost:${port}/?dev&mode=tutorial`);
    await b.tap('[data-act="lesson"][data-id="load"]');
    for (let i = 0; i < 100 && (await b.js('__app.phase')) !== 'drive'; i++) await b.sleep(200);
    await b.tap('#lesson [data-act="demo"]');
    for (let i = 0; i < 100 && (await b.js('__app.phase')) !== 'demo'; i++) await b.sleep(200);
    const hide = (on) => b.js(`document.querySelector('.hud').style.visibility='${on ? 'hidden' : ''}'`);
    for (let k = 0; k < 200 && (await b.js('__app.tutor.step')) < 2; k++) await b.js('__fk.simSteps(20)');
    await hide(true);
    await shot(`${tag}-lean-approach`);
    // 포크 끝·파렛트 둘레 확대
    if (tag === 'land') {
      const r = await b.send('Page.captureScreenshot', { format: 'png', clip: { x: 330, y: 60, width: 260, height: 200, scale: 3 } });
      writeFileSync(join(DIR, `${tag}-lean-approach-zoom.png`), Buffer.from(r.data, 'base64'));
    }
    await hide(false);
    await shot(`${tag}-lean-approach-hud`);
    for (let k = 0; k < 200 && (await b.js('__app.tutor.step')) < 3; k++) await b.js('__fk.simSteps(20)');
    await hide(true);
    await shot(`${tag}-lean-inserted`);
    await hide(false);
    // 후진 몸 내밀기 [강사 최종 2026-12-04 §5-3]: 왼쪽 뒷바퀴와 그 옆 선이 조작부(레버 그림)에 안 가리고 보여야 함. 조작부는 그대로 둠
    await b.open(`http://localhost:${port}/?dev&mode=tutorial`);
    await b.tap('[data-act="lesson"][data-id="rev"]');
    for (let i = 0; i < 100 && (await b.js('__app.phase')) !== 'drive'; i++) await b.sleep(200);
    // 멈춘 채 찍음 (paused: 시뮬은 안 가고 시선만 따라감)
    await b.js(`__fk.v.speed = 0; __fk.v.setGear('R'); __fk.lean = true; __fk.paused = true`);
    await shot(`${tag}-lean-rear`);
    // 직진·후진 레슨 '뒷바퀴 일자' 단계 (기어 N)
    await b.open(`http://localhost:${port}/?dev&mode=tutorial`);
    await b.tap('[data-act="lesson"][data-id="straight"]');
    for (let i = 0; i < 100 && (await b.js('__app.phase')) !== 'drive'; i++) await b.sleep(200);
    await b.js(`__app.tutor.step = 2; __fk.lean = true; __fk.paused = true`);
    await shot(`${tag}-lean-rear-check`);
  }
} finally {
  if (b) await b.close();
  server.kill();
}
