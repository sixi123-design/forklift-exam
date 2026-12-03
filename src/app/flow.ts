/**
 * 화면 상태와 그 상태에서 누를 수 있는 것 (설계 §10: 막다른 길 없음). 메뉴는 이 표대로 그린다.
 * pick 홈(7단계, 모드 고르기) · lessons 레슨 목록 · prep 준비 중(빨리 감기) · check 시작 점검 · drive 운전 · demo 시범 · result 결과
 */
import type { ModeKey } from '../core/ruleEngine';
import { MODE_SPECS } from './modes';

export type Phase = 'pick' | 'lessons' | 'prep' | 'check' | 'drive' | 'demo' | 'result';
/** retry 다시 하기(같은 판·같은 레슨 처음부터) · pick 홈으로 · section 구간 다시 하기 · finish 그만하고 결과 보기 · lessons 레슨 목록 · demo 시범 보기 · stopDemo 시범 그만 · settings 설정(레버 방향·소리·화질, 8차) */
export type Action = 'retry' | 'pick' | 'section' | 'finish' | 'lessons' | 'demo' | 'stopDemo' | 'settings';

export function menu(phase: Phase, mode: ModeKey): Action[] {
  const s = MODE_SPECS[mode];
  switch (phase) {
    case 'pick':
      return [];
    case 'lessons':
      return ['pick'];
    case 'prep':
    case 'check':
      return ['retry', 'pick'];
    case 'demo':
      return ['stopDemo', 'retry', 'settings', 'pick'];
    case 'drive': {
      const a: Action[] = ['retry'];
      if (mode === 'tutorial') a.push('demo', 'lessons');
      if (s.sections) a.push('section');
      // 실제 시험은 중간에 결과를 볼 수 없음 (시험처럼). 끝내려면 다시 하기·홈으로
      if (mode === 'free' || mode === 'practice') a.push('finish');
      // 운전 중에도 레버 방향·소리를 바꿈 (홈까지 나가지 않게) [7차 보고 → 8차]
      a.push('settings', 'pick');
      return a;
    }
    case 'result':
      return mode === 'tutorial' ? ['retry', 'lessons', 'pick'] : ['retry', 'pick'];
  }
}

export const ACTION_LABEL: Record<Action, string> = {
  retry: '다시 하기',
  pick: '홈으로',
  section: '구간 다시 하기',
  finish: '그만하고 결과 보기',
  lessons: '레슨 목록',
  demo: '시범 보기',
  stopDemo: '시범 그만',
  settings: '설정',
};
