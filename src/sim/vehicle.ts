/**
 * 지게차 차체 운동: 앞바퀴 구동·고정, 뒷바퀴 조향 (자전거 모델, 기준점 = 앞차축 가운데).
 *
 * - 뒷바퀴를 꺾어 돌기 때문에 뒤가 바깥으로 크게 돌아 나간다 (지게차 특유의 꼬리 휘두름).
 * - 조향은 유압(오비트롤): 핸들을 돌린 만큼만 바퀴가 꺾이고, 끝에 닿으면 핸들도 더 안 돈다.
 *   굴착앱 DriveSession 조향 블록과 같은 구조.
 * - 구동은 토크컨버터: 기어를 넣으면 공회전에서도 살살 기어간다(크리프).
 * - 브레이크 페달은 인칭 겸용: 앞쪽 절반은 구동을 끊고, 더 밟으면 제동.
 *   브레이크를 밟은 채 가속하면 차는 서 있고 rpm만 오른다 → 유압(리프트) 속도를 올리는 정석 (다음 계획).
 *
 * 좌표·방향은 굴착앱과 같다: heading = atan2(z, x), fwd = (cos h, sin h), left = (sin h, −cos h).
 * 도면 위쪽이 −z라 왼쪽으로 돌면 heading이 줄어든다.
 */
import type { ForkliftSpec } from '../config/forklift';
import type { P } from './course/courseGeo';

export type Gear = 'F' | 'N' | 'R';
export interface VehicleInput {
  /** 이번 프레임에 손으로 돌린 핸들 각 (rad, +왼쪽). 읽으면 0으로 */
  wheelDelta: number;
  /** 키보드 핸들 (−1..1, +왼쪽) */
  steerRate: number;
  accel: number;
  brake: number;
}
export interface VehicleParams {
  vFwd: number;
  vRev: number;
  /** 공회전 기어감 속도 */
  creep: number;
  accel: number;
  brakeDecel: number;
  coastDecel: number;
  /** 주차브레이크가 걸린 채 가속을 끝까지 밟았을 때 끌려가는 속도 */
  parkDrag: number;
  /** 핸들을 놓고 달릴 때 바퀴가 풀리는 속도 (rad/s, 최고속 기준) */
  steerDrift: number;
  /** 키보드 핸들: 바퀴 각 속도 (rad/s) */
  steerRate: number;
  rpmIdle: number;
  /** rpm이 따라가는 속도 (/s) */
  rpmRise: number;
  /** 이보다 느리면 멈춘 것 (기어 변경 허용) */
  stopSpeed: number;
}

const deg = Math.PI / 180;
/**
 * [강사 검토 2026-12-02]
 * - 최고속: 2.5톤 디젤 무부하 시속 17~20km → F 4.8 / R 4.5. 시험장에선 0.7~1.5m/s로 다니므로 페달은 제곱 곡선(반 페달 ≈ 1.5m/s)
 * - 공회전 기어감 0: 기어만 넣고 가속을 안 밟으면 서 있음 (앱 주인 2026-12-02: 시험장 지게차는 안 기어감). 탄력 감속은 토크컨버터라 약함 0.5~0.8 → 0.65
 * - 조향 풀림 0: 오비트롤은 셀프센터링이 없다 (풀리면 맞게 잡았는데 라인에 닿는 억울한 판정)
 */
export const VEHICLE_PARAMS: VehicleParams = {
  vFwd: 4.8,
  vRev: 4.5,
  creep: 0,
  accel: 1.0,
  brakeDecel: 3.5,
  coastDecel: 0.65,
  parkDrag: 0.2,
  steerDrift: 0,
  steerRate: 60 * deg,
  rpmIdle: 0.3,
  rpmRise: 1.5,
  stopSpeed: 0.05,
};

/**
 * 짐을 실었을 때 제동 배율 [강사 검토 2026-12-03] 1.0: 시험 화물 30~50kg(파렛트 포함)은 차 무게의 1~2%라 제동 차이를 못 느낌.
 * brakeScale 연결은 남겨 둠 (무거운 짐 모드가 생기면 여기만 바꿈)
 */
export const LOADED_BRAKE = 1.0;

export class Vehicle {
  readonly p: VehicleParams;
  /** 핸들 각 : 바퀴 각 */
  readonly steerRatio: number;
  frontAxle: P;
  heading: number;
  /** 뒷바퀴 조향각 (rad, +면 차가 왼쪽으로 돎) */
  steer = 0;
  /** 핸들 자체의 각 (rad) */
  wheelAngle = 0;
  /** 끝에 닿은 채 더 돌리려 한 각. 화면이 읽고 0으로 */
  lockPush = 0;
  speed = 0;
  gear: Gear = 'N';
  parking = true;
  /** 제동 감속 배율. 짐을 실으면 LoadSim이 LOADED_BRAKE로 바꿈 */
  brakeScale = 1;
  rpm: number;
  /** 앞바퀴가 굴러간 각 (렌더용) */
  roll = 0;
  input: VehicleInput = { wheelDelta: 0, steerRate: 0, accel: 0, brake: 0 };

  constructor(
    readonly m: ForkliftSpec,
    start: { frontAxle: P; heading: number },
    params: Partial<VehicleParams> = {},
  ) {
    this.p = { ...VEHICLE_PARAMS, ...params };
    this.steerRatio = (m.lockTurns * 2 * Math.PI) / (2 * m.maxSteer);
    this.frontAxle = { ...start.frontAxle };
    this.heading = start.heading;
    this.rpm = this.p.rpmIdle;
  }

  get fwd(): P {
    return { x: Math.cos(this.heading), z: Math.sin(this.heading) };
  }
  get left(): P {
    return { x: Math.sin(this.heading), z: -Math.cos(this.heading) };
  }
  get rearAxle(): P {
    const f = this.fwd;
    return { x: this.frontAxle.x - f.x * this.m.wheelbase, z: this.frontAxle.z - f.z * this.m.wheelbase };
  }

  /** 움직이는 중이면 안 바뀜 (false) */
  setGear(g: Gear): boolean {
    if (g === this.gear) return true;
    if (Math.abs(this.speed) > this.p.stopSpeed) return false;
    this.gear = g;
    return true;
  }

  /** 접지 사각형 [왼앞, 오앞, 왼뒤, 오뒤]. 뒷바퀴는 조향 반대쪽으로 꺾임 */
  wheelRects(): P[][] {
    const f = this.fwd;
    const l = this.left;
    const m = this.m;
    const at = (a: number, s: number) => ({ x: this.frontAxle.x + f.x * a + l.x * s, z: this.frontAxle.z + f.z * a + l.z * s });
    const hf = m.treadF / 2;
    const hr = m.treadR / 2;
    const wheels = [
      { c: at(0, hf), t: m.tireF, h: this.heading },
      { c: at(0, -hf), t: m.tireF, h: this.heading },
      { c: at(-m.wheelbase, hr), t: m.tireR, h: this.heading + this.steer },
      { c: at(-m.wheelbase, -hr), t: m.tireR, h: this.heading + this.steer },
    ];
    // 접지 길이 [가정]: 지름의 0.35배 (공기압 타이어가 눌린 자리)
    return wheels.map(({ c, t, h }) => {
      const hl = t.r * 0.35;
      const hw = t.w / 2;
      const wf = { x: Math.cos(h), z: Math.sin(h) };
      const wl = { x: Math.sin(h), z: -Math.cos(h) };
      return [
        [hl, hw],
        [hl, -hw],
        [-hl, -hw],
        [-hl, hw],
      ].map(([a, b]) => ({ x: c.x + wf.x * a + wl.x * b, z: c.z + wf.z * a + wl.z * b }));
    });
  }

  step(dt: number) {
    const p = this.p;
    const inp = this.input;
    this.steerStep(dt);
    // 엔진
    const accel = Math.max(0, Math.min(1, inp.accel));
    const brake = Math.max(0, Math.min(1, inp.brake));
    // 페달 곡선: 아래쪽을 완만하게 (반 페달 이하에서 세밀하게)
    const rpmTarget = p.rpmIdle + (1 - p.rpmIdle) * accel * accel;
    const dr = p.rpmRise * dt;
    this.rpm += Math.max(-dr, Math.min(dr, rpmTarget - this.rpm));
    // 구동 (토크컨버터 + 인칭)
    const dir = this.gear === 'F' ? 1 : this.gear === 'R' ? -1 : 0;
    const vmax = this.gear === 'F' ? p.vFwd : p.vRev;
    const drive = Math.max(0, 1 - brake / 0.5);
    const throttle = (this.rpm - p.rpmIdle) / (1 - p.rpmIdle);
    const target = dir * (p.creep + (vmax - p.creep) * throttle) * drive;
    let v = this.speed;
    if (dir !== 0 && drive > 0 && Math.abs(target) > Math.abs(v) && Math.sign(target) === Math.sign(v || target)) {
      v += Math.sign(target) * Math.min(p.accel * drive * dt, Math.abs(target - v));
    } else {
      // 구동보다 빠르거나 구동이 끊김: 굴러가며 줄어듦
      const goal = Math.sign(target) === Math.sign(v) ? target : 0;
      const dv = p.coastDecel * dt;
      v = Math.abs(v - goal) <= dv ? goal : v - Math.sign(v - goal) * dv;
    }
    if (brake > 0.5) {
      const dv = p.brakeDecel * this.brakeScale * ((brake - 0.5) / 0.5) * dt;
      v = Math.abs(v) <= dv ? 0 : v - Math.sign(v) * dv;
    }
    // 주차브레이크: 공회전 기어감은 잡고, 가속을 밟으면 그만큼 끌려감 (최대 parkDrag)
    if (this.parking) {
      const cap = p.parkDrag * throttle * drive;
      if (Math.abs(v) > cap) v = Math.sign(v) * cap;
    }
    this.speed = v;
    // 이동: 앞차축은 차체 방향으로, 뒷바퀴 조향으로 차체가 돈다
    const ds = v * dt;
    this.heading -= (ds * Math.tan(this.steer)) / this.m.wheelbase;
    const f = this.fwd;
    this.frontAxle = { x: this.frontAxle.x + f.x * ds, z: this.frontAxle.z + f.z * ds };
    this.roll += ds / this.m.tireF.r;
  }

  private steerStep(dt: number) {
    const p = this.p;
    const inp = this.input;
    const max = this.m.maxSteer;
    const clamp = (x: number) => Math.max(-max, Math.min(max, x));
    const wd = inp.wheelDelta;
    if (Math.abs(wd) > 1e-6) {
      const before = this.steer;
      this.steer = clamp(this.steer + wd / this.steerRatio);
      const done = (this.steer - before) * this.steerRatio;
      this.wheelAngle += done;
      this.lockPush += wd - done;
      inp.wheelDelta = 0;
      return;
    }
    if (Math.abs(inp.steerRate) > 0.05) {
      const before = this.steer;
      this.steer = clamp(this.steer + inp.steerRate * p.steerRate * dt);
      this.wheelAngle += (this.steer - before) * this.steerRatio;
      return;
    }
    // 손을 놓고 달리면 풀림 (기본 0: 유압 조향은 그 자리에 있음)
    if (this.steer !== 0 && p.steerDrift > 0) {
      const k = Math.min(1, Math.abs(this.speed) / p.vFwd);
      const d = Math.min(Math.abs(this.steer), p.steerDrift * k * dt);
      this.steer -= Math.sign(this.steer) * d;
      this.wheelAngle -= Math.sign(this.steer) * d * this.steerRatio;
    }
  }
}
