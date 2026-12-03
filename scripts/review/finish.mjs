// 8차 마감 직접 해 보기 (헤드리스 Edge): node scripts/review/finish.mjs [port]
// 가로 844×390 · 세로 390×844 각각: 홈 → 설정(소리 도움말) → 자유 연습 운전(둘레 배경) → 몸 내밀기·시점 첫 한 줄(두 번째는 없음)
// → 메뉴 → 설정 → 레버 방향 바꾸고 닫기(운전으로 돌아감, 레버 글자 바뀜) → 소리 장치(엔진이 돌고 홈에선 쉼)
// → 배우기 레슨(메뉴 설정 뒤 지시 글자 따라감) → 실제 시험 점검 → 운전(감독관, 설정 열어도 안 멈춤) → 결과.
// 스크린샷: %TEMP%\fk-review-shots\p8\final-*. layout-lint·화면 숫자 검사. 끝나면 브라우저·서버 끔.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, SHOTS } from './cdp.mjs';

const port = process.argv[2] ?? '5193';
const base = `http://localhost:${port}/?dev&pro=1`;
const DIR = join(SHOTS, 'p8');
mkdirSync(DIR, { recursive: true });
const LINT = readFileSync('tools/layout-lint.js', 'utf8');
let bad = 0;
const log = (s) => console.log(s);
const check = (ok, what) => {
  if (!ok) bad++;
  log(`${ok ? 'OK  ' : 'BAD '} ${what}`);
};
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
    await b.sleep(400);
    const r = await b.send('Page.captureScreenshot', { format: 'png' });
    const p = join(DIR, `final-${name}.png`);
    writeFileSync(p, Buffer.from(r.data, 'base64'));
    log(`  shot ${p}`);
  };
  const lint = async (name) => {
    const r = await b.js(LINT);
    check(r === 'OK', `lint ${name}: ${r.replace(/\n/g, ' | ')}`);
  };
  const digits = async (name) => {
    const r = await b.js(`(()=>{const w=document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const r=[]; let n;
      while((n=w.nextNode())){const e=n.parentElement; if(!e||e.closest('.pw-buy,.home-recent,.pw-runs,.tag.pass,[data-act="payFree"],.pick-row .no,.rr-guide,script,style')) continue; const s=getComputedStyle(e); if(s.display==='none'||s.visibility==='hidden'||e.closest('[hidden]')) continue;
      const q=e.getBoundingClientRect(); if(!q.width) continue; if(/\\d/.test(n.textContent)) r.push(n.textContent.trim());} return r.join(' / ')})()`);
    check(!r, `no digits on screen ${name}${r ? ': ' + r : ''}`);
  };
  const phase = () => b.js('__app.phase');
  const waitPhase = async (p, ms = 20000) => {
    for (let t = 0; t < ms; t += 200) {
      if ((await phase()) === p) return true;
      await b.sleep(200);
    }
    return false;
  };
  // 진짜 손가락 누름 (소리 잠금 풀기는 사람이 누른 것만 인정)
  const press = async (sel) => {
    const r = await b.js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const q=e.getBoundingClientRect(); return {x:q.x+q.width/2, y:q.y+q.height/2}})()`);
    if (!r) return 'NOT FOUND';
    for (const type of ['mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
    await b.sleep(120);
    return 'ok';
  };
  const toast = () => b.js(`(()=>{const t=document.querySelector('#toast'); return t.hidden ? '' : t.textContent})()`);
  const audio = () => b.js(`(()=>{const s=__fk.sound; const c=s.ctx; return c ? {state:c.state, eng:+s.engGain.gain.value.toFixed(3)} : null})()`);

  for (const [w, h, tag] of [
    [844, 390, 'land'],
    [390, 844, 'port'],
  ]) {
    log(`== ${tag} ${w}x${h}`);
    await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
    await b.open(base);
    await b.js(`localStorage.removeItem('fk-hint-lean'); localStorage.removeItem('fk-hint-view'); localStorage.removeItem('fk-lever-flip')`);
    await b.open(base);
    check((await phase()) === 'pick', 'opens on the home');
    await shot(`${tag}-01-home`);
    await lint('home');
    await digits('home');
    await press('[data-act="settings"]');
    const set = await b.js(`document.querySelector('#modal').innerText`);
    check(/엔진·유압·출발 호각/.test(set), 'settings: sound covers engine and hydraulics');
    await shot(`${tag}-02-settings`);
    await lint('settings');
    await press('[data-act="setClose"]');

    // ---- 자유 연습: 둘레 배경, 첫 한 줄, 소리
    await press('[data-act="mode"][data-mode="free"]');
    check(await waitPhase('drive'), 'free: drive');
    await b.sleep(600);
    const a1 = await audio();
    check(!!a1 && a1.state === 'running' && a1.eng > 0.05, `sound: engine idles while driving (${JSON.stringify(a1)})`);
    await shot(`${tag}-03-free-cab`);
    await lint('free cab');
    await digits('free cab');
    await press('#btn-lean');
    check(/옆에서 포크 끝과 구멍을 봐요/.test(await toast()), 'lean: first press says what it does');
    await shot(`${tag}-04-lean-first`);
    await lint('lean first hint');
    await press('#btn-lean');
    await b.sleep(2800);
    await press('#btn-lean');
    check((await toast()) === '', 'lean: second time no line');
    await press('#btn-lean');
    await press('#btn-view');
    check(/연습용 화면 · 시험엔 없어요/.test(await toast()), 'view: first press says what it does');
    await shot(`${tag}-05-chase-first`);
    await press('#btn-view');
    await b.sleep(2800);

    // ---- 메뉴 → 설정 → 레버 방향 바꾸고 닫기
    await press('#btn-menu');
    check(await b.js(`!!document.querySelector('#sheet [data-act="settings"]')`), 'menu: has settings');
    await shot(`${tag}-06-menu`);
    await lint('menu');
    await press('#sheet [data-act="settings"]');
    check(await b.js(`document.querySelector('#sheet').hidden && !document.querySelector('#modal').hidden`), 'menu settings: sheet closes, settings open');
    check(await b.js('__fk.paused'), 'menu settings: sim stays paused while open (practice)');
    const top0 = await b.js(`document.querySelector('#lever-lift .lv-top').textContent`);
    await press('[data-act="setFlip"][data-v="1"]');
    await shot(`${tag}-07-settings-over-drive`);
    await lint('settings over drive');
    await press('[data-act="setClose"]');
    await b.sleep(200);
    check((await phase()) === 'drive' && !(await b.js('__fk.paused')), 'settings closed: back to driving, not paused');
    const top1 = await b.js(`document.querySelector('#lever-lift .lv-top').textContent`);
    check(top0 === '내림' && top1 === '올림', `lever words follow the new direction (${top0} → ${top1})`);
    await press('#btn-menu');
    await press('#sheet [data-act="settings"]');
    await press('[data-act="setFlip"][data-v="0"]');
    await press('[data-act="setClose"]');

    // ---- 홈으로 가면 엔진 소리 줄이고 쉼
    await press('#btn-menu');
    await press('#sheet [data-act="pick"]');
    await b.sleep(2600);
    const a2 = await audio();
    check(!!a2 && a2.eng < 0.01 && a2.state === 'suspended', `sound: silent and resting on the home (${JSON.stringify(a2)})`);

    // ---- 배우기 레슨: 메뉴 설정에서 레버 방향 → 지시 글자 따라감
    await b.open(`${base}&mode=tutorial`);
    await press('[data-act="lesson"][data-id="levers"]');
    check(await waitPhase('drive'), 'lesson: drive');
    const t0 = await b.js(`document.querySelector('#lesson').innerText`);
    await shot(`${tag}-08-lesson`);
    await lint('lesson');
    await press('#btn-menu');
    await press('#sheet [data-act="settings"]');
    await press('[data-act="setFlip"][data-v="1"]');
    await press('[data-act="setClose"]');
    await b.sleep(300);
    const t1 = await b.js(`document.querySelector('#lesson').innerText`);
    check(t0 !== t1 && /밀어/.test(t1), 'lesson: instruction follows lever direction after settings');
    await press('#btn-menu');
    await press('#sheet [data-act="settings"]');
    await press('[data-act="setFlip"][data-v="0"]');
    await press('[data-act="setClose"]');

    // ---- 실제 시험: 점검 → 운전 (설정 열어도 안 멈춤) → 결과
    await b.open(`${base}&mode=exam`);
    check(await waitPhase('check'), 'exam: start check');
    for (const k of ['clothes', 'belt', 'park', 'engine']) await press(`[data-act="tick"][data-key="${k}"]`);
    await shot(`${tag}-09-exam-check`);
    await lint('exam check');
    await press('[data-act="ready"]');
    check(await waitPhase('drive'), 'exam: drive after signal');
    await b.sleep(1600);
    await shot(`${tag}-10-exam-drive`);
    await lint('exam drive');
    await digits('exam drive');
    await press('#btn-menu');
    await press('#sheet [data-act="settings"]');
    check(!(await b.js('__fk.paused')), 'exam: settings do not stop the clock (no pause in the exam)');
    await press('[data-act="setClose"]');
    await b.js('__auto({})');
    for (let k = 0; k < 900 && (await phase()) === 'drive'; k++) await b.js('__fk.simSteps(30)');
    check(await waitPhase('result'), 'exam: result');
    await shot(`${tag}-11-exam-result`);
    await lint('exam result');
  }
  log(bad ? `SOMETHING BAD (${bad})` : 'ALL OK');
} finally {
  if (b) await b.close();
  server.kill();
}
