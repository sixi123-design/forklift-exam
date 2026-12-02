/**
 * 바퀴 접지면이 칠한 라인에 닿았나. 판정 모양 = 화면에 그린 라인 조각 그대로 (CourseView가 같은 사각형을 그림).
 * 빠르게 지나가도 놓치지 않게 직전 자세와 지금 자세 사이를 0.1m 간격으로 나눠 본다 (굴착앱 판정명세_주행 §7).
 */
import type { Course, LineId, P } from './courseGeo';

/**
 * 닿으면 경고할 라인인가. 출발선·주차보조선·후진선은 가로질러 지나가는 선이라 지금은 경고하지 않는다
 * (공개문제: 후진선 터치는 실격 아님, 출발선/도착선은 화물 적재 상태에서만 — 적재 조건은 코스 판정 계획에서).
 * 지나가야 하는 선에 꾸중하면 맞게 했는데 혼나는 판정 (최종 리뷰 2026-12-02)
 */
export const CROSSING: ReadonlySet<LineId> = new Set<LineId>(['start', 'parkAux', 'backLine']);
export const warnsOnTouch = (id: LineId) => !CROSSING.has(id);

type Box = { x0: number; z0: number; x1: number; z1: number };
const boxOf = (q: P[]): Box => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of q) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.z < z0) z0 = p.z;
    if (p.z > z1) z1 = p.z;
  }
  return { x0, z0, x1, z1 };
};
const boxesHit = (a: Box, b: Box) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.z0 <= b.z1 && b.z0 <= a.z1;

/** 라인 조각 바운딩 박스 (코스마다 한 번) */
const cache = new WeakMap<Course, Box[]>();
function lineBoxes(c: Course) {
  let b = cache.get(c);
  if (!b) {
    b = c.lines.map((l) => boxOf(l.quad));
    cache.set(c, b);
  }
  return b;
}

/** 볼록 다각형 겹침 (분리축) */
export function polysOverlap(a: P[], b: P[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const nx = q.z - p.z;
      const nz = p.x - q.x;
      let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
      for (const v of a) {
        const d = v.x * nx + v.z * nz;
        if (d < amin) amin = d;
        if (d > amax) amax = d;
      }
      for (const v of b) {
        const d = v.x * nx + v.z * nz;
        if (d < bmin) bmin = d;
        if (d > bmax) bmax = d;
      }
      if (amax < bmin || bmax < amin) return false;
    }
  }
  return true;
}

/** 지금 자세에서 닿은 라인 */
export function touchedLines(c: Course, rects: P[][], out = new Set<LineId>()): Set<LineId> {
  const boxes = lineBoxes(c);
  for (const r of rects) {
    const rb = boxOf(r);
    for (let i = 0; i < c.lines.length; i++) {
      const l = c.lines[i];
      if (out.has(l.id) || !boxesHit(rb, boxes[i])) continue;
      if (polysOverlap(r, l.quad)) out.add(l.id);
    }
  }
  return out;
}

/** 두 자세 사이를 step(m) 간격으로 이어 보며 닿은 라인 */
export function sweptTouch(c: Course, before: P[][], after: P[][], step = 0.1): Set<LineId> {
  let move = 0;
  for (let i = 0; i < after.length; i++)
    for (let j = 0; j < after[i].length; j++) move = Math.max(move, Math.hypot(after[i][j].x - before[i][j].x, after[i][j].z - before[i][j].z));
  const n = Math.max(1, Math.ceil(move / step));
  const out = new Set<LineId>();
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    const rects = after.map((r, i) => r.map((p, j) => ({ x: before[i][j].x + (p.x - before[i][j].x) * t, z: before[i][j].z + (p.z - before[i][j].z) * t })));
    touchedLines(c, rects, out);
  }
  if (n >= 1) touchedLines(c, before, out);
  return out;
}
