/**
 * 코스 도면 (큐넷 공개문제 지게차운전기능사 2025.12판 p4 도면, 단위 D = 차폭).
 *
 * 좌표: 평면 {x, z} (m). 원점 = 십자 교차점. 도면 위쪽(하역 스텁) = −z, 드럼통 쪽 = +x.
 * 도면 치수는 **라인 안쪽 끝** 기준 [가정: 억울하지 않게 여유가 큰 쪽] → 경계 라인은 주행 영역 바깥으로 칠한다.
 * 가로지르는 선(출발선·주차보조선·후진선)은 주행 영역 안에 칠한다.
 * 자세한 값·가정: docs/코스도면.md
 */
import type { ForkliftSpec } from '../../config/forklift';

export type P = { x: number; z: number };
/** 라인 폭 (m) [가정, 강사 확인] */
export const LINE_W = 0.1;
export type LineId = 'ring' | 'island' | 'stub' | 'unload' | 'box' | 'start' | 'parkAux' | 'park' | 'load' | 'backLine';
/** 칠한 띠 한 조각 = 볼록 사각형 */
export interface PaintLine {
  id: LineId;
  quad: P[];
}
export interface Course {
  D: number;
  lines: PaintLine[];
  drum: { c: P; r: number };
  stdPallet: { c: P; heading: number };
  startPose: { frontAxle: P; heading: number };
  zones: { work1: P[]; work2: P[]; park: P[] };
}

// ---- 도면 값 (단위 D) ----
const RING_OUT = 9.4;
const RING_IN = 7.2;
/** 통로 반폭 (2.2D) */
const LANE = 1.1;
/** 스텁 끝 = 화물하차선 (링 바깥 + 2.2D) */
const STUB_END = RING_OUT + 2.2;
/** 아래 박스: 링 바닥 ~ +2.4D */
const BOX_TOP = RING_OUT;
const BOX_BOT = RING_OUT + 2.4;
const BOX_MID = (BOX_TOP + BOX_BOT) / 2;
const X_PARK = -9.0;
const X_PARK_AUX = -5.0;
const X_START = -3.0;
const X_LOAD = 3.0;
/** 개구부 반폭 (2.6D) */
const OPEN = 1.3;
/** 개구부 모서리 곡선 반지름 [가정, 도면 상세도에 치수 없음] */
const FILLET = 0.8;
/** 후진선: 섬 위끝 높이 (도면 비율로 읽음, 강사 확인) */
export const BACK_LINE = Math.sqrt(RING_IN ** 2 - LANE ** 2);
/** 드럼통 200L [가정] */
const DRUM_R = 0.29;
/** 파렛트 한 변 [가정, 공개문제에 규격 없음] */
export const PALLET = 1.1;
/** 곡선·직선을 이 길이 이하 조각으로 */
const PIECE = 0.25;

/** 주행 영역 안인가 (D 단위 좌표) */
function drivableD(x: number, z: number): boolean {
  const r = Math.hypot(x, z);
  const ax = Math.abs(x);
  if (r >= RING_IN && r <= RING_OUT) return true;
  if (r < RING_IN && (ax <= LANE || Math.abs(z) <= LANE)) return true;
  if (ax <= LANE && z <= -RING_IN && z >= -STUB_END) return true;
  if (x >= X_PARK && x <= X_LOAD && z >= BOX_TOP && z <= BOX_BOT) return true;
  if (ax <= OPEN && z >= RING_IN && z <= BOX_TOP) return true;
  // 개구부 모서리 곡선: 각진 모서리를 둥글게 깎아 넓힌 자리
  if (ax >= OPEN && ax <= OPEN + FILLET && z >= BOX_TOP - FILLET && z <= BOX_TOP) {
    if (Math.hypot(ax - (OPEN + FILLET), z - (BOX_TOP - FILLET)) >= FILLET) return true;
  }
  return false;
}

export function inDrivable(c: Course, p: P): boolean {
  return drivableD(p.x / c.D, p.z / c.D);
}

export function buildCourse(m: ForkliftSpec): Course {
  const D = m.D;
  const w = LINE_W;
  const lines: PaintLine[] = [];
  const drivable = (p: P) => drivableD(p.x / D, p.z / D);
  const centroid = (q: P[]) => ({ x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4, z: (q[0].z + q[1].z + q[2].z + q[3].z) / 4 });

  /** 조각이 주행 영역과 얼마나 겹치나: 꼭짓점(2% 안쪽)·가운데·변 가운데 표본으로 'out' 전부 바깥 / 'in' 전부 안 / 'mixed' */
  const where = (quad: P[]) => {
    const m = centroid(quad);
    const q = quad.map((p) => ({ x: p.x + (m.x - p.x) * 0.02, z: p.z + (m.z - p.z) * 0.02 }));
    const pts = [...q, m, ...q.map((p, i) => ({ x: (p.x + q[(i + 1) % 4].x) / 2, z: (p.z + q[(i + 1) % 4].z) / 2 }))];
    const n = pts.filter(drivable).length;
    return n === 0 ? 'out' : n === pts.length ? 'in' : 'mixed';
  };
  /**
   * 경계 곡선을 따라 바깥(n) 쪽으로 폭 w 띠. 주행 영역(통로·개구부 자리)에 걸치는 조각은 잘게 나눠
   * 바깥에 있는 부분만 남긴다 — 조각 가운데로만 거르면 모서리에서 라인이 통로 안으로 최대 10cm 들어왔다 (최종 리뷰 2026-12-02).
   * 1cm보다 짧아지면 버림: 라인이 1cm 짧아지는 건 억울하지 않은 쪽
   */
  const band = (id: LineId, at: (t: number) => { p: P; n: P }, len: number, keepAll = false) => {
    const piece = (t0: number, t1: number) => {
      const a = at(t0);
      const b = at(t1);
      return [a.p, b.p, { x: b.p.x + b.n.x * w, z: b.p.z + b.n.z * w }, { x: a.p.x + a.n.x * w, z: a.p.z + a.n.z * w }];
    };
    const keep = (t0: number, t1: number) => {
      const quad = piece(t0, t1);
      if (keepAll) return void lines.push({ id, quad });
      const k = where(quad);
      if (k === 'out') lines.push({ id, quad });
      else if (k === 'mixed' && (t1 - t0) * len > 0.01) {
        const tm = (t0 + t1) / 2;
        keep(t0, tm);
        keep(tm, t1);
      }
    };
    const n = Math.max(1, Math.ceil(len / PIECE));
    for (let i = 0; i < n; i++) keep(i / n, (i + 1) / n);
  };
  const circle = (id: LineId, cx: number, cz: number, R: number, inward: boolean, a0 = 0, a1 = 2 * Math.PI) =>
    band(
      id,
      (t) => {
        const a = a0 + (a1 - a0) * t;
        const d = { x: Math.cos(a), z: Math.sin(a) };
        return { p: { x: cx + d.x * R, z: cz + d.z * R }, n: inward ? { x: -d.x, z: -d.z } : d };
      },
      Math.abs(a1 - a0) * R,
    );
  /** 직선 (p0→p1), n = 띠가 뻗는 쪽 */
  const seg = (id: LineId, p0: P, p1: P, n: P, keepAll = false) =>
    band(id, (t) => ({ p: { x: p0.x + (p1.x - p0.x) * t, z: p0.z + (p1.z - p0.z) * t }, n }), Math.hypot(p1.x - p0.x, p1.z - p0.z), keepAll);
  const q = (x: number, z: number) => ({ x: x * D, z: z * D });

  // 링 바깥 원, 섬 사분원
  circle('ring', 0, 0, RING_OUT * D, false);
  circle('island', 0, 0, RING_IN * D, true);
  // 섬의 곧은 변 (통로 쪽 → 섬 안으로)
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      // 곧은 변은 사분원과 만나는 곳(BACK_LINE = √(7.2² − 1.1²))까지
      seg('island', q(s * LANE, t * LANE), q(s * LANE, t * BACK_LINE), { x: s, z: 0 });
      seg('island', q(s * LANE, t * LANE), q(s * BACK_LINE, t * LANE), { x: 0, z: t });
    }
  }
  // 위 스텁 양옆, 끝 = 화물하차선
  for (const s of [-1, 1]) seg('stub', q(s * LANE, -RING_IN), q(s * LANE, -STUB_END), { x: s, z: 0 });
  seg('unload', { x: -LANE * D - w, z: -STUB_END * D }, { x: LANE * D + w, z: -STUB_END * D }, { x: 0, z: -1 });
  // 아래 박스
  seg('box', { x: X_PARK * D - w, z: BOX_TOP * D }, { x: X_LOAD * D + w, z: BOX_TOP * D }, { x: 0, z: -1 });
  seg('box', { x: X_PARK * D - w, z: BOX_BOT * D }, { x: X_LOAD * D + w, z: BOX_BOT * D }, { x: 0, z: 1 });
  seg('park', q(X_PARK, BOX_TOP), q(X_PARK, BOX_BOT), { x: -1, z: 0 });
  seg('load', q(X_LOAD, BOX_TOP), q(X_LOAD, BOX_BOT), { x: 1, z: 0 });
  // 개구부 양옆과 모서리 곡선
  for (const s of [-1, 1]) {
    seg('box', q(s * OPEN, RING_IN), q(s * OPEN, BOX_TOP), { x: s, z: 0 });
    const cx = s * (OPEN + FILLET) * D;
    const cz = (BOX_TOP - FILLET) * D;
    // 곡선은 깎인 모서리 바깥(곡선 중심 쪽)으로 칠함
    circle('box', cx, cz, FILLET * D, true, s > 0 ? Math.PI / 2 : 0, s > 0 ? Math.PI : Math.PI / 2);
  }
  // 가로지르는 선 (주행 영역 안)
  const across = (id: LineId, x: number) =>
    seg(id, { x: x * D - w / 2, z: BOX_TOP * D }, { x: x * D - w / 2, z: BOX_BOT * D }, { x: 1, z: 0 }, true);
  across('start', X_START);
  across('parkAux', X_PARK_AUX);
  seg('backLine', { x: -LANE * D, z: -BACK_LINE * D }, { x: LANE * D, z: -BACK_LINE * D }, { x: 0, z: -1 }, true);

  const rect = (x0: number, z0: number, x1: number, z1: number): P[] => [q(x0, z0), q(x1, z0), q(x1, z1), q(x0, z1)];
  // 출발 원위치: 포크 끝이 주차보조선 바로 뒤, 드럼통 쪽을 봄
  const tipAhead = m.a + m.forkLen;
  return {
    D,
    lines,
    drum: { c: { x: X_LOAD * D + w + DRUM_R, z: BOX_MID * D }, r: DRUM_R },
    // 표준 파렛트: 화물하차선 너머 a/2에 앞면 [도면 a/2]
    stdPallet: { c: { x: 0, z: -STUB_END * D - w - m.a / 2 - PALLET / 2 }, heading: -Math.PI / 2 },
    startPose: { frontAxle: { x: X_PARK_AUX * D - w / 2 - tipAhead - 0.05, z: BOX_MID * D }, heading: 0 },
    zones: {
      work1: rect(X_START, BOX_TOP, X_LOAD, BOX_BOT),
      work2: rect(-LANE, -STUB_END, LANE, -BACK_LINE),
      park: rect(X_PARK, BOX_TOP, X_PARK_AUX, BOX_BOT),
    },
  };
}
