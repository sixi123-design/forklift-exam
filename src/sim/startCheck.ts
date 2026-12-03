/**
 * 시작 점검 (굴착앱 cabCheck 방식: 보기만, 짧게). 설계 §7·§10-1, 강사 검토 2026-12-04.
 * 작업복장 안내 → 안전벨트 → 주차브레이크 확인 → 시동 → [준비 끝] (손 들기) → 감독관 신호 (소리 + 표시).
 * 신호 전에는 판정 시계가 안 간다. 신호는 수험자가 준비를 알린 뒤 (공개문제 유의사항 8 "작업 준비된 상태에서").
 * 작업복장은 실격이 아니라 안내만 (설계 §10-1). 강사 검수 대상 문구 파일입니다.
 */
export type CheckItem = 'clothes' | 'belt' | 'park' | 'engine';
export const CHECK_ITEMS: readonly { key: CheckItem; label: string; note: string }[] = [
  { key: 'clothes', label: '작업복장', note: '작업하기 알맞은 차림인지 봐요 (안내만)' },
  { key: 'belt', label: '안전벨트', note: '딸깍 소리까지' },
  { key: 'park', label: '주차브레이크', note: '걸려 있어요. 신호 뒤에 풀어요' },
  { key: 'engine', label: '시동', note: '공회전으로 둬요' },
];
/** 항목마다 확인이 뜨는 때 (s) [가정: 굴착앱 점검 연출 약 5초보다 짧게, 지루하지 않게] */
export const CHECK_AT: Record<CheckItem, number> = { clothes: 0.5, belt: 1.3, park: 2.1, engine: 2.9 };
/** 이 뒤에 준비 버튼이 켜짐 */
export const CHECK_TOTAL = 3.3;
/** 손을 든 뒤 감독관 신호까지 (s) [가정] */
export const SIGNAL_DELAY = 0.9;

export type CheckEvent = { t: 'item'; key: CheckItem } | { t: 'readyOn' } | { t: 'signal' };

export class StartCheck {
  t = 0;
  /** 수험자가 준비 끝(손 들기)을 누른 때 (-1 아직) */
  readyAt = -1;
  signaled = false;
  /** 확인된 항목 */
  get done(): CheckItem[] {
    return CHECK_ITEMS.filter((i) => this.t >= CHECK_AT[i.key]).map((i) => i.key);
  }
  get canReady(): boolean {
    return this.t >= CHECK_TOTAL && this.readyAt < 0;
  }
  /** 준비 끝 (점검이 끝나기 전에는 무시) */
  ready(): boolean {
    if (!this.canReady) return false;
    this.readyAt = this.t;
    return true;
  }
  step(dt: number): CheckEvent[] {
    if (this.signaled) return [];
    const t0 = this.t;
    this.t += dt;
    const ev: CheckEvent[] = [];
    for (const i of CHECK_ITEMS) if (t0 < CHECK_AT[i.key] && this.t >= CHECK_AT[i.key]) ev.push({ t: 'item', key: i.key });
    if (t0 < CHECK_TOTAL && this.t >= CHECK_TOTAL) ev.push({ t: 'readyOn' });
    if (this.readyAt >= 0 && this.t - this.readyAt >= SIGNAL_DELAY) {
      this.signaled = true;
      ev.push({ t: 'signal' });
    }
    return ev;
  }
}
