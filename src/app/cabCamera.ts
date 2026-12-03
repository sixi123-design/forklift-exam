/**
 * 운전석 시선 (차체 기준). 실제 운전자처럼:
 *  - 전진: 앞을 보되 꺾는 쪽으로 살짝(최대 15°)
 *  - 후진(R): 몸을 오른쪽으로 틀고 오른쪽 어깨 너머로 뒤를 봄 — 뒷바퀴와 라인이 보이게 아래로.
 *    눈도 등받이 옆으로 옮겨 간다 (그대로 두면 등받이가 뒤를 다 가림, 모델 확인 2026-12-02)
 *  - 몸 내밀기: 왼쪽으로 몸을 빼 포크 끝과 파렛트 구멍을 내려다봄. R(또는 '뒷바퀴 일자' 단계)이면 왼쪽 뒷바퀴와 선을 내려다봄
 * yaw +는 왼쪽, pitch +는 위. eye는 기본 눈 위치에서 옮길 양 (m, x 앞 · y 위 · z 오른쪽)
 */
import { FORKLIFT } from '../config/forklift';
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

/**
 * 몸 내밀기 겨냥점 (차체 좌표): 포크 끝 조금 앞, 왼쪽 포크 바깥 날(forkZ + forkW/2)과 파렛트 왼쪽 면(파렛트 가운데가 차 가운데일 때 size/2) 사이.
 * tip = 포크 끝 (차체 좌표)
 */
export function leanAim(tip: V3, forkOuter = 0.34, palletHalf = 0.55): V3 {
  return { x: tip.x + 0.2, y: tip.y, z: -(forkOuter + palletHalf) / 2 };
}
/** 몸 내밀기 눈 옮김 (m, x 앞 · y 위 · z 오른쪽): 앞으로 숙이고 고개를 왼쪽 앞기둥(z −0.555) 바깥으로. 기둥에 안 가리는 여유 약 4cm (tests/cabCamera.test.ts) */
export const LEAN_EYE = { x: 0.45, y: -0.05, z: -0.76 } as const;
/** 몸 내밀기 때 겨냥보다 조금 더 내려다봄: 포크·파렛트가 화면 아래 조작부에 덜 가리게 [6차 헤드리스 확인] */
const LEAN_PITCH_BIAS = -5 * deg;

/**
 * 후진 몸 내밀기 눈 옮김: 엉덩이는 시트, 상체를 왼쪽 뒤로 틀어 고개가 왼쪽 뒷기둥(가운데 z −0.535, 바깥면 약 −0.57) 바깥 약 19cm로 나감.
 * [강사 최종 2026-12-04 §5-1: 왼쪽 뒷기둥 바깥 15~20cm, 시선은 뒷바퀴 접지점 쪽] x는 앉은 채 상체를 뒤로 틀 수 있는 만큼 [가정: 약 0.35m]
 */
export const REAR_LEAN_EYE = { x: -0.3, y: -0.3, z: -0.76 } as const;
/** 후진 몸 내밀기 겨냥 (차체 좌표): 왼쪽 뒷바퀴 접지점 조금 뒤·바깥 땅. 바퀴와 그 옆 선이 한 화면에 [헤드리스 확인] */
export const REAR_LEAN_AIM = { x: -FORKLIFT.wheelbase - 0.3, y: 0, z: -FORKLIFT.treadR / 2 - 0.55 } as const;

/** 보는 방향 (yaw +는 왼쪽(−z), pitch +는 위): 눈 e에서 점 p로 */
function look(e: V3, p: V3): { yaw: number; pitch: number } {
  const dx = p.x - e.x;
  const dz = p.z - e.z;
  return { yaw: Math.atan2(-dz, dx), pitch: Math.atan2(p.y - e.y, Math.hypot(dx, dz)) };
}

/**
 * rear = 지금 레슨 단계가 뒷바퀴를 보라고 함 (출발 전 '뒷바퀴 일자'). R이면 늘 뒷바퀴.
 */
export function cabGaze(gear: Gear, steer: number, _speed: number, lean: boolean, aim?: LeanAim, rear = false): Gaze {
  // 후진·뒷바퀴 확인 몸 내밀기: 왼쪽 밖으로 몸을 빼 왼쪽 뒷바퀴와 그 옆 선을 내려다봄 (실기공식 18·21·98·132행 "고개를 왼쪽 밖으로 내밀어 왼쪽 뒷바퀴와 선")
  // [강사 최종 2026-12-04 §5-1·2] F·N에서는 포크 (아래), R이나 '뒷바퀴 일자' 단계에서는 뒷바퀴
  if (lean && (gear === 'R' || rear)) {
    const eye = REAR_LEAN_EYE;
    const e0 = aim?.eye ?? { x: -FORKLIFT.eye.back, y: FORKLIFT.eye.up, z: 0 };
    return { ...look({ x: e0.x + eye.x, y: e0.y + eye.y, z: e0.z + eye.z }, REAR_LEAN_AIM), eye };
  }
  // 몸 내밀기: 엉덩이는 시트에, 상체를 왼쪽으로 기울여 고개가 왼쪽 앞기둥 옆으로 나감. 포크 높이가 바뀌면 시선도 따라감.
  // [강사 검토 2026-12-04] 2026-12-02 '가드 안' 판정 철회 (실무 안전교육 기준을 시험 요령에 잘못 적용). 서 있거나 천천히 꽂을 때만 (달리면 driveScreen이 풂)
  if (lean) {
    // 왼쪽으로 고개를 내밀어 앞기둥 바깥에서 봄 (실기공식 다수: "왼쪽으로 고개를 내밀어", 2009 "팔레트의 왼쪽 면을 맞추기 위해 고개를 내밀고").
    // 가드 안(눈 z −0.45~−0.5)에서는 리프트 실린더(z −0.445까지)와 앞기둥(안쪽면 −0.52) 틈이 7cm라 포크 날과 파렛트 왼쪽 면이 같이 안 보임 (계산·헤드리스 확인).
    // [강사 검토 2026-12-04: 맞음, 이전 판정 뒤집음. 19cm쯤, 더 내밀지 않음]
    const eye = LEAN_EYE;
    if (!aim) return { yaw: -7 * deg, pitch: -30 * deg, eye };
    const l = look({ x: aim.eye.x + eye.x, y: aim.eye.y + eye.y, z: aim.eye.z + eye.z }, aim.tip);
    return { yaw: l.yaw, pitch: l.pitch + LEAN_PITCH_BIAS, eye };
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

/** 몸 내밀기를 저절로 푸는 속도 (m/s) [가정: 꽂을 때 크리프(약 0.35m/s)의 두 배쯤] [강사 검토 2026-12-04: 달릴 때는 고개를 안으로] */
export const LEAN_MAX_SPEED = 0.8;
/** 몸 내밀기를 계속 둘 수 있나: 서 있거나 천천히(앞뒤 모두 LEAN_MAX_SPEED까지) 갈 때만 */
export function leanHolds(speed: number): boolean {
  return Math.abs(speed) <= LEAN_MAX_SPEED;
}
