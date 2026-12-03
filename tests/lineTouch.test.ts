import { expect, test } from 'vitest';
import { FORKLIFT } from '../src/config/forklift';
import { buildCourse, type P } from '../src/sim/course/courseGeo';
import { polysOverlap, sweptTouch, touchedLines, warnsOnTouch } from '../src/sim/course/lineTouch';
import { Vehicle } from '../src/sim/vehicle';

const c = buildCourse(FORKLIFT);
const D = FORKLIFT.D;
const sq = (x: number, z: number, s: number): P[] => [
  { x, z },
  { x: x + s, z },
  { x: x + s, z: z + s },
  { x, z: z + s },
];
/** 차를 (x, z)에 앞차축을 두고 heading으로 세웠을 때 바퀴 사각형 */
const rectsOf = (x: number, z: number, heading: number) => new Vehicle(FORKLIFT, { frontAxle: { x, z }, heading }).wheelRects();

test('overlap basic', () => {
  expect(polysOverlap(sq(0, 0, 1), sq(0.5, 0, 1))).toBe(true);
  expect(polysOverlap(sq(0, 0, 1), sq(2, 0, 1))).toBe(false);
  // 대각으로 비켜 있으면 겹치지 않음 (바운딩 박스만 겹침)
  const diamond: P[] = [{ x: 1.6, z: 1.0 }, { x: 2.2, z: 1.6 }, { x: 1.6, z: 2.2 }, { x: 1.0, z: 1.6 }];
  expect(polysOverlap(sq(0, 0, 1), diamond)).toBe(false);
});
test('start pose touches nothing', () => {
  const v = new Vehicle(FORKLIFT, c.startPose);
  expect(touchedLines(c, v.wheelRects()).size).toBe(0);
});
test('wheel on ring outer line detected', () => {
  // 링 동편 3시 자리, 북쪽을 보고 서서 오른쪽 바퀴 바깥면이 라인 가운데(r = 9.4D)
  const x = 9.4 * D - FORKLIFT.D / 2;
  expect(touchedLines(c, rectsOf(x, 0, -Math.PI / 2)).has('ring')).toBe(true);
  // 곧게 선 차는 링이 휘는 만큼 뒷바퀴(1.65m 뒤)가 라인 쪽으로 약 0.13m 붙는다 + 라인 반폭 0.075
  expect(touchedLines(c, rectsOf(x - 0.25, 0, -Math.PI / 2)).has('ring')).toBe(false);
});
test('swept touch caught at speed', () => {
  const x0 = -3 * D; // 출발선 중심
  const z = 10.6 * D;
  // 앞바퀴가 선 앞 0.3m → 선 뒤 0.3m (한 스텝에 0.6m)
  const a = rectsOf(x0 - 0.3, z, 0);
  const b = rectsOf(x0 + 0.3, z, 0);
  expect(touchedLines(c, a).has('start')).toBe(false);
  expect(touchedLines(c, b).has('start')).toBe(false);
  expect(sweptTouch(c, a, b).has('start')).toBe(true);
});
test('leaving the start pose straight ahead warns about nothing (출발선·주차보조선은 지나가는 선)', () => {
  const v = new Vehicle(FORKLIFT, c.startPose);
  v.parking = false;
  v.setGear('F');
  v.input.accel = 0.6;
  const warned = new Set<string>();
  for (let i = 0; i < 60 * 4; i++) {
    const before = v.wheelRects();
    v.step(1 / 60);
    for (const id of sweptTouch(c, before, v.wheelRects())) if (warnsOnTouch(id)) warned.add(id);
  }
  expect(v.frontAxle.x).toBeGreaterThan(-3 * D + 1); // 출발선을 넘었다
  expect([...warned]).toEqual([]);
});
test('driving straight up the middle of the vertical channel touches nothing', () => {
  const before = rectsOf(0, 6 * D, -Math.PI / 2);
  const after = rectsOf(0, -5 * D, -Math.PI / 2);
  const hit = sweptTouch(c, before, after);
  hit.delete('backLine');
  expect([...hit]).toEqual([]);
});

test('격자 색인 = 전부 훑기: 무작위 자세 3000개에서 같은 라인, 같은 순서 [8단계 성능]', () => {
  // 옛 방식: 바퀴마다 라인 조각 전부를 앞에서부터
  const brute = (rects: P[][]) => {
    const out = new Set<string>();
    for (const r of rects) for (const l of c.lines) if (!out.has(l.id) && polysOverlap(r, l.quad)) out.add(l.id);
    return [...out];
  };
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let hits = 0;
  for (let i = 0; i < 3000; i++) {
    const x = (rnd() * 2 - 1) * 11 * D;
    const z = (rnd() * 2 - 1) * 12.5 * D;
    const rects = rectsOf(x, z, rnd() * Math.PI * 2);
    const want = brute(rects);
    expect([...touchedLines(c, rects)]).toEqual(want);
    if (want.length) hits++;
  }
  // 라인에 닿는 자세도 충분히 섞였는지
  expect(hits).toBeGreaterThan(300);
});
