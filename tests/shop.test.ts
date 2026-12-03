import { beforeEach, describe, expect, it } from 'vitest';
import { installFakeStorage } from './fakeStorage';
import { canStart, gate, MODE_ORDER, type Access } from '../src/app/modes';
import { Shop } from '../src/app/shop';
import { PASS_COUNT_AFTER, passLeft } from '../src/core/dailyPass';

const A = (o: Partial<Access> = {}): Access => ({ pro: false, passLeft: false, ticket: false, test: null, ...o });

describe('문 하나 (§9 무료·유료)', () => {
  it('배우기·자유 연습은 언제나 열림', () => {
    for (const a of [A(), A({ pro: true }), A({ passLeft: true })]) {
      expect(gate('tutorial', a)).toBe('open');
      expect(gate('free', a)).toBe('open');
    }
  });
  it('이용권이 있으면 모두 열림', () => {
    for (const m of MODE_ORDER) expect(canStart(m, A({ pro: true }))).toBe(true);
  });
  it('연습 시험: 무료판이 남았으면 결제 창에서 고르게, 표를 받았으면 열림, 다 썼으면 잠김', () => {
    expect(gate('practice', A({ passLeft: true }))).toBe('offer');
    expect(gate('practice', A({ passLeft: true, ticket: true }))).toBe('open');
    expect(gate('practice', A({ passLeft: false, ticket: true }))).toBe('locked');
    expect(gate('practice', A())).toBe('locked');
  });
  it('실제 시험은 무료판·표로 안 열림 (이용권만)', () => {
    expect(gate('exam', A({ passLeft: true, ticket: true }))).toBe('locked');
    expect(canStart('exam', A({ passLeft: true }))).toBe(false);
  });
  it('공개판 테스트 결제는 그 모드만 열림', () => {
    expect(gate('exam', A({ test: 'exam' }))).toBe('open');
    expect(gate('practice', A({ test: 'exam' }))).toBe('locked');
  });
});

describe('Shop: 하루 무료 연습 시험 표', () => {
  beforeEach(() => installFakeStorage());
  const day1 = new Date(2026, 11, 4, 9);
  const day2 = new Date(2026, 11, 5, 9);

  it('표를 받기 전엔 결제 창, 받으면 열림', () => {
    const s = new Shop(() => day1);
    expect(gate('practice', s.access())).toBe('offer');
    expect(s.takeFree()).toBe(true);
    expect(gate('practice', s.access())).toBe('open');
    expect(s.freeRun).toBe(true);
  });

  it('신호 뒤 10초를 넘게 몰면 그날 1판을 씀 → 다시 하기는 잠김', () => {
    const s = new Shop(() => day1);
    s.takeFree();
    s.tick(PASS_COUNT_AFTER - 0.5);
    expect(gate('practice', s.access())).toBe('open');
    s.tick(1);
    expect(passLeft('course', day1)).toBe(false);
    expect(gate('practice', s.access())).toBe('locked');
    expect(s.takeFree()).toBe(false);
  });

  it('10초 전에 다시 하기는 같은 표로 (그날 1판을 안 씀)', () => {
    const s = new Shop(() => day1);
    s.takeFree();
    s.tick(5);
    expect(gate('practice', s.access())).toBe('open');
    s.tick(4);
    expect(passLeft('course', day1)).toBe(true);
  });

  it('결과가 나오면 10초 전이어도 씀', () => {
    const s = new Shop(() => day1);
    s.takeFree();
    s.tick(2);
    s.end();
    expect(passLeft('course', day1)).toBe(false);
    expect(gate('practice', s.access())).toBe('locked');
  });

  it('표 없이 하는 판(이용권·다른 모드)은 tick·end가 무료판을 안 씀', () => {
    const s = new Shop(() => day1);
    s.tick(60);
    s.end();
    expect(passLeft('course', day1)).toBe(true);
    expect(s.freeRun).toBe(false);
  });

  it('다음 날: 어제 받은 표는 무효, 오늘 다시 고르게', () => {
    let now = day1;
    const s = new Shop(() => now);
    s.takeFree();
    s.end();
    now = day2;
    expect(gate('practice', s.access())).toBe('offer');
  });

  it('어제 받고 안 쓴 표는 오늘 그냥 열리지 않음', () => {
    let now = day1;
    const s = new Shop(() => now);
    s.takeFree();
    now = day2;
    expect(s.access().ticket).toBe(false);
  });

  it('테스트 결제 1판: 그 판의 결과가 나오면 끝 (다시 하기는 잠김) [검토 I1]', () => {
    const s = new Shop(() => day1);
    s.grantTest('exam');
    expect(gate('exam', s.access())).toBe('open');
    s.opened('exam');
    s.end();
    expect(gate('exam', s.access())).toBe('locked');
  });

  it('테스트 결제는 다른 모드 판의 결과로는 안 없어짐', () => {
    const s = new Shop(() => day1);
    s.grantTest('exam');
    s.opened('free');
    s.end();
    expect(gate('exam', s.access())).toBe('open');
  });

  it('자정을 넘긴 무료 판도 받은 날의 1판으로 셈 [검토 M1]', () => {
    let now = new Date(2026, 11, 4, 23, 59, 50);
    const s = new Shop(() => now);
    s.takeFree();
    s.opened('practice');
    now = new Date(2026, 11, 5, 0, 0, 30);
    expect(s.freeRun).toBe(true);
    s.end();
    expect(passLeft('course', new Date(2026, 11, 4, 23, 59, 59))).toBe(false);
  });
});

describe('결제 우회 막기 [최종 검토 I1·아스트라 3]', () => {
  beforeEach(() => installFakeStorage());
  it('진짜 결제 판(LIVE)에선 grantTest가 아무것도 열지 않음', () => {
    const live = new Shop(() => new Date(2026, 11, 4, 9), true);
    live.grantTest('exam');
    expect(live.access().test).toBe(null);
    expect(canStart('exam', live.access())).toBe(false);
    const mock = new Shop(() => new Date(2026, 11, 4, 9), false);
    mock.grantTest('exam');
    expect(canStart('exam', mock.access())).toBe(true);
  });
  it('검수 손잡이는 ?dev·?debug + (개발 서버 또는 결제 미연결)만', async () => {
    const { hooksOpen } = await import('../src/app/devHooks');
    const q = (s: string) => new URLSearchParams(s);
    expect(hooksOpen(q(''), true, false)).toBe(false);
    expect(hooksOpen(q('?mode=exam'), true, true)).toBe(false);
    expect(hooksOpen(q('?dev'), true, true)).toBe(true);
    expect(hooksOpen(q('?debug'), false, false)).toBe(true);
    expect(hooksOpen(q('?dev'), false, true)).toBe(false);
    expect(hooksOpen(q('?debug&mode=exam'), false, true)).toBe(false);
  });
});
