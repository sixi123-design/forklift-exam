/**
 * 처음 누를 때 한 줄 (기기마다 한 번): 몸 내밀기·시점 버튼이 무엇을 하는지 [7차 보고 → 8차].
 * 두 번째부터는 조용히. 기록 지우기와는 따로 (배운 기록이 아니라 화면 안내).
 */
import { loadRaw, saveRaw } from './prefs';

export type HintKey = 'lean' | 'view';
export const FIRST_HINT: Record<HintKey, string> = {
  lean: '옆에서 포크 끝과 구멍을 봐요 · 다시 누르면 제자리',
  view: '밖에서 보기는 연습용 · 다시 누르면 운전석',
};
/** 처음이면 그 한 줄(그리고 본 것으로 적음), 아니면 null */
export function firstHint(key: HintKey): string | null {
  const k = `fk-hint-${key}`;
  if (loadRaw(k)) return null;
  saveRaw(k, '1');
  return FIRST_HINT[key];
}
