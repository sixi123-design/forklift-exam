/**
 * 방문 통계 이벤트 (Umami, index.html에서 불러옴). 스크립트가 막혀 있거나 아직 안 떴으면 조용히 넘어간다.
 * 개인 정보(코드·이메일·위치)는 절대 넣지 않는다 — 어떤 화면에서 무엇을 눌렀는지만.
 */
type Umami = { track: (name: string, data?: Record<string, string | number>) => void };

export function stat(name: string, data?: Record<string, string | number>): void {
  try {
    (window as unknown as { umami?: Umami }).umami?.track(name, data);
  } catch {
    /* 통계 실패는 앱에 영향 없음 */
  }
}
