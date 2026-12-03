/**
 * 검수 손잡이(window.__fk·__app)를 열지 [최종 검토 I1·아스트라 3]: 주소에 ?dev·?debug가 있고,
 * 개발 서버이거나 검로드 미연결 판일 때만. 진짜 결제 판(LIVE)에서는 ?dev를 붙여도 안 열림 (콘솔로 grantTest·begin을 부를 수 없게).
 */
export function hooksOpen(qs: URLSearchParams, devServer: boolean, live: boolean): boolean {
  return (qs.has('dev') || qs.has('debug')) && (devServer || !live);
}
