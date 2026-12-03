// 모드 직접 해 보기 (헤드리스 Edge): node scripts/review/modes.mjs [port]
// dev 서버를 스스로 띄우고 끝나면 브라우저·서버를 모두 끔. 스크린샷: %TEMP%\fk-review-shots\p6\
// 모드마다: 열기 → (시작 점검 → 준비 끝 → 신호) → 자동 운전으로 끝내거나 실격 → 결과 → 다시 하기.
// 배우기: 레슨 목록 → 상차 레슨 → 시범(몸 내밀기 화면) → 직접. 자유 연습: 메뉴 → 구간 다시 하기.
// 가로 844×390 · 세로 390×844. layout-lint와 화면 숫자 검사(배점 안내 줄·레슨 번호 빼고).
// 주소는 ?dev (검수 손잡이만, 개발자 숫자 줄 없음): 사용자가 보는 화면 그대로 찍음.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, SHOTS } from './cdp.mjs';

const port = process.argv[2] ?? '5198';
const base = `http://localhost:${port}/?dev&pro=1`; // pro=1: 개발 서버 테스트 이용권 (7단계 문, 무료·유료는 home.mjs)
const DIR = join(SHOTS, 'p6');
mkdirSync(DIR, { recursive: true });
const LINT = readFileSync('tools/layout-lint.js', 'utf8');
const out = [];
let bad = 0;
const log = (s) => {
  out.push(s);
  console.log(s);
};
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
  // 화면 글자에 숫자 (debug 줄·결과 점수표 빼고)
  const digits = async (name) => {
    const r = await b.js(`(()=>{const w=document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const r=[]; let n;
      while((n=w.nextNode())){const e=n.parentElement; if(!e||e.closest('.rr-guide,.pick-row .no,.home-recent,script,style')) continue; const s=getComputedStyle(e); if(s.display==='none'||s.visibility==='hidden'||e.closest('[hidden]')) continue;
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
  const metrics = (w, h) => b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
  /** 자동 운전 빨리 감기: 사건이 날 때까지 */
  const fast = async (until, maxK = 900) => {
    for (let k = 0; k < maxK; k++) {
      const s = await b.js(`(()=>{ __fk.simSteps(30); const L=__fk.judgeLog; return { fail: L.some(e=>e.t==='fail'), fin: L.some(e=>e.t==='finish'), stage: __fk.judge.stage } })()`);
      if (until(s)) return s;
    }
    return null;
  };

  for (const [w, h, tag] of [
    [844, 390, 'land'],
    [390, 844, 'port'],
  ]) {
    log(`== ${tag} ${w}x${h}`);
    await metrics(w, h);
    await b.open(base);
    await b.js(`localStorage.clear()`);
    for (let i = 0; i < 20 && !(await b.js('typeof window.__auto === "function"')); i++) await b.sleep(250);
    check((await phase()) === 'pick', 'opens on the home');
    await shot(`${tag}-01-pick`);
    await lint('pick');
    await digits('pick');

    // ---- 자유 연습: 바로 운전, 메뉴, 구간 다시 하기, 틀린 판 끝까지 → 결과 (채점 없음)
    await b.tap('[data-act="mode"][data-mode="free"]');
    check(await waitPhase('drive'), 'free: drive right away');
    await shot(`${tag}-02-free-drive`);
    await lint('free drive');
    await digits('free drive');
    check((await b.js(`document.querySelector('#debug').textContent`)) === '', 'no developer line without ?debug');
    check((await b.js(`document.querySelector('#park-st').textContent`)) === '걸림', 'parking brake state in words');
    await b.tap('#btn-menu');
    await shot(`${tag}-03-menu`);
    await lint('menu');
    await b.tap('[data-act="section"]');
    await shot(`${tag}-04-sections`);
    await lint('sections');
    await b.tap('[data-act="from"][data-i="3"]');
    check((await phase()) === 'prep', 'free: section restart prepares');
    await shot(`${tag}-05-prep`);
    check(await waitPhase('drive', 40000), 'free: section ready (unload)');
    const sec = await b.js(`({ stage: __fk.judge.stage, load: __fk.load.moving.state })`);
    check(sec.stage === 'courseFwd' && sec.load === 'forks', `free: section starts loaded at the stub (${JSON.stringify(sec)})`);
    await shot(`${tag}-06-free-unload-section`);
    await b.tap('#btn-menu');
    await b.tap('[data-act="retry"]');
    check((await phase()) === 'drive' && (await b.js('__fk.judge.stage')) === 'toStart', 'free: retry from menu = fresh run');
    await b.js('__auto({ hitLine: true })');
    const fr = await fast((s) => s.fin);
    check(!!fr, 'free: a run with a line touch keeps going to the end');
    check(await waitPhase('result'), 'free: result after finish');
    const freeRes = await b.js(`document.querySelector('#ov').innerText`);
    check(!/합격/.test(freeRes) && /점수를 매기지 않아요/.test(freeRes) && /시험이면 실격 · 라인 터치/.test(freeRes), 'free: no pass stamp, the line touch worded as the exam would');
    await shot(`${tag}-07-free-result`);
    await lint('free result');
    await digits('free result');
    await b.tap('#ov [data-act="retry"]');
    check((await phase()) === 'drive', 'free: retry from result');

    // ---- 연습 시험: 점검 → 준비 끝 → 신호 → 골든 런 → 합격 결과
    await b.tap('#btn-menu');
    await b.tap('[data-act="pick"]');
    check((await phase()) === 'pick', 'menu → home');
    await b.tap('[data-act="mode"][data-mode="practice"]');
    check((await phase()) === 'check', 'practice: start check first');
    await b.sleep(1500);
    check((await b.js(`document.querySelectorAll('.ck.on').length`)) === 0, 'practice: check items start unchecked and stay so');
    check(await b.js(`document.querySelector('[data-act="ready"]').disabled`), 'practice: ready disabled until every item is ticked');
    check((await b.js('__fk.judge.stage')) === 'ready', 'practice: no clock before the signal');
    await b.tap('[data-act="tick"][data-key="clothes"]');
    await b.tap('[data-act="tick"][data-key="belt"]');
    await shot(`${tag}-08-check`);
    await lint('check');
    await digits('check');
    await b.tap('[data-act="tick"][data-key="park"]');
    await b.tap('[data-act="tick"][data-key="engine"]');
    check(!(await b.js(`document.querySelector('[data-act="ready"]').disabled`)), 'practice: ready on after all four');
    await shot(`${tag}-08b-check-done`);
    await b.tap('[data-act="ready"]');
    await shot(`${tag}-09-check-wait`);
    check(await waitPhase('drive', 4000), 'practice: signal after the hand goes up');
    check((await b.js('__fk.judge.stage')) === 'toStart' && (await b.js('__fk.judge.startCheck')) === true, 'practice: signal given, one-minute start armed');
    await shot(`${tag}-10-practice-drive`);
    await lint('practice drive');
    await digits('practice drive');
    await b.js('__auto({})');
    const pr = await fast((s) => s.fin || s.fail);
    check(pr && pr.fin && !pr.fail, 'practice: golden run finishes without a fail');
    check(await waitPhase('result'), 'practice: result');
    const pres = await b.js(`document.querySelector('#ov').innerText`);
    check(/합격/.test(pres) && !/불합격/.test(pres), 'practice: pass stamp');
    await shot(`${tag}-11-practice-result`);
    await lint('practice result');
    await digits('practice result');
    await b.tap('#ov [data-act="retry"]');
    check((await phase()) === 'check', 'practice: retry goes back to the start check');
    await b.tap('#ov [data-act="pick"]');

    // ---- 실제 시험: 감독관, 실격 순간 멈춤 → 불합격 결과
    const tickAll = async () => {
      for (const k of ['clothes', 'belt', 'park', 'engine']) await b.tap(`[data-act="tick"][data-key="${k}"]`);
      await b.tap('[data-act="ready"]');
    };
    await b.tap('[data-act="mode"][data-mode="exam"]');
    await tickAll();
    check(await waitPhase('drive', 4000), 'exam: drive after signal');
    check(await b.js('!!__fk.examiner'), 'exam: examiner present');
    await b.js(`__fk.chase = true`);
    await b.sleep(300);
    await shot(`${tag}-12-exam-examiner`);
    await b.js(`__fk.chase = false`);
    await b.js('__auto({ skipBackLine: true })');
    const er = await fast((s) => s.fail);
    check(!!er, 'exam: fails');
    check(await b.js('__fk.judge.ended'), 'exam: judging stops at the fail');
    check(await waitPhase('result'), 'exam: result right after the fail');
    const eres = await b.js(`document.querySelector('#ov').innerText`);
    check(/불합격/.test(eres) && /제일 고칠 것/.test(eres) && /코스대로 안 감/.test(eres), 'exam: fail stamp, fail line, one main fix');
    check(/화물하차\s*실격/.test(eres) && !/합계|100/.test(eres), 'exam: parts in words, no total');
    await shot(`${tag}-13-exam-result`);
    await lint('exam result');
    await digits('exam result');
    // 다시 하기: 지난 판의 실격 팔이 내려가 있어야 함 [최종 검토 I1]
    await b.tap('#ov [data-act="retry"]');
    check((await phase()) === 'check', 'exam: retry goes to the start check');
    check(await b.js('__fk.examiner.people.every(p => p.raiseTarget === 0)'), 'exam retry: examiner arm lowered');
    await tickAll();
    check(await waitPhase('drive', 4000), 'exam retry: drive after signal');
    await b.js('__auto({ skipBackLine: true })');
    check(!!(await fast((s) => s.fail)), 'exam retry: fails again');
    check(await waitPhase('result'), 'exam retry: result');
    // 이 부분 배우기 → 레슨으로 바로
    await b.tap('#ov .rr-go');
    check(await waitPhase('drive', 40000), 'exam result → lesson link opens the lesson');
    check((await b.js('__app.lesson && __app.lesson.id')) === 'unload', 'exam result lesson link = unload');
    await shot(`${tag}-14-lesson-unload`);
    await lint('lesson');
    await digits('lesson');

    // ---- 배우기: 목록 → 상차 레슨 → 시범 (몸 내밀기) → 직접
    await b.tap('#lesson [data-act="demo"]');
    check(await waitPhase('demo', 40000), 'lesson: demo starts');
    await b.tap('#btn-menu');
    check(/시범 그만/.test(await b.js(`document.querySelector('#sheet').innerText`)), 'demo menu: stop demo, retry, picker');
    await b.tap('#sheet [data-act="pick"]');
    await b.tap('[data-act="mode"][data-mode="tutorial"]');
    check((await phase()) === 'lessons', 'tutorial: lesson list');
    check(/^\s*1\s*레버 익히기/.test(await b.js(`document.querySelector('.pick-row').innerText`)), 'lessons are numbered from one');
    await shot(`${tag}-15-lessons`);
    await lint('lessons');
    await digits('lessons');
    await b.tap('[data-act="lesson"][data-id="load"]');
    check(await waitPhase('drive', 40000), 'lesson load ready');
    await b.tap('#lesson [data-act="demo"]');
    check(await waitPhase('demo', 40000), 'lesson load demo');
    // 시범이 꽂기 단계까지 오면 몸 내밀기 화면
    for (let k = 0; k < 200 && (await b.js('__app.tutor.step')) < 2; k++) await b.js('__fk.simSteps(20)');
    await b.sleep(600);
    await shot(`${tag}-16-demo-lean-approach`);
    await b.js(`document.querySelector('.hud').style.visibility='hidden'`);
    await shot(`${tag}-16b-lean-approach-clean`);
    await b.js(`document.querySelector('.hud').style.visibility=''`);
    for (let k = 0; k < 200 && (await b.js('__app.tutor.step')) < 3; k++) await b.js('__fk.simSteps(20)');
    await b.sleep(600);
    await shot(`${tag}-17-demo-lean-inserted`);
    // 조작부를 잠깐 숨긴 몸 내밀기 화면 (포크·파렛트 보이는지 눈으로 확인용)
    await b.js(`document.querySelector('.hud').style.visibility='hidden'`);
    await shot(`${tag}-17b-lean-inserted-clean`);
    await b.js(`document.querySelector('.hud').style.visibility=''`);
    let leanOff = false;
    for (let k = 0; k < 400 && !(await b.js('__app.tutor.cleared')); k++) {
      await b.js('__fk.simSteps(30)');
      // 풀림은 그리는 프레임에서 일어남: 빨리 감은 뒤 두 프레임을 기다려 봄 (헤드리스 프레임이 느릴 때 놓치지 않게)
      if (!leanOff && (await b.js('__app.tutor.step')) >= 4 && Math.abs(await b.js('__fk.v.speed')) > 0.85) {
        await b.js('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(0))))');
        leanOff = !(await b.js('__fk.lean'));
      }
    }
    check(await b.js('__app.tutor.cleared'), 'lesson demo clears the lesson');
    check(leanOff, 'lean lets go by itself once the forklift drives off');
    check(await waitPhase('drive', 40000), 'after the demo: your turn');
    check(/직접/.test(await b.js(`document.querySelector('#lesson').innerText`)), 'after the demo: says it is your turn');
    await shot(`${tag}-18-lesson-your-turn`);
    // 레버 익히기: 조작부 테두리
    await b.tap('#btn-menu');
    await b.tap('#sheet [data-act="lessons"]');
    await b.tap('[data-act="lesson"][data-id="levers"]');
    check(await waitPhase('drive'), 'levers lesson');
    await b.sleep(400);
    check(await b.js(`!!document.querySelector('#lever-lift.hint')`), 'levers: lift lever outlined');
    await shot(`${tag}-19-levers`);
    await lint('levers');
    await digits('levers');
  }
  log(bad ? `SOMETHING BAD (${bad})` : 'ALL OK');
} finally {
  if (b) await b.close();
  server.kill();
}
process.exitCode = bad ? 1 : 0;
