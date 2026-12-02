/**
 * 진입점: 렌더러·빛·장면 + 자유 운전 화면 (1차 계획 범위).
 * 화질은 자동(느리면 내림) — 판정은 화질과 무관.
 */
import * as THREE from 'three';
import { DriveScreen } from './app/driveScreen';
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
(window as unknown as { __fk: DriveScreen; __THREE: typeof THREE }).__fk = screen;
if (location.search.includes("debug")) (window as unknown as { __THREE: typeof THREE }).__THREE = THREE;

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
  frameAvg = frameAvg * 0.95 + dt * 1000 * 0.05;
  // 화질 자동 조정은 2초에 한 번
  qT += dt;
  if (qT > 2) {
    qT = 0;
    const lv = tick(frameAvg);
    if (lv !== null) renderer.setPixelRatio(Math.min(devicePixelRatio, Q[lv].dprCap));
  }
  screen.frame(dt, innerWidth / Math.max(1, innerHeight));
  renderer.render(scene, screen.camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
