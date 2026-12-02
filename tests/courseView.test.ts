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
