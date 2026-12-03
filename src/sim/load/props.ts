/**
 * 짐 소품 치수: 파렛트·드럼통. 판정(sim)과 화면(render)이 이 값 하나를 같이 쓴다 (판정 모양 = 화면 모양).
 *
 * 파렛트 단면 (포크가 들어가는 쪽에서 본 모양):
 *  - 아랫판 bottom, 그 위 받침목 높이 gap(= 구멍 높이), 맨 위 윗판 deck
 *  - 받침목 3줄 가운데 w = −0.5, 0, 0.5, 폭 runnerW → 구멍은 받침목 사이 |w| ∈ [0.05, 0.45]
 */
import type { ForkliftSpec } from '../../config/forklift';

/** 파렛트 치수 [가정: 1.1m 정사각, 높이 0.144m. 공개문제에 규격 없음] */
export const PALLET_DIM = { size: 1.1, deck: 0.022, gap: 0.1, bottom: 0.022, runnerW: 0.1 } as const;
export const PALLET_H = PALLET_DIM.deck + PALLET_DIM.gap + PALLET_DIM.bottom;
/** 200L 드럼통 [가정: 지름 0.58m, 높이 0.88m] */
export const DRUM_H = 0.88;
export const DRUM_R = 0.29;

/** 구멍 좌우 범위 (파렛트 가운데 기준 |w|): 안쪽 = 가운데 받침목 옆면, 바깥 = 바깥 받침목 옆면 */
export const HOLE_IN = PALLET_DIM.runnerW / 2;
export const HOLE_OUT = PALLET_DIM.size / 2 - PALLET_DIM.runnerW;

/** 포크 기준 좌우 어긋남 허용: 두 날이 모두 구멍 안에 있는 범위 (치수에서 계산) */
export function holeSlack(m: ForkliftSpec): { min: number; max: number } {
  const outer = m.forkZ + m.forkW / 2;
  const inner = m.forkZ - m.forkW / 2;
  // 한쪽으로 s 어긋나면 한 날은 바깥 받침목으로, 다른 날은 가운데 받침목으로 다가감 (좌우 대칭)
  const s = Math.min(HOLE_OUT - outer, inner - HOLE_IN);
  return { min: -s, max: s };
}
