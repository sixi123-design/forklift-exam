/** 개발용: 지게차 모델을 여러 각도로 본다 (빌드에 안 들어감). ?view=front|side|rear|cab|cabBack|cabDown&lift=0.25&tilt=0&q=2 */
import * as THREE from 'three';
import { FORKLIFT } from '../config/forklift';
import { ForkliftView } from '../render/forkliftView';
import type { QLevel } from '../ui/quality';

const q = new URLSearchParams(location.search);
const view = q.get('view') ?? 'side';
const lift = Number(q.get('lift') ?? 0.25);
const tilt = Number(q.get('tilt') ?? 0);
const ql = Number(q.get('q') ?? 2) as QLevel;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcfe3f3);
scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x9a8a70, 1.5));
const sun = new THREE.DirectionalLight(0xfff1d6, 1.8);
sun.position.set(-6, 12, 8);
scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshLambertMaterial({ color: 0xb9b6ae }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
const f = new ForkliftView(FORKLIFT, ql);
f.setPose({ x: 0, z: 0, heading: 0, steer: Number(q.get('steer') ?? 0), roll: 0, lift, tilt, wheel: 0 });
scene.add(f.root);

const cab = view.startsWith('cab');
const cam = new THREE.PerspectiveCamera(cab ? 70 : 35, innerWidth / innerHeight, 0.05, 200);
const eye = f.eyeWorld(new THREE.Vector3());
const views: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  side: [new THREE.Vector3(-0.6, 1.6, -7.5), new THREE.Vector3(-0.6, 1.0, 0)],
  front: [new THREE.Vector3(5.5, 2.2, -3.5), new THREE.Vector3(0, 1.0, 0)],
  rear: [new THREE.Vector3(-6.5, 2.6, 3.5), new THREE.Vector3(-1, 1.0, 0)],
  top: [new THREE.Vector3(-0.5, 9, 0.01), new THREE.Vector3(-0.5, 0, 0)],
  cab: [eye, new THREE.Vector3(eye.x + 5, eye.y - 0.9, 0)],
  cabDown: [eye, new THREE.Vector3(eye.x + 2.2, 0, 0)],
  cabBack: [eye.clone().add(new THREE.Vector3(0, 0, 0.15)), new THREE.Vector3(eye.x - 4, 0.3, 1.2)],
};
const [p, t] = views[view] ?? views.side;
cam.position.copy(p);
cam.lookAt(t);
renderer.render(scene, cam);
(window as unknown as { __ready: boolean }).__ready = true;
