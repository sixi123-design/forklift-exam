// 시험장 배경 보기 (헤드리스 Edge): node scripts/review/yard.mjs [port]
// 화질 부드럽게(0)·보통(1)에서 운전석 출발 자리·밖에서 보기·전진 코스·후진 코스 자리를 찍고 그리기 수를 적음.
// 스크린샷: %TEMP%\fk-review-shots\p8\yard-*. 끝나면 브라우저·서버 끔.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, SHOTS } from './cdp.mjs';

const port = process.argv[2] ?? '5194';
const DIR = join(SHOTS, 'p8');
mkdirSync(DIR, { recursive: true });
let bad = 0;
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
  await b.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
  const shot = async (name) => {
    await b.sleep(600);
    const r = await b.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(DIR, `yard-${name}.png`), Buffer.from(r.data, 'base64'));
    console.log('shot', join(DIR, `yard-${name}.png`), 'calls', await b.js('__gl.info.render.calls'));
  };
  for (const q of ['0', '1']) {
    await b.pre(`try{localStorage.setItem('fk-q','${q}')}catch{}`);
    await b.open(`http://localhost:${port}/?dev&mode=free`);
    for (let k = 0; k < 40 && (await b.js('__app.phase')) !== 'drive'; k++) await b.sleep(250);
    await b.js(`document.querySelector('.hud').style.visibility='hidden'`);
    await shot(`q${q}-cab-start`);
    await b.tap('#btn-view');
    await shot(`q${q}-chase-start`);
    await b.tap('#btn-view');
    await b.js('__auto({})');
    for (let k = 0; k < 400 && (await b.js('__fk.judge.stage')) !== 'courseFwd'; k++) await b.js('__fk.simSteps(30)');
    await b.js('__fk.simSteps(240)');
    await shot(`q${q}-cab-fwd`);
    for (let k = 0; k < 900 && (await b.js('__fk.judge.stage')) !== 'courseRev'; k++) await b.js('__fk.simSteps(30)');
    await b.js('__fk.simSteps(200)');
    await shot(`q${q}-cab-rev`);
    for (let k = 0; k < 900 && (await b.js('__fk.judge.stage')) !== 'home'; k++) await b.js('__fk.simSteps(30)');
    await shot(`q${q}-cab-home`);
  }
  console.log(bad ? `SOMETHING BAD (${bad})` : 'ALL OK');
} finally {
  if (b) await b.close();
  server.kill();
}
