// 저가폰 성능 재기 (헤드리스 Edge + CDP CPU 느리게): node scripts/review/perf.mjs [port] [rate]
// 화질 '부드럽게'(fk-q=0) 고정, CPU rate배 느리게 (기본 6). 끝나면 브라우저·서버 끔.
//  1. 홈 첫 화면: 주소를 연 뒤 홈 카드가 붙기까지 (ms), 첫 그림(FCP)
//  2. 운전 한 프레임: 자유 연습 운전 중 5초 — 프레임 간격 평균·p95, 메인 스레드 스크립트 시간/프레임 (Performance.getMetrics)
//  3. 홈 가만히: 5초 동안 스크립트 시간/초 (그리지 않는 화면이 일을 덜 하는지)
//     그리기 수·삼각형 (renderer.info, 화질 부드럽게)
//  4. 빨리 감기 준비: 구간 다시 하기 5곳 + 레슨 4개 시작까지 (ms)
// node scripts/review/perf.mjs [port] [rate] [--preview]
// 결과는 표준 출력 + %TEMP%\fk-review-shots\p8\perf-<rate>x.json. 판정(ALL OK)은 '준비 1.5초 안·운전 스크립트 8ms/프레임 안' [가정: 6배 느린 CPU 기준].
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, SHOTS } from './cdp.mjs';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const port = args[0] ?? '5196';
const rate = Number(args[1] ?? 6);
// --preview: 빌드한 dist를 vite preview로 (실제 배포판에 가까운 홈 첫 화면). 먼저 npm run build
const preview = process.argv.includes('--preview');
const root = `http://localhost:${port}/`;
const DIR = join(SHOTS, 'p8');
mkdirSync(DIR, { recursive: true });
const out = { rate, preview };
let bad = 0;
const check = (ok, what) => {
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'BAD '} ${what}`);
};

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', ...(preview ? ['preview'] : []), '--port', port, '--strictPort'], { stdio: 'ignore' });
let b = null;
try {
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(root)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  b = await launch({ w: 844, h: 390 });
  await b.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await b.pre(`try{localStorage.setItem('fk-q','0')}catch{}
    window.__perf={fcp:0,home:0};
    new PerformanceObserver(l=>{for(const e of l.getEntries()) if(e.name==='first-contentful-paint') __perf.fcp=e.startTime}).observe({type:'paint',buffered:true});
    const mo=new MutationObserver(()=>{if(!__perf.home&&document.querySelector('#ov .home, #ov [data-act="mode"]')){__perf.home=performance.now();mo.disconnect()}});
    document.addEventListener('DOMContentLoaded',()=>mo.observe(document.body,{subtree:true,childList:true}));`);
  await b.send('Performance.enable');
  // 0. 한 번 열어 Vite 변환을 데움 (첫 변환 시간은 개발 서버 탓이라 재지 않음)
  await b.open(`${root}?dev`);
  await b.send('Emulation.setCPUThrottlingRate', { rate });

  // 1. 홈 첫 화면 (세 번 재서 가운데)
  const homes = [];
  for (let i = 0; i < 3; i++) {
    await b.open(`${root}?dev`);
    for (let k = 0; k < 40 && !(await b.js('__perf.home')); k++) await b.sleep(250);
    homes.push(await b.js('({home: Math.round(__perf.home), fcp: Math.round(__perf.fcp)})'));
  }
  homes.sort((x, y) => x.home - y.home);
  out.home = homes[1];
  console.log(`home first card ${out.home.home}ms · FCP ${out.home.fcp}ms (${homes.map((h) => h.home).join('/')})`);

  const metric = async () => Object.fromEntries((await b.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const frames = async (sec) =>
    b.js(`new Promise(r=>{const d=[];let l=performance.now();const t0=l;function f(n){d.push(n-l);l=n;if(n-t0<${sec * 1000})requestAnimationFrame(f);else{d.sort((a,b)=>a-b);r({n:d.length,avg:+(d.reduce((s,x)=>s+x,0)/d.length).toFixed(1),p95:+d[Math.floor(d.length*0.95)].toFixed(1)})}}requestAnimationFrame(f)})`);
  const busy = async (sec, during) => {
    const m0 = await metric();
    const fr = await during();
    const m1 = await metric();
    const script = (m1.ScriptDuration - m0.ScriptDuration) * 1000;
    const task = (m1.TaskDuration - m0.TaskDuration) * 1000;
    return { ...fr, scriptPerFrame: fr?.n ? +(script / fr.n).toFixed(2) : undefined, scriptPerSec: +(script / sec).toFixed(1), taskPerSec: +(task / sec).toFixed(1) };
  };

  // 3. 홈 가만히
  out.homeIdle = await busy(5, async () => {
    await b.sleep(5000);
    return null;
  });
  console.log(`home idle: script ${out.homeIdle.scriptPerSec}ms/s · task ${out.homeIdle.taskPerSec}ms/s`);

  // 2. 운전: 자유 연습, 가속 밟고 핸들 조금 (자동 운전으로 몰아 장면이 움직이게)
  await b.open(`${root}?dev&mode=free`);
  for (let k = 0; k < 40 && (await b.js('__app.phase')) !== 'drive'; k++) await b.sleep(250);
  await b.js('__auto({})');
  await b.sleep(1500);
  out.drive = await busy(5, () => frames(5));
  out.drive.calls = await b.js("typeof __gl === 'undefined' ? null : __gl.info.render.calls");
  out.drive.tris = await b.js("typeof __gl === 'undefined' ? null : __gl.info.render.triangles");
  console.log(`drive: frame avg ${out.drive.avg}ms p95 ${out.drive.p95}ms (${out.drive.n} frames) · script ${out.drive.scriptPerFrame}ms/frame · draw calls ${out.drive.calls} · tris ${out.drive.tris}`);

  // 4. 빨리 감기 준비
  const prep = async (label, go) => {
    await b.js(go);
    const t0 = Date.now();
    await b.sleep(50);
    for (let k = 0; k < 400 && (await b.js('__app.phase')) === 'prep'; k++) await b.sleep(50);
    const ms = Date.now() - t0;
    console.log(`prep ${label}: ${ms}ms`);
    return ms;
  };
  out.prep = {};
  for (const [i, name] of [
    [1, '상차'],
    [2, '전진 코스'],
    [3, '하차'],
    [4, '후진 코스'],
    [5, '드럼통 하차·주차'],
  ]) {
    await b.open(`${root}?dev&mode=free`);
    for (let k = 0; k < 40 && (await b.js('__app.phase')) !== 'drive'; k++) await b.sleep(250);
    out.prep[`구간 ${name}`] = await prep(name, `__app.act('from',{i:'${i}'})`);
  }
  for (const id of ['load', 'unload', 'fwd', 'rev']) {
    await b.open(`${root}?dev`);
    out.prep[`레슨 ${id}`] = await prep(id, `__app.startLesson('${id}')`);
  }
  const worst = Math.max(...Object.values(out.prep));
  check(worst <= 1500, `prep worst ${worst}ms ≤ 1500ms at ${rate}x`);
  check(out.drive.scriptPerFrame <= 8, `drive script ${out.drive.scriptPerFrame}ms/frame ≤ 8ms at ${rate}x`);
  writeFileSync(join(DIR, `perf-${rate}x${preview ? '-preview' : ''}.json`), JSON.stringify(out, null, 2));
  console.log(bad ? `SOMETHING BAD (${bad})` : 'ALL OK');
} finally {
  if (b) await b.close();
  server.kill();
}
