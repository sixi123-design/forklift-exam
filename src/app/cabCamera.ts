/**
 * 운전석 시선 (차체 기준). 실제 운전자처럼:
 *  - 전진: 앞을 보되 꺾는 쪽으로 살짝(최대 15°)
 *  - 후진(R): 몸을 오른쪽으로 틀고 오른쪽 어깨 너머로 뒤를 봄 — 뒷바퀴와 라인이 보이게 아래로.
 *    눈도 등받이 옆으로 옮겨 간다 (그대로 두면 등받이가 뒤를 다 가림, 모델 확인 2026-12-02)
 *  - 몸 내밀기: 왼쪽으로 몸을 빼 포크 끝과 파렛트 구멍을 내려다봄
 * yaw +는 왼쪽, pitch +는 위. eye는 기본 눈 위치에서 옮길 양 (m, x 앞 · y 위 · z 오른쪽)
 */
import type { Gear } from '../sim/vehicle';

export interface Gaze {
  yaw: number;
  pitch: number;
  eye: { x: number; y: number; z: number };
}
const deg = Math.PI / 180;

type V3 = { x: number; y: number; z: number };
/** 몸 내밀기 때 겨냥: 기본 눈 위치와 포크 끝 (차체 좌표) */
export interface LeanAim {
  eye: V3;
  tip: V3;
}

export function cabGaze(gear: Gear, steer: number, _speed: number, lean: boolean, aim?: LeanAim): Gaze {
  // 가드 안에서 고개를 왼쪽으로 기울여 마스트 왼쪽 레일과 앞기둥 사이 틈으로 포크 끝을 봄 (정석).
  // 머리를 가드 밖으로 빼는 건 안전수칙 위반이라 정석 아님 (강사 검토 2026-12-02). 포크 높이가 바뀌면 시선도 따라감
  if (lean) {
    const eye = { x: 0.15, y: 0, z: -0.45 };
    if (!aim) return { yaw: -7 * deg, pitch: -30 * deg, eye };
    const ex = aim.eye.x + eye.x;
    const ey = aim.eye.y + eye.y;
    const ez = aim.eye.z + eye.z;
    const dx = aim.tip.x - ex;
    const dz = aim.tip.z - ez;
    // yaw +는 왼쪽(−z)
    return { yaw: Math.atan2(-dz, dx), pitch: Math.atan2(aim.tip.y - ey, Math.hypot(dx, dz)), eye };
  }
  // 후진: 몸을 틀어 어깨 너머로 직접 봄 (정석). 기본은 오른쪽, 꼬리가 왼쪽으로 돌 때(steer +)는 왼쪽 어깨.
  // 뒷기둥이 화면 가운데를 막지 않게 (강사 검토 2026-12-02)
  if (gear === 'R') {
    const s = steer > 0.15 ? -1 : 1;
    // yaw ±178°: 거의 정면 뒤. ±170°면 시선이 눈 쪽 뒷기둥으로 기울어 기둥이 가운데를 막았다
    // 눈은 가운데 쪽 0.12m: 0.4m(뒷기둥 0.535m 바로 옆)면 그 기둥이 화면 가운데에 크게 걸렸다 (헤드리스 확인)
    return { yaw: -s * 178 * deg, pitch: -18 * deg, eye: { x: -0.05, y: 0.06, z: s * 0.12 } };
  }
  const yaw = Math.max(-15 * deg, Math.min(15 * deg, steer * 0.25));
  return { yaw, pitch: -9 * deg, eye: { x: 0, y: 0, z: 0 } };
}
