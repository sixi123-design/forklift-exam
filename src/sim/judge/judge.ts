/**
 * 시험 한 판 판정 (docs/판정명세_지게차.md). 순수 코드, 고정 60Hz 스텝, 렌더와 분리.
 *
 * 매 sim 스텝 v.step → mast.step → load.step 다음에 한 번 부른다. 가볍게: 매 스텝 고정 개수 비교 +
 * 기존 sweptTouch(바퀴 4개) + 이번 스텝에 새로 생긴 LoadEvent만 읽음. 3D 상자 겹침은 재지 않는다.
 *
 * 단계(stage) 하나가 과제 순서를 따라가고, 단계마다 허용하는 것만 다르다.
 * 실격과 끝이 동시에 합격으로 뜨지 않는다: 실격이 하나라도 있으면 끝나도 불합격, failEnds면 실격 순간 판정을 멈춘다.
 */
import type { ForkliftSpec } from '../../config/forklift';
import { EXAM, RuleEngine, type ModeFlags, type Violation } from '../../core/ruleEngine';
import { COURSE_D, LINE_W, type Course, type LineId, type P } from '../course/courseGeo';
import { sweptTouch } from '../course/lineTouch';
import type { LoadEvent } from '../load/pallet';
import type { LoadSim } from '../load/loadSim';
import { DRUM_H, DRUM_R, PALLET_DIM, PALLET_H } from '../load/props';
import type { Mast } from '../mast';
import type { Vehicle } from '../vehicle';
import { cellOf, FWD_ROUTE, inDriveSection, REV_ROUTE, Route, touchesZone, type Cell } from './area';
import { JUDGE, JUDGE_RULES } from './rules';
import { makeResult, type JudgeResult } from './score';

export type Stage = 'ready' | 'toStart' | 'load1' | 'courseFwd' | 'unload' | 'backLine' | 'reload' | 'courseRev' | 'place' | 'home' | 'park' | 'done';
export type JudgeEvent = { t: 'fail'; v: Violation } | { t: 'fix'; v: Violation } | { t: 'stage'; stage: Stage } | { t: 'finish'; result: JudgeResult };

/** 과제 시계가 도는 단계 (출발선 통과 ~ 도착선 통과) */
const CLOCK: ReadonlySet<Stage> = new Set<Stage>(['load1', 'courseFwd', 'unload', 'backLine', 'reload', 'courseRev', 'place', 'home']);
/** 후진선 터치 전후: 앞차축이 있어도 되는 칸 (스텁·12시 교차·세로 통로 북쪽) */
const WORK2_CELLS: ReadonlySet<Cell> = new Set<Cell>(['stub', 'j12', 'laneN', 'off']);
const HW = LINE_W / 2;
const H = PALLET_DIM.size / 2;

type Box = { x0: number; z0: number; x1: number; z1: number };
const bandCache = new WeakMap<Course, Map<LineId, Box>>();
/** 칠한 라인 조각들의 바운딩 박스 (후진선·주차보조선은 곧은 띠 하나) — 화면에 그린 조각 그대로 */
function bandOf(c: Course, id: LineId): Box {
  let m = bandCache.get(c);
  if (!m) bandCache.set(c, (m = new Map()));
  let b = m.get(id);
  if (!b) {
    b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
    for (const l of c.lines)
      if (l.id === id)
        for (const p of l.quad) {
          b.x0 = Math.min(b.x0, p.x);
          b.z0 = Math.min(b.z0, p.z);
          b.x1 = Math.max(b.x1, p.x);
          b.z1 = Math.max(b.z1, p.z);
        }
    m.set(id, b);
  }
  return b;
}

/** 선분이 축 정렬 사각형과 겹치나 (Liang–Barsky) */
function segHitsBox(a: P, b: P, r: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const clip = (p: number, q: number) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };
  return clip(-dx, a.x - r.x0) && clip(dx, r.x1 - a.x) && clip(-dz, a.z - r.z0) && clip(dz, r.z1 - a.z) && t0 <= t1;
}

const LINE_NAME: Record<LineId, string> = {
  ring: '링 바깥 선',
  island: '안쪽 모서리 선', // [초심자 검수 2026-12-04] '섬'은 학원 말이라 화면엔 풀어 씀
  stub: '하차 통로 선',
  unload: '화물하차선',
  box: '출발 구역 선',
  start: '출발선',
  parkAux: '주차보조선',
  park: '주차선',
  load: '화물적재선',
  backLine: '후진선',
};

export class Judge {
  readonly engine: RuleEngine;
  stage: Stage = 'ready';
  /** 출발 신호 뒤 시간 (s) */
  t = 0;
  /** 과제 시간: 앞바퀴(앞차축 가운데)가 출발선을 지난 뒤 ~ 도착선을 지날 때까지 */
  taskT = 0;
  /** 이번 스텝에 실격으로 센 라인 (화면 깜빡임용) */
  readonly lineHits = new Set<LineId>();
  /** 실격 순간 판정을 멈췄음 (failEnds) */
  ended = false;
  route: Route | null = null;
  /** 후진선 터치 인정 */
  backTouched = false;
  private started = false;
  private evSeen = 0;
  private prevRects: P[][] | null = null;
  private prevAxle: P | null = null;
  /** 직전 스텝 포크 끝 (끌림은 앞차축이 아니라 포크 끝 이동으로 잼: 제자리 조향도 끝은 옆으로 끌림) [아스트라 2026-12-04] */
  private prevTip: P | null = null;
  private prevCell: Cell = 'box';
  private touching = new Set<LineId>();
  private prevLow = false;
  private groundOnLine = false;
  private drag = 0;
  private stdPush = 0;
  private mvPush = 0;
  private wrongDir = 0;
  private prevMv: { state: string; support: string | null } = { state: 'rest', support: 'drum' };
  private shortDone = false;
  private redoBase: number | null = null;
  private drumTilt0: number | null = null;
  private hiT = 0;
  private tiltT = 0;
  private still = 0;
  private edges = new Map<string, boolean>();
  private finishedResult: JudgeResult | null = null;
  private out: JudgeEvent[] = [];

  constructor(
    readonly c: Course,
    readonly m: ForkliftSpec,
    flags: ModeFlags = EXAM,
  ) {
    this.engine = new RuleEngine(JUDGE_RULES, flags, 1.5);
  }

  /** 신호 뒤 1분 출발 실격(실격 4)을 볼지. 진짜 출발 신호(준비 버튼·시작 점검)가 생기는 6단계 전까지 연습 화면은 끔 [강사 검토 2026-12-04] */
  startCheck = true;

  /** 감독위원 출발 신호: 여기서부터 판정·1분 시계 */
  signal(): void {
    if (this.stage !== 'ready') return;
    this.setStage('toStart');
  }

  step(dt: number, v: Vehicle, mast: Mast, load: LoadSim): JudgeEvent[] {
    this.lineHits.clear();
    if (this.stage === 'ready' || this.stage === 'done' || this.ended) {
      // 신호 전·끝난 뒤 사건은 판정에 안 셈
      this.evSeen = load.events.length;
      this.prevRects = null;
      this.prevAxle = null;
      this.prevTip = null;
      return [];
    }
    this.out = [];
    const c = this.c;
    const mv = load.moving;
    const g = mast.geom;
    const axle = v.frontAxle;
    const fwd = v.fwd;
    const rects = v.wheelRects();
    const front = [rects[0], rects[1]];
    const cell = cellOf(c, axle);
    const prevAxle = this.prevAxle ?? axle;
    const ds = (axle.x - prevAxle.x) * fwd.x + (axle.z - prevAxle.z) * fwd.z;
    const tip = { x: axle.x + fwd.x * g.tipX, z: axle.z + fwd.z * g.tipX };
    const prevTip = this.prevTip ?? tip;
    const tipMoved = Math.hypot(tip.x - prevTip.x, tip.z - prevTip.z);
    const flags = this.engine.flags;
    this.t += dt;
    /** 이번 스텝을 시작할 때 단계 (같은 스텝에 단계가 바뀌어도 땅 닿음은 포크가 있던 단계로 봄) */
    const stage0 = this.stage;
    if (CLOCK.has(this.stage)) this.taskT += dt;
    const xs = COURSE_D.X_START * c.D;

    // 1. 시간
    if (flags.timeLimit) {
      if (this.edge('start', this.startCheck && this.stage === 'toStart' && this.t > JUDGE.startLimit)) this.fail('D-START', '신호 뒤 1분');
      if (this.edge('time', CLOCK.has(this.stage) && this.taskT > JUDGE.timeLimit)) this.fail('D-TIME', '4분');
    }

    // 2. 출발선·도착선 (앞차축 가운데가 출발선 가운데를 지남)
    if (this.stage === 'toStart') {
      // 실격 6: 포크가 땅에 닿은 채 포크 끝이 출발선에 닿음
      const tipX = axle.x + fwd.x * g.tipX;
      if (this.edge('drag', load.forkOnGround && tipX >= xs - HW)) this.fail('D-FORKDRAG', '포크 끝이 출발선에 닿음');
      // 출발 구역 안에서 지날 때만 (선분 밖 같은 x를 지나는 것은 출발 아님) [아스트라 2026-12-04]
      if (cell === 'box' && prevAxle.x < xs && axle.x >= xs) {
        this.started = true;
        this.setStage('load1');
      }
    } else if (this.stage === 'home' && cell === 'box' && prevAxle.x > xs && axle.x <= xs) {
      if (!(mv.state === 'rest' && mv.support === 'drum')) this.fail('D-COURSE', '드럼통 위에 내려놓지 않고 도착');
      this.setStage('park');
    }

    // 3. 라인 (후진선·주차보조선 제외, 출발선은 실었을 때만)
    const loaded = mv.state === 'forks';
    const hit = sweptTouch(c, this.prevRects ?? rects, rects);
    const now = new Set<LineId>();
    for (const id of hit) {
      if (id === 'backLine' || id === 'parkAux' || (id === 'start' && !loaded)) continue;
      now.add(id);
      this.lineHits.add(id);
      if (!this.touching.has(id)) this.fail('D-LINE', LINE_NAME[id]);
    }
    this.touching = now;

    // 4. 짐 사건 (이번 스텝에 새로 생긴 것만)
    const ev = load.events;
    const batch: LoadEvent[] = [];
    for (; this.evSeen < ev.length; this.evSeen++) batch.push(ev[this.evSeen]);
    const toppled = batch.some((e) => e.t === 'drumTopple');
    let pickupShort: number | null = null;
    for (const e of batch) {
      // 드럼이 넘어지며 위 파렛트가 같이 떨어진 것은 드럼 전도 하나로 셈 [아스트라 2026-12-04]
      if (e.t === 'fall') {
        if (!toppled) this.fail('D-DROP', '파렛트가 떨어짐');
      }
      else if (e.t === 'drumTopple') this.fail('D-DRUMFALL', '드럼통이 넘어짐');
      else if (e.t === 'drumTouch' && !toppled) this.fail('D-DRUMTOUCH', '드럼통에 닿음');
      else if (e.t === 'palletGround') this.fail('D-GROUND', '파렛트가 땅에 닿음');
      else if (e.t === 'pickup') pickupShort = e.shortfall;
      else if (e.t === 'pushed') {
        if (e.who === 'std') {
          this.stdPush += e.dist;
          if (this.edge('stdPush', this.stdPush > JUDGE.stdPush)) this.fail('D-STDPUSH', '포크·파렛트로 밂');
        } else {
          this.mvPush += e.dist;
          if (mv.state === 'rest' && mv.support === 'std') this.checkShift(load, '꽂다가 밀림');
        }
      } else if (e.t === 'place') {
        if (e.on === 'std') {
          this.checkShift(load, '포크를 빼다가 밀림');
          if (this.stage === 'unload') this.setStage('backLine');
        } else if (e.on === 'drum' && this.stage === 'place') this.setStage('home');
        this.mvPush = 0;
      }
    }
    if (load.std.state === 'forks' && this.edge('stdUp', true)) this.fail('D-COURSE', '표준 파렛트를 듦');

    // 5. 옮길 파렛트가 들림·내려앉음 (상태가 바뀐 순간)
    const was = this.prevMv;
    if (was.state !== 'forks' && mv.state === 'forks') this.onPickup(load, was.support, pickupShort ?? mv.gap, cell);
    else if (was.state === 'forks' && mv.state === 'rest') this.onLand(load);
    this.prevMv = { state: mv.state, support: mv.support };

    // 실린 채 미끄러져 포크에서 벗어남 (실격 18 괄호)
    if (mv.state === 'forks' && !this.shortDone && mv.gap > JUDGE.short) {
      this.shortDone = true;
      this.fail('D-SHORT', '파렛트가 포크에서 빠져나감');
    }
    // 이중 작업: 내려놓은 뒤 포크를 빼기 전에 다시 듦 [해석]
    if (this.redoBase !== null && mv.state === 'forks' && mv.pose.y - this.redoBase >= JUDGE.redo) {
      this.redoBase = null;
      this.warn('W-REDO', '내려놓았다가 다시 듦');
    }

    // 6. 단계별: 구역·경로
    switch (this.stage) {
      case 'load1':
        if (this.edge('leave1', front.some((w) => !touchesZone(c, 'work1', w)))) this.fail('D-NOLOAD', '작업구역①');
        break;
      case 'courseFwd':
      case 'courseRev': {
        const r = this.route!;
        if (cell !== this.prevCell) {
          const s = r.at(cell);
          if (s !== 'ok') this.fail('D-COURSE', s === 'wrong' ? '도면에 없는 길로 감' : s === 'skip' ? '구간을 건너뜀' : '거꾸로 되돌아감');
        }
        // 방향: 전진 코스는 전진으로, 후진 코스는 후진으로 (중간 칸에서 쉬지 않고 3m 넘게 반대로 가면 실격)
        const against = this.stage === 'courseFwd' ? -ds : ds;
        if (r.inner && against > 0) this.wrongDir += against;
        else if (against < -1e-4) this.wrongDir = 0;
        if (this.wrongDir > JUDGE.wrongDir) {
          this.wrongDir = 0;
          this.fail('D-COURSE', '반대 방향으로 감');
        }
        break;
      }
      case 'backLine':
      case 'reload': {
        // 후진선 터치 때 앞바퀴는 작업구역② 밖으로 나가므로 포크 끝으로 본다
        const tipZ = axle.z + fwd.z * g.tipX;
        const bl = bandOf(c, 'backLine');
        const out = tipZ > bl.z1 + JUDGE.backOver || !WORK2_CELLS.has(cell);
        if (this.edge('leave2', out)) this.fail('D-NOLOAD', '작업구역②');
        break;
      }
      case 'place':
      case 'home':
        if (this.edge('leaveBox', cell !== 'box' && cell !== 'off')) this.fail('D-COURSE', '출발 구역을 벗어남');
        break;
    }
    this.prevCell = cell;

    // 7. 포크 땅 닿음 (실격 12·13), 후진선 터치
    const low = load.forkOnGround;
    const lowNear = g.lowY <= JUDGE.touchY;
    // 2cm 안이면 댄 것으로 치되, 실제로 땅에 닿은 곳(5mm)이 선 밖이면 아님 (끝은 선 너머 땅, 선 위는 떠 있음)
    const onBack = lowNear && this.contactHits(v, g, 'backLine', JUDGE.touchY) && !(load.forkOnGround && !this.contactHits(v, g, 'backLine', 0.005));
    if ((this.stage === 'backLine' || this.stage === 'reload') && onBack) {
      if (!this.backTouched) {
        this.backTouched = true;
        // 닿은 길이는 실제 닿은 곳(5mm)으로: 2cm로 재면 3° 전경해 끝만 대도 0.38m [강사 검토 2026-12-04]
        const len = this.contactLen(g, 0.005);
        if (len > JUDGE.backFlat) this.warn('W-BACKFLAT', '포크 전체가 땅에');
        if (this.stage === 'backLine') this.setStage('reload');
      }
    }
    if (low && !this.prevLow && CLOCK.has(this.stage)) {
      const onLine = (this.stage === 'backLine' || this.stage === 'reload') && this.contactHits(v, g, 'backLine', 0.005);
      this.groundOnLine = onLine;
      this.drag = 0;
      if (!onLine) {
        // 후진선 터치 단계(아직 못 댐)에서 선 밖에 내린 것은 실격 13, 그 밖은 실격 12 [아스트라 2026-12-04]
        // 하차하고 포크를 빼는 그 스텝에 떨어진 포크는 하차 자리 일이라 실격 12 [최종 검토 I3]
        if (this.stage === 'backLine' && stage0 === 'backLine') this.fail('D-BACKLINE', '후진선 밖 땅에 닿음');
        else this.fail('D-GROUND', '포크가 땅에 닿음');
      }
    } else if (low && this.groundOnLine) {
      this.drag += tipMoved;
      if (this.drag > JUDGE.drag || !this.contactHits(v, g, 'backLine', 0.005)) {
        this.groundOnLine = false;
        this.fail('D-BACKLINE', '포크를 땅에 댄 채 끌림');
      }
    }
    if (!low) this.groundOnLine = false;
    this.prevLow = low;

    // 8. 포크 높이 (실격 14), 고칠 점
    const drive = inDriveSection(c, front);
    if (this.edge('high', drive && g.heelY > JUDGE.highY)) this.fail('D-HIGH', '주행구간');
    const moving = Math.abs(v.speed) > 0.1;
    const [lo, hi] = JUDGE.heightBand;
    // 후진선 터치 작업(backLine·reload)은 포크를 내렸다 구멍 높이로 올리는 게 맞는 동작이라 안 셈 [강사 검토 2026-12-04]
    const heightStage = (this.stage === 'toStart' || CLOCK.has(this.stage)) && this.stage !== 'backLine' && this.stage !== 'reload';
    this.hiT = drive && moving && heightStage && (g.heelY < lo || g.heelY > hi) ? this.hiT + dt : 0;
    if (this.hiT > JUDGE.heightHold) this.warn('W-HEIGHT', '주행 높이');
    this.tiltT = loaded && mast.tilt < JUDGE.tiltFwd && Math.abs(v.speed) > JUDGE.tiltSpeed ? this.tiltT + dt : 0;
    if (this.tiltT > JUDGE.tiltHold) this.warn('W-TILTFWD', '실은 채 전경');
    // 드럼 바로 위에서 틸트 맞춤 (내려놓으러 왔을 때만: 처음 들고 나서 뒤로 기울이는 것은 맞는 순서) [5차 2026-12-04 골든 런]
    const d = load.drum.c;
    // 후진 코스를 다 돌고 박스로 돌아와 실린 채 드럼 위에 있을 때 [최종 검토 I1: 'place'는 이미 내려놓은 뒤라 실린 때가 없음]
    const overDrum = loaded && this.stage === 'courseRev' && !!this.route?.done && Math.hypot(mv.pose.x - d.x, mv.pose.z - d.z) < DRUM_R + H && mv.pose.y >= DRUM_H && mv.pose.y - DRUM_H < JUDGE.drumAbove;
    if (!overDrum) this.drumTilt0 = null;
    else if (this.drumTilt0 === null) this.drumTilt0 = mast.tilt;
    else if (Math.abs(mast.tilt - this.drumTilt0) > JUDGE.drumTilt) {
      this.warn('W-DRUMTILT', '드럼통 위에서 틸트');
      this.drumTilt0 = mast.tilt;
    }

    // 9. 끝: 도착선 뒤 차가 서고 포크가 땅에 닿은 채
    if (this.stage === 'park' && !this.ended) {
      this.still = Math.abs(v.speed) < JUDGE.stopSpeed && low ? this.still + dt : 0;
      if (this.still >= JUDGE.stopHold) {
        // 포크 날(뒤꿈치~끝)이 주차보조선 위에 걸쳐 놓였나 (접지 구간이 아니라 날 전체: 살짝 전경이면 끝만 닿음)
        if (!this.contactHits(v, { heelY: 0, tipY: 0 }, 'parkAux', 0.005)) this.warn('W-PARKAUX', '주차보조선 밖');
        this.setStage('done');
        this.finishedResult = this.result();
        this.out.push({ t: 'finish', result: this.finishedResult });
      }
    }

    this.prevRects = rects;
    this.prevAxle = { x: axle.x, z: axle.z };
    this.prevTip = tip;
    return this.out;
  }

  /** 고칠 점 기록을 지움 (6단계: 자동 운전으로 빨리 감아 만든 자리에서 사람이 이어 할 때, 자동 운전 몫은 안 셈) */
  clearFixes(): void {
    const keep = this.engine.violations.filter((v) => v.kind !== 'warning');
    this.engine.violations.length = 0;
    this.engine.violations.push(...keep);
  }

  /** 차를 순간이동했을 때 (시험·연출 전용): 다음 스텝에 옛 자리에서 쓸어 보지 않음 */
  resetMotion(): void {
    this.prevRects = null;
    this.prevAxle = null;
    this.prevTip = null;
  }

  result(): JudgeResult {
    return makeResult(this.engine.violations, this.stage === 'done', this.started ? this.taskT : null);
  }

  // ---------- 단계 전이 ----------
  private onPickup(load: LoadSim, from: string | null, shortfall: number, cell: Cell) {
    if (shortfall > JUDGE.short) {
      this.shortDone = true;
      this.fail('D-SHORT', '덜 꽂고 듦');
    } else {
      // 이번에 제대로 꽂았으면 미끄러짐을 다시 봄 [최종 검토 M2]
      this.shortDone = false;
      if (shortfall > JUDGE.insertMark) this.warn('W-INSERT', '삽입 표시가 보임');
    }
    if (this.mvPush > JUDGE.insertPush) this.warn('W-PUSH', '꽂다가 밂');
    this.mvPush = 0;
    const s = this.stage;
    if (s === 'load1' && from === 'drum') {
      this.route = new Route(FWD_ROUTE);
      this.route.at(cell);
      this.setStage('courseFwd');
    } else if (s === 'unload') {
      this.redoBase = PALLET_H;
      this.setStage('courseFwd');
    } else if (s === 'backLine' && from === 'std') {
      this.fail('D-COURSE', '후진선 터치 전에 다시 듦');
      this.startRev(cell);
    } else if (s === 'reload' && from === 'std') this.startRev(cell);
    else if (s === 'place') {
      this.redoBase = DRUM_H;
      this.setStage('courseRev');
    }
    void load;
  }

  private startRev(cell: Cell) {
    this.route = new Route(REV_ROUTE);
    this.route.at(cell);
    this.setStage('courseRev');
  }

  private onLand(load: LoadSim) {
    const mv = load.moving;
    this.redoBase = null;
    if (mv.support === 'std') {
      // 실격 15: 닿은 순간 어긋남
      const o = this.offsetOnStd(load);
      if (o > JUDGE.offset) this.fail('D-OFFSET', '닿은 순간');
      if (this.stage === 'courseFwd' && this.route && !this.route.done) this.fail('D-COURSE', '구간을 건너뜀');
      if (this.stage === 'courseFwd') this.setStage('unload');
      else if (this.stage === 'courseRev' && this.route && this.route.max === 0) this.setStage('reload');
    } else if (mv.support === 'drum') {
      if (this.stage === 'courseFwd' && this.route && this.route.max === 0) this.setStage('load1');
      else if (this.stage === 'courseRev') {
        if (this.route && !this.route.done) this.fail('D-COURSE', '구간을 건너뜀');
        this.setStage('place');
      }
    }
  }

  /** 표준 파렛트 위 이동 파렛트 가운데 어긋남 (표준 파렛트 가로·세로 중 큰 쪽, m) */
  private offsetOnStd(load: LoadSim): number {
    const a = load.moving.pose;
    const s = load.std.pose;
    const dx = a.x - s.x;
    const dz = a.z - s.z;
    const c = Math.cos(s.heading);
    const n = Math.sin(s.heading);
    return Math.max(Math.abs(dx * c + dz * n), Math.abs(dx * n - dz * c));
  }

  private checkShift(load: LoadSim, detail: string) {
    if (this.offsetOnStd(load) > JUDGE.offset && this.edge('shift', true)) this.fail('D-SHIFT', detail);
  }

  // ---------- 포크 접지 구간 ----------
  /** 포크 아랫면이 높이 eps 이하인 u 구간 (없으면 null) */
  private contactU(g: { heelY: number; tipY: number }, eps: number): [number, number] | null {
    const { a, forkLen: L } = this.m;
    const h = g.heelY;
    const t = g.tipY;
    if (h > eps && t > eps) return null;
    if (h <= eps && t <= eps) return [a, a + L];
    const k = (eps - h) / (t - h);
    return h <= eps ? [a, a + L * k] : [a + L * k, a + L];
  }
  private contactLen(g: { heelY: number; tipY: number }, eps: number): number {
    const u = this.contactU(g, eps);
    return u ? u[1] - u[0] : 0;
  }
  /** 땅에 닿은 포크 구간(두 날)이 그 라인 띠와 겹치나 */
  private contactHits(v: Vehicle, g: { heelY: number; tipY: number }, id: LineId, eps: number): boolean {
    const u = this.contactU(g, eps);
    if (!u) return false;
    const f = v.fwd;
    const l = v.left;
    const box = bandOf(this.c, id);
    for (const s of [1, -1]) {
      const w = s * this.m.forkZ;
      const at = (k: number) => ({ x: v.frontAxle.x + f.x * k + l.x * w, z: v.frontAxle.z + f.z * k + l.z * w });
      if (segHitsBox(at(u[0]), at(u[1]), box)) return true;
    }
    return false;
  }

  // ---------- 기록 ----------
  private setStage(s: Stage) {
    // 실제 시험에서 실격으로 멈춘 뒤에는 단계도 그대로 [아스트라 2026-12-04]
    if (this.stage === s || this.ended) return;
    this.stage = s;
    this.wrongDir = 0;
    this.out.push({ t: 'stage', stage: s });
  }
  /** 조건이 거짓 → 참으로 바뀐 순간만 (계속 참인 상태로 매 스텝 실격을 쌓지 않음) */
  private edge(key: string, cond: boolean): boolean {
    const was = this.edges.get(key) ?? false;
    this.edges.set(key, cond);
    return cond && !was;
  }
  private fail(id: string, detail: string) {
    if (this.ended) return;
    const r = this.engine.report(id, this.t, detail);
    if (!r.recorded || !r.violation) return;
    this.out.push({ t: 'fail', v: r.violation });
    if (r.endsTask) this.ended = true;
  }
  private warn(id: string, detail: string) {
    if (this.ended || this.engine.violations.some((v) => v.id === id)) return;
    const r = this.engine.report(id, this.t, detail);
    if (r.recorded && r.violation) this.out.push({ t: 'fix', v: r.violation });
  }
}
