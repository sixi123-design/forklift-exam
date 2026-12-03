import { expect, test } from 'vitest';
import { FORKLIFT } from '../src/config/forklift';
import { buildCourse, COURSE_D } from '../src/sim/course/courseGeo';
import { cellOf, FWD_ROUTE, inDriveSection, REV_ROUTE, Route, touchesZone } from '../src/sim/judge/area';
import { Vehicle } from '../src/sim/vehicle';

const m = FORKLIFT;
const c = buildCourse(m);
const D = c.D;
const at = (x: number, z: number) => ({ x: x * D, z: z * D });
const ring = (deg: number) => {
  const r = (COURSE_D.RING_IN + COURSE_D.RING_OUT) / 2;
  const a = (deg * Math.PI) / 180;
  return at(Math.cos(a) * r, Math.sin(a) * r);
};

test('cells: one point per cell', () => {
  expect(cellOf(c, at(0, 10.6))).toBe('box');
  expect(cellOf(c, c.startPose.frontAxle)).toBe('box');
  expect(cellOf(c, at(0, 8.3))).toBe('j6');
  expect(cellOf(c, at(1.2, 9.35))).toBe('j6'); // 개구부 (링 바깥 원과 박스 사이)
  expect(cellOf(c, at(0, 4))).toBe('laneS');
  expect(cellOf(c, at(0, 0))).toBe('center');
  expect(cellOf(c, at(4, 0))).toBe('laneE');
  expect(cellOf(c, at(-4, 0))).toBe('laneW');
  expect(cellOf(c, at(0, -4))).toBe('laneN');
  expect(cellOf(c, ring(0))).toBe('j3');
  expect(cellOf(c, ring(180))).toBe('j9');
  expect(cellOf(c, ring(-90))).toBe('j12');
  expect(cellOf(c, ring(90))).toBe('j6');
  expect(cellOf(c, ring(-45))).toBe('qNE');
  expect(cellOf(c, ring(-135))).toBe('qNW');
  expect(cellOf(c, ring(135))).toBe('qSW');
  expect(cellOf(c, ring(45))).toBe('qSE');
  expect(cellOf(c, at(0, -10.5))).toBe('stub');
  expect(cellOf(c, at(4, 4))).toBe('off'); // 섬
  expect(cellOf(c, at(12, 0))).toBe('off'); // 링 바깥
});

test('backline lies in laneN, just south of the 12 o clock ring crossing', () => {
  expect(cellOf(c, at(0, -7.0))).toBe('laneN');
  expect(cellOf(c, at(0, -7.3))).toBe('j12');
});

test('route: in order is ok, one step back is a correction', () => {
  const r = new Route(FWD_ROUTE);
  for (const cell of FWD_ROUTE) expect(r.at(cell)).toBe('ok');
  expect(r.max).toBe(FWD_ROUTE.length - 1);
  const q = new Route(FWD_ROUTE);
  for (const cell of ['box', 'j6', 'laneS', 'j6', 'laneS', 'center'] as const) expect(q.at(cell)).toBe('ok');
  expect(q.at('off')).toBe('ok');
});

test('route: skip, two back, wrong cell', () => {
  const r = new Route(FWD_ROUTE);
  r.at('box');
  expect(r.at('laneS')).toBe('skip');
  const b = new Route(FWD_ROUTE);
  for (const cell of ['box', 'j6', 'laneS', 'center'] as const) b.at(cell);
  expect(b.at('laneS')).toBe('ok');
  expect(b.at('j6')).toBe('back');
  const w = new Route(FWD_ROUTE);
  for (const cell of ['box', 'j6', 'laneS', 'center'] as const) w.at(cell);
  expect(w.at('laneW')).toBe('wrong');
  const v = new Route(REV_ROUTE);
  for (const cell of ['stub', 'j12', 'laneN', 'center'] as const) expect(v.at(cell)).toBe('ok');
  expect(v.at('laneE')).toBe('wrong');
});

const front = (x: number, z: number, heading: number) => new Vehicle(m, { frontAxle: { x, z }, heading }).wheelRects().slice(0, 2);

test('zones: start pose is in the park zone, past parkAux is the drive section, on the start line is work zone 1', () => {
  const s = c.startPose;
  const fw = front(s.frontAxle.x, s.frontAxle.z, s.heading);
  expect(fw.every((w) => touchesZone(c, 'park', w))).toBe(true);
  expect(inDriveSection(c, fw)).toBe(false);
  const z = s.frontAxle.z;
  expect(inDriveSection(c, front((COURSE_D.X_PARK_AUX + COURSE_D.X_START) / 2 * D, z, 0))).toBe(true);
  const onStart = front(COURSE_D.X_START * D, z, 0);
  expect(onStart.every((w) => touchesZone(c, 'work1', w))).toBe(true);
  expect(inDriveSection(c, onStart)).toBe(false);
});

test('zones: ring is the drive section, stub and 12 o clock crossing are work zone 2', () => {
  const p = ring(0);
  expect(inDriveSection(c, front(p.x, p.z, -Math.PI / 2))).toBe(true);
  expect(inDriveSection(c, front(0, -10.5 * D, -Math.PI / 2))).toBe(false);
  const q = ring(-90);
  expect(inDriveSection(c, front(q.x, q.z, Math.PI))).toBe(false);
  // 후진선 남쪽 세로 통로 = 주행구간
  expect(inDriveSection(c, front(0, -5 * D, -Math.PI / 2))).toBe(true);
});

test('[최종 검토 M1] six o clock: the ring band as wide as the box opening (with fillets) is j6, not qSE or qSW', () => {
  expect(cellOf(c, { x: 1.45, z: 8.6 * D })).toBe('j6');
  expect(cellOf(c, { x: -1.6, z: 8.6 * D })).toBe('j6');
  expect(cellOf(c, ring(45))).toBe('qSE');
});
