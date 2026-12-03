/**
 * 판정 규칙 표: 공개문제 실격 18개(조항 번호 1:1)와 고칠 점 [해석]. 문구는 화면 알림에 그대로 씀 (숫자 없음).
 * 명세: docs/판정명세_지게차.md. 공개문제 원문은 옮기지 않고 조항 번호와 우리 말 요약만.
 */
import type { RuleDef } from '../../core/ruleEngine';

export type FixGroup = 'load' | 'unload';
export interface JudgeRule extends RuleDef {
  /** 공개문제 실격 조항 번호 (고칠 점은 없음) */
  clause?: number;
  /** 고칠 점이 깎는 몫: 상차 45 / 하차 55 */
  group?: FixGroup;
}

const dq = (id: string, clause: number, title: string): JudgeRule => ({ id, clause, basis: `실격 ${clause}`, kind: 'disqualify', title });
const fix = (id: string, group: FixGroup, title: string): JudgeRule => ({ id, group, basis: '해석', kind: 'warning', title });

export const JUDGE_RULES: JudgeRule[] = [
  dq('D-TIME', 2, '제한 시간 넘음'),
  dq('D-COURSE', 3, '코스대로 안 감'),
  dq('D-START', 4, '출발 신호 뒤 출발 늦음'),
  dq('D-FORKDRAG', 6, '포크를 땅에 댄 채 출발'),
  dq('D-LINE', 7, '라인 터치'),
  dq('D-DROP', 8, '파렛트 낙하'),
  dq('D-DRUMFALL', 9, '드럼통 넘어짐'),
  dq('D-DRUMTOUCH', 10, '드럼통 터치'),
  dq('D-NOLOAD', 11, '상차 안 하고 작업구역 벗어남'),
  dq('D-GROUND', 12, '포크·파렛트가 땅에 닿음'),
  dq('D-BACKLINE', 13, '후진선 밖 땅에 포크'),
  dq('D-HIGH', 14, '포크를 높이 든 채 주행'),
  dq('D-OFFSET', 15, '하차 위치 어긋남'),
  dq('D-SHIFT', 16, '파렛트가 밀려 어긋남'),
  dq('D-STDPUSH', 17, '표준 파렛트 밀림'),
  dq('D-SHORT', 18, '포크 덜 꽂음'),
  fix('W-HEIGHT', 'load', '주행 때 포크 높이를 무릎 아래로 유지'),
  fix('W-TILTFWD', 'load', '실은 채 마스트가 앞으로 숙여짐'),
  fix('W-INSERT', 'load', '포크를 끝까지 꽂기'),
  fix('W-PUSH', 'load', '꽂을 때 파렛트를 많이 밂'),
  fix('W-REDO', 'unload', '내려놓은 파렛트를 다시 듦'),
  fix('W-DRUMTILT', 'unload', '드럼통 위에서 틸트를 맞춤'),
  fix('W-BACKFLAT', 'unload', '후진선은 포크 끝만 닿게'),
  fix('W-PARKAUX', 'unload', '주차보조선에 포크를 내려놓기'),
];

/** 판정하지 않는 조항과 이유 (설계 §10-1). 18개 1:1을 지키려고 같이 둔다 */
export const NOT_JUDGED: { clause: number; why: string }[] = [
  { clause: 1, why: '사고·손상 "우려"는 지어내면 가짜 실격. 실제 사고 유형(드럼·파렛트·라인·낙하)은 다른 조항이 잡음' },
  { clause: 5, why: '시험장 장비는 자동변속이라 조작으로 꺼질 원인이 없음. 원인을 지어내면 가짜 실격' },
];

/** 판정 수치. 근거: docs/판정명세_지게차.md */
export const JUDGE = {
  /** [출처: 공개문제 시험시간 4분] */
  timeLimit: 240,
  /** [출처: 공개문제 실격 4] */
  startLimit: 60,
  /** [출처: 공개문제 실격 14] 50cm, 재는 곳은 포크 뒤꿈치 아랫면 [강사 검토 2026-12-03] */
  highY: 0.5,
  /** [출처: 공개문제 실격 18] */
  short: 0.2,
  /** [출처: 공개문제 실격 15·16] 가로·세로 각각 */
  offset: 0.2,
  /** [강사 검토 2026-12-03] 표준 파렛트 밀림 5cm 넘으면 (who:'std' 거리 합) */
  stdPush: 0.05,
  /** [강사 검토 2026-12-03] 후진선 터치 인정: 포크 가장 낮은 곳 2cm 이하 */
  touchY: 0.02,
  /** [강사 검토 2026-12-03] 후진선에 닿은 채 끌림 10cm 넘으면 실격 */
  drag: 0.1,
  /** [강사 검토 2026-12-04] 후진선 터치 때 포크 끝이 후진선 띠 너머로 이만큼 넘게 나가면 작업구역② 벗어남 (지나쳤다 살짝 전진해 내리는 교정은 허용) */
  backOver: 1.0,
  /** [강사 검토 2026-12-04] 코스 중간 칸에서 바른 방향으로 다시 가지 않고 이만큼 넘게 반대로 가면 실격 3 (차 한 대 길이 + 여유: 두 번 나눠 빼는 교정 허용) */
  wrongDir: 5.0,
  /** [가정] 끝: 이보다 느리게 (m/s), 이만큼 (s) */
  stopSpeed: 0.05,
  stopHold: 0.5,
  /** 고칠 점 [해석]: 하나에 깎는 점수, 주행 높이 폭(m)·지속(s), 전경 각(rad)·속도·지속, 삽입 표시, 꽂을 때 밀림, 이중 작업 높이, 드럼 위 틸트, 후진선 닿은 길이 */
  fixCost: 5,
  heightBand: [0.15, 0.4] as const, // [가정] 20~30cm 유지 [공개문제 유의사항 7]의 폭
  heightHold: 2.0, // [강사 검토 2026-12-04] 굴러가며 20~30cm로 맞추는 1~2초는 정상
  tiltFwd: (-2 * Math.PI) / 180, // [강사 검토 2026-12-04] 눈으로 맞춘 수평은 ±1~2° 오차
  tiltSpeed: 0.3,
  tiltHold: 1.0,
  insertMark: 0.03, // [강사 검토 2026-12-03] 삽입 표시가 보임
  insertPush: 0.05, // [강사 검토 2026-12-03] 3~5cm는 정상
  redo: 0.05, // [강사 검토 2026-12-03] 재상승 5cm
  drumTilt: (1 * Math.PI) / 180, // [강사 검토 2026-12-03] 1°
  drumAbove: 0.15, // [가정] 드럼 바로 위 = 파렛트 바닥이 드럼 윗면 위 이 안
  backFlat: 0.3, // [가정] 길이는 실제 닿은 곳(5mm)으로 잼 [강사 검토 2026-12-04]
  /** 합격 점수 바닥 [설계 §10-1] */
  passFloor: 60,
} as const;

export const ruleById = new Map(JUDGE_RULES.map((r) => [r.id, r]));
