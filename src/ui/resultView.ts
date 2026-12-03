/**
 * 결과 화면 HTML (위→아래): 도장(합격/불합격) · 실격 띠 · 한 줄 · 점수표 · 제일 고칠 것 + [이 부분 배우기] · 그 밖에 고칠 것 · 안내.
 * 굴착앱 src/ui/resultView.ts 틀. 칭찬·연출 없음. 숫자는 점수표 점수만.
 */
import type { ResultReport } from '../sim/resultReport';

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function resultHtml(rep: ResultReport): string {
  const stamp = rep.stamp ? `<p class="rr-stamp ${rep.stamp === '합격' ? 'ok' : 'no'}">${rep.stamp}</p>` : '';
  const dq = rep.dqLine ? `<p class="rr-dq">${esc(rep.dqLine)}</p>` : '';
  const head = `<p class="rr-head">${esc(rep.head)}${rep.time ? ` · ${rep.time}` : ''}</p>`;
  const s = rep.sheet;
  const sheet = s
    ? `<table class="rr-sheet"><tr><th>화물상차</th><td>${s.dq ? '-' : s.load}<small>/${s.loadMax}</small></td></tr><tr><th>화물하차</th><td>${s.dq ? '-' : s.unload}<small>/${s.unloadMax}</small></td></tr><tr class="sum"><th>합계</th><td>${s.dq ? '0' : s.total}<small>/${s.loadMax + s.unloadMax}</small></td></tr></table>`
    : '';
  const m = rep.main;
  const main = m
    ? `<section class="rr-main"><p class="rr-label">제일 고칠 것</p><p class="rr-what"><b>${esc(m.name)}</b> ${esc(m.what)}</p>${m.tip ? `<p class="rr-how">${esc(m.tip)}</p>` : ''}${m.lesson ? `<button class="btn rr-go" data-lesson="${esc(m.lesson)}">이 부분 배우기</button>` : ''}</section>`
    : `<section class="rr-main"><p class="rr-what">실격도 고칠 점도 없었어요</p></section>`;
  const others = rep.others.length ? `<details class="rr-others"><summary>그 밖에 고칠 것</summary><ul>${rep.others.map((o) => `<li><b>${esc(o.name)}</b> ${esc(o.what)}</li>`).join('')}</ul></details>` : '';
  return `${stamp}${dq}${head}${sheet}${main}${others}<p class="rr-note">${esc(rep.note)}</p>`;
}
