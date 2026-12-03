// 짐 직접 해 보기: node scripts/review/load.mjs [port]        (dev 서버가 떠 있어야 함)
//                  node scripts/review/load.mjs [port] --fps  (fps·접촉 계산 수만: 짐 전 커밋에서도 돎)
// 운전은 sim 경로 그대로: 매 sim 스텝 v.step 앞에서 페달·기어·레버 입력만 정해 준다 (__ctl.run).
// 순간이동은 장면 시작 자리를 잡을 때만 쓰고, 실린 파렛트는 차와 같이 강체로 옮긴다.
import { readFileSync } from 'node:fs';
import { launch } from './cdp.mjs';

const port = process.argv[2] ?? '5199';
const fpsOnly = process.argv.includes('--fps');
const url = `http://localhost:${port}/?debug&mode=free`; // 7차부터 첫 화면이 홈: 자유 연습으로 바로 운전 (8차)
const out = [];
const log = (s) => {
  out.push(s);
  console.log(s);
};
const metrics = (b, w, h) => b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });

// ---- 페이지 안 도우미 ----
const HOOK = `(()=>{
  const fk = __fk, v = fk.v, m = fk.mast, L = fk.load;
  const ctl = window.__ctl = { task: null, hold: true, chk: { steps: 0, sum: 0, max: 0, hits: 0 } };
  const s0 = v.step.bind(v);
  v.step = (dt) => {
    const T = ctl.task;
    if (T) {
      let r;
      try { r = T.f(T.t, fk, T.st); } catch (e) { r = { done: true, err: String(e) }; }
      T.t += dt;
      if (!r.done && T.t > T.max) r = { done: true, timeout: true };
      if (r.done) {
        ctl.task = null;
        v.input.accel = 0; v.input.brake = 1; m.input.lift = 0; m.input.tilt = 0;
        T.res({ t: +T.t.toFixed(2), ...r });
      } else {
        if (r.gear && v.gear !== r.gear) v.setGear(r.gear);
        v.input.accel = r.accel ?? 0; v.input.brake = r.brake ?? 0;
        m.input.lift = r.lift ?? 0; m.input.tilt = r.tilt ?? 0;
      }
    } else if (ctl.hold) { v.input.accel = 0; v.input.brake = 1; m.input.lift = 0; m.input.tilt = 0; }
    s0(dt);
  };
  if (L) {
    const l0 = L.step.bind(L);
    L.step = (...a) => { l0(...a); const c = ctl.chk; c.steps++; c.sum += L.checked; c.max = Math.max(c.max, L.checked); if (L.checked) c.hits++; };
  }
  ctl.run = (src, max = 30) => new Promise((res) => { ctl.task = { f: eval(src), t: 0, st: {}, res, max }; });
  /** 포크 날 안쪽 면(백레스트)에서 파렛트 앞면까지 */
  ctl.gap = (p) => { const h = v.heading; return (p.x - v.frontAxle.x) * Math.cos(h) + (p.z - v.frontAxle.z) * Math.sin(h) - 0.55 - fk.v.m.a; };
  /** 앞차축을 (x, z, h)로. 실린 파렛트는 차 기준 자리를 지킨 채 같이 옮김 */
  ctl.tp = (x, z, h) => {
    const mv = L && L.moving;
    let rel = null;
    if (mv && mv.state === 'forks') {
      const c = Math.cos(v.heading), s = Math.sin(v.heading), dx = mv.pose.x - v.frontAxle.x, dz = mv.pose.z - v.frontAxle.z;
      rel = { u: dx * c + dz * s, w: dx * s - dz * c, yaw: mv.pose.heading - v.heading };
    }
    v.speed = 0; v.frontAxle = { x, z }; v.heading = h;
    if (rel) { const c = Math.cos(h), s = Math.sin(h); mv.pose.x = x + c * rel.u + s * rel.w; mv.pose.z = z + s * rel.u - c * rel.w; mv.pose.heading = h + rel.yaw; }
  };
  // 바깥 카메라 (스크립트 전용): __ctl.cam = { eye:[x,y,z], at:[x,y,z], fov }
  const c0 = fk.camAt.bind(fk);
  fk.camAt = (dt, aspect) => {
    c0(dt, aspect);
    const o = ctl.cam;
    if (!o) return;
    const cam = fk.camera;
    cam.fov = o.fov ?? 40; cam.position.set(...o.eye); cam.lookAt(...o.at); cam.aspect = aspect; cam.updateProjectionMatrix();
  };
  /** 흔들림 기록: 켜 두면 sim 스텝마다 드럼 기운 각(°) */
  ctl.trace = null;
  const ds0 = L ? L.drum.step.bind(L.drum) : null;
  if (L) L.drum.step = (dt) => { ds0(dt); if (ctl.trace) ctl.trace.push(+(L.drum.lean * 57.3).toFixed(2)); };
  /** frame() 한 번에 쓴 시간 (ms): 입력·sim·짐·카메라 (렌더 제외) */
  ctl.ft = { n: 0, sum: 0 };
  const f0 = fk.frame.bind(fk);
  fk.frame = (dt, aspect) => { const t0 = performance.now(); f0(dt, aspect); ctl.ft.n++; ctl.ft.sum += performance.now() - t0; };
  v.parking = false;
  return 'hooked';
})()`;

// ---- 과제(매 sim 스텝 부르는 함수) 소스 ----
const DEC = 3.5;
/** 기어 gear, 가속 pedal로 dist만큼 가서 섬 (남은 거리 ≤ 제동거리면 제동) */
const drive = (dist, gear = 'F', pedal = 0.35) => `(t,fk,st)=>{const v=fk.v; if(!st.x0){st.x0={...v.frontAxle};}
  const d=Math.hypot(v.frontAxle.x-st.x0.x, v.frontAxle.z-st.x0.z); const stop=v.speed*v.speed/(2*${DEC}*v.brakeScale);
  if(st.b||d+stop>=${dist}){st.b=1; return Math.abs(v.speed)<1e-4?{done:true,dist:+d.toFixed(3)}:{brake:1};}
  return {gear:'${gear}', accel:${pedal}};}`;
/** 파렛트 앞면이 백레스트에 닿을 때까지 전진 (끝까지 꽂기) */
const insert = (who) => `(t,fk,st)=>{const v=fk.v; const g=__ctl.gap(fk.load.${who}.pose); const stop=v.speed*v.speed/(2*${DEC}*v.brakeScale);
  if(st.b||g-stop<=0.003){st.b=1; return Math.abs(v.speed)<1e-4?{done:true,gap:+g.toFixed(3)}:{brake:1};}
  return {gear:'F', accel:0.3};}`;
const liftTo = (y) => `(t,fk)=>{const l=fk.mast.lift; const s=Math.sign(${y}-l); if(Math.abs(${y}-l)<0.004) return {done:true,lift:+l.toFixed(3)}; return {brake:1, lift:s*(Math.abs(${y}-l)<0.03?0.4:1)};}`;
const tiltTo = (deg) => `(t,fk)=>{const a=fk.mast.tilt*57.2958; const e=${deg}-a; if(Math.abs(e)<0.15||fk.mast.atEnd) return {done:true,tilt:+a.toFixed(2)}; return {brake:1, tilt:Math.sign(e)*(Math.abs(e)<1?0.5:1)};}`;
const wait = (s) => `(t)=>t>=${s}?{done:true}:{brake:1}`;

async function run(b, src, max = 30) {
  return b.js(`__ctl.run(${JSON.stringify(src)}, ${max})`);
}
const st = (b) =>
  b.js(`(()=>{const L=__fk.load, mv=L.moving, sd=L.std, v=__fk.v, f=(x)=>+x.toFixed(3);
  return JSON.stringify({ax:[f(v.frontAxle.x),f(v.frontAxle.z)], spd:f(v.speed), lift:f(__fk.mast.lift), tilt:+(__fk.mast.tilt*57.3).toFixed(1),
   mv:{s:mv.state, sup:mv.support, x:f(mv.pose.x), z:f(mv.pose.z), y:f(mv.pose.y), gap:f(mv.gap)}, std:{x:f(sd.pose.x), z:f(sd.pose.z)},
   drum:{lean:+(L.drum.lean*57.3).toFixed(2), act:L.drum.active, top:L.drum.toppled}})})()`);
/** 지난 번 이후 새 사건 (pushed는 합쳐서) */
let evSeen = 0;
async function events(b) {
  const ev = await b.js(`__fk.load.events.slice(${evSeen})`);
  evSeen += ev.length;
  const pushed = ev.filter((e) => e.t === 'pushed');
  const rest = ev.filter((e) => e.t !== 'pushed').map((e) => JSON.stringify(e, (k, x) => (typeof x === 'number' ? +x.toFixed(3) : x)));
  if (pushed.length) {
    const by = {};
    for (const p of pushed) by[p.who] = (by[p.who] ?? 0) + p.dist;
    rest.push(`pushed×${pushed.length} ` + Object.entries(by).map(([k, x]) => `${k} ${x.toFixed(3)}m`).join(' '));
  }
  return rest.join(' | ') || '-';
}
const toast = (b) => b.js(`(()=>{const t=document.getElementById('toast'); return t.hidden?'(없음)':t.textContent})()`);
const debugLine = (b) => b.js(`document.getElementById('debug').textContent`);
/** 화면에 보이는 글자 중 숫자가 있는 것 (debug 줄 빼고) */
const numbersOnScreen = (b) =>
  b.js(`(()=>{const w=document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const r=[]; let n;
  while((n=w.nextNode())){const e=n.parentElement; if(!e||e.closest('#debug')) continue; const s=getComputedStyle(e); if(s.display==='none'||s.visibility==='hidden'||e.closest('[hidden]')) continue;
   const r2=e.getBoundingClientRect(); if(!r2.width) continue; if(/\\d/.test(n.textContent)) r.push(n.textContent.trim());} return r.join(' / ')||'없음'})()`);

const b = await launch({ w: 844, h: 390 });
try {
  await metrics(b, 844, 390);
  await b.open(url);
  await b.sleep(1500);
  log(await b.js(HOOK));
  const hasLoad = await b.js('!!__fk.load');
  if (fpsOnly) await fps(b, hasLoad);
  else await scenario(b);
} finally {
  await b.close();
}

async function scenario(b) {
  const shot = async (name) => log('  shot ' + (await b.shot(name)));
  /** 바깥 카메라로 한 장: 대상 at, 보는 쪽 (dx, dz) 방향 dist m, 높이 ey */
  const side = async (name, at, dx, dz, dist = 3.2, ey = 0.7, fov = 40) => {
    const eye = [at[0] + dx * dist, at[1] + ey, at[2] + dz * dist];
    await b.js(`__ctl.cam=${JSON.stringify({ eye, at, fov })}`);
    await b.sleep(500);
    await shot(name);
    await b.js('__ctl.cam=null');
  };
  const mvAt = async () => b.js('(()=>{const p=__fk.load.moving.pose; return [p.x, p.y+0.07, p.z]})()');
  const c = await b.js(`JSON.stringify({drum:__fk.c.drum.c, std:__fk.c.stdPallet.c, a:__fk.v.m.a})`).then(JSON.parse);
  log('course ' + JSON.stringify(c));

  // 1 드럼 앞 3m 정렬 (파렛트 앞면이 앞차축에서 3m), 포크는 구멍 높이·수평
  const face = c.drum.x - 0.55;
  await b.js(`__ctl.tp(${face - 3}, ${c.drum.z}, 0); __fk.mast.tilt=0; __fk.mast.lift=0.93;`);
  await b.sleep(1500);
  log('1 approach ' + (await st(b)));
  await shot('load-approach');
  await side('load-approach-side', [c.drum.x - 0.6, 0.85, c.drum.z], 0.25, -1, 3.2, 0.4);

  // 2 몸 내밀기
  await b.tap('#btn-lean');
  await b.sleep(1200);
  await shot('load-lean');
  await b.tap('#btn-lean');

  // 3 전진해 끝까지 꽂기 → 리프트 → 후진 2m
  log('3 insert ' + JSON.stringify(await run(b, insert('moving'))) + ' ' + (await st(b)));
  log('  events ' + (await events(b)));
  log('3 lift ' + JSON.stringify(await run(b, liftTo(1.1))) + ' ' + (await st(b)));
  log('3 back ' + JSON.stringify(await run(b, drive(2, 'R'))) + ' ' + (await st(b)));
  log('  events ' + (await events(b)));
  await b.js(`__fk.v.setGear('N')`); // 후진 기어면 운전석 시선이 뒤를 봄
  await b.sleep(1200);
  await shot('load-lifted');
  await side('load-lifted-side', await mvAt(), 0, -1);

  // 4 표준 파렛트로 가는 통로(x=0, −z 방향)로 순간이동 → 틸트 후경, 리프트 25cm, 전진 3m·정지
  const H = -Math.PI / 2;
  const stopZ = c.std.z + 0.55 + c.a; // 실린 파렛트 가운데가 표준 파렛트 가운데에 오는 앞차축 자리
  await b.js(`__ctl.tp(0, ${stopZ + 6}, ${H})`);
  await b.sleep(300);
  log('4 tilt back ' + JSON.stringify(await run(b, tiltTo(8))));
  log('4 lower ' + JSON.stringify(await run(b, liftTo(0.25))) + ' ' + (await st(b)));
  const g4 = await b.js('__fk.load.moving.gap');
  log('4 forward ' + JSON.stringify(await run(b, drive(3, 'F', 0.45))) + ' ' + (await st(b)));
  log(`  gap before ${g4.toFixed(4)} after ${(await b.js('__fk.load.moving.gap')).toFixed(4)} · events ${await events(b)}`);
  await b.sleep(800);
  await shot('load-carry');
  await side('load-carry-side', await mvAt(), 1, 0);

  // 5 표준 파렛트 위로: 올려 맞추고 수평 → 들어가 섬 → 내리기 → 후진
  log('5 raise ' + JSON.stringify(await run(b, liftTo(0.4))));
  log('5 level ' + JSON.stringify(await run(b, tiltTo(0))));
  const rem = await b.js(`Math.abs(__fk.v.frontAxle.z-(${stopZ}))`);
  log('5 in ' + JSON.stringify(await run(b, drive(rem, 'F', 0.3))) + ' ' + (await st(b)));
  await b.sleep(600);
  await side('load-over-std-side', await mvAt(), 1, 0);
  log('5 lower ' + JSON.stringify(await run(b, liftTo(0.19))) + ' ' + (await st(b)));
  log('  events ' + (await events(b)));
  log('5 withdraw ' + JSON.stringify(await run(b, drive(1.9, 'R', 0.3))) + ' ' + (await st(b)));
  log('  events ' + (await events(b)));
  await b.js(`__fk.v.setGear('N')`);
  await b.sleep(1200);
  await shot('load-placed');
  await side('load-placed-side', await mvAt(), 0.8, 0.6);

  // 6 다시 실은 뒤(표준 파렛트 위에서) → 링 통로로 → 전경 끝까지 + 급제동
  log('6 insert ' + JSON.stringify(await run(b, insert('moving'))) + ' ' + (await st(b)));
  log('6 lift ' + JSON.stringify(await run(b, liftTo(0.35))));
  log('6 back ' + JSON.stringify(await run(b, drive(1.5, 'R'))) + ' ' + (await st(b)));
  log('  events ' + (await events(b)));
  await b.js(`__ctl.tp(0, 9.4, ${H})`);
  log('6 tilt fwd ' + JSON.stringify(await run(b, tiltTo(-6))));
  const brakeSrc = `(t,fk,st)=>{const v=fk.v, mv=fk.load.moving; if(!st.b && v.speed>=4){st.b=1; st.v0=v.speed; st.g0=mv.gap;}
    if(!st.b) return {gear:'F', accel:1};
    if(mv.state==='fallen') return {done:true, fell:true, v0:+st.v0.toFixed(2), spd:+v.speed.toFixed(2), gap:+mv.gap.toFixed(3)};
    if(Math.abs(v.speed)<1e-4) return t>st.tStop+1.5?{done:true, fell:false, gap:+mv.gap.toFixed(3)}:(st.tStop??=t, {brake:1});
    return {brake:1};}`;
  log('6 hard brake ' + JSON.stringify(await run(b, brakeSrc, 40)) + ' ' + (await st(b)));
  log('  toast ' + (await toast(b)) + ' · events ' + (await events(b)));
  await b.sleep(250);
  await shot('load-fall');
  await run(b, wait(1));
  await side('load-fall-side', await mvAt(), 1, 0.15, 4.5, 1.2, 45);

  // 7 드럼통: 포크 0.3m, 백레스트가 4cm 파고들게 살짝 → 서자마자 물러남 → 흔들리다 잦아듦
  await b.js(`__ctl.tp(${c.drum.x - 0.29 - c.a - 0.6}, ${c.drum.z}, 0); __fk.mast.tilt=0; __fk.mast.lift=0.3;`);
  await b.sleep(1000);
  /** 백레스트가 pen만큼 파고들도록 제동 → 서면 후진해 떨어질 때까지 (back=false면 선 채로 끝) */
  const poke = (pen, pedal, back = true) => `(t,fk,st)=>{const v=fk.v, d=fk.load.drum; const cu=(d.c.x-v.frontAxle.x)*Math.cos(v.heading)+(d.c.z-v.frontAxle.z)*Math.sin(v.heading);
    const free=cu-fk.v.m.a-d.r; const stop=v.speed*v.speed/(2*${DEC});
    if(st.r){ return free>0.02?{done:true, pen:st.pen, v0:st.v0, lean:st.lean, top:d.toppled}:{gear:'R', accel:0.3}; }
    if(st.b||free-stop<=-${pen}){ if(!st.b) st.v0=+v.speed.toFixed(2); st.b=1;
      if(Math.abs(v.speed)<1e-4){ st.pen=+(-free).toFixed(3); st.lean=+(d.lean*57.3).toFixed(2); if(!${back}||d.toppled) return {done:true, pen:st.pen, v0:st.v0, lean:st.lean, top:d.toppled}; st.r=1; }
      return {brake:1};}
    return {gear:'F', accel:${pedal}};}`;
  const drumSide = [c.drum.x, 0.5, c.drum.z];
  await b.js(`__ctl.cam=${JSON.stringify({ eye: [c.drum.x + 0.3, 0.75, c.drum.z - 2.6], at: drumSide, fov: 40 })}; __ctl.trace=[]`);
  log('7 poke ' + JSON.stringify(await run(b, poke(0.04, 0.3))));
  await shot('load-drum-wobble');
  await b.sleep(2500);
  const tr = await b.js('__ctl.trace');
  log(`  lean° every 0.1s from contact (${tr.length} steps): ` + tr.filter((_, i) => i % 6 === 0).join(' '));
  log('  ' + (await st(b)) + ' · events ' + (await events(b)));
  await b.js('__ctl.cam=null; __ctl.trace=null');
  // 세게: 물러났다가 빠르게 들이받음 (제동을 늦게)
  await run(b, drive(1.2, 'R', 0.3));
  log('7 ram ' + JSON.stringify(await run(b, poke(0.15, 0.6, false))) + ' ' + (await st(b)));
  log('  toast ' + (await toast(b)) + ' · events ' + (await events(b)));
  await b.sleep(200);
  await shot('load-drum-topple');
  await side('load-drum-topple-side', [c.drum.x + 0.4, 0.3, c.drum.z], 0.3, -1, 3.2, 0.8);
  log('  numbers on screen (debug 빼고): ' + (await numbersOnScreen(b)));

  // 9 세로
  await metrics(b, 390, 844);
  await b.js(`(()=>{const p=__fk.c.startPose; __ctl.tp(p.frontAxle.x, p.frontAxle.z, p.heading); __fk.mast.lift=0.25; __fk.mast.tilt=0;})()`);
  await b.sleep(1200);
  await shot('load-portrait');
  log('lint 390 ' + (await b.js(readFileSync('tools/layout-lint.js', 'utf8'))));
  log('  numbers on screen (debug 빼고): ' + (await numbersOnScreen(b)));
  log('debug ' + (await debugLine(b)));
  log('all events ' + JSON.stringify(await b.js(`(()=>{const c={}; for(const e of __fk.load.events) c[e.t]=(c[e.t]??0)+1; return c})()`)));
}

/** fps: 출발 자리에서 6m 전진(멀리) → 드럼 앞(포크 끝이 파렛트에서 1m)에 서 있기. debug 줄 fps를 0.6초마다 읽음 */
async function fps(b, hasLoad) {
  const sample = async (sec) => {
    const r = [];
    const t0 = Date.now();
    while (Date.now() - t0 < sec * 1000) {
      await b.sleep(600);
      const m = /fps (\d+)/.exec(await debugLine(b));
      if (m) r.push(+m[1]);
    }
    return r;
  };
  const resetChk = () => b.js(`__ctl.chk={steps:0,sum:0,max:0,hits:0}; __ctl.ft={n:0,sum:0}`);
  const ft = () => b.js(`(__ctl.ft.sum/Math.max(1,__ctl.ft.n)).toFixed(3)+'ms/frame×'+__ctl.ft.n`);
  const chk = () => (hasLoad ? b.js(`JSON.stringify(__ctl.chk)`) : 'n/a');
  const c = await b.js(`JSON.stringify({drum:__fk.c.drum.c, a:__fk.v.m.a})`).then(JSON.parse);
  await b.sleep(2000);
  await resetChk();
  // A: 출발 자리에서 전진 (페달 0.4, 비동기) — 짐에서 멀다
  await b.js(`void __ctl.run(${JSON.stringify(drive(6, 'F', 0.4))}, 60)`);
  const A = await sample(8);
  log(`A drive-far (axle x ${(await b.js("__fk.v.frontAxle.x")).toFixed(2)}, tip→pallet ${(await b.js("__fk.load ? Math.hypot(__fk.load.moving.pose.x-(__fk.v.frontAxle.x+1.54), __fk.load.moving.pose.z-__fk.v.frontAxle.z) : NaN")).toFixed(2)}m) fps ${A.join(',')} avg ${(A.reduce((s, x) => s + x, 0) / A.length).toFixed(1)} · frame() ${await ft()} · checked ${await chk()}`);
  // B: 드럼 앞, 포크 끝이 파렛트 앞면에서 1m (게이트 안), 서 있음
  await b.js(`__ctl.task=null; __ctl.tp(${c.drum.x - 0.55 - c.a - 1.07 - 1}, ${c.drum.z}, 0); __fk.mast.lift=0.93; __fk.mast.tilt=0;`);
  await b.sleep(1000);
  await resetChk();
  const B = await sample(8);
  log(`B near-drum fps ${B.join(',')} avg ${(B.reduce((s, x) => s + x, 0) / B.length).toFixed(1)} · frame() ${await ft()} · checked ${await chk()}`);
}
