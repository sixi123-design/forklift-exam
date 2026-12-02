import { expect, test } from 'vitest';
import { FORKLIFT } from '../src/config/forklift';
import { buildCourse, inDrivable, LINE_W, type P } from '../src/sim/course/courseGeo';

const c = buildCourse(FORKLIFT);
const D = FORKLIFT.D;
const centroid = (q: P[]) => ({ x: q.reduce((s, p) => s + p.x, 0) / q.length, z: q.reduce((s, p) => s + p.z, 0) / q.length });

test('ring lane is drivable', () => {
  const k = (8.3 * D) / Math.SQRT2;
  expect(inDrivable(c, { x: k, z: k })).toBe(true);
  expect(inDrivable(c, { x: 9.6 * D, z: 0 })).toBe(false);
});
test('island is not drivable', () => expect(inDrivable(c, { x: 4 * D, z: 4 * D })).toBe(false));
test('cross channel drivable', () => expect(inDrivable(c, { x: 0, z: -5 * D })).toBe(true));
test('stub drivable up to unload line', () => {
  expect(inDrivable(c, { x: 0, z: -11.5 * D })).toBe(true);
  expect(inDrivable(c, { x: 0, z: -11.7 * D })).toBe(false);
});
test('box and opening drivable', () => {
  expect(inDrivable(c, { x: -7 * D, z: 10.6 * D })).toBe(true);
  expect(inDrivable(c, { x: 0, z: 9.35 * D })).toBe(true);
});
test('lines lie outside drivable area (inner-edge rule)', () => {
  for (const l of c.lines.filter((l) => !['start', 'parkAux', 'backLine'].includes(l.id))) {
    expect(inDrivable(c, centroid(l.quad))).toBe(false);
  }
});
test('boundary lines never reach into the drivable area (안쪽 끝 규칙, 모서리 포함)', () => {
  const bad: string[] = [];
  for (const l of c.lines.filter((l) => !['start', 'parkAux', 'backLine'].includes(l.id))) {
    const m = centroid(l.quad);
    const q = l.quad.map((p) => ({ x: p.x + (m.x - p.x) * 0.02, z: p.z + (m.z - p.z) * 0.02 }));
    const pts = [...q, m, ...q.map((p, i) => ({ x: (p.x + q[(i + 1) % 4].x) / 2, z: (p.z + q[(i + 1) % 4].z) / 2 }))];
    for (const p of pts) if (inDrivable(c, p)) bad.push(`${l.id} ${(p.x / D).toFixed(2)},${(p.z / D).toFixed(2)}`);
  }
  expect(bad).toEqual([]);
});
test('every boundary kind is painted', () => {
  const ids = new Set(c.lines.map((l) => l.id));
  for (const id of ['ring', 'island', 'stub', 'unload', 'box', 'start', 'parkAux', 'park', 'load', 'backLine']) expect(ids.has(id as never)).toBe(true);
});
test('back line height', () => {
  const zs = c.lines.filter((l) => l.id === 'backLine').flatMap((l) => l.quad.map((q) => q.z));
  expect(Math.max(...zs)).toBeCloseTo(-Math.sqrt(7.2 ** 2 - 1.1 ** 2) * D, 1);
});
test('total height 23.4D', () => {
  const zs = c.lines.flatMap((l) => l.quad.map((q) => q.z));
  expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(23.4 * D + 2 * LINE_W, 1);
});
test('start pose sits in park zone facing drum', () => {
  expect(c.startPose.heading).toBeCloseTo(0);
  expect(c.startPose.frontAxle.x).toBeGreaterThan(-9 * D);
  expect(c.startPose.frontAxle.x).toBeLessThan(-5 * D);
});
test('drum sits just outside the load line on the box centerline', () => {
  expect(c.drum.c.z).toBeCloseTo(10.6 * D);
  expect(c.drum.c.x - c.drum.r).toBeGreaterThanOrEqual(3 * D + LINE_W - 1e-9);
});
test('line pieces are short enough to follow curves', () => {
  for (const l of c.lines.filter((l) => l.id === 'ring' || l.id === 'island')) {
    const q = l.quad;
    expect(Math.hypot(q[1].x - q[0].x, q[1].z - q[0].z)).toBeLessThanOrEqual(0.26);
  }
});
