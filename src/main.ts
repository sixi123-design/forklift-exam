/**
 * 진입점: 렌더러·빛·장면 + 운전 화면 + 모드 흐름(6단계: 임시 모드 고르기 → 점검 → 운전 → 결과).
 * 화질은 자동(느리면 내림) — 판정은 화질과 무관.
 * 주소 ?mode=free|practice|exam|tutorial 이면 그 모드로 바로 (판을 여는 문은 app.begin 하나).
 * ?dev = 검수 손잡이(__auto, skipcheck)만, ?debug = ?dev + 개발자 숫자 줄. 사용자 화면엔 둘 다 없음.
 */
import * as THREE from 'three';
import { DriveScreen } from './app/driveScreen';
import { ModeApp } from './app/modeApp';
import type { ModeKey } from './core/ruleEngine';
import { current, Q, tick } from './ui/quality';
import './ui/styles.css';

const q = current();
const renderer = new THREE.WebGLRenderer({ antialias: Q[q.level].aa, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, Q[q.level].dprCap));
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('app')!.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xdbe9f2, 60, 140);
const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x9a8a70, 1.45);
const sun = new THREE.DirectionalLight(0xfff1d6, 1.8);
sun.position.set(-10, 14, 6);
scene.add(hemi, sun);

const screen = new DriveScreen(scene, q.level);
const app = new ModeApp(screen);
const qs = new URLSearchParams(location.search);
const debug = qs.has('debug');
const dev = debug || qs.has('dev');
(window as unknown as { __fk: DriveScreen; __app: ModeApp }).__fk = screen;
(window as unknown as { __app: ModeApp }).__app = app;
const want = qs.get('mode') as ModeKey | null;
if (want === 'free' || want === 'practice' || want === 'exam' || want === 'tutorial') app.begin(want, { skipCheck: dev && qs.has('skipcheck') });
else app.showPick();
if (dev) {
  (window as unknown as { __THREE: typeof THREE }).__THREE = THREE;
  // 자동 운전: 지금 판 출발 자리에서 __auto({...틀린 판})
  void import('./dev/autopilot').then(({ Autopilot }) => {
    (window as unknown as { __auto: (plan?: object) => void }).__auto = (plan = {}) => {
      screen.auto = new Autopilot(screen.rig, plan);
    };
  });
}

function resize() {
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
resize();

let last = performance.now();
let frameAvg = 16;
let qT = 0;
function loop(now: number) {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  // 준비 중(빨리 감기)은 일부러 프레임을 다 씀: 화질 재기에서 뺌 [최종 검토 I2]
  if (app.busy) qT = 0;
  else frameAvg = frameAvg * 0.95 + dt * 1000 * 0.05;
  // 화질 자동 조정은 2초에 한 번
  qT += dt;
  if (qT > 2) {
    qT = 0;
    const lv = tick(frameAvg);
    if (lv !== null) renderer.setPixelRatio(Math.min(devicePixelRatio, Q[lv].dprCap));
  }
  app.frame(dt);
  screen.frame(dt, innerWidth / Math.max(1, innerHeight));
  if (!app.busy) renderer.render(scene, screen.camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
