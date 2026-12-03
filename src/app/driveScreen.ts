/**
 * 운전 화면: 코스 + 지게차 + 운전석 카메라 + 핸들·페달·기어·리프트·틸트 레버 + 판정 알림.
 * 시뮬은 고정 60Hz(loop.ts), 그림은 두 스텝 사이를 섞는다(poseBlend).
 * 한 판의 상태(차·마스트·짐·판정)는 리그 하나(src/sim/rig.ts): 다시 하기는 setRig로 통째로 바꾼다 (6단계).
 * 흐름(모드·점검·레슨·결과)은 src/app/modeApp.ts가 맡고, 이 화면은 paused·timeScale·locked·onStep만 받는다.
 */
import * as THREE from 'three';
import { FORKLIFT } from '../config/forklift';
import { CourseView } from '../render/courseView';
import { ForkliftView, type ForkliftPose } from '../render/forkliftView';
import { ExaminerView } from '../render/examinerView';
import { COURSE_D, type Course } from '../sim/course/courseGeo';
import { FREE } from '../core/ruleEngine';
import type { Judge, JudgeEvent } from '../sim/judge/judge';
import type { Pallet } from '../sim/load/pallet';
import type { LoadSim } from '../sim/load/loadSim';
import { PALLET_DIM } from '../sim/load/props';
import type { Mast } from '../sim/mast';
import { driveBlend, type DriveView } from '../sim/poseBlend';
import { makeRig, stepRig, type Rig } from '../sim/rig';
import type { Gear, Vehicle } from '../sim/vehicle';
import { buzz } from '../ui/buzz';
import { firstHint } from '../ui/firstHint';
import { MachineSound, type SoundState } from '../ui/machineSound';
import { Pedal, SteeringWheel } from '../ui/driveControls';
import { Pad } from '../ui/gamepad';
import { Keys } from '../ui/joystick';
import { Lever, pickAxis } from '../ui/lever';
import { leverFlip } from '../ui/prefs';
import type { QLevel } from '../ui/quality';
import { cabGaze, leanAim, leanHolds, LEAN_MAX_SPEED } from './cabCamera';
import { fixedSteps, SIM_DT } from './loop';

const $ = (id: string) => document.getElementById(id) as HTMLElement;
/** 시선 바뀔 때 따라가는 시간 상수 (s) */
const GAZE_T = 0.3;
/** 몸 내밀기를 저절로 푸는 속도 (cabCamera.ts, 순수 함수 leanHolds로 테스트) */
export { LEAN_MAX_SPEED };
/** 카메라 계산 임시 벡터 (매 프레임 새로 만들지 않음) [8단계 성능] */
const _tip = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _at = new THREE.Vector3();

export class DriveScreen {
  /** 이번 판: 코스·차·마스트(출발 원위치에선 포크를 땅에)·짐·판정 */
  rig: Rig;
  get c(): Course {
    return this.rig.c;
  }
  get v(): Vehicle {
    return this.rig.v;
  }
  get mast(): Mast {
    return this.rig.mast;
  }
  /** 짐: 옮길 파렛트·표준 파렛트·드럼통 (__fk로도 보임) */
  get load(): LoadSim {
    return this.rig.load;
  }
  /** 판정: 고정 60Hz 스텝마다 같이 돎. 이번 판의 결과는 judge.result() */
  get judge(): Judge {
    return this.rig.judge;
  }
  readonly fork: ForkliftView;
  readonly course: CourseView;
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.05, 400);
  private acc = 0;
  private blend = driveBlend();
  private cur: DriveView = { x: 0, z: 0, heading: 0, steer: 0, roll: 0, lift: 0, tilt: 0 };
  private wheel: SteeringWheel;
  private brake: Pedal;
  private accel: Pedal;
  private liftLever: Lever;
  private tiltLever: Lever;
  private keys = new Keys();
  private pad = new Pad();
  /** 몸 내밀기 (레슨이 읽고, 시범이 켬) */
  lean = false;
  /** 지금 레슨 단계가 몸 내밀기로 뒷바퀴를 보라고 함 (modeApp이 채움). R이면 이것과 상관없이 뒷바퀴 */
  rearLook: () => boolean = () => false;
  private chase = false;
  private gaze = { yaw: 0, pitch: -0.15, ex: 0, ey: 0, ez: 0 };
  private toastT = 0;
  /** 시뮬 멈춤 (홈·점검·준비 중·결과): 그림만 그림 */
  paused = true;
  /** 시뮬 배속 (배우기 0.5배속) */
  timeScale = 1;
  /** 사람 입력을 안 받음 (시범: 자동 운전이 몬다) */
  locked = false;
  /** 고정 스텝마다 판정 사건과 함께 (흐름이 레슨·결과를 맡음) */
  onStep: ((ev: JudgeEvent[], dt: number) => void) | null = null;
  /** 실격 알림을 띄울지 (배우기는 레슨 판에 띄움) */
  failToasts = true;
  /** 끝에 합격·불합격 알림 (채점하는 모드만) */
  finishToast = true;
  /** 실제 시험 감독관 (없으면 null) */
  examiner: ExaminerView | null = null;
  private scene: THREE.Scene;
  private clock = 0;
  /** 판정 사건 기록 (실격·고칠 점·단계·끝) */
  readonly judgeLog: JudgeEvent[] = [];
  /** 이번 판에 실격 알림을 이미 띄움 */
  private failShown = false;
  /** 자동 운전 (시범·?debug): 매 스텝 입력을 대신 정함 */
  auto: { control(dt: number): boolean } | null = null;
  /** 드럼을 흔들림·전도로 그렸음: 끝나면 한 번 똑바로 세움 */
  private drumDrawn = false;
  private debug = new URLSearchParams(location.search).has('debug');
  private fpsAcc = 0;
  private fpsN = 0;
  /** 감독관이 보는 곳 (프레임마다 새로 만들지 않음) */
  private exLook = new THREE.Vector3();
  /** 레버 끝 글자를 마지막으로 쓴 방향 설정 (바뀔 때만 다시 씀) */
  private flipShown: boolean | null = null;
  private parkShown: boolean | null = null;
  /** 차 그림 자세 (매 프레임 같은 객체) */
  private pose: ForkliftPose = { x: 0, z: 0, heading: 0, steer: 0, roll: 0, lift: 0, tilt: 0, wheel: 0, liftLever: 0, tiltLever: 0 };
  /** 기어 버튼 (매 프레임 찾지 않음) */
  private gearBtns: HTMLButtonElement[] = [];
  /** HUD에 마지막으로 칠한 상태: 바뀔 때만 DOM을 건드림 [8단계 성능] */
  private hudGear: Gear | null = null;
  private hudLean: boolean | null = null;
  private hudChase: boolean | null = null;
  /** 엔진·유압·쿵·후진 경보 (설계 §8) */
  readonly sound = new MachineSound();
  private soundIn: SoundState = { active: false, paused: true, rpm: 0.3, lift: 0, tilt: 0, atEnd: false, gear: 'N' };
  /** 소리로 낸 짐 사건 수 (빨리 감기·지난 판 사건은 소리 내지 않음) */
  private soundSeen = 0;

  constructor(scene: THREE.Scene, q: QLevel) {
    this.scene = scene;
    // 신호는 흐름(modeApp)이 준다: 시작 점검의 준비 버튼 뒤, 또는 자유 연습·배우기는 판을 열 때
    this.rig = makeRig(FREE);
    this.fork = new ForkliftView(FORKLIFT, q);
    this.course = new CourseView(this.c, q);
    scene.add(this.course.group, this.fork.root);
    this.wheel = new SteeringWheel($('wheel-ctl'));
    this.brake = new Pedal($('pedal-brake'));
    this.accel = new Pedal($('pedal-accel'));
    this.liftLever = new Lever($('lever-lift'));
    this.tiltLever = new Lever($('lever-tilt'));
    this.bindUi();
    this.read();
    this.blend.begin(this, this.cur);
  }

  /** 새 판으로 바꿈 (다시 하기·구간·레슨). 화면 모델은 그대로, 짐 그림은 다음 프레임에 새 자리로 */
  setRig(r: Rig) {
    this.rig = r;
    this.judgeLog.length = 0;
    this.soundSeen = r.load.events.length;
    this.failShown = false;
    this.auto = null;
    this.acc = 0;
    this.lean = false;
    // 지난 판의 뒤돌아보기 시선·깜빡이는 선을 끌고 오지 않음 [최종 검토 M10]
    this.gaze = { yaw: 0, pitch: -0.15, ex: 0, ey: 0, ez: 0 };
    this.course.update(10);
    this.course.setDrum(0, r.load.drum.dir, false);
    this.drumDrawn = false;
    this.read();
    this.blend.begin(r, this.cur);
  }

  /** 실제 시험 감독관 세우기·치우기 (출발 구역 옆 둘 + 하차 통로 옆 하나, 라인 밖) */
  setExaminer(on: boolean) {
    if (!on) {
      if (this.examiner) {
        this.scene.remove(this.examiner.group);
        this.examiner.dispose();
      }
      this.examiner = null;
      return;
    }
    if (this.examiner) return this.examiner.reset();
    const D = this.c.D;
    const zOut = COURSE_D.BOX_BOT * D + 1.3; // [가정] 박스 아래 라인에서 1.3m 밖
    const std = this.c.stdPallet.c;
    const ex = new ExaminerView([
      [this.c.drum.c.x + 1.2, zOut],
      [std.x + 2.4, std.z],
      // 시간 재는 감독관: 출발선 옆. 가로 화면에서 레버 그림 뒤에 서지 않게 1.4m 더 밖 [초심자 최종 2026-12-04]
      [COURSE_D.X_START * D, zOut + 1.4],
    ]);
    this.scene.add(ex.group);
    this.examiner = ex;
  }

  private bindUi() {
    this.gearBtns = [...document.querySelectorAll<HTMLButtonElement>('#gear-box [data-gear]')];
    for (const b of this.gearBtns) {
      b.onclick = () => {
        if (this.locked || this.paused) return;
        if (!this.v.setGear(b.dataset.gear as Gear)) this.toast('멈춘 뒤 바꾸세요');
      };
    }
    $('btn-park').onclick = () => !this.locked && (this.v.parking = !this.v.parking);
    // 처음 누를 때만 무엇을 하는지 한 줄 (기기마다 한 번) [8차]
    $('btn-lean').onclick = () => {
      this.lean = !this.lean;
      const h = this.lean && firstHint(this.v.gear === 'R' || this.rearLook() ? 'leanRear' : 'lean');
      if (h) this.toast(h, 2.6);
    };
    $('btn-view').onclick = () => {
      this.chase = !this.chase;
      const h = this.chase && firstHint('view');
      if (h) this.toast(h, 2.6);
    };
    addEventListener('keydown', (e) => {
      if (e.repeat || this.locked || this.paused) return;
      if (e.code === 'KeyF') this.v.setGear('F');
      else if (e.code === 'KeyN') this.v.setGear('N');
      else if (e.code === 'KeyR') this.v.setGear('R');
      else if (e.code === 'KeyP') this.v.parking = !this.v.parking;
      else if (e.code === 'KeyQ') this.lean = !this.lean;
      else if (e.code === 'KeyV') this.chase = !this.chase;
    });
  }

  private read() {
    const v = this.v;
    const c = this.cur;
    c.x = v.frontAxle.x;
    c.z = v.frontAxle.z;
    c.heading = v.heading;
    c.steer = v.steer;
    c.roll = v.roll;
    c.lift = this.mast.lift;
    c.tilt = this.mast.tilt;
  }

  toast(msg: string, sec = 1.4) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    this.toastT = sec;
  }

  frame(dt: number, aspect: number) {
    const v = this.v;
    const mast = this.mast;
    // 입력 (시범 중·멈춤 중엔 사람 입력을 안 씀: 핸들 돌린 양도 버림)
    this.pad.poll();
    const k = this.keys;
    const wd = this.wheel.take();
    if (!this.locked && !this.paused) {
      v.input.wheelDelta += wd;
      v.input.steerRate = k.steer || -this.pad.lx;
      v.input.accel = Math.max(this.accel.value, k.accel, this.pad.accel);
      v.input.brake = Math.max(this.brake.value, k.brake, this.pad.brake);
      // 레버: 기본은 당기면(아래로) 포크 상승·마스트 후경. 게임패드는 오른쪽 스틱 세로 = 리프트, 왼쪽 스틱 세로 = 틸트 (당기면 +)
      const flip = leverFlip() ? -1 : 1;
      mast.input.lift = pickAxis(flip * this.liftLever.value, k.lift, -this.pad.ry);
      mast.input.tilt = pickAxis(flip * this.tiltLever.value, k.tilt, -this.pad.ly);
    } else if (this.locked) v.input.steerRate = 0;
    // 시뮬
    this.blend.begin(this.rig, this.cur);
    const r = this.paused ? { steps: 0, acc: 0 } : fixedSteps(this.acc, dt * this.timeScale);
    this.acc = r.acc;
    for (let i = 0; i < r.steps; i++) {
      this.blend.before(this.cur);
      this.simStep();
      this.blend.after(this.cur);
    }
    // 몸 내밀기는 서 있거나 천천히 꽂을 때만: 달리면 저절로 풀고 한 줄
    if (this.lean && !leanHolds(v.speed)) {
      this.lean = false;
      this.toast('달릴 땐 고개를 안으로');
    }
    const b = this.paused ? this.blend.blend(this.cur, 1) : this.blend.blend(this.cur, this.acc / SIM_DT);
    const fp = this.pose;
    fp.x = b.x;
    fp.z = b.z;
    fp.heading = b.heading;
    fp.steer = b.steer;
    fp.roll = b.roll;
    fp.lift = b.lift;
    fp.tilt = b.tilt;
    fp.wheel = v.wheelAngle;
    fp.liftLever = mast.input.lift;
    fp.tiltLever = mast.input.tilt;
    this.fork.setPose(fp);
    this.drawLoad(b);
    this.course.update(dt);
    this.clock += dt;
    if (this.examiner) {
      const p = this.fork.root.position;
      this.examiner.update(dt, this.clock, this.exLook.set(p.x, 0.6, p.z));
    }
    this.camAt(dt, aspect);
    this.hud(dt);
  }

  /**
   * 매 프레임 (main.ts, 멈춘 화면에서도): 소리. active = 운전석에 앉아 엔진이 도는 화면 (운전·시범·시작 점검).
   * 새 객체 없이 같은 상태 객체를 채움
   */
  soundTick(active: boolean) {
    const s = this.soundIn;
    const v = this.v;
    const m = this.mast;
    s.active = active;
    s.paused = this.paused;
    s.rpm = v.rpm;
    s.lift = m.input.lift;
    s.tilt = m.input.tilt;
    s.atEnd = m.atEnd;
    s.gear = v.gear;
    this.sound.update(s);
    const ev = this.load.events;
    if (active) for (; this.soundSeen < ev.length; this.soundSeen++) this.sound.thunk(ev[this.soundSeen]);
    else this.soundSeen = ev.length;
  }

  /** 고정 스텝 하나: 차 → 마스트 → 짐 → 판정 (판정은 화면과 같은 sim 상태만 봄) */
  simStep() {
    const ev = stepRig(this.rig, SIM_DT, this.auto);
    for (const id of this.judge.lineHits) this.course.flashLine(id);
    this.judgeEvents(ev);
    this.read();
    this.onStep?.(ev, SIM_DT);
  }

  /** ?debug 전용: n 스텝을 한꺼번에 (자동 운전 빨리 감기) */
  simSteps(n: number) {
    for (let i = 0; i < n; i++) this.simStep();
  }

  /** 실격은 짧게 한 줄, 끝은 합격·불합격만 (숫자 없음). 고칠 점은 결과 화면에서 (6단계) */
  private judgeEvents(ev: JudgeEvent[]) {
    let failed = false;
    for (const e of ev) {
      this.judgeLog.push(e);
      if (e.t === 'fail') {
        failed = true;
        // 한 판에 실격 알림은 처음 하나만 (그 뒤 자유롭게 몰아도 알림·진동이 쌓이지 않음) [최종 검토 I2]
        if (this.failShown) continue;
        this.failShown = true;
        buzz([40, 30, 40]);
        if (this.failToasts) this.toast(`${e.v.title} · 실격`);
      } else if (e.t === 'finish' && !failed && this.failToasts && this.finishToast) {
        // 같은 스텝에 실격이 났으면 실격 알림이 남음 (실격과 합격이 같이 뜨지 않음)
        this.toast(e.result.pass ? '과제 끝 · 합격' : '과제 끝 · 불합격');
      }
    }
  }

  /** 보간한 차·마스트로 짐 그리기: 실린 파렛트는 자세를 다시 계산, 나머지는 sim 자세 그대로 */
  private drawLoad(b: DriveView) {
    const L = this.load;
    const view = this.course;
    const carried = L.carriedPose({ x: b.x, z: b.z }, b.heading, b.lift, b.tilt);
    const draw = (g: 'moving' | 'std', p: Pallet) => {
      if (g === 'moving' && carried) view.setPallet(g, carried, b.tilt);
      else view.setPallet(g, p.pose, 0);
    };
    draw('moving', L.moving);
    draw('std', L.std);
    const d = L.drum;
    if (d.active || d.toppled) {
      view.setDrum(d.lean, d.dir, d.toppled);
      this.drumDrawn = true;
    } else if (this.drumDrawn) {
      view.setDrum(0, d.dir, false);
      this.drumDrawn = false;
    }
  }

  private camAt(dt: number, aspect: number) {
    const cam = this.camera;
    const portrait = aspect < 1;
    if (this.chase) {
      cam.fov = portrait ? 70 : 50;
      const f = this.v.fwd;
      const p = this.fork.root.position;
      cam.position.set(p.x - f.x * 7, 4.2, p.z - f.z * 7);
      cam.lookAt(p.x + f.x * 2, 0.8, p.z + f.z * 2);
    } else {
      // 세로 화면은 가로 시야를 지키려고 세로 화각을 넓힘 (굴착앱 cabFov)
      cam.fov = portrait ? 88 : 62;
      const tip = this.fork.root.worldToLocal(this.fork.forkTips.getWorldPosition(_tip));
      const e0 = this.fork.eyeBaseTo(_eye);
      // 왼쪽 포크 바깥 날과 파렛트 왼쪽 면 사이, 포크 끝 조금 앞을 봄: 둘이 한 화면에 (강사 검수 3차 보류 → 6차)
      const g = cabGaze(this.v.gear, this.v.steer, this.v.speed, this.lean, { eye: e0, tip: leanAim(tip, FORKLIFT.forkZ + FORKLIFT.forkW / 2, PALLET_DIM.size / 2) }, this.rearLook());
      const s = 1 - Math.exp(-dt / GAZE_T);
      const gz = this.gaze;
      // 각은 짧은 쪽으로 돌기 (뒤돌아보기 ±180° 근처)
      let dy = g.yaw - gz.yaw;
      if (dy > Math.PI) dy -= 2 * Math.PI;
      if (dy < -Math.PI) dy += 2 * Math.PI;
      gz.yaw += dy * s;
      gz.pitch += (g.pitch - gz.pitch) * s;
      gz.ex += (g.eye.x - gz.ex) * s;
      gz.ey += (g.eye.y - gz.ey) * s;
      gz.ez += (g.eye.z - gz.ez) * s;
      const local = this.fork.eyeBaseTo(_eye);
      local.x += gz.ex;
      local.y += gz.ey;
      local.z += gz.ez;
      this.fork.eyeAt(local, cam.position);
      const dir = _dir.set(Math.cos(gz.yaw) * Math.cos(gz.pitch), Math.sin(gz.pitch), -Math.sin(gz.yaw) * Math.cos(gz.pitch));
      dir.transformDirection(this.fork.root.matrixWorld);
      cam.lookAt(_at.copy(cam.position).add(dir));
    }
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
  }

  private hud(dt: number) {
    const v = this.v;
    if (v.gear !== this.hudGear) {
      this.hudGear = v.gear;
      for (const b of this.gearBtns) b.classList.toggle('on', b.dataset.gear === v.gear);
    }
    if (v.parking !== this.parkShown) {
      this.parkShown = v.parking;
      $('btn-park').classList.toggle('on', v.parking);
      $('park-st').textContent = v.parking ? '걸림' : '풀림';
    }
    const flip = leverFlip();
    if (flip !== this.flipShown) {
      this.flipShown = flip;
      // 레버 위 끝(밀기)·아래 끝(당기기)에 하는 일: 기본은 당기면 포크 올림·마스트 뒤로
      const words = (el: string, pull: string, push: string) => {
        const e = $(el);
        e.querySelector('.lv-top')!.textContent = flip ? pull : push;
        e.querySelector('.lv-bot')!.textContent = flip ? push : pull;
      };
      words('lever-lift', '올림', '내림');
      words('lever-tilt', '뒤로', '앞으로');
    }
    if (this.lean !== this.hudLean) {
      this.hudLean = this.lean;
      $('btn-lean').classList.toggle('on', this.lean);
    }
    if (this.chase !== this.hudChase) {
      this.hudChase = this.chase;
      $('btn-view').classList.toggle('on', this.chase);
    }
    const side = Math.abs(v.steer) >= FORKLIFT.maxSteer - 1e-3 ? Math.sign(v.steer) : 0;
    this.wheel.draw(v.wheelAngle, v.lockPush, side);
    v.lockPush = 0;
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) $('toast').hidden = true;
    }
    if (this.debug) {
      this.fpsAcc += dt;
      this.fpsN++;
      if (this.fpsAcc > 0.5) {
        $('debug').textContent = `fps ${(this.fpsN / this.fpsAcc).toFixed(0)} · ${v.speed.toFixed(2)}m/s · rpm ${v.rpm.toFixed(2)} · 조향 ${((v.steer * 180) / Math.PI).toFixed(0)}° · 포크 ${(this.mast.lift * 100).toFixed(0)}cm · 틸트 ${((this.mast.tilt * 180) / Math.PI).toFixed(1)}° · 짐 ${this.load.moving.state} · 틈 ${(this.load.moving.gap * 100).toFixed(0)}cm · ${this.judge.stage} ${this.judge.taskT.toFixed(1)}s`;
        this.fpsAcc = 0;
        this.fpsN = 0;
      }
    }
  }
}
