/**
 * 가상 장비: 좌식 디젤 카운터밸런스 2.5톤급 (시험장 보편형 [가정]).
 * 특정 제조사 모델을 그대로 옮기지 않고, 2.5톤급 카탈로그 범위 안의 값을 쓴다.
 * 근거 표기: [출처] 확인한 자료 / [가정] 추정 — 강사 검수 대상.
 *
 * 참고한 범위 (2026-12-02 조사):
 *  - 현대 25D-9 계열 딜러 사양: 전폭 48in(1.22m), 오버헤드가드 85.8in(2.18m), 포크면까지 길이 105in(2.67m)
 *  - 두산 D25S-7 (Lectura): 전폭 1170mm, 회전반경 2.265m, 구조 높이 2183mm. 딜러: 앞 타이어 7.00-12, 뒤 6.00-9
 *  - 밥캣 D25S-9 (Lectura): 전폭 1170mm, 회전반경 2.23m
 */
export interface ForkliftSpec {
  /** 차폭 = 좌우 최외측 타이어 바깥 사이 (m). 코스 도면 단위 */
  D: number;
  /** 앞·뒤 차축 거리 */
  wheelbase: number;
  /** 앞바퀴 좌우 중심 거리 */
  treadF: number;
  treadR: number;
  tireF: { w: number; r: number };
  tireR: { w: number; r: number };
  /** 앞차축 중심 ~ 포크 안쪽 면 (도면 a) */
  a: number;
  /** 포크 길이 (도면 b) */
  forkLen: number;
  /** 포크 제외 전장 (포크 안쪽 면 ~ 카운터웨이트 끝) */
  bodyLen: number;
  /** 뒷차축 ~ 카운터웨이트 끝 */
  rearOverhang: number;
  /** 오버헤드가드 높이 */
  guardH: number;
  /** 앞차축 기준 눈 위치 (뒤로, 위로) */
  eye: { back: number; up: number };
  /** 뒷바퀴 최대 조향각 (rad) */
  maxSteer: number;
  /** 핸들 끝↔끝 바퀴 수 */
  lockTurns: number;
  /** 마스트 경사 회전축 (앞차축 가운데 바닥 기준 로컬 x 앞, y 위) */
  mastPivot: { x: number; y: number };
  /** 포크 날 두께 */
  forkT: number;
  /** 포크 날 가운데 좌우 위치 (차 가운데에서) */
  forkZ: number;
  /** 포크 날 폭 */
  forkW: number;
  /** 최대 인상 높이 (포크 아랫면) */
  liftMax: number;
  /** 전경·후경 한계 (rad) */
  tiltFwd: number;
  tiltBack: number;
}

const deg = Math.PI / 180;

export const FORKLIFT: ForkliftSpec = {
  // 앞 타이어 7.00-12: 폭 약 0.19m, 지름 약 0.67m [출처: D25S-7 딜러 사양의 타이어 규격 → 규격 치수]
  tireF: { w: 0.19, r: 0.335 },
  // 뒤 타이어 6.00-9: 폭 약 0.16m, 지름 약 0.54m [출처: 같은 곳]
  tireR: { w: 0.16, r: 0.27 },
  // 앞 윤거 0.96m [가정: 2.5톤급 보편값]. D = 0.96 + 0.19 = 1.15 (전폭 1.15~1.22 범위 안)
  treadF: 0.96,
  treadR: 0.98,
  D: 0.96 + 0.19,
  // [가정] 2.5톤급 1.60~1.78m 범위의 1.65
  wheelbase: 1.65,
  // [가정] 프런트 오버행
  a: 0.47,
  // 표준 포크 1070mm [가정: 2.5톤급 표준 포크 길이]
  forkLen: 1.07,
  // 포크면까지 길이 2.67m [출처: 25D-9 계열 105in]
  bodyLen: 2.67,
  rearOverhang: 2.67 - 0.47 - 1.65,
  // [출처: 2.18m (25D-9 계열), 2.183m (D25S-7)]
  guardH: 2.17,
  // 좌석 쿠션 앞쪽 위 (앞차축 뒤 0.85m), 앉은 눈높이 1.9m [가정: 좌석 1.2m + 앉은키 눈 0.7m]
  eye: { back: 0.85, up: 1.9 },
  // 카운터웨이트 바깥 모서리 회전반경 약 2.29m (카탈로그 2.23~2.27m) [강사 검토 2026-12-02: 75~80°]
  maxSteer: 80 * deg,
  // [영상] 끝→일자 2바퀴 = 끝↔끝 4바퀴 (학원 5편, docs/실기공식.md 2차 조사)
  lockTurns: 4,
  // [가정] 틸트 실린더 받침 핀: 앞차축 약간 앞·위 (3D 모델과 같은 값)
  mastPivot: { x: 0.29, y: 0.33 },
  // [가정] 2.5톤급 포크 단면 100×45mm
  forkT: 0.045,
  // [강사 검토 2026-12-03] 좌우 여유 ±3cm → ±11cm (억울한 막힘 방지). 날 가운데 ±0.28, 바깥끼리 0.68m = 파렛트 폭의 62%
  forkZ: 0.28,
  // [가정] 같은 단면의 폭 0.12m (3D 모델과 같은 값)
  forkW: 0.12,
  // [가정: 스펙 §6] 표준 2단 마스트 3m
  liftMax: 3.0,
  // [가정: 스펙 §6] 전경 6°, 후경 12°
  tiltFwd: 6 * deg,
  tiltBack: 12 * deg,
};
