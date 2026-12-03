import * as THREE from 'three';
import { expect, test } from 'vitest';
import { FORKLIFT } from '../src/config/forklift';
import { ForkliftView, type ForkliftPose } from '../src/render/forkliftView';
import { forkGeom } from '../src/sim/mast';

const P0: ForkliftPose = { x: 0, z: 0, heading: 0, steer: 0, roll: 0, lift: 0, tilt: 0 };
const boundsOf = (objs: THREE.Object3D[]) => {
  const b = new THREE.Box3();
  for (const o of objs) {
    o.updateWorldMatrix(true, true);
    b.union(new THREE.Box3().setFromObject(o));
  }
  return b;
};
const triCount = (root: THREE.Object3D) => {
  let n = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    const g = m.geometry;
    n += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  return n;
};

test('wheel span equals D (heading 0 = +x, 차폭은 z)', () => {
  const v = new ForkliftView(FORKLIFT, 1);
  v.setPose(P0);
  const b = boundsOf(v.wheels);
  expect(b.max.z - b.min.z).toBeCloseTo(FORKLIFT.D, 2);
});
test('fork inner face at a ahead of front axle, blade length = forkLen', () => {
  const v = new ForkliftView(FORKLIFT, 1);
  v.setPose(P0);
  const b = boundsOf([v.forks]);
  expect(b.min.x).toBeCloseTo(FORKLIFT.a, 2);
  expect(b.max.x).toBeCloseTo(FORKLIFT.a + FORKLIFT.forkLen, 2);
});
test('lift raises forks, tilt back raises fork tips', () => {
  const v = new ForkliftView(FORKLIFT, 1);
  v.setPose({ ...P0, lift: 1 });
  expect(boundsOf([v.forks]).min.y).toBeCloseTo(1, 1);
  v.setPose({ ...P0, lift: 0.3, tilt: 0.1 });
  const tip = v.forkTips.getWorldPosition(new THREE.Vector3());
  expect(tip.y).toBeGreaterThan(0.3);
});
test('pose places front axle at (x, z) and turns by heading', () => {
  const v = new ForkliftView(FORKLIFT, 1);
  v.setPose({ ...P0, x: 5, z: 2, heading: Math.PI / 2 });
  const tip = v.forkTips.getWorldPosition(new THREE.Vector3());
  expect(tip.x).toBeCloseTo(5, 1);
  expect(tip.z).toBeGreaterThan(2 + FORKLIFT.a);
});
test('triangle budget', () => {
  expect(triCount(new ForkliftView(FORKLIFT, 0).root)).toBeLessThan(12000);
  expect(triCount(new ForkliftView(FORKLIFT, 2).root)).toBeLessThan(40000);
});
test('eye above seat, behind front axle, under the roof', () => {
  const v = new ForkliftView(FORKLIFT, 1);
  v.setPose(P0);
  const e = v.eyeWorld(new THREE.Vector3());
  expect(e.y).toBeGreaterThan(1.5);
  expect(e.y).toBeLessThan(FORKLIFT.guardH - 0.1);
  expect(e.x).toBeLessThan(0);
});
test('draw calls stay low', () => {
  let n = 0;
  new ForkliftView(FORKLIFT, 2).root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.visible) n++;
  });
  expect(n).toBeLessThan(45);
});

const POSES: [number, number][] = [
  [0, 0],
  [0.3, 0.1],
  [1.2, -0.08],
  [3.0, 0.2],
  [-0.04, 0.2],
];
test('rendered fork tip matches sim geometry', () => {
  for (const [lift, tilt] of POSES) {
    const v = new ForkliftView(FORKLIFT, 1);
    v.setPose({ ...P0, lift, tilt });
    const tip = v.root.worldToLocal(v.forkTips.getWorldPosition(new THREE.Vector3()));
    const g = forkGeom(FORKLIFT, lift, tilt);
    expect(tip.y).toBeCloseTo(g.tipY, 3);
    expect(tip.x).toBeCloseTo(g.tipX, 3);
  }
});
test('blade box lowest point matches lowY', () => {
  for (const [lift, tilt] of POSES) {
    const v = new ForkliftView(FORKLIFT, 1);
    v.setPose({ ...P0, lift, tilt });
    const b = boundsOf([v.forks]);
    expect(Math.abs(b.min.y - forkGeom(FORKLIFT, lift, tilt).lowY)).toBeLessThan(0.005);
  }
});
test('pulled lever leans toward the driver (−x)', () => {
  const v = new ForkliftView(FORKLIFT, 1);
  const top = (pull: number) => {
    v.setPose({ ...P0, liftLever: pull, tiltLever: pull });
    const g = (v as unknown as { liftLever: THREE.Group }).liftLever;
    const b = new THREE.Box3().setFromObject(g);
    return v.root.worldToLocal(b.getCenter(new THREE.Vector3())).x;
  };
  expect(top(1)).toBeLessThan(top(0) - 0.01);
});

test('fork spacing follows spec; one yellow insertion-mark mesh at the blade roots', () => {
  // [강사 검토 2026-12-03] forkZ 0.28: 3D 포크도 같은 값
  const v = new ForkliftView(FORKLIFT, 0);
  v.setPose(P0);
  const b = boundsOf([v.forks]);
  expect(b.max.z - b.min.z).toBeCloseTo(2 * (FORKLIFT.forkZ + FORKLIFT.forkW / 2), 3);
  const marks: THREE.Mesh[] = [];
  v.root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox!;
      // 표시 메시: 길이 5cm, 두 날 바깥 폭
      if (Math.abs(bb.max.x - bb.min.x - 0.05) < 1e-6 && Math.abs(bb.max.z - bb.min.z - (2 * FORKLIFT.forkZ + FORKLIFT.forkW + 0.004)) < 1e-6) marks.push(mesh);
    }
  });
  expect(marks).toHaveLength(1);
  marks[0].updateWorldMatrix(true, false);
  const mb = new THREE.Box3().setFromObject(marks[0]);
  expect(mb.min.x).toBeCloseTo(FORKLIFT.a, 2);
});
