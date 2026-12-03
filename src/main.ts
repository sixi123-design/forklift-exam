/**
 * 진입점: 렌더러·빛·장면 + 운전 화면 + 모드 흐름(홈 → 점검 → 운전 → 결과).
 * 화질은 설정(자동이면 느릴 때 내림) — 판정은 화질과 무관.
 * 주소 ?mode=free|practice|exam|tutorial 이면 그 모드로 바로 (판을 여는 문은 app.begin 하나: 이용권이 없으면 홈 + 결제 창).
 * 이용권: 열 때 한 번 recheck(환불된 코드 잠금). 개발 서버만 ?pro=1/?pro=0 (entitlement.ts).
 * ?dev = 검수 손잡이(__auto, skipcheck)만, ?debug = ?dev + 개발자 숫자 줄. 사용자 화면엔 둘 다 없음.
 */
import * as THREE from 'three';
import { DriveScreen } from './app/driveScreen';
import { ModeApp } from './app/modeApp';
import { hooksOpen } from './app/devHooks';
import { LIVE, recheck } from './core/entitlement';
import type { ModeKey } from './core/ruleEngine';
import { current, Q, tick } from './ui/quality';
import { unlockAudio } from './ui/signal';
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
// 소리: 첫 터치·클릭·키에서 장치를 열고 깨움 (아이폰 사파리)
unlockAudio();
const app = new ModeApp(screen);
const qs = new URLSearchParams(location.search);
const debug = qs.has('debug');
const dev = debug || qs.has('dev');
// 검수 손잡이: ?dev·?debug + (개발 서버 또는 결제 미연결 판)만. 진짜 결제 판에선 안 열림 [최종 검토 I1]
if (hooksOpen(qs, !!import.meta.env.DEV, LIVE)) {
  (window as unknown as { __fk: DriveScreen; __app: ModeApp }).__fk = screen;
  (window as unknown as { __app: ModeApp }).__app = app;
}
const want = qs.get('mode') as ModeKey | null;
if (want === 'free' || want === 'practice' || want === 'exam' || want === 'tutorial') app.begin(want, { skipCheck: dev && qs.has('skipcheck') });
else app.showPick();
// 화질 설정: 해상도는 바로 (안티에일리어싱은 렌더러를 새로 만들어야 해서 다음에 켤 때)
app.home.onQuality = (lv) => {
  renderer.setPixelRatio(Math.min(devicePixelRatio, Q[lv].dprCap));
  app.redraw();
};
// 열 때 한 번: 환불된 코드면 잠금 (오프라인이면 그대로)
void recheck().then(() => app.refreshHome());
if (dev) {
  (window as unknown as { __THREE: typeof THREE }).__THREE = THREE;
  // 그리기 수·삼각형 (검수: perf.mjs)
  (window as unknown as { __gl: THREE.WebGLRenderer }).__gl = renderer;
  // 자동 운전: 지금 판 출발 자리에서 __auto({...틀린 판})
  void import('./dev/autopilot').then(({ Autopilot }) => {
    (window as unknown as { __auto: (plan?: object) => void }).__auto = (plan = {}) => {
      screen.auto = new Autopilot(screen.rig, plan);
    };
  });
}

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  app.redraw();
}
addEventListener('resize', resize);
resize();

let last = performance.now();
let frameAvg = 16;
let qT = 0;
function loop(now: number) {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  // 그리는 프레임만 화질을 잼: 준비 중(빨리 감기)은 일부러 프레임을 다 쓰고 [최종 검토 I2], 홈·결과는 3D를 안 그림 [7차]
  const draw = app.needsDraw();
  if (app.busy || !draw) qT = 0;
  else frameAvg = frameAvg * 0.95 + dt * 1000 * 0.05;
  // 화질 자동 조정은 2초에 한 번
  qT += dt;
  if (qT > 2) {
    qT = 0;
    const lv = tick(frameAvg);
    if (lv !== null) renderer.setPixelRatio(Math.min(devicePixelRatio, Q[lv].dprCap));
  }
  app.frame(dt);
  // 멈춘 화면(홈·목록·결과)에서 그리지 않는 프레임은 운전 화면 갱신(입력·보간·카메라)도 건너뜀 [검토 M6]
  if (draw || !app.still) screen.frame(dt, innerWidth / Math.max(1, innerHeight));
  if (draw) renderer.render(scene, screen.camera);
  // 소리: 운전 화면이 아니면 줄이고 잠시 뒤 쉼 (홈·결과에서도 불러야 쉼)
  screen.soundTick(app.hearsEngine);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
