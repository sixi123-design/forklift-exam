import * as THREE from 'three';
import { expect, test } from 'vitest';
import { FORKLIFT } from '../src/config/forklift';
import { CourseView } from '../src/render/courseView';
import { buildCourse } from '../src/sim/course/courseGeo';

const c = buildCourse(FORKLIFT);
const linesMesh = (v: CourseView) => {
  const found: THREE.Mesh[] = [];
  v.group.traverse((o) => {
    if (o.name === 'lines') found.push(o as THREE.Mesh);
  });
  return found;
};

test('lines are one draw call', () => expect(linesMesh(new CourseView(c, 1))).toHaveLength(1));
test('line mesh matches course quads (판정 모양 = 화면 모양)', () => {
  const g = linesMesh(new CourseView(c, 1))[0].geometry;
  g.computeBoundingBox();
  const xs = c.lines.flatMap((l) => l.quad.map((q) => q.x));
  const zs = c.lines.flatMap((l) => l.quad.map((q) => q.z));
  expect(g.boundingBox!.min.x).toBeCloseTo(Math.min(...xs), 5);
  expect(g.boundingBox!.max.x).toBeCloseTo(Math.max(...xs), 5);
  expect(g.boundingBox!.min.z).toBeCloseTo(Math.min(...zs), 5);
  expect(g.boundingBox!.max.z).toBeCloseTo(Math.max(...zs), 5);
});
test('flashLine tints only that line, then fades', () => {
  const v = new CourseView(c, 1);
  v.flashLine('ring');
  const col = linesMesh(v)[0].geometry.getAttribute('color');
  const reds = () => {
    let n = 0;
    for (let i = 0; i < col.count; i++) if (col.getX(i) > 0.9 && col.getY(i) < 0.5) n++;
    return n;
  };
  const ringVerts = c.lines.filter((l) => l.id === 'ring').length * 6;
  expect(reds()).toBe(ringVerts);
  v.update(2);
  expect(reds()).toBe(0);
});
test('drum and both pallets are placed', () => {
  const v = new CourseView(c, 1);
  expect(v.drum.position.x).toBeCloseTo(c.drum.c.x);
  expect(v.movingPallet.position.y).toBeGreaterThan(0.8);
  expect(v.stdPallet.position.z).toBeCloseTo(c.stdPallet.c.z);
});

test('setPallet only moves the existing group', () => {
  const v = new CourseView(c, 1);
  const n = v.movingPallet.children.length;
  v.setPallet('moving', { x: 3, z: -2, heading: 0.7, y: 0.4 }, 0);
  expect(v.movingPallet.children).toHaveLength(n);
  expect(v.movingPallet.position.toArray()).toEqual([3, 0.4, -2]);
  expect(v.movingPallet.rotation.y).toBeCloseTo(-0.7, 6);
  v.setPallet('std', { x: 1, z: 2, heading: -Math.PI / 2, y: 0 }, 0);
  expect(v.stdPallet.rotation.y).toBeCloseTo(Math.PI / 2, 6);
});
test('setPallet back tilt raises the far (+x local) end', () => {
  const v = new CourseView(c, 1);
  v.setPallet('moving', { x: 0, z: 0, heading: 0, y: 0 }, 0.1);
  v.movingPallet.updateMatrixWorld(true);
  const far = new THREE.Vector3(0.5, 0, 0).applyMatrix4(v.movingPallet.matrixWorld);
  const near = new THREE.Vector3(-0.5, 0, 0).applyMatrix4(v.movingPallet.matrixWorld);
  expect(far.y).toBeGreaterThan(near.y);
});
test('setDrum toppled lies on its side', () => {
  const v = new CourseView(c, 1);
  v.setDrum(Math.PI / 2, { x: 1, z: 0 }, true);
  v.drum.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(v.drum);
  expect(box.max.y - box.min.y).toBeLessThan(0.7);
  expect(box.min.y).toBeGreaterThanOrEqual(-0.02); // 갈비 링(+1.2cm)이 땅에 살짝 묻힘
  v.setDrum(0, { x: 1, z: 0 }, false);
  v.drum.updateMatrixWorld(true);
  const up = new THREE.Box3().setFromObject(v.drum);
  expect(up.max.y - up.min.y).toBeGreaterThan(0.8);
});

test('std pallet has white corner marks merged into one mesh', () => {
  // [강사 검토 2026-12-03] 표준 파렛트 네 모서리 흰 표시: 메시 하나 더 (옮길 파렛트는 없음)
  const v = new CourseView(c, 1);
  const meshes = (g: THREE.Object3D) => g.children.filter((o) => (o as THREE.Mesh).isMesh).length;
  expect(meshes(v.stdPallet)).toBe(meshes(v.movingPallet) + 1);
});
