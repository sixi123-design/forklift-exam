/**
 * 모드 표 (설계 §9, 6단계): 판정 플래그·시작 점검·1분 출발·감독관·채점 여부를 한 곳에.
 * 이용권은 canStart 하나로만 묻는다 → 7단계(결제·하루 무료판)가 여기만 바꾼다.
 */
import { EXAM, FREE, PRACTICE, TUTORIAL, type ModeFlags, type ModeKey } from '../core/ruleEngine';

export interface ModeSpec {
  key: ModeKey;
  title: string;
  /** 고르기 화면 한 줄 */
  sub: string;
  flags: ModeFlags;
  /** 시작 점검 → 준비 버튼 → 신호 (아니면 화면을 열 때 신호, 시계 없음) */
  check: boolean;
  /** 신호 뒤 1분 안 출발 실격(D-START) [강사 검토 2026-12-04: 준비 뒤 신호일 때만] */
  startLimit: boolean;
  /** 감독관이 코스 옆에 섬 */
  examiner: boolean;
  /** 결과에 합격·불합격·점수표 */
  graded: boolean;
  /** 구간 다시 하기 */
  sections: boolean;
  /** 길잡이 한 줄 (지금 할 일) */
  guide: boolean;
}

export const MODE_SPECS: Record<ModeKey, ModeSpec> = {
  tutorial: { key: 'tutorial', title: '배우기', sub: '레버부터 코스 반쪽씩, 시범과 함께', flags: TUTORIAL, check: false, startLimit: false, examiner: false, graded: false, sections: false, guide: true },
  // 자유 연습: 실격돼도 계속. 시간 판정 없음 (자유 운전 = 시계 끔, 5차 계획 '다음 계획')
  free: { key: 'free', title: '자유 연습', sub: '실격돼도 계속, 구간 다시 하기', flags: FREE, check: false, startLimit: false, examiner: false, graded: false, sections: true, guide: false },
  practice: { key: 'practice', title: '연습 시험', sub: '실제 순서와 제한 시간, 실격 안내', flags: PRACTICE, check: true, startLimit: true, examiner: false, graded: true, sections: false, guide: true },
  exam: { key: 'exam', title: '실제 시험', sub: '감독관 앞에서 한 판, 실격이면 바로 끝', flags: EXAM, check: true, startLimit: true, examiner: true, graded: true, sections: false, guide: false },
};
export const MODE_ORDER: readonly ModeKey[] = ['tutorial', 'free', 'practice', 'exam'];

/**
 * 이 모드를 열 수 있나. 6단계는 모두 열림 (임시 고르기 화면).
 * 7단계: 연습 시험 = 구매 또는 하루 무료판(dailyPass.passLeft), 실제 시험 = 구매(entitlement.isLocked)를 여기에 건다.
 */
export function canStart(_mode: ModeKey): boolean {
  return true;
}

/** 구간 다시 하기 목록 (자유 연습): 자동 운전 표시까지 빨리 감음. from 없음 = 처음부터 */
export const SECTIONS: readonly { title: string; from?: import('../dev/autopilot').Mark }[] = [
  { title: '처음부터' },
  { title: '상차', from: 'drumFront' },
  { title: '전진 코스', from: 'fwdStart' },
  { title: '하차', from: 'stubFront' },
  { title: '후진 코스', from: 'revStart' },
  { title: '드럼통 하차·주차', from: 'boxBack' },
];
