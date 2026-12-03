/**
 * 결과 화면 HTML (위→아래): 도장(합격/불합격) · 실격 띠 · 한 줄 · 몫별 한마디 · 제일 고칠 것 + [이 부분 배우기] · 그 밖에 고칠 것 · 안내.
 * 굴착앱 src/ui/resultView.ts 틀. 칭찬·연출 없음. 숫자는 배점 안내 줄(.rr-guide)만 [강사 검토 2026-12-04].
 */
import type { ResultReport } from '../sim/resultReport';

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** actions = 아래 버튼 줄 HTML (오른쪽 칸 끝에 붙음) */
export function resultHtml(rep: ResultReport, actions = ''): string {
  const stamp = rep.stamp ? `<p class="rr-stamp ${rep.stamp === '합격' ? 'ok' : 'no'}">${rep.stamp}</p>` : '';
  const dq = rep.dqLine ? `<p class="rr-dq">${esc(rep.dqLine)}</p>` : '';
  const head = `<p class="rr-head">${esc(rep.head)}${rep.time ? ` · ${rep.time}` : ''}</p>`;
  const p = rep.parts;
  const cls = (w: string) => (w === '실격' ? 'no' : w === '깔끔' ? 'ok' : '');
  const sheet = p
    ? `<table class="rr-sheet"><tr><th>화물상차</th><td class="${cls(p.load)}">${p.load}</td></tr><tr><th>화물하차</th><td class="${cls(p.unload)}">${p.unload}</td></tr></table>`
    : '';
  const m = rep.main;
  const main = m
    ? `<section class="rr-main"><p class="rr-label">제일 고칠 것 · ${esc(m.name)}</p><p class="rr-what">${esc(m.what)}</p>${m.tip ? `<p class="rr-how">${esc(m.tip)}</p>` : ''}${m.lesson ? `<button class="btn rr-go" data-act="lesson" data-id="${esc(m.lesson)}">이 부분 배우기</button>` : ''}</section>`
    : // 고칠 것이 없으면 상자 대신 표 (입력칸처럼 안 보이게) [초심자 최종 2026-12-04]
      `<p class="rr-clean">${esc(rep.empty)}</p>`;
  const others = rep.others.length ? `<details class="rr-others"><summary>그 밖에 고칠 것</summary><ul>${rep.others.map((o) => `<li><b>${esc(o.name)}</b> ${esc(o.what)}</li>`).join('')}</ul></details>` : '';
  return `<div class="rr-l">${stamp}${dq}${head}${sheet}${rep.guide ? `<p class="rr-note rr-guide">${esc(rep.guide)}</p>` : ''}<p class="rr-note">${esc(rep.note)}</p></div><div class="rr-r">${main}${others}${actions}</div>`;
}
