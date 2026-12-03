/**
 * 판을 여는 문 하나 (ModeApp.begin) [6차 재검토 빈 곳]: 이용권이 없으면 판이 열리지 않고 홈 + 결제 창.
 * 노드 환경이라 화면 요소는 아주 얇게 흉내 내고, 운전 화면(DriveScreen)은 부른 것만 적는 가짜를 씀.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeStorage } from './fakeStorage';

class El {
  hidden = false;
  innerHTML = '';
  textContent = '';
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  onclick: unknown = null;
  classList = { toggle() {}, add() {}, remove() {}, contains: () => false };
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
  focus() {}
}
let els: Map<string, El>;
function fakeDom() {
  els = new Map();
  const doc = {
    hidden: false,
    body: new El(),
    getElementById: (id: string) => {
      if (!els.has(id)) els.set(id, new El());
      return els.get(id);
    },
    addEventListener() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => new El(),
  };
  (globalThis as unknown as { document: unknown }).document = doc;
}

function fakeScreen() {
  const calls: string[] = [];
  const judge = { signal: () => calls.push('signal'), startCheck: true, stage: 'ready' };
  const rig = { judge, v: {}, mast: {}, load: { events: [] }, c: {} };
  return {
    calls,
    screen: {
      rig,
      judge,
      onStep: null,
      paused: true,
      locked: false,
      timeScale: 1,
      failToasts: true,
      finishToast: true,
      examiner: null,
      lean: false,
      sound: { click() {} },
      setRig: () => calls.push('setRig'),
      setExaminer: (on: boolean) => calls.push(`examiner:${on}`),
      toast() {},
    },
  };
}

async function boot(pro: boolean) {
  vi.resetModules();
  installFakeStorage();
  if (pro) localStorage.setItem('fk-license', JSON.stringify({ key: 'TEST-KEY', at: 1 }));
  fakeDom();
  const { ModeApp } = await import('../src/app/modeApp');
  const f = fakeScreen();
  const app = new ModeApp(f.screen as never);
  return { app, calls: f.calls, modal: () => els.get('modal') ?? new El() };
}

describe('문 하나 (ModeApp.begin)', () => {
  beforeEach(() => vi.resetModules());

  it('이용권 없이 실제 시험: 판이 안 열리고 홈 + 결제 창 (판 리그를 안 만듦)', async () => {
    const { app, calls, modal } = await boot(false);
    expect(app.begin('exam')).toBe(false);
    expect(app.phase).toBe('pick');
    expect(calls).not.toContain('setRig');
    expect(modal().hidden).toBe(false);
    expect(modal().innerHTML).toContain('payBuy');
    expect(modal().innerHTML).not.toContain('payFree');
  });

  it('이용권 없이 연습 시험: 판이 안 열리고 결제 창에 오늘 무료 1판', async () => {
    const { app, calls, modal } = await boot(false);
    expect(app.begin('practice')).toBe(false);
    expect(calls).not.toContain('setRig');
    expect(modal().innerHTML).toContain('payFree');
  });

  it('무료 모드(자유 연습·배우기)는 이용권 없이 열림', async () => {
    const { app, calls } = await boot(false);
    expect(app.begin('free')).toBe(true);
    expect(app.phase).toBe('drive');
    expect(calls).toContain('setRig');
    expect(app.begin('tutorial')).toBe(true);
    expect(app.phase).toBe('lessons');
  });

  it('다시 하기·구간 다시 하기도 같은 문을 지남 (이용권 없이 실제 시험으로 못 감)', async () => {
    const { app, calls } = await boot(false);
    app.begin('free');
    app.mode = 'exam';
    calls.length = 0;
    app.act('retry', {});
    expect(app.phase).toBe('pick');
    expect(calls).not.toContain('setRig');
  });

  it('이용권이 있으면 실제 시험은 시작 점검부터, 감독관을 세움', async () => {
    const { app, calls, modal } = await boot(true);
    expect(app.begin('exam')).toBe(true);
    expect(app.phase).toBe('check');
    expect(calls).toContain('setRig');
    expect(calls).toContain('examiner:true');
    expect(modal().innerHTML).not.toContain('payBuy');
  });
});

describe('운전 중 설정 [8차, 최종 검토 I2·M4]', () => {
  beforeEach(() => vi.resetModules());

  it('메뉴 → 설정은 멈춘 채, 닫으면 다시 감, 레버 방향을 따라감', async () => {
    const { app } = await boot(false);
    app.begin('free');
    const scr = app.screen as unknown as { paused: boolean };
    scr.paused = false;
    (app as unknown as { openMenu(): void }).openMenu();
    expect(scr.paused).toBe(true);
    app.act('settings', {});
    expect(app.home.open).toBe(true);
    expect(scr.paused).toBe(true);
    app.act('setFlip', { v: '1' });
    app.act('setClose', {});
    expect(app.home.open).toBe(false);
    expect(scr.paused).toBe(false);
    expect((app as unknown as { ctx: { flip: boolean } }).ctx.flip).toBe(true);
  });

  it('설정에서 구매 코드를 넣어 열리면 (비동기 확인 뒤) 운전이 다시 감', async () => {
    const { app } = await boot(false);
    const { mockKey } = await import('../src/core/entitlement');
    app.begin('free');
    const scr = app.screen as unknown as { paused: boolean };
    scr.paused = false;
    (app as unknown as { openMenu(): void }).openMenu();
    app.act('settings', {});
    app.act('payCode', {});
    expect(app.home.open).toBe(true);
    await (app.home as unknown as { activate(k: string): Promise<void> }).activate(mockKey());
    expect(app.home.open).toBe(false);
    expect(scr.paused).toBe(false);
    expect(app.phase).toBe('drive');
  });

  it('실제 시험은 메뉴·설정에서도 안 멈춤 (시계가 감)', async () => {
    const { app } = await boot(true);
    app.begin('exam', { skipCheck: true });
    const scr = app.screen as unknown as { paused: boolean };
    scr.paused = false;
    (app as unknown as { openMenu(): void }).openMenu();
    expect(scr.paused).toBe(false);
  });
});

describe('코스 진행 띠 [코디네이터 판정 2026-12-04]', () => {
  beforeEach(() => vi.resetModules());
  const guideAfter = async (mode: 'exam' | 'practice') => {
    const { app } = await boot(true);
    app.begin(mode, { skipCheck: true });
    (document.getElementById('toast') as unknown as { hidden: boolean }).hidden = true;
    (app as unknown as { panel(): void }).panel();
    return document.getElementById('guide') as unknown as { hidden: boolean; innerHTML: string };
  };
  it('실제 시험에는 띠가 없음 (힌트 없음)', async () => {
    const g = await guideAfter('exam');
    expect(g.hidden).toBe(true);
    expect(g.innerHTML).not.toContain('strip');
  });
  it('연습 시험에는 띠가 있음', async () => {
    const g = await guideAfter('practice');
    expect(g.hidden).toBe(false);
    expect(g.innerHTML).toContain('class="strip"');
  });
});
