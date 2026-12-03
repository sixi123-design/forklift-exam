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
import { lessonsDone, markLessonDone } from '../core/practiceLog';
import { makeReport, recordResult } from '../sim/resultReport';
import { FastForward, makeRig } from '../sim/rig';
import { StartCheck, type CheckItem } from '../sim/startCheck';
import { Tutor, type Lesson } from '../sim/tutorial';
import { firstHint } from '../ui/firstHint';
import { leverFlip } from '../ui/prefs';
import { checkHtml, courseGuideHtml, courseStep, lessonPanelHtml, lessonsHtml, prepHtml, sectionsHtml, sheetHtml, STAGE_GUIDE } from '../ui/modeViews';
import { resultHtml } from '../ui/resultView';
import { primeAudio, wantAudio, whistle } from '../ui/signal';
import type { DriveScreen } from './driveScreen';
import { Shop } from './shop';
import { ACTION_LABEL, menu, type Action, type Phase } from './flow';
import { HomeUi } from './homeUi';
import { gate, MODE_SPECS, SECTIONS, type ModeSpec } from './modes';

const $ = (id: string) => document.getElementById(id) as HTMLElement;
/** 레슨 띠 (차례대로) */
const LESSON_IDS: readonly string[] = LESSONS.map((l) => l.id);
/** 빨리 감기 한 프레임 예산 (ms). 준비 중엔 3D를 안 그려서(busy) 프레임 대부분을 빨리 감기에 씀 [가정: 카드가 멈춘 것처럼 보이지 않게] */
const PREP_BUDGET = 40;
/** 실격·끝 뒤 결과까지 (s): 무슨 일이 났는지 화면에서 먼저 보게 [가정] */
const RESULT_DELAY = 1.4;
/** 레슨 실격 뒤 처음으로 돌아가기까지 (s) [가정] */
const LESSON_REWIND = 1.6;

const NO_HINTS: readonly string[] = [];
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
  /** 이용권 상태 (7단계): 문(begin)이 묻는다 */
  readonly shop = new Shop();
  /** 홈·결제 창·설정 */
  readonly home: HomeUi;
  /** 3D를 더 그릴 프레임 수 (홈·목록·결과는 들어올 때만 그림) */
  private drawLeft = 2;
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
  /** '' = 다음 프레임에 레슨 판을 꼭 다시 그림 */
  private panelKey = '';
  private panelLast: { title: string; text: string; note: string | null; demo: boolean; cleared: boolean; slow: boolean; hasNext: boolean } | null = null;
  private hintRef: readonly string[] | null = null;
  private hintKey = '';
  private guideKey = '';
  private guideStep = -2;
  private ctx: LessonCtx;
  /** 이번 판에 실격이 났나 (연습 시험 길잡이: 매 프레임 실격 목록을 거르지 않게) */
  private failedRun = false;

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
    this.home = new HomeUi(this);
    screen.onStep = (ev, dt) => this.onStep(ev, dt);
    screen.rearLook = () => this.mode === 'tutorial' && !!this.tutor?.current?.rearLean && !this.tutor.cleared;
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

  /**
   * 이번 프레임에 3D를 그릴까 (main.ts). 운전·시범·점검은 매 프레임, 준비 중은 안 그림,
   * 홈·레슨 목록·결과는 멈춘 장면이라 들어올 때(와 redraw 뒤) 몇 프레임만 [7차: 홈에서 3D 루프 안 돌림]
   */
  needsDraw(): boolean {
    const p = this.phase;
    if (p === 'prep') return false;
    if (p === 'drive' || p === 'demo' || p === 'check') return true;
    return this.drawLeft-- > 0;
  }
  /** 운전석에 앉아 엔진이 도는 화면: 엔진·유압 소리 (시작 점검은 시동이 걸린 채) */
  get hearsEngine(): boolean {
    return this.phase === 'drive' || this.phase === 'demo' || this.phase === 'check';
  }
  /** 멈춘 화면(홈·레슨 목록·결과): 그리지 않는 프레임엔 운전 화면 갱신도 건너뜀 [검토 M6] */
  get still(): boolean {
    return this.phase === 'pick' || this.phase === 'lessons' || this.phase === 'result';
  }
  /** 화면 크기·화질이 바뀜: 멈춘 장면도 다시 그림 */
  redraw() {
    this.drawLeft = 2;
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
    this.drawLeft = 2;
    document.body.dataset.phase = p;
    this.sheet(null);
    const driving = p === 'drive' || p === 'demo';
    this.screen.paused = !driving;
    this.screen.locked = p === 'demo';
    // 운전석에 들어가면 (누른 순간이면 그 자리에서) 소리 장치를 깨움. 홈·결과에선 안 깨움 [최종 검토 M2]
    wantAudio(this.hearsEngine);
    if (driving) this.overlay(null);
    if (!driving) this.hints(NO_HINTS);
    $('lesson').hidden = !(driving && this.mode === 'tutorial');
    this.guideKey = '';
    this.guideStep = -2;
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
    this.overlay(this.home.html());
  }
  /** 홈 글자만 다시 (이용권·기록이 바뀜) */
  refreshHome() {
    if (this.phase === 'pick') this.overlay(this.home.html());
  }
  showLessons() {
    this.timers = [];
    this.mode = 'tutorial';
    this.screen.setExaminer(false);
    this.setPhase('lessons');
    this.overlay(lessonsHtml(LESSONS, lessonsDone()));
  }
  startMode(mode: ModeKey) {
    this.begin(mode);
  }

  /**
   * 판을 여는 단 한 곳 [최종 검토 I3]: 홈·주소 ?mode=·다시 하기·구간 다시 하기·레슨이 모두 여기로.
   * 이용권 [7차]: gate가 open이 아니면 홈을 깔고 결제 창 (창을 닫아도 홈). 무료 표로 연 판인지 Shop에 적음.
   * from: 그 구간부터 (자동 운전 빨리 감기). lessonId: 배우기의 그 레슨.
   */
  begin(mode: ModeKey, opt: { from?: Mark; skipCheck?: boolean; lessonId?: string; notice?: string | null } = {}): boolean {
    if (gate(mode, this.shop.access()) !== 'open') {
      this.showPick();
      this.home.openPay(mode);
      return false;
    }
    this.shop.opened(mode);
    this.mode = mode;
    if (mode === 'tutorial') {
      if (opt.lessonId) this.openLesson(opt.lessonId, opt.notice ?? null);
      else this.showLessons();
      return true;
    }
    this.newRun(opt.from, !!opt.skipCheck);
    return true;
  }

  /** 새 판 (from이 있으면 그 구간부터: 자동 운전 빨리 감기). begin()으로만 부름 */
  private newRun(from?: Mark, skipCheck = false) {
    const spec = this.spec;
    this.timers = [];
    this.tutor = null;
    this.lesson = null;
    this.reported = false;
    this.failStage = null;
    this.failedRun = false;
    const rig = makeRig(spec.flags);
    rig.judge.startCheck = spec.startLimit;
    this.screen.setRig(rig);
    this.screen.failToasts = true;
    // 자유 연습은 채점하지 않음: 끝에 합격·불합격을 말하지 않음 [최종 검토 I4]
    this.screen.finishToast = spec.graded;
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

  /** 레슨 시작 (notice: 처음부터 다시 하는 이유 한 줄). 문은 begin() 하나 */
  startLesson(id: string, notice: string | null = null) {
    this.begin('tutorial', { lessonId: id, notice });
  }
  private openLesson(id: string, notice: string | null) {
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
      this.ctx.flip = leverFlip();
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

  /** 이번 판 기록 (한 판에 한 번). 실제 시험 실격은 결과를 기다리지 않고 바로 [최종 검토 M5] */
  private record() {
    const rep = makeReport(this.screen.judge.result(), this.spec.graded, this.failStage, this.screen.judge.stage);
    if (!this.reported) {
      this.reported = true;
      recordResult(rep, this.mode);
      // 무료 표로 연 연습 시험: 결과가 나오면 그날 1판 (10초 전이어도) [7차]
      this.shop.end();
    }
    return rep;
  }

  showResult() {
    this.timers = [];
    const rep = this.record();
    this.setPhase('result');
    const btns = menu('result', this.mode)
      .map((a) => `<button class="btn${a === 'retry' ? ' go' : ''}" data-act="${a}">${ACTION_LABEL[a]}</button>`)
      .join('');
    this.overlay(`<div class="card result">${resultHtml(rep, `<div class="actions">${btns}</div>`)}</div>`);
  }

  // ---------- 누름 ----------
  /** 메뉴를 여는 동안 시뮬 멈춤 (실제 시험만 멈추지 않음: 시험장엔 멈춤이 없음) [최종 검토 M2] */
  private openMenu() {
    if (this.phase === 'pick') return;
    this.sheet(sheetHtml(menu(this.phase, this.mode)));
    if (this.mode !== 'exam') this.screen.paused = true;
  }
  private closeSheet() {
    this.sheet(null);
    this.screen.paused = !(this.phase === 'drive' || this.phase === 'demo');
  }
  act(a: string, d: DOMStringMap) {
    switch (a as Action | 'mode' | 'lesson' | 'ready' | 'tick' | 'close' | 'from' | 'next' | 'slow') {
      case 'mode':
        return this.startMode(d.mode as ModeKey);
      case 'lesson':
        return this.startLesson(d.id!);
      case 'tick':
        if (this.check?.tick(d.key as CheckItem)) {
          if (d.key === 'belt') this.screen.sound.click();
          this.overlay(checkHtml(this.check, this.mode));
        }
        return;
      case 'ready':
        if (this.check?.ready()) {
          primeAudio();
          this.overlay(checkHtml(this.check, this.mode));
        }
        return;
      case 'close':
        return this.closeSheet();
      case 'retry':
        if (this.mode === 'tutorial') return this.lesson ? this.startLesson(this.lesson.id) : this.showLessons();
        return void this.begin(this.mode);
      case 'pick':
        return this.showPick();
      case 'lessons':
        return this.showLessons();
      case 'section':
        return this.sheet(sectionsHtml());
      case 'from':
        return void this.begin(this.mode, { from: SECTIONS[Number(d.i)]?.from });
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
        if (this.slow) {
          const h = firstHint('slow');
          if (h) this.screen.toast(h, 2.6);
        }
        return;
      case 'settings':
        // 운전 중 설정 [8차]: 메뉴를 닫고 같은 설정 창. 시뮬은 메뉴를 열 때처럼 멈춘 채 (실제 시험은 안 멈춤)
        this.sheet(null);
        return this.home.openSettings();
      default:
        this.home.act(a, d);
        this.resumeDrive();
    }
  }

  /** 설정·결제 창이 닫힘 (누름이든, 구매 코드 확인이 끝난 뒤든: HomeUi.close) [최종 검토 I2] */
  modalClosed() {
    this.refreshHome();
    this.resumeDrive();
  }
  /** 설정·결제 창을 닫았으면 운전으로 돌아감: 레버 방향을 바꿨으면 레슨 지시 글자도 바로 [8차] */
  private resumeDrive() {
    if (this.home.open || !$('sheet').hidden) return;
    if (this.phase !== 'drive' && this.phase !== 'demo' && this.phase !== 'check') return;
    this.ctx.flip = leverFlip();
    this.panelKey = '';
    this.screen.paused = !(this.phase === 'drive' || this.phase === 'demo');
  }

  // ---------- 매 스텝 (고정 60Hz) ----------
  private onStep(ev: JudgeEvent[], dt: number) {
    // 무료 표로 연 연습 시험: 신호 뒤 운전 시간 (10초 넘으면 그날 1판) [7차]
    if (this.mode === 'practice' && this.phase === 'drive') this.shop.tick(dt);
    const tu = this.tutor;
    if (tu && this.mode === 'tutorial') {
      if (tu.update(dt) && tu.cleared && this.phase === 'drive' && this.lesson) markLessonDone(this.lesson.id);
      if (this.phase === 'demo' && tu.cleared && !this.timers.length) {
        this.later(1.2, () => this.lesson && this.startLesson(this.lesson.id, '이제 직접 해 봐요'));
      }
    }
    for (const e of ev) {
      if (e.t === 'fail') {
        this.failStage ??= this.screen.judge.stage;
        this.failedRun = true;
        // 끝낸 레슨은 그 뒤에 몰다 실격이 나도 처음으로 돌리지 않음 [최종 검토 M3]
        if (this.mode === 'tutorial' && this.phase === 'drive' && this.lesson && !tu?.cleared && !this.timers.length) {
          const id = this.lesson.id;
          tu && (tu.notice = `${e.v.title} · 실격`);
          this.panelKey = '';
          this.later(LESSON_REWIND, () => this.startLesson(id, `${e.v.title} · 실격이라 처음부터`));
        } else if (this.mode === 'exam' && this.screen.judge.ended) {
          const ex = this.screen.examiner;
          if (ex) ex.signal(ex.nearest(this.screen.v.frontAxle));
          this.record();
          this.later(RESULT_DELAY, () => this.showResult());
        }
      } else if (e.t === 'finish' && this.mode !== 'tutorial') this.later(RESULT_DELAY, () => this.showResult());
    }
  }

  // ---------- 매 프레임 ----------
  frame(dt: number) {
    if (this.timers.length) {
      // 먼저 다 된 것을 고르고, 부르기 직전에 아직 남아 있는지 봄: 앞 콜백이 timers를 비웠으면 안 부름 [최종 검토 M1]
      const due: { t: number; f: () => void }[] = [];
      for (const t of this.timers) if ((t.t -= dt) <= 0) due.push(t);
      for (const t of due) {
        const i = this.timers.indexOf(t);
        if (i < 0) continue;
        this.timers.splice(i, 1);
        t.f();
      }
    }
    if (this.phase === 'prep' && this.ff && this.ff.run(PREP_BUDGET)) {
      const f = this.afterPrep;
      const ok = this.ff.ok;
      this.ff = null;
      this.afterPrep = null;
      this.screen.setRig(this.screen.rig);
      // 자동 운전이 그 자리에 못 감 (코스·계획이 바뀐 경우): 엉뚱한 자리에서 시작하지 않고 목록으로 [최종 검토 M7]
      if (!ok) return this.mode === 'tutorial' ? this.showLessons() : this.showPick();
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
      }
    } else if (this.phase === 'drive' || this.phase === 'demo') this.panel();
  }

  /** 레슨 판·길잡이: 글자가 바뀔 때만 다시 그림 */
  private panel() {
    const tu = this.tutor;
    if (this.mode === 'tutorial' && tu && this.lesson) {
      const i = LESSONS.indexOf(this.lesson);
      const p = {
        ids: LESSON_IDS,
        at: i,
        title: this.lesson.title,
        text: tu.text(),
        note: tu.coach ?? tu.notice,
        demo: tu.demo,
        cleared: tu.cleared,
        slow: this.slow,
        canDemo: true,
        hasNext: i >= 0 && i < LESSONS.length - 1,
      };
      // 글자가 바뀔 때만 다시 그림. 매 프레임 문자열로 만들지 않고 칸마다 비교 [8단계 성능]
      const last = this.panelLast;
      if (!this.panelKey || !last || last.title !== p.title || last.text !== p.text || last.note !== p.note || last.demo !== p.demo || last.cleared !== p.cleared || last.slow !== p.slow || last.hasNext !== p.hasNext) {
        this.panelKey = 'drawn';
        this.panelLast = p;
        $('lesson').innerHTML = lessonPanelHtml(p);
      }
      this.hints(tu.cleared ? NO_HINTS : (tu.current?.labels ?? NO_HINTS));
      return;
    }
    // 길잡이 한 줄: 연습 시험은 단계마다, 자유 연습은 출발 전 첫 행동만 [초심자 검수 7차].
    // 알림(출발 신호·실격)이 떠 있는 동안은 숨겨 한 번에 한 줄만 [초심자 검수 7차]
    // 시험 모드(연습·실제)는 코스 진행 말 띠를 늘 (실제 시험은 띠만, 할 일 줄 없음) [초심자 최종 2026-12-04]
    const exam = this.mode === 'practice' || this.mode === 'exam';
    if (exam || this.mode === 'free') {
      const failed = this.mode === 'practice' && this.failedRun;
      const stage = this.screen.judge.stage;
      const g = failed ? '실격이 났어요. 계속 가거나 메뉴에서 다시 하기' : this.mode === 'free' ? (stage === 'toStart' ? (STAGE_GUIDE.toStart ?? '') : '') : this.mode === 'practice' ? (STAGE_GUIDE[stage] ?? '') : '';
      const quiet = !$('toast').hidden;
      const line = g && !quiet ? g : '';
      // 알림이 떠 있으면 띠도 숨김 (한 번에 한 줄) · 띠 칸 번호에 숨김을 접어 넣어 비교 하나로
      const step = exam ? (quiet ? -1 : courseStep(stage)) : -1;
      // 칸 비교만 (매 프레임 문자열 안 만듦)
      if (line !== this.guideKey || step !== this.guideStep) {
        this.guideKey = line;
        this.guideStep = step;
        const el = $('guide');
        if (exam && step >= 0) el.innerHTML = courseGuideHtml(step, line);
        else if (line) el.textContent = line;
        el.hidden = exam ? step < 0 : !line;
        el.classList.toggle('bad', failed);
        el.classList.toggle('has-strip', exam);
      }
    }
  }

  private hints(labels: readonly string[]) {
    // 같은 배열(같은 단계)이면 바로 끝 (매 프레임 join 안 함)
    if (labels === this.hintRef) return;
    this.hintRef = labels;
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
