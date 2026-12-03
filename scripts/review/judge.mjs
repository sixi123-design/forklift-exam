// 판정 직접 해 보기 (헤드리스 Edge): node scripts/review/judge.mjs [port]
// dev 서버를 스스로 띄우고 끝나면 브라우저·서버를 모두 끔.
// 실제 화면(DriveScreen)의 고정 스텝 경로 그대로 자동 운전(?dev __auto)을 돌린다. 빨리 감기는 __fk.simSteps(n) (같은 simStep).
// 맞게 한 판 1번 → 합격, 틀린 판 2번 → 맞는 사유로 실격 알림. 알림 글자에 숫자 없음.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { launch } from './cdp.mjs';

const port = process.argv[2] ?? '5199';
const url = `http://localhost:${port}/?dev&pro=1&mode=practice&skipcheck`; // pro=1: 개발 서버 테스트 이용권 (7단계 문)
const out = [];
const log = (s) => {
  out.push(s);
  console.log(s);
};
const metrics = (b, w, h) => b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
const numbersOnScreen = (b) =>
  b.js(`(()=>{const w=document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const r=[]; let n;
  while((n=w.nextNode())){const e=n.parentElement; if(!e||e.closest('#debug')) continue; const s=getComputedStyle(e); if(s.display==='none'||s.visibility==='hidden'||e.closest('[hidden]')) continue;
   const r2=e.getBoundingClientRect(); if(!r2.width) continue; if(/\\d/.test(n.textContent)) r.push(n.textContent.trim());} return r.join(' / ')||'없음'})()`);

// 알림을 모두 모음 (빨리 감기 중엔 화면에 잠깐만 보이므로)
const HOOK = `(()=>{
  const fk = __fk;
  window.__toasts = [];
  const t0 = fk.toast.bind(fk);
  fk.toast = (m) => { __toasts.push(m); t0(m); };
  return 'hooked';
})()`;

const RUNS = [
  { name: 'golden', plan: {}, want: { pass: true } },
  { name: 'skipBackLine', plan: { skipBackLine: true }, want: { fail: 'D-COURSE', toast: '코스대로 안 감 · 실격' } },
  { name: 'hitLine', plan: { hitLine: true }, want: { fail: 'D-LINE', toast: '라인 터치 · 실격' } },
];

async function run(b, r, w, h) {
  await metrics(b, w, h);
  await b.open(url);
  for (let i = 0; i < 20 && !(await b.js('typeof window.__auto === "function"')); i++) await b.sleep(250);
  await b.js(HOOK);
  await b.js(`__auto(${JSON.stringify(r.plan)})`);
  let shot = false;
  // 30스텝(0.5초)씩 빨리 감으며 판정 사건을 봄. 실격이 처음 난 순간 화면을 찍음
  for (let k = 0; k < 600; k++) {
    const s = await b.js(`(()=>{ __fk.simSteps(30); const L=__fk.judgeLog; return { fail: L.some(e=>e.t==='fail'), fin: L.some(e=>e.t==='finish'), stage: __fk.judge.stage, t: __fk.judge.t } })()`);
    if (s.fail && !shot) {
      shot = true;
      await b.sleep(150);
      await b.shot(`judge-${r.name}-${w}x${h}`);
      log(`  numbers on screen (debug 빼고): ${await numbersOnScreen(b)}`);
    }
    if (s.fin || (s.fail && r.want.fail) || s.t > 300) break;
  }
  if (!shot) {
    await b.sleep(150);
    await b.shot(`judge-${r.name}-${w}x${h}`);
    log(`  numbers on screen (debug 빼고): ${await numbersOnScreen(b)}`);
  }
  const res = await b.js(`(()=>{ const r=__fk.judge.result(); const f=__fk.judgeLog.filter(e=>e.t==='fail').map(e=>e.v.id+' '+e.v.detail); return { r, f, toasts: __toasts } })()`);
  let ok;
  if (r.want.pass) ok = res.r.pass && res.r.finished && res.f.length === 0 && res.toasts.includes('과제 끝 · 합격');
  else ok = res.f[0]?.startsWith(r.want.fail) && res.toasts.includes(r.want.toast) && !res.r.pass && !res.toasts.some((t) => t.includes('합격') && !t.includes('불합격'));
  const digits = res.toasts.filter((t) => /\d/.test(t));
  log(`${ok && !digits.length ? 'OK  ' : 'BAD '} ${r.name} @${w}x${h}: pass=${res.r.pass} finished=${res.r.finished} task=${res.r.taskTime?.toFixed(1)}s score=${res.r.score} fails=${JSON.stringify(res.f)} toasts=${JSON.stringify(res.toasts)}${digits.length ? ' DIGITS ' + JSON.stringify(digits) : ''}`);
  return ok && !digits.length;
}

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', port, '--strictPort'], { stdio: 'ignore' });
let b = null;
let allOk = true;
try {
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(`http://localhost:${port}/`)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  b = await launch({ w: 844, h: 390 });
  for (const r of RUNS) allOk = (await run(b, r, 844, 390)) && allOk;
  // 세로 화면에서 틀린 판 하나 더 (알림이 가리지 않는지)
  allOk = (await run(b, RUNS[2], 390, 844)) && allOk;
  log('lint 390 ' + (await b.js(readFileSync('tools/layout-lint.js', 'utf8'))));
  log(allOk ? 'ALL OK' : 'SOMETHING BAD');
} finally {
  if (b) await b.close();
  server.kill();
}
process.exitCode = allOk ? 0 : 1;
