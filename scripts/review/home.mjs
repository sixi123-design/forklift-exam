// 홈·결제·설정 직접 해 보기 (헤드리스 Edge): node scripts/review/home.mjs [port]
// dev 서버를 스스로 띄우고 끝나면 브라우저·서버를 모두 끔. 스크린샷: %TEMP%\fk-review-shots\p7\
// 가로 844×390 · 세로 390×844 각각: 홈 → 무료 모드(배우기·자유 연습) → 유료 문(실제 시험, ?mode= 우회 포함) → 코드 오류
// → 연습 시험 오늘 무료 1판(10초 전 다시 하기는 같은 표, 10초 넘으면 그날 끝) → 다시 하기 막힘 → 가상 결제 → 실제 시험
// → 설정(레버 방향·소리·화질·진동·기록 지우기). layout-lint와 화면 숫자 검사(가격·판 수·레슨 번호 빼고).
// 주소는 ?dev (검수 손잡이만): 사용자가 보는 화면 그대로. 이용권은 처음에 없음.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, SHOTS } from './cdp.mjs';

const port = process.argv[2] ?? '5197';
const root = `http://localhost:${port}/`;
const DIR = join(SHOTS, 'p7');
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
      if ((await fetch(root)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  b = await launch({ w: 844, h: 390 });
  const shot = async (name) => {
    await b.sleep(250);
    const r = await b.send('Page.captureScreenshot', { format: 'png' });
    const p = join(DIR, `${name}.png`);
    writeFileSync(p, Buffer.from(r.data, 'base64'));
    log(`  shot ${p}`);
  };
  const lint = async (name) => {
    const r = await b.js(LINT);
    check(r === 'OK', `lint ${name}: ${r.replace(/\n/g, ' | ')}`);
  };
  // 화면 글자에 숫자: 가격(결제 버튼)·판 수(최근 한 줄·지금까지 N판·오늘 무료 1판)·레슨 번호만 허용
  const digits = async (name) => {
    const r = await b.js(`(()=>{const w=document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const r=[]; let n;
      while((n=w.nextNode())){const e=n.parentElement; if(!e||e.closest('.pw-buy,.home-recent,.pw-runs,.tag.pass,[data-act="payFree"],.pick-row .no,.rr-guide,script,style')) continue; const s=getComputedStyle(e); if(s.display==='none'||s.visibility==='hidden'||e.closest('[hidden]')) continue;
      const q=e.getBoundingClientRect(); if(!q.width) continue; if(/\\d/.test(n.textContent)) r.push(n.textContent.trim());} return r.join(' / ')})()`);
    check(!r, `no digits on screen ${name}${r ? ': ' + r : ''}`);
  };
  const phase = () => b.js('__app.phase');
  const modal = () => b.js(`(()=>{const m=document.querySelector('#modal'); return m.hidden ? '' : m.innerText})()`);
  const waitPhase = async (p, ms = 20000) => {
    for (let t = 0; t < ms; t += 200) {
      if ((await phase()) === p) return true;
      await b.sleep(200);
    }
    return false;
  };
  const waitFor = async (expr, ms = 8000) => {
    for (let t = 0; t < ms; t += 100) {
      if (await b.js(expr)) return true;
      await b.sleep(100);
    }
    return false;
  };
  const metrics = (w, h) => b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
  const card = (m) => b.js(`document.querySelector('[data-act="mode"][data-mode="${m}"]').innerText`);
  const tickAll = async () => {
    for (const k of ['clothes', 'belt', 'park', 'engine']) await b.tap(`[data-act="tick"][data-key="${k}"]`);
    await b.tap('[data-act="ready"]');
  };
  const toHome = async () => {
    await b.tap('#btn-menu');
    await b.tap('#sheet [data-act="pick"]');
  };

  for (const [w, h, tag] of [
    [844, 390, 'land'],
    [390, 844, 'port'],
  ]) {
    log(`== ${tag} ${w}x${h}`);
    await metrics(w, h);
    // 깨끗한 기기: 저장소를 비우고 다시 연다 (이용권·무료판·기록 없음)
    await b.open(`${root}?dev`);
    await b.js('localStorage.clear()');
    await b.open(`${root}?dev`);
    await waitFor('!!window.__app');

    // ---- 홈
    check((await phase()) === 'pick', 'opens on the home');
    const home = await b.js(`document.querySelector('#ov').innerText`);
    check(/도전! 지게차 실기/.test(home), 'app name on the home');
    check(/무료/.test(await card('tutorial')) && /처음이면 여기부터/.test(await card('tutorial')), 'tutorial: free, first-timer tag');
    check(/무료/.test(await card('free')), 'free practice: free');
    check(/오늘 무료 1판/.test(await card('practice')), 'practice exam: today free run');
    check(/유료 · 한 번 사면 계속/.test(await card('exam')), 'real exam: says paid in plain words');
    check(!/원/.test(home), 'no price on the home');
    check(await b.js(`!!document.querySelector('#ov [data-act="payCode"]')`), 'purchase code link on the home');
    check(await b.js(`document.querySelector('#hud') && getComputedStyle(document.querySelector('#hud')).visibility === 'hidden'`), 'driving controls hidden on the home');
    // 홈은 3D를 매 프레임 그리지 않음
    check(await b.js(`(()=>{ let n=0; for (let i=0;i<10;i++) if (__app.needsDraw()) n++; return n === 0 })()`), 'home does not redraw 3D every frame');
    await shot(`${tag}-01-home`);
    await lint('home');
    await digits('home');
    // 잠긴 카드: 누르면 사기·구매 코드 넣기 [초심자 최종 2026-12-04]
    check(/사기 · 구매 코드 넣기/.test(await card('exam')), 'locked exam card: buy / code path in words');
    // 잠긴 채 설정: 구매 칸에 사기·코드 넣기·복원 안내, 가격 없음
    await b.tap('#ov [data-act="settings"]');
    const ls = await modal();
    check(/사기/.test(ls) && /구매 코드 넣기/.test(ls) && /구매 복원/.test(ls) && !/원/.test(ls.replace(/[가-힣]원/g, '')), 'locked settings: buy, code, restore hint, no price');
    await shot(`${tag}-01b-settings-locked`);
    await lint('settings locked');
    await b.tap('#modal [data-act="payOffer"]');
    check(/유료 모드 열기/.test(await modal()) && /9,900원 결제하기/.test(await modal()), 'settings 사기 → pay sheet with the price on the button');
    await shot(`${tag}-01c-pay-from-settings`);
    await b.tap('#modal [data-act="payClose"]');
    check((await modal()) === '' && (await phase()) === 'pick', 'pay from settings closes to the home');

    // ---- 무료: 배우기 · 자유 연습
    await b.tap('[data-act="mode"][data-mode="tutorial"]');
    check((await phase()) === 'lessons', 'tutorial opens without a pass');
    await b.tap('[data-act="lesson"][data-id="levers"]');
    check(await waitPhase('drive'), 'lesson opens');
    await toHome();
    await b.tap('[data-act="mode"][data-mode="free"]');
    check(await waitPhase('drive'), 'free practice opens without a pass');
    await b.sleep(200);
    check(/주차브레이크 풀기/.test(await b.js(`document.querySelector('#guide').hidden ? '' : document.querySelector('#guide').textContent`)), 'free practice: one-line start guide');
    await shot(`${tag}-02-free-drive`);
    await toHome();
    check((await phase()) === 'pick', 'menu → home');

    // ---- 유료 문: 실제 시험
    await b.tap('[data-act="mode"][data-mode="exam"]');
    let m = await modal();
    check((await phase()) === 'pick' && /유료 모드 열기/.test(m), 'exam locked → pay sheet over the home');
    check(/9,900원 결제하기/.test(m) && m.split('원').length === 2, 'price only on the buy button');
    check(/테스트 결제 · 실제 결제 아님/.test(m), 'virtual payment says it is a test');
    check(await b.js(`getComputedStyle(document.querySelector('.pw-test')).color !== 'rgb(163, 38, 27)'`), 'test note is calm (not a red warning)');
    check(!/오늘 무료 1판 하기/.test(m), 'no free run for the real exam');
    check(!/배점|점수/.test(m), 'no score talk on the pay sheet');
    await shot(`${tag}-03-pay-exam`);
    await lint('pay exam');
    await digits('pay exam');
    // 코드 넣기: 틀린 코드
    await b.tap('#modal [data-act="payCode"]');
    await b.js(`document.querySelector('#redeem-input').value = 'WRONG-CODE'`);
    await b.tap('#modal [data-act="redeem"]');
    check(await waitFor(`/코드가 맞지 않아요/.test(document.querySelector('#modal').innerText)`), 'wrong code → one red line');
    await shot(`${tag}-03b-pay-code-wrong`);
    await lint('pay code');
    await b.tap('#modal [data-act="payBack"]');
    check(/유료 모드 열기/.test(await modal()), 'back → offer');
    await b.tap('#modal [data-act="payClose"]');
    check((await modal()) === '' && (await phase()) === 'pick', 'close → home (not stuck)');
    // 주소로 우회: ?mode=exam
    await b.open(`${root}?dev&mode=exam`);
    await waitFor('!!window.__app');
    check((await phase()) === 'pick' && /열기/.test(await modal()), '?mode=exam without a pass → home + pay sheet');
    await b.open(`${root}?dev&mode=practice`);
    await waitFor('!!window.__app');
    check((await phase()) === 'pick' && /오늘 무료 1판 하기/.test(await modal()), '?mode=practice → offer with the free run (not used silently)');
    check((await b.js(`localStorage.getItem('fk-daily-pass')`)) === null, 'opening the offer does not use the free run');
    await b.tap('#modal [data-act="payClose"]');

    // ---- 연습 시험: 오늘 무료 1판
    await b.tap('[data-act="mode"][data-mode="practice"]');
    m = await modal();
    check(/유료 모드 열기/.test(m) && /오늘 무료 1판 하기/.test(m), 'practice → offer with today free run (same title)');
    await shot(`${tag}-04-pay-free`);
    await lint('pay free');
    await digits('pay free');
    await b.tap('#modal [data-act="payFree"]');
    check((await phase()) === 'check' && (await modal()) === '', 'free run → start check');
    // 10초 전 다시 하기 = 같은 표
    await b.tap('#btn-menu');
    await b.tap('#sheet [data-act="retry"]');
    check((await phase()) === 'check', 'retry before the run counts → same free run');
    await tickAll();
    check(await waitPhase('drive', 4000), 'free run: drive after the signal');
    await b.sleep(150);
    check(await b.js(`!document.querySelector('#toast').hidden && document.querySelector('#guide').hidden`), 'start-signal toast alone (guide waits)');
    await shot(`${tag}-04b-signal-toast`);
    await b.sleep(1600);
    check(await b.js(`document.querySelector('#toast').hidden && !document.querySelector('#guide').hidden`), 'guide line after the toast');
    await shot(`${tag}-04c-guide`);
    await b.js('__fk.simSteps(300)');
    check((await b.js(`localStorage.getItem('fk-daily-pass')`)) === null, 'five seconds in: not used yet');
    await b.tap('#btn-menu');
    await b.tap('#sheet [data-act="retry"]');
    check((await phase()) === 'check', 'retry at five seconds → still the same free run');
    await tickAll();
    check(await waitPhase('drive', 4000), 'free run again: drive');
    await b.js('__fk.simSteps(660)');
    check(!!(await b.js(`localStorage.getItem('fk-daily-pass')`)), 'past ten seconds: today’s free run used');
    await shot(`${tag}-05-free-run-drive`);
    await b.tap('#btn-menu');
    await b.tap('#sheet [data-act="retry"]');
    m = await modal();
    check((await phase()) === 'pick' && /오늘 무료 1판을 썼어요 · 내일 다시 열려요/.test(m) && !/오늘 무료 1판 하기/.test(m), 'retry after the free run → pay sheet, used today');
    await shot(`${tag}-06-pay-used`);
    await lint('pay used');
    await b.tap('#modal [data-act="payClose"]');
    const pc = await card('practice');
    check(/유료/.test(pc) && /오늘 무료판은 썼어요/.test(pc), 'home: practice now needs a pass, says used today');
    await shot(`${tag}-07-home-used`);
    await lint('home used');
    await digits('home used');

    // ---- 가상 결제 → 실제 시험
    await b.tap('[data-act="mode"][data-mode="exam"]');
    await b.tap('#modal [data-act="payBuy"]');
    check(await waitPhase('check', 6000), 'virtual payment → the real exam opens');
    check((await modal()) === '', 'pay sheet closed after the code');
    check(/^MOCK-/.test(JSON.parse((await b.js(`localStorage.getItem('fk-license')`)) ?? '{}').key ?? ''), 'test code stored');
    check(await b.js('!!__fk.examiner'), 'exam: examiner');
    await shot(`${tag}-08-exam-check`);
    await tickAll();
    check(await waitPhase('drive', 4000), 'exam: drive after the signal');
    await toHome();
    // 이용권: 잠김 표시 없음, 연습 시험도 바로
    check(!/유료|오늘 무료/.test(await card('practice')) && !/유료/.test(await card('exam')), 'home with a pass: no lock tags');
    check(/구매함 · 모든 모드 열림/.test(await b.js(`document.querySelector('#ov').innerText`)), 'home says the pass is open');
    await b.js(`localStorage.setItem('fk-lessons', '["levers","straight"]'); __app.refreshHome()`);
    check(/이어서: 상차/.test(await card('tutorial')), 'lesson progress: next lesson by name');
    await b.js(`localStorage.setItem('fk-recent', JSON.stringify({course:[{pass:false,issue:'라인 터치',lesson:'fwd'},{pass:false,issue:'라인 터치',lesson:'fwd'}]})); __app.refreshHome()`);
    check(/자꾸 걸리는 것: 라인 터치/.test(await b.js(`document.querySelector('.home-recent').innerText`)), 'recent line on the home');
    await shot(`${tag}-09-home-pro`);
    await lint('home pro');
    await digits('home pro');
    await b.tap('.home-recent [data-act="lesson"]');
    check(await waitPhase('drive', 40000) && (await b.js('__app.lesson.id')) === 'fwd', 'recent line → its lesson');
    await toHome();
    await b.tap('[data-act="mode"][data-mode="practice"]');
    check((await phase()) === 'check' && (await modal()) === '', 'practice with a pass: no pay sheet');
    await b.tap('#ov [data-act="pick"]');

    // ---- 설정
    await b.tap('#ov [data-act="settings"]');
    const st = await modal();
    check(/화질/.test(st) && /레버 방향/.test(st) && /소리/.test(st) && /진동/.test(st) && /배운 기록 지우기/.test(st), 'settings: quality, levers, sound, vibration, reset');
    await shot(`${tag}-10-settings`);
    await lint('settings');
    await digits('settings');
    await b.tap('#modal [data-act="setFlip"][data-v="1"]');
    check((await b.js(`localStorage.getItem('fk-lever-flip')`)) === '1', 'lever direction saved');
    await b.tap('#modal [data-act="setSound"][data-v="1"]');
    check((await b.js(`localStorage.getItem('fk-sound')`)) === '0', 'sound off saved');
    await b.tap('#modal [data-act="setBuzz"][data-v="1"]');
    check((await b.js(`localStorage.getItem('fk-buzz')`)) === '0', 'vibration off saved');
    await b.tap('#modal [data-act="setQ"][data-v="1"]');
    check((await b.js(`localStorage.getItem('fk-q')`)) === '0', 'quality: smooth saved');
    await b.tap('#modal [data-act="reset"]');
    check(/지울까요/.test(await modal()) && !!(await b.js(`localStorage.getItem('fk-lessons')`)), 'reset asks in the sheet first');
    check(await b.js(`(()=>{ const r = document.querySelector('.set-confirm').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 })()`), 'reset confirm is on screen');
    await shot(`${tag}-10b-settings-confirm`);
    await lint('settings confirm');
    await b.tap('#modal [data-act="resetNo"]');
    check(!!(await b.js(`localStorage.getItem('fk-lessons')`)) && !/지울까요/.test(await modal()), 'reset: cancel keeps the record');
    await b.tap('#modal [data-act="reset"]');
    await b.tap('#modal [data-act="resetYes"]');
    check(!(await b.js(`localStorage.getItem('fk-lessons')`)) && !(await b.js(`localStorage.getItem('fk-recent')`)), 'reset clears lessons and recent runs');
    check(!!(await b.js(`localStorage.getItem('fk-license')`)) && !!(await b.js(`localStorage.getItem('fk-daily-pass')`)), 'reset keeps the pass and the daily free run');
    await shot(`${tag}-11-settings-changed`);
    await lint('settings changed');
    await b.tap('#modal [data-act="setClose"]');
    check((await modal()) === '' && /처음이면 여기부터/.test(await card('tutorial')), 'settings closed, home shows the reset');
    // 레버 방향이 운전 화면에 (위 끝 = 당기면… 반대면 위가 올림)
    await b.tap('[data-act="mode"][data-mode="free"]');
    await waitPhase('drive');
    await b.sleep(200);
    check((await b.js(`document.querySelector('#lever-lift .lv-top').textContent`)) === '올림', 'reversed levers: push up = lift up');
    await shot(`${tag}-12-free-levers-flipped`);
    await b.js(`localStorage.setItem('fk-lever-flip','0')`);
  }
  log(bad ? `SOMETHING BAD (${bad})` : 'ALL OK');
} finally {
  if (b) await b.close();
  server.kill();
}
process.exitCode = bad ? 1 : 0;
