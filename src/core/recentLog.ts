/**
 * 최근 시험 판 (연습 시험·실제 시험): 홈 위쪽 한 줄 "최근 3판 중 1번 합격 · 자꾸 걸리는 것: 평탄 [연습]"
 * (토스 종합 검토 2026-11-23: 다시 올 이유 = 내 약점이 이어서 보이는 것). 숫자 HUD가 아니라 판 수·말로만.
 */
import { loadRaw, removeRaw, saveRaw } from '../ui/prefs';

export type RecentKind = 'course';
export interface RecentRun {
  pass: boolean;
  /** 제일 고칠 것 이름 (없으면 null) */
  issue: string | null;
  /** 그 부분 연습 미션 id */
  lesson?: string;
  /** 원인 이름 (같은 실수 반복인지 보는 키, src/sim/diagnose.ts) */
  cause?: string;
}
const KEY = 'fk-recent';
const KEEP = 5;

function read(): Record<RecentKind, RecentRun[]> {
  try {
    const v = JSON.parse(loadRaw(KEY) ?? '') as Partial<Record<RecentKind, RecentRun[]>>;
    const ok = (a: unknown) => (Array.isArray(a) ? (a as RecentRun[]).filter((x) => x && typeof x.pass === 'boolean').slice(-KEEP) : []);
    return { course: ok(v?.course) };
  } catch {
    return { course: [] };
  }
}

export function pushRecent(kind: RecentKind, run: RecentRun) {
  const all = read();
  // 이름은 짧게: '작업 시간(4분) 초과' → '작업 시간 초과'
  const issue = run.issue ? run.issue.replace(/\s*\([^)]*\)/g, '').trim() : null;
  all[kind] = [...all[kind], { pass: run.pass, issue, lesson: run.lesson, cause: run.cause }].slice(-KEEP);
  saveRaw(KEY, JSON.stringify(all));
}

/** 최근 판들의 원인 이름 (오래된 것 먼저) */
export function recentCauses(kind: RecentKind): (string | undefined)[] {
  return read()[kind].map((r) => r.cause);
}

/** 홈 한 줄: 판이 없으면 null. 약점 = 최근 판에서 두 번 이상 나온 고칠 것 (없으면 마지막 판의 것) */
export function recentLine(kind: RecentKind): { text: string; weak: string | null; lesson?: string } | null {
  const rs = read()[kind].slice(-3);
  if (!rs.length) return null;
  const passes = rs.filter((r) => r.pass).length;
  const head = rs.length === 1 ? (passes ? '지난 판 합격' : '지난 판 불합격') : `최근 ${rs.length}판 중 ${passes ? `${passes}번 합격` : '합격 없음'}`;
  const cnt = new Map<string, { n: number; lesson?: string }>();
  for (const r of rs) if (r.issue) cnt.set(r.issue, { n: (cnt.get(r.issue)?.n ?? 0) + 1, lesson: r.lesson ?? cnt.get(r.issue)?.lesson });
  let weak: string | null = null;
  let lesson: string | undefined;
  for (const [k, v] of cnt) if (v.n >= 2 && (!weak || v.n > cnt.get(weak)!.n)) [weak, lesson] = [k, v.lesson];
  const last = rs[rs.length - 1];
  if (!weak && last.issue && !last.pass) [weak, lesson] = [last.issue, last.lesson];
  const many = weak && (cnt.get(weak)?.n ?? 0) >= 2;
  return { text: weak ? `${head} · ${many ? '자꾸 걸리는 것' : '고칠 것'}: ${weak}` : head, weak, lesson };
}

/** 최근 판 지우기 (설정 > 배운 기록 지우기) */
export function clearRecent(): void {
  removeRaw(KEY);
}
