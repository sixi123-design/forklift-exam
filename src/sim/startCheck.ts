/**
 * 시작 점검 (굴착앱 cabCheck 방식, 짧게). 설계 §7·§10-1, 강사 검토 2026-12-04.
 * 작업복장 → 안전벨트 → 주차브레이크 → 시동을 수험자가 하나씩 눌러 확인 → [준비 끝] (손 들기) → 감독관 신호 (소리 + 표시).
 * [초심자 검수 2026-12-04] 저절로 켜지면 무엇을 했는지 모름 → 항목은 꺼진 채 시작하고 사람이 누름 (순서는 자유).
 * 신호 전에는 판정 시계가 안 간다. 신호는 수험자가 준비를 알린 뒤 (공개문제 유의사항 8 "작업 준비된 상태에서").
 * 작업복장은 실격이 아니라 안내만 (설계 §10-1). 강사 검수 대상 문구 파일입니다.
 */
export type CheckItem = 'clothes' | 'belt' | 'park' | 'engine';
export const CHECK_ITEMS: readonly { key: CheckItem; label: string; note: string }[] = [
  // [강사 검토 2026-12-04] 공개문제 유의사항 3 "규정된 작업복장 착용여부는 채점사항". 품목 원문은 확인 필요 (큐넷 지참공구 목록), 학원 다수는 긴바지·운동화
  { key: 'clothes', label: '작업복장', note: '긴바지·운동화. 슬리퍼·샌들은 안 돼요' },
  { key: 'belt', label: '안전벨트', note: '딸깍 소리까지 매요' },
  { key: 'park', label: '주차브레이크', note: '걸려 있는지 봐요. 신호 뒤에 풀어요' },
  { key: 'engine', label: '시동', note: '시동이 걸린 채 엔진이 고르게 도는지 봐요' },
];
/** 손을 든 뒤 감독관 신호까지 (s) [가정] */
export const SIGNAL_DELAY = 0.9;

export type CheckEvent = { t: 'signal' };

export class StartCheck {
  t = 0;
  /** 수험자가 준비 끝(손 들기)을 누른 때 (-1 아직) */
  readyAt = -1;
  signaled = false;
  private got = new Set<CheckItem>();
  /** 확인한 항목 */
  get done(): CheckItem[] {
    return CHECK_ITEMS.filter((i) => this.got.has(i.key)).map((i) => i.key);
  }
  /** 항목 하나 확인 (누름). 처음 확인이면 true */
  tick(key: CheckItem): boolean {
    if (this.readyAt >= 0 || this.got.has(key) || !CHECK_ITEMS.some((i) => i.key === key)) return false;
    this.got.add(key);
    return true;
  }
  get canReady(): boolean {
    return this.got.size === CHECK_ITEMS.length && this.readyAt < 0;
  }
  /** 준비 끝 (점검이 끝나기 전에는 무시) */
  ready(): boolean {
    if (!this.canReady) return false;
    this.readyAt = this.t;
    return true;
  }
  step(dt: number): CheckEvent[] {
    if (this.signaled) return [];
    this.t += dt;
    if (this.readyAt >= 0 && this.t - this.readyAt >= SIGNAL_DELAY) {
      this.signaled = true;
      return [{ t: 'signal' }];
    }
    return [];
  }
}
