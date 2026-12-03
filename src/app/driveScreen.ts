/**
 * 자유 운전 화면: 코스 + 지게차 + 운전석 카메라 + 핸들·페달·기어·리프트·틸트 레버 + 라인 경고.
 * 시뮬은 고정 60Hz(loop.ts), 그림은 두 스텝 사이를 섞는다(poseBlend).
 */
import * as THREE from 'three';
import { FORKLIFT } from '../config/forklift';
import { CourseView } from '../render/courseView';
import { ForkliftView } from '../render/forkliftView';
import { buildCourse, type Course } from '../sim/course/courseGeo';
import { PRACTICE } from '../core/ruleEngine';
import { Judge, type JudgeEvent } from '../sim/judge/judge';
import type { Pallet } from '../sim/load/pallet';
import { LoadSim } from '../sim/load/loadSim';
import { PALLET_DIM } from '../sim/load/props';
import { Mast } from '../sim/mast';
import { driveBlend, type DriveView } from '../sim/poseBlend';
import { Vehicle, type Gear } from '../sim/vehicle';
import { buzz } from '../ui/buzz';
import { Pedal, SteeringWheel } from '../ui/driveControls';
import { Pad } from '../ui/gamepad';
import { Keys } from '../ui/joystick';
import { Lever, pickAxis } from '../ui/lever';
import { LEVER_FLIP_KEY, loadFlag } from '../ui/prefs';
import type { QLevel } from '../ui/quality';
import { cabGaze, leanAim } from './cabCamera';
import { fixedSteps, SIM_DT } from './loop';

const $ = (id: string) => document.getElementById(id) as HTMLElement;
/** 시선 바뀔 때 따라가는 시간 상수 (s) */
const GAZE_T = 0.3;

export class DriveScreen {
  readonly c: Course;
  readonly v: Vehicle;
  /** 포크 높이·경사. 출발 원위치에선 수평으로 땅에 내려 둠 (공개문제: 주차보조선에 포크를 내려놓음) */
  readonly mast = new Mast(FORKLIFT);
  /** 짐: 옮길 파렛트·표준 파렛트·드럼통 (__fk로도 보임) */
  readonly load: LoadSim;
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
  private lean = false;
  private chase = false;
  private gaze = { yaw: 0, pitch: -0.15, ex: 0, ey: 0, ez: 0 };
  private toastT = 0;
  /** 판정: 고정 60Hz 스텝마다 같이 돎. 이번 판의 결과는 judge.result() (6단계 결과 화면이 읽음) */
  readonly judge: Judge;
  /** 판정 사건 기록 (실격·고칠 점·단계·끝) */
  readonly judgeLog: JudgeEvent[] = [];
  /** 이번 판에 실격 알림을 이미 띄움 */
  private failShown = false;
  /** ?debug 자동 운전: 매 스텝 입력을 대신 정함 */
  auto: { control(dt: number): boolean } | null = null;
  /** 드럼을 흔들림·전도로 그렸음: 끝나면 한 번 똑바로 세움 */
  private drumDrawn = false;
  private debug = new URLSearchParams(location.search).has('debug');
  private fpsAcc = 0;
  private fpsN = 0;

  constructor(scene: THREE.Scene, q: QLevel) {
    this.c = buildCourse(FORKLIFT);
    this.v = new Vehicle(FORKLIFT, this.c.startPose);
    this.fork = new ForkliftView(FORKLIFT, q);
    this.course = new CourseView(this.c, q);
    this.load = new LoadSim(this.c, FORKLIFT);
    // [5차 판정] 신호는 화면을 연 순간 (출발 점검 화면에서 주는 신호는 6단계)
    this.judge = new Judge(this.c, FORKLIFT, PRACTICE);
    // 신호 뒤 1분 실격은 진짜 출발 신호(준비 버튼·시작 점검, 6단계)가 생길 때까지 끔 [강사 검토 2026-12-04]
    this.judge.startCheck = false;
    this.judge.signal();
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

  private bindUi() {
    for (const b of document.querySelectorAll<HTMLButtonElement>('#gear-box [data-gear]')) {
      b.onclick = () => {
        if (!this.v.setGear(b.dataset.gear as Gear)) this.toast('멈춘 뒤 바꾸세요');
      };
    }
    $('btn-park').onclick = () => (this.v.parking = !this.v.parking);
    $('btn-lean').onclick = () => (this.lean = !this.lean);
    $('btn-view').onclick = () => (this.chase = !this.chase);
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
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

  private toast(msg: string) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    this.toastT = 1.4;
  }

  frame(dt: number, aspect: number) {
    const v = this.v;
    // 입력
    this.pad.poll();
    const k = this.keys;
    v.input.wheelDelta += this.wheel.take();
    v.input.steerRate = k.steer || -this.pad.lx;
    v.input.accel = Math.max(this.accel.value, k.accel, this.pad.accel);
    v.input.brake = Math.max(this.brake.value, k.brake, this.pad.brake);
    // 레버: 기본은 당기면(아래로) 포크 상승·마스트 후경. 게임패드는 오른쪽 스틱 세로 = 리프트, 왼쪽 스틱 세로 = 틸트 (당기면 +)
    const flip = loadFlag(LEVER_FLIP_KEY, false) ? -1 : 1;
    const mast = this.mast;
    mast.input.lift = pickAxis(flip * this.liftLever.value, k.lift, -this.pad.ry);
    mast.input.tilt = pickAxis(flip * this.tiltLever.value, k.tilt, -this.pad.ly);
    // 시뮬
    this.blend.begin(this, this.cur);
    const r = fixedSteps(this.acc, dt);
    this.acc = r.acc;
    for (let i = 0; i < r.steps; i++) {
      this.blend.before(this.cur);
      this.simStep();
      this.blend.after(this.cur);
    }
    const b = this.blend.blend(this.cur, this.acc / SIM_DT);
    this.fork.setPose({ x: b.x, z: b.z, heading: b.heading, steer: b.steer, roll: b.roll, lift: b.lift, tilt: b.tilt, wheel: v.wheelAngle, liftLever: mast.input.lift, tiltLever: mast.input.tilt });
    this.drawLoad(b);
    this.course.update(dt);
    this.camAt(dt, aspect);
    this.hud(dt);
  }

  /** 고정 스텝 하나: 차 → 마스트 → 짐 → 판정 (판정은 화면과 같은 sim 상태만 봄) */
  simStep() {
    const v = this.v;
    const mast = this.mast;
    this.auto?.control(SIM_DT);
    // 짐 판정용: v.step 전 차 상태
    const prev = { x: v.frontAxle.x, z: v.frontAxle.z, heading: v.heading, speed: v.speed };
    v.step(SIM_DT);
    mast.step(SIM_DT, v.rpm);
    this.load.step(SIM_DT, v, mast, prev);
    const ev = this.judge.step(SIM_DT, v, mast, this.load);
    for (const id of this.judge.lineHits) this.course.flashLine(id);
    this.judgeEvents(ev);
    this.read();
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
        this.toast(`${e.v.title} · 실격`);
      } else if (e.t === 'finish' && !failed) {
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
      const tip = this.fork.root.worldToLocal(this.fork.forkTips.getWorldPosition(new THREE.Vector3()));
      const e0 = this.fork.eyeBase;
      // 왼쪽 포크 바깥 날과 파렛트 왼쪽 면 사이, 포크 끝 조금 앞을 봄: 둘이 한 화면에 (강사 검수 3차 보류 → 6차)
      const g = cabGaze(this.v.gear, this.v.steer, this.v.speed, this.lean, { eye: e0, tip: leanAim(tip, FORKLIFT.forkZ + FORKLIFT.forkW / 2, PALLET_DIM.size / 2) });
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
      const local = this.fork.eyeBase.add(new THREE.Vector3(gz.ex, gz.ey, gz.ez));
      this.fork.eyeAt(local, cam.position);
      const dir = new THREE.Vector3(Math.cos(gz.yaw) * Math.cos(gz.pitch), Math.sin(gz.pitch), -Math.sin(gz.yaw) * Math.cos(gz.pitch));
      dir.transformDirection(this.fork.root.matrixWorld);
      cam.lookAt(cam.position.clone().add(dir));
    }
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
  }

  private hud(dt: number) {
    const v = this.v;
    for (const b of document.querySelectorAll<HTMLButtonElement>('#gear-box [data-gear]')) b.classList.toggle('on', b.dataset.gear === v.gear);
    $('btn-park').classList.toggle('on', v.parking);
    $('btn-lean').classList.toggle('on', this.lean);
    $('btn-view').classList.toggle('on', this.chase);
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
