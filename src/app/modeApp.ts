/**
 * 모드 흐름 (6단계): 모드 고르기 → (배우기: 레슨 목록) → 준비 중(빨리 감기) → 시작 점검 → 운전/시범 → 결과 → 다시 하기.
 * 어느 상태에서든 메뉴(flow.ts의 menu)로 다시 하기·모드 고르기 (설계 §10 막다른 길 없음).
 * 화면은 DriveScreen, 판정·레슨·결과는 순수 코드(sim/*)를 부른다. 매 프레임 하는 일은 상태 몇 개 비교뿐.
 */
import { Autopilot } from '../dev/autopilot';
import type { Mark } from '../dev/autopilot';
import { TUTORIAL, type ModeKey } from '../core/ruleEngine';
import { LESSONS, lessonById, type LessonCtx } from '../sim/lessons';
import type { JudgeEvent, Stage } from '../sim/judge/judge';
import { makeReport, recordResult } from '../sim/resultReport';
import { FastForward, makeRig } from '../sim/rig';
import { StartCheck } from '../sim/startCheck';
import { Tutor, type Lesson } from '../sim/tutorial';
import { LEVER_FLIP_KEY, loadFlag } from '../ui/prefs';
import { checkHtml, lessonPanelHtml, lessonsHtml, pickHtml, prepHtml, sectionsHtml, sheetHtml, STAGE_GUIDE } from '../ui/modeViews';
import { resultHtml } from '../ui/resultView';
import { primeAudio, whistle } from '../ui/signal';
import type { DriveScreen } from './driveScreen';
import { menu, type Action, type Phase } from './flow';
import { canStart, MODE_SPECS, SECTIONS, type ModeSpec } from './modes';

const $ = (id: string) => document.getElementById(id) as HTMLElement;
/** 빨리 감기 한 프레임 예산 (ms). 준비 중엔 3D를 안 그려서(busy) 프레임 대부분을 빨리 감기에 씀 [가정: 카드가 멈춘 것처럼 보이지 않게] */
const PREP_BUDGET = 40;
/** 실격·끝 뒤 결과까지 (s): 무슨 일이 났는지 화면에서 먼저 보게 [가정] */
const RESULT_DELAY = 1.4;
/** 레슨 실격 뒤 처음으로 돌아가기까지 (s) [가정] */
const LESSON_REWIND = 1.6;

/** 레슨 지시의 조작부 이름 → 화면 요소 (그 요소에 테두리) */
const HINT: Record<string, string> = {
  리프트: '#lever-lift',
  틸트: '#lever-tilt',
  브레이크: '#pedal-brake',
  가속: '#pedal-accel',
  주차: '#btn-park',
  '몸 내밀기': '#btn-lean',
  F: '#gear-box [data-gear="F"]',
  N: '#gear-box [data-gear="N"]',
  R: '#gear-box [data-gear="R"]',
  핸들: '#wheel-ctl',
};

export class ModeApp {
  phase: Phase = 'pick';
  mode: ModeKey = 'free';
  lesson: Lesson<LessonCtx> | null = null;
  tutor: Tutor<LessonCtx> | null = null;
  /** 지금 판의 결과를 기록했나 (한 판에 한 번) */
  private reported = false;
  private ff: FastForward | null = null;
  private afterPrep: (() => void) | null = null;
  private check: StartCheck | null = null;
  private failStage: Stage | null = null;
  private timers: { t: number; f: () => void }[] = [];
  private demoPilot: Autopilot | null = null;
  private slow = false;
  private panelKey = '';
  private hintKey = '';
  private guideKey = '';
  private ctx: LessonCtx;

  constructor(readonly screen: DriveScreen) {
    const scr = screen;
    // 레슨이 보는 것: 지금 리그 + 화면의 몸 내밀기 (시범이 켜면 화면도 켜짐)
    this.ctx = {
      get c() {
        return scr.c;
      },
      get v() {
        return scr.v;
      },
      get mast() {
        return scr.mast;
      },
      get load() {
        return scr.load;
      },
      get judge() {
        return scr.judge;
      },
      get lean() {
        return scr.lean;
      },
      set lean(b: boolean) {
        scr.lean = b;
      },
      flip: false,
    };
    screen.onStep = (ev, dt) => this.onStep(ev, dt);
    document.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (b && !(b as HTMLButtonElement).disabled) this.act(b.dataset.act!, b.dataset);
    });
    $('btn-menu').onclick = () => this.openMenu();
  }

  /** 준비 중(빨리 감기): 3D를 그리지 않음 (main.ts). 캔버스는 마지막 그림을 그대로 보여 줌 */
  get busy(): boolean {
    return this.phase === 'prep';
  }

  get spec(): ModeSpec {
    return MODE_SPECS[this.mode];
  }

  // ---------- 화면 조각 ----------
  private overlay(html: string | null) {
    const o = $('ov');
    o.hidden = html === null;
    o.innerHTML = html ?? '';
    document.body.classList.toggle('has-ov', html !== null);
  }
  private sheet(html: string | null) {
    const s = $('sheet');
    s.hidden = html === null;
    s.innerHTML = html ?? '';
  }
  private setPhase(p: Phase) {
    this.phase = p;
    document.body.dataset.phase = p;
    this.sheet(null);
    const driving = p === 'drive' || p === 'demo';
    this.screen.paused = !driving;
    this.screen.locked = p === 'demo';
    if (driving) this.overlay(null);
    if (!driving) this.hints([]);
    $('lesson').hidden = !(driving && this.mode === 'tutorial');
    this.guideKey = '';
    $('guide').hidden = true;
    this.panelKey = '';
  }
  private later(sec: number, f: () => void) {
    this.timers.push({ t: sec, f });
  }

  // ---------- 들어가기 ----------
  showPick() {
    this.timers = [];
    this.screen.setExaminer(false);
    this.setPhase('pick');
    this.overlay(pickHtml());
  }
  showLessons() {
    this.timers = [];
    this.mode = 'tutorial';
    this.screen.setExaminer(false);
    this.setPhase('lessons');
    this.overlay(lessonsHtml(LESSONS));
  }
  startMode(mode: ModeKey) {
    // 7단계: 잠긴 모드면 여기서 결제 안내로 (canStart 하나만 바꾸면 됨)
    if (!canStart(mode)) return;
    this.mode = mode;
    if (mode === 'tutorial') return this.showLessons();
    this.newRun();
  }

  /** 새 판 (from이 있으면 그 구간부터: 자동 운전 빨리 감기) */
  newRun(from?: Mark, skipCheck = false) {
    const spec = this.spec;
    this.timers = [];
    this.tutor = null;
    this.lesson = null;
    this.reported = false;
    this.failStage = null;
    const rig = makeRig(spec.flags);
    rig.judge.startCheck = spec.startLimit;
    this.screen.setRig(rig);
    this.screen.failToasts = true;
    this.screen.timeScale = 1;
    this.screen.setExaminer(spec.examiner);
    if (from) return this.prep(from, '구간 준비 중', () => this.drive());
    if (spec.check && !skipCheck) return this.startCheck();
    rig.judge.signal();
    this.drive();
  }

  private prep(mark: Mark, title: string, then: () => void) {
    this.setPhase('prep');
    this.overlay(prepHtml(title));
    this.ff = new FastForward(this.screen.rig, mark);
    this.afterPrep = then;
  }

  private startCheck() {
    this.check = new StartCheck();
    this.setPhase('check');
    this.overlay(checkHtml(this.check, this.mode));
    const ex = this.screen.examiner;
    if (ex) ex.ready(ex.timer, true);
  }

  private drive() {
    this.setPhase('drive');
  }

  /** 레슨 시작 (notice: 처음부터 다시 하는 이유 한 줄) */
  startLesson(id: string, notice: string | null = null) {
    const l = lessonById(id);
    if (!l) return this.showLessons();
    this.mode = 'tutorial';
    this.timers = [];
    this.lesson = l;
    this.tutor = null;
    this.demoPilot = null;
    this.reported = true; // 레슨은 판 기록 안 함
    this.screen.setExaminer(false);
    this.screen.setRig(makeRig(TUTORIAL));
    this.screen.failToasts = false;
    this.screen.timeScale = this.slow ? 0.5 : 1;
    const begin = () => {
      if (!l.noJudge && !l.from) this.screen.judge.signal();
      this.ctx.flip = loadFlag(LEVER_FLIP_KEY, false);
      this.tutor = new Tutor(l, this.ctx);
      this.tutor.notice = notice;
      this.drive();
    };
    if (l.from) this.prep(l.from, `${l.title} 준비 중`, begin);
    else begin();
  }

  /** 시범: 레슨 시작 자리에서 자동 운전이 그 구간을 몬다. 끝나면 같은 자리에서 직접 */
  private startDemo() {
    const l = this.lesson;
    if (!l) return;
    this.timers = [];
    this.screen.setRig(makeRig(TUTORIAL));
    const begin = () => {
      if (!l.noJudge && !l.from) this.screen.judge.signal();
      this.tutor = new Tutor(l, this.ctx);
      this.tutor.demo = true;
      this.demoPilot = l.demoUntil ? new Autopilot(this.screen.rig, l.demoPlan, { from: l.from, until: l.demoUntil }) : null;
      this.screen.auto = this.demoPilot;
      this.setPhase('demo');
    };
    if (l.from) this.prep(l.from, '시범 준비 중', begin);
    else begin();
  }

  showResult() {
    this.timers = [];
    const rep = makeReport(this.screen.judge.result(), this.spec.graded, this.failStage);
    if (!this.reported) {
      this.reported = true;
      recordResult(rep, this.mode);
    }
    this.setPhase('result');
    const btns = menu('result', this.mode)
      .map((a) => `<button class="btn${a === 'retry' ? ' go' : ''}" data-act="${a}">${a === 'retry' ? '다시 하기' : a === 'pick' ? '모드 고르기' : '레슨 목록'}</button>`)
      .join('');
    this.overlay(`<div class="card result">${resultHtml(rep, `<div class="actions">${btns}</div>`)}</div>`);
  }

  // ---------- 누름 ----------
  private openMenu() {
    if (this.phase === 'pick') return;
    this.sheet(sheetHtml(menu(this.phase, this.mode)));
  }
  act(a: string, d: DOMStringMap) {
    switch (a as Action | 'mode' | 'lesson' | 'ready' | 'close' | 'from' | 'next' | 'slow') {
      case 'mode':
        return this.startMode(d.mode as ModeKey);
      case 'lesson':
        return this.startLesson(d.id!);
      case 'ready':
        if (this.check?.ready()) {
          primeAudio();
          this.overlay(checkHtml(this.check, this.mode));
        }
        return;
      case 'close':
        return this.sheet(null);
      case 'retry':
        if (this.mode === 'tutorial') return this.lesson ? this.startLesson(this.lesson.id) : this.showLessons();
        return this.newRun();
      case 'pick':
        return this.showPick();
      case 'lessons':
        return this.showLessons();
      case 'section':
        return this.sheet(sectionsHtml());
      case 'from':
        return this.newRun(SECTIONS[Number(d.i)]?.from);
      case 'finish':
        return this.showResult();
      case 'demo':
        return this.startDemo();
      case 'stopDemo':
        return this.lesson ? this.startLesson(this.lesson.id) : this.showLessons();
      case 'next': {
        const i = LESSONS.findIndex((l) => l.id === this.lesson?.id);
        return LESSONS[i + 1] ? this.startLesson(LESSONS[i + 1].id) : this.showLessons();
      }
      case 'slow':
        this.slow = !this.slow;
        this.screen.timeScale = this.slow ? 0.5 : 1;
        this.panelKey = '';
        return;
    }
  }

  // ---------- 매 스텝 (고정 60Hz) ----------
  private onStep(ev: JudgeEvent[], dt: number) {
    const tu = this.tutor;
    if (tu && this.mode === 'tutorial') {
      tu.update(dt);
      if (this.phase === 'demo' && tu.cleared && !this.timers.length) {
        this.later(1.2, () => this.lesson && this.startLesson(this.lesson.id, '이제 직접 해 봐요'));
      }
    }
    for (const e of ev) {
      if (e.t === 'fail') {
        this.failStage ??= this.screen.judge.stage;
        if (this.mode === 'tutorial' && this.phase === 'drive' && this.lesson && !this.timers.length) {
          const id = this.lesson.id;
          tu && (tu.notice = `${e.v.title} · 실격`);
          this.panelKey = '';
          this.later(LESSON_REWIND, () => this.startLesson(id, `${e.v.title} · 실격이라 처음부터`));
        } else if (this.mode === 'exam' && this.screen.judge.ended) {
          const ex = this.screen.examiner;
          if (ex) ex.signal(ex.nearest(this.screen.v.frontAxle));
          this.later(RESULT_DELAY, () => this.showResult());
        }
      } else if (e.t === 'finish' && this.mode !== 'tutorial') this.later(RESULT_DELAY, () => this.showResult());
    }
  }

  // ---------- 매 프레임 ----------
  frame(dt: number) {
    for (const t of this.timers.slice()) {
      t.t -= dt;
      if (t.t <= 0) {
        this.timers.splice(this.timers.indexOf(t), 1);
        t.f();
      }
    }
    if (this.phase === 'prep' && this.ff && this.ff.run(PREP_BUDGET)) {
      const f = this.afterPrep;
      this.ff = null;
      this.afterPrep = null;
      this.screen.setRig(this.screen.rig);
      f?.();
    } else if (this.phase === 'check' && this.check) {
      for (const e of this.check.step(dt)) {
        if (e.t === 'signal') {
          this.screen.judge.signal();
          whistle();
          const ex = this.screen.examiner;
          if (ex) ex.ready(ex.timer, false);
          this.drive();
          this.screen.toast('출발 신호');
          return;
        }
        this.overlay(checkHtml(this.check, this.mode));
      }
    } else if (this.phase === 'drive' || this.phase === 'demo') this.panel();
  }

  /** 레슨 판·길잡이: 글자가 바뀔 때만 다시 그림 */
  private panel() {
    const tu = this.tutor;
    if (this.mode === 'tutorial' && tu && this.lesson) {
      const i = LESSONS.indexOf(this.lesson);
      const p = {
        title: this.lesson.title,
        text: tu.text(),
        note: tu.coach ?? tu.notice,
        demo: tu.demo,
        cleared: tu.cleared,
        slow: this.slow,
        canDemo: true,
        hasNext: i >= 0 && i < LESSONS.length - 1,
      };
      const key = JSON.stringify(p);
      if (key !== this.panelKey) {
        this.panelKey = key;
        $('lesson').innerHTML = lessonPanelHtml(p);
      }
      this.hints(tu.cleared ? [] : (tu.current?.labels ?? []));
      return;
    }
    if (this.mode === 'practice') {
      const failed = this.screen.judge.engine.disqualifications().length > 0;
      const g = failed ? '실격이 났어요. 계속 가거나 메뉴에서 다시 하기' : (STAGE_GUIDE[this.screen.judge.stage] ?? '');
      if (g !== this.guideKey) {
        this.guideKey = g;
        const el = $('guide');
        el.textContent = g;
        el.hidden = !g;
        el.classList.toggle('bad', failed);
      }
    }
  }

  private hints(labels: string[]) {
    const key = labels.join('|');
    if (key === this.hintKey) return;
    this.hintKey = key;
    for (const e of document.querySelectorAll('.hint')) e.classList.remove('hint');
    for (const l of labels) {
      const sel = HINT[l];
      if (sel) document.querySelector(sel)?.classList.add('hint');
    }
  }
}
