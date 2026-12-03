/**
 * 판정용 구역·경로 칸. 순수 코드, 좌표 비교만 (가볍게: 매 스텝 고정 개수 비교).
 *
 * - 구역 [공개문제 유의사항 9]: 작업구역① = 화물적재선~출발선, 작업구역② = 화물하차선~후진선, 주차구역 = 주차보조선~주차선, 나머지 = 주행구간.
 * - 주행구간 진입 [공개문제 진입 기준]: 앞바퀴 하나라도 작업구역을 완전히 벗어남. 경계는 라인 가운데, 라인 위에 걸친 바퀴는 아직 안으로 봄 [해석].
 * - 경로 칸 [해석, 설계 §10-1]: 앞차축 가운데 한 점 → 칸 이름. 순서는 docs/판정명세_지게차.md 2장.
 */
import { BACK_LINE, COURSE_D, LINE_W, type Course, type P } from '../course/courseGeo';

export type Cell = 'box' | 'j6' | 'laneS' | 'center' | 'laneE' | 'laneW' | 'laneN' | 'j3' | 'j9' | 'j12' | 'qNE' | 'qNW' | 'qSE' | 'qSW' | 'stub' | 'off';

const { RING_OUT, RING_IN, LANE, BOX_TOP, OPEN, FILLET } = COURSE_D;

/** 앞차축 가운데가 있는 칸 (도면 D 단위로 비교) */
export function cellOf(c: Course, p: P): Cell {
  const x = p.x / c.D;
  const z = p.z / c.D;
  if (z >= BOX_TOP) return 'box';
  const r = Math.hypot(x, z);
  const ax = Math.abs(x);
  if (r > RING_OUT) {
    if (z < 0 && ax <= LANE) return 'stub';
    // 개구부: 링 바깥 원과 박스 윗선 사이 (모서리 곡선 자리까지)
    if (z > 0 && ax <= OPEN + FILLET) return 'j6';
    return 'off';
  }
  if (r >= RING_IN) {
    if (ax <= LANE) return z < 0 ? 'j12' : 'j6';
    // 6시는 개구부(모서리 곡선 포함)만큼 넓게: 선 안 밟고 박스에서 나와도 앞차축이 LANE 밖일 수 있음 [최종 검토 M1]
    if (z > 0 && ax <= OPEN + FILLET) return 'j6';
    if (Math.abs(z) <= LANE) return x > 0 ? 'j3' : 'j9';
    return x > 0 ? (z < 0 ? 'qNE' : 'qSE') : z < 0 ? 'qNW' : 'qSW';
  }
  const az = Math.abs(z);
  if (ax <= LANE && az <= LANE) return 'center';
  if (ax <= LANE) return z < 0 ? 'laneN' : 'laneS';
  if (az <= LANE) return x > 0 ? 'laneE' : 'laneW';
  return 'off';
}

/** 전진 코스: 박스 → 개구부 → 세로 통로 북진 → 중앙 우회전 → 3시 → 링 따라 12시 → 스텁 [공개문제 도면 전진 표시] */
export const FWD_ROUTE: readonly Cell[] = ['box', 'j6', 'laneS', 'center', 'laneE', 'j3', 'qNE', 'j12', 'stub'];
/** 후진 코스: 스텁 → 세로 통로 남쪽 → 중앙에서 서쪽 → 9시 → 링 따라 6시 → 개구부 → 박스 [공개문제 도면 후진 표시] */
export const REV_ROUTE: readonly Cell[] = ['stub', 'j12', 'laneN', 'center', 'laneW', 'j9', 'qSW', 'j6', 'box'];

/**
 * 칸 순서 진도. 다음 칸이면 진도가 오르고, 진도보다 한 칸 뒤까지는 교정으로 허용.
 * 건너뜀(진도 + 2 이상) = 'skip', 두 칸 넘게 되돌아감 = 'back', 순서에 없는 칸 = 'wrong'. 'off'(라인 너머)는 라인 판정이 맡으므로 무시
 */
export class Route {
  max = 0;
  cur = 0;
  constructor(readonly seq: readonly Cell[]) {}
  at(cell: Cell): 'ok' | 'skip' | 'back' | 'wrong' {
    if (cell === 'off') return 'ok';
    const k = this.seq.indexOf(cell);
    if (k < 0) return 'wrong';
    if (k > this.max + 1) return 'skip';
    if (k < this.max - 1) return 'back';
    this.cur = k;
    if (k > this.max) this.max = k;
    return 'ok';
  }
  /** 첫 칸·끝 칸이 아닌 곳 (방향 판정은 여기서만: 박스·스텁 안 교정은 자유) */
  get inner(): boolean {
    return this.cur > 0 && this.cur < this.seq.length - 1;
  }
  get done(): boolean {
    return this.max === this.seq.length - 1;
  }
}

export type Zone = 'work1' | 'work2' | 'park';
type Box = { x0: number; z0: number; x1: number; z1: number };
const HW = LINE_W / 2;
const cache = new WeakMap<Course, Record<Zone, Box>>();
/** 구역 사각형을 라인 반폭만큼 넓힘 (라인 위에 걸친 바퀴는 안) */
function zoneBoxes(c: Course): Record<Zone, Box> {
  let b = cache.get(c);
  if (!b) {
    const box = (q: P[]): Box => ({
      x0: Math.min(...q.map((p) => p.x)) - HW,
      z0: Math.min(...q.map((p) => p.z)) - HW,
      x1: Math.max(...q.map((p) => p.x)) + HW,
      z1: Math.max(...q.map((p) => p.z)) + HW,
    });
    b = { work1: box(c.zones.work1), work2: box(c.zones.work2), park: box(c.zones.park) };
    cache.set(c, b);
  }
  return b;
}

/** 바퀴 사각형이 그 구역에 한 점이라도 걸쳤나 (꼭짓점 4개 비교. 구역이 바퀴보다 훨씬 커서 꼭짓점으로 충분) */
export function touchesZone(c: Course, z: Zone, rect: P[]): boolean {
  const b = zoneBoxes(c)[z];
  for (const p of rect) if (p.x >= b.x0 && p.x <= b.x1 && p.z >= b.z0 && p.z <= b.z1) return true;
  return false;
}

/** 앞바퀴 둘 중 하나라도 작업구역①·②·주차구역에서 완전히 벗어났나 (= 주행구간) */
export function inDriveSection(c: Course, frontWheels: P[][]): boolean {
  for (const w of frontWheels) if (!touchesZone(c, 'work1', w) && !touchesZone(c, 'work2', w) && !touchesZone(c, 'park', w)) return true;
  return false;
}

/** 후진선 띠 가운데 z (m) */
export const backLineZ = (c: Course) => -BACK_LINE * c.D;
