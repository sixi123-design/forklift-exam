/**
 * 지게차 3D 모델 (2.5톤급 좌식 카운터밸런스). 치수는 config/forklift.ts 그대로.
 *
 * 앱 주인 (2026-12-02): "3D 모델링 제대로, 시험 칠 때 앉아서 잘 보이는 곳에 투자".
 * 그래서 운전석에서 보이는 것에 공을 들인다 — 마스트(레일·체인·실린더·위 가로대), 포크(닳은 윗면·끝 모양),
 * 핑거바·백레스트, 오버헤드가드(기둥·지붕 살), 핸들·노브·레버·계기판, 보닛 윗면, 앞 펜더, 뒤돌아볼 때 카운터웨이트·뒷바퀴.
 * 차 밑·안 보이는 면은 단순하게.
 *
 * 로컬 좌표: 원점 = 앞차축 가운데 바닥, +x 앞, +y 위, +z 오른쪽 (왼쪽 = −z, 시뮬의 left와 같음).
 * 실제 지게차 외형을 본뜨되 특정 제조사 디자인·로고는 쓰지 않는다.
 */
import * as THREE from 'three';
import type { ForkliftSpec } from '../config/forklift';
import type { QLevel } from '../ui/quality';
import { Bag, barG, beamG, bevelBox, boxG, cylY, cylZ, extrudeXY, tireG } from './geo';

export interface ForkliftPose {
  x: number;
  z: number;
  heading: number;
  /** 뒷바퀴 조향각 (rad) */
  steer: number;
  /** 앞바퀴 굴린 각 (rad) */
  roll: number;
  /** 포크 아랫면 높이 (m) */
  lift: number;
  /** 마스트 경사 (rad, +후경) */
  tilt: number;
  /** 핸들 돌린 각 (rad) */
  wheel?: number;
  /** 레버 기울기 (−1..1) */
  liftLever?: number;
  tiltLever?: number;
}

const COL = {
  body: 0xf0b323, // 지게차 노랑 [가정: 시험장 보편색]
  bodyDark: 0xc98f12, // 노랑 그늘면·홈
  black: 0x2a2c30, // 마스트·가드·캐리지
  rubber: 0x1b1c1f, // 바닥 매트·좌석·타이어
  tire: 0x242528,
  rim: 0xd5d7d9,
  steel: 0x7c838b, // 닳은 포크 윗면·볼트
  chrome: 0x9aa1a8, // 실린더 로드
  chain: 0x4a4d52,
  lamp: 0xfff3c4,
  amber: 0xff8a1f,
  red: 0xd8342c,
  glass: 0x9fb4c4, // 백미러: 하늘빛 (실제로 비추는 건 마감 단계)
  gauge: 0x101214,
  needle: 0xf4f4f4,
};

/** 포크 날 가운데 좌우 위치 */
export const FORK_Z = 0.36;
/** 자유 인상: 이 높이까지는 캐리지만 오른다 */
const FREE_LIFT = 0.15;

export class ForkliftView {
  readonly root = new THREE.Group();
  /** 테스트·판정용: 바퀴 4개 [왼앞, 오앞, 왼뒤, 오뒤] */
  readonly wheels: THREE.Object3D[] = [];
  /** 포크 날 두 개 (판정·시선 기준) */
  readonly forks = new THREE.Group();
  /** 포크 끝 가운데 */
  readonly forkTips = new THREE.Object3D();
  private frontSpin: THREE.Object3D[] = [];
  private rearSteer: THREE.Object3D[] = [];
  private rearSpin: THREE.Object3D[] = [];
  private mast = new THREE.Group();
  private inner = new THREE.Group();
  private carriage = new THREE.Group();
  private rods: THREE.Object3D[] = [];
  private chainsFront: THREE.Object3D[] = [];
  private chainsBack: THREE.Object3D[] = [];
  private tiltRods: THREE.Object3D[] = [];
  private wheelSpin = new THREE.Group();
  private liftLever = new THREE.Group();
  private tiltLever = new THREE.Group();
  private cabHide: THREE.Object3D[] = [];
  private eyeLocal: THREE.Vector3;
  private seg: { tire: number; round: number; bevel: number };

  constructor(
    readonly m: ForkliftSpec,
    readonly quality: QLevel,
  ) {
    this.seg = quality === 0 ? { tire: 18, round: 10, bevel: 1 } : quality === 1 ? { tire: 28, round: 14, bevel: 2 } : { tire: 40, round: 18, bevel: 3 };
    this.eyeLocal = new THREE.Vector3(-m.eye.back, m.eye.up, 0);
    this.buildBody();
    this.buildWheels();
    this.buildCab();
    this.buildMast();
    this.setPose({ x: 0, z: 0, heading: 0, steer: 0, roll: 0, lift: 0, tilt: 0 });
  }

  // ---------------- 차체 ----------------
  private buildBody() {
    const m = this.m;
    const b = new Bag();
    const s = this.seg;
    const rear = -(m.wheelbase + m.rearOverhang);
    const half = m.D / 2 - 0.02;

    // 아래 프레임 (거의 안 보임: 단순하게)
    b.add(COL.black, boxG(2.0, 0.5, 0.74, -0.85, 0.5, 0));
    // 앞 구동축 하우징
    b.add(COL.black, cylZ(0.085, m.treadF - 0.1, 0, m.tireF.r, 0, s.round));

    // 옆 패널 (왼쪽 연료탱크 쪽에 발판)
    for (const side of [-1, 1]) {
      b.add(COL.body, bevelBox(1.18, 0.5, 0.08, -0.88, 0.55, side * (half - 0.04), 0.025, s.bevel));
      // 패널 아래 짙은 홈 (면이 나뉘어 상자처럼 안 보이게)
      b.add(COL.bodyDark, boxG(1.1, 0.03, 0.085, -0.88, 0.33, side * (half - 0.04)));
    }
    // 발판 + 미끄럼 방지 줄
    b.add(COL.rubber, bevelBox(0.34, 0.03, 0.12, -0.42, 0.42, -half + 0.03, 0.01, 1));
    b.add(COL.black, barG([-0.12, 0.95, -half - 0.01], [-0.12, 1.55, -half - 0.01], 0.016, s.round));

    // 앞 펜더: 앞바퀴를 덮는 둥근 판
    for (const side of [-1, 1]) {
      const arch: [number, number][] = [];
      const R0 = m.tireF.r + 0.05;
      const R1 = R0 + 0.035;
      const n = 10;
      for (let i = 0; i <= n; i++) {
        const a = Math.PI * 0.15 + (i / n) * Math.PI * 0.7;
        arch.push([Math.cos(a) * R1, m.tireF.r + Math.sin(a) * R1]);
      }
      for (let i = n; i >= 0; i--) {
        const a = Math.PI * 0.15 + (i / n) * Math.PI * 0.7;
        arch.push([Math.cos(a) * R0, m.tireF.r + Math.sin(a) * R0]);
      }
      b.add(COL.body, extrudeXY(arch, m.tireF.w + 0.06, side * (m.treadF / 2), 0.008, 1));
    }

    // 운전석 바닥 (고무 매트, 줄무늬)
    b.add(COL.rubber, boxG(0.72, 0.025, 0.8, -0.34, 0.775, 0));
    if (this.quality > 0) for (let i = 0; i < 6; i++) b.add(COL.black, boxG(0.62, 0.008, 0.02, -0.36, 0.79, -0.3 + i * 0.12));

    // 앞 계기 덮개 (카울): 운전자 쪽으로 기운 윗면
    const cowl: [number, number][] = [
      [0.0, 0.77],
      [0.26, 0.77],
      [0.26, 1.18],
      [0.16, 1.33],
      [0.0, 1.36],
      [-0.07, 1.24],
    ];
    b.add(COL.body, extrudeXY(cowl, 0.86, 0, 0.025, s.bevel));
    // 카울 아래 홈 (발 닿는 곳)
    b.add(COL.bodyDark, boxG(0.02, 0.36, 0.7, -0.07, 0.96, 0));

    // 보닛 (좌석 받침) — 운전석에서 내려다보면 보이는 넓은 면
    const hood: [number, number][] = [
      [-1.48, 0.78],
      [-0.32, 0.78],
      [-0.32, 1.0],
      [-0.4, 1.07],
      [-1.38, 1.09],
      [-1.48, 1.03],
    ];
    b.add(COL.body, extrudeXY(hood, 2 * half - 0.02, 0, 0.03, s.bevel));
    // 보닛 옆 환기 홈
    if (this.quality > 0)
      for (const side of [-1, 1]) for (let i = 0; i < 5; i++) b.add(COL.bodyDark, boxG(0.16, 0.014, 0.01, -1.15 + i * 0.12, 0.98, side * (half - 0.005)));

    // 좌석 (쿠션·등받이·안전벨트)
    b.add(COL.rubber, bevelBox(0.44, 0.12, 0.5, -0.84, 1.15, 0, 0.04, s.bevel));
    const back = bevelBox(0.1, 0.52, 0.48, 0, 0.26, 0, 0.035, s.bevel).rotateZ(0.16).translate(-1.12, 1.18, 0);
    b.add(COL.rubber, back);
    b.add(COL.amber, boxG(0.3, 0.012, 0.045, -0.86, 1.215, -0.2));

    // 카운터웨이트: 옆에서 본 모양을 밀어냄 — 뒷바퀴 아치, 둥근 윗모서리, 살짝 볼록한 뒷면.
    // 후진 때 뒤돌아보면 바로 보이는 덩어리라 상자처럼 안 보이게. 모서리 깎기 b만큼 안쪽으로 그림
    const cb0 = 0.05;
    // 사양의 뒤끝(rear)에 맞춰 옮김: 아래 숫자는 rear = −2.2 기준
    const X = (x: number) => x + 2.2 + rear;
    const cwSide: [number, number][] = (
      [
      [-1.47, 0.582],
      [-1.47, 1.17],
      [-1.85, 1.18],
      [-1.98, 1.14],
      [-2.08, 1.06],
      [-2.15, 0.95],
      [-2.18, 0.78],
      [-2.17, 0.55],
      [-2.14, 0.4],
      [-2.08, 0.32],
      [-2.009, 0.29],
      [-1.962, 0.45],
      [-1.83, 0.582],
      [-1.65, 0.63],
    ] as [number, number][]
    ).map(([x, y]) => [X(x), y]);
    b.add(COL.body, extrudeXY(cwSide, 2 * half, 0, cb0, s.bevel));
    // 윗면 들고리 구멍 두 개
    for (const side of [-1, 1]) b.add(COL.bodyDark, cylY(0.035, 0.012, X(-1.78), 1.225, side * 0.3, s.round));
    // 뒤 조합등·견인핀·그릴
    for (const side of [-1, 1]) {
      b.add(COL.red, bevelBox(0.03, 0.08, 0.12, X(-2.2), 0.95, side * 0.36, 0.01, 1));
      b.add(COL.amber, bevelBox(0.03, 0.05, 0.12, X(-2.22), 0.86, side * 0.36, 0.01, 1));
    }
    b.add(COL.black, cylZ(0.04, 0.2, X(-2.2), 0.42, 0, s.round));
    if (this.quality > 0) for (let i = 0; i < 4; i++) b.add(COL.bodyDark, boxG(0.02, 0.02, 0.42, X(-2.235), 0.62 + i * 0.05, 0));

    // 오버헤드가드: 앞기둥은 운전석 양옆 시야에 걸림 → 각관 + 모서리 깎기
    const gy = m.guardH - 0.04;
    const gw = half - 0.02;
    for (const side of [-1, 1]) {
      const z = side * gw;
      b.add(COL.black, beamG([0.2, 0.92, z], [0.1, gy, z], 0.07, 0.06));
      b.add(COL.black, beamG([-1.42, 1.18, z], [-1.42, gy, z], 0.07, 0.06));
      // 지붕 옆틀
      b.add(COL.black, beamG([0.14, gy + 0.02, z], [-1.47, gy + 0.02, z], 0.06, 0.06));
      // 앞기둥 아래 받침
      b.add(COL.black, bevelBox(0.16, 0.06, 0.1, 0.17, 0.92, z, 0.01, 1));
    }
    // 지붕 가로대·살 (위를 보면 보이는 격자)
    for (const x of [0.12, -0.65, -1.45]) b.add(COL.black, bevelBox(0.07, 0.06, 2 * gw + 0.06, x, gy + 0.02, 0, 0.01, 1));
    for (let i = -2; i <= 2; i++) b.add(COL.black, boxG(1.56, 0.02, 0.05, -0.66, gy + 0.045, i * 0.18));
    // 손잡이 (왼쪽 앞기둥)
    b.add(COL.rubber, barG([0.08, 1.05, -gw - 0.05], [0.04, 1.75, -gw - 0.05], 0.017, s.round));
    b.add(COL.black, barG([0.08, 1.05, -gw], [0.08, 1.05, -gw - 0.05], 0.012, 8), barG([0.04, 1.75, -gw], [0.04, 1.75, -gw - 0.05], 0.012, 8));
    // 작업등 (앞기둥 위)
    for (const side of [-1, 1]) {
      b.add(COL.black, bevelBox(0.07, 0.09, 0.11, 0.14, gy - 0.12, side * (gw + 0.07), 0.015, 1));
      b.add(COL.lamp, boxG(0.01, 0.065, 0.085, 0.18, gy - 0.12, side * (gw + 0.07)));
    }
    // 경광등 (지붕 뒤)
    b.add(COL.black, cylY(0.05, 0.03, -1.32, gy + 0.07, 0, s.round));
    b.add(COL.amber, new THREE.SphereGeometry(0.055, s.round, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(-1.32, gy + 0.085, 0));
    // 백미러 (왼쪽 앞기둥 위, 운전석에서 보임)
    b.add(COL.black, barG([0.1, gy - 0.25, -gw], [0.06, gy - 0.25, -gw - 0.16], 0.01, 8));
    b.add(COL.black, bevelBox(0.03, 0.12, 0.17, 0.05, gy - 0.25, -gw - 0.24, 0.01, 1));
    b.add(COL.glass, boxG(0.005, 0.1, 0.15, 0.033, gy - 0.25, -gw - 0.24));

    b.build(this.root);
  }

  private buildWheels() {
    const m = this.m;
    const s = this.seg;
    const make = (r: number, w: number, front: boolean) => {
      const spin = new THREE.Group();
      const b = new Bag();
      const ri = r * 0.58;
      b.add(COL.tire, tireG(r, w, ri, s.tire));
      // 트레드 홈 (보통 화질 이상): 바퀴가 구르는 게 보이게
      if (this.quality > 0) {
        const n = front ? 18 : 14;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          b.add(COL.tire, boxG(0.05, 0.022, w * 0.8, Math.cos(a) * (r - 0.004), Math.sin(a) * (r - 0.004), 0).rotateZ(a));
        }
      }
      // 림 (바깥 면 밝게) + 허브 + 볼트
      b.add(COL.rim, cylZ(ri, w * 0.72, 0, 0, 0, s.tire));
      b.add(COL.steel, cylZ(ri * 0.45, w * 0.8, 0, 0, 0, s.round));
      if (this.quality > 1) for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        b.add(COL.rim, cylZ(0.012, w * 0.84, Math.cos(a) * ri * 0.3, Math.sin(a) * ri * 0.3, 0, 8));
      }
      b.build(spin);
      return spin;
    };
    for (const side of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(0, m.tireF.r, side * (m.treadF / 2));
      const spin = make(m.tireF.r, m.tireF.w, true);
      g.add(spin);
      this.root.add(g);
      this.wheels.push(g);
      this.frontSpin.push(spin);
    }
    for (const side of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(-m.wheelbase, m.tireR.r, side * (m.treadR / 2));
      const spin = make(m.tireR.r, m.tireR.w, false);
      g.add(spin);
      this.root.add(g);
      this.wheels.push(g);
      this.rearSteer.push(g);
      this.rearSpin.push(spin);
    }
  }

  // ---------------- 운전석: 핸들·레버·계기판 ----------------
  private buildCab() {
    const s = this.seg;
    // 핸들 기둥 (카울 윗면에서 운전자 쪽으로 기움)
    const colBase = new THREE.Vector3(0.0, 1.24, -0.04);
    const colTop = new THREE.Vector3(-0.17, 1.36, -0.04);
    const b = new Bag();
    b.add(COL.black, beamG([colBase.x, colBase.y, colBase.z], [colTop.x, colTop.y, colTop.z], 0.08, 0.08, 0.02));
    // 계기판: 카울 윗면 비탈에 붙은 판 + 둥근 계기 둘 + 경고등
    const dash = new THREE.Group();
    const db = new Bag();
    db.add(COL.gauge, bevelBox(0.03, 0.12, 0.34, 0, 0, 0, 0.01, 1));
    for (const z of [-0.09, 0.09]) {
      db.add(COL.gauge, cylZ(0.045, 0.012, 0, 0, 0, s.round).rotateY(Math.PI / 2).translate(-0.016, 0.005, z));
      db.add(COL.needle, boxG(0.004, 0.035, 0.006, -0.024, 0.012, z).rotateX(0));
    }
    for (let i = 0; i < 4; i++) db.add(COL.amber, boxG(0.004, 0.014, 0.022, -0.017, -0.042, -0.06 + i * 0.04));
    db.build(dash, false);
    dash.position.set(0.075, 1.345, -0.04);
    dash.rotation.z = -0.95;
    this.root.add(dash);
    // 페달 3개: 인칭·브레이크·가속
    for (const [z, w] of [
      [-0.2, 0.08],
      [-0.07, 0.1],
      [0.16, 0.07],
    ] as const) {
      b.add(COL.black, bevelBox(0.03, 0.12, w, -0.03, 0.86, z, 0.008, 1).rotateZ(0));
      b.add(COL.rubber, boxG(0.012, 0.1, w - 0.01, -0.05, 0.86, z));
    }
    // 전후진 레버 (기둥 왼쪽)
    b.add(COL.black, barG([colTop.x + 0.05, colTop.y - 0.05, -0.08], [colTop.x - 0.02, colTop.y - 0.02, -0.25], 0.009, 8));
    b.add(COL.rubber, cylZ(0.016, 0.06, colTop.x - 0.025, colTop.y - 0.018, -0.27, s.round));
    b.build(this.root);

    // 핸들: 림·살 3개·허브·노브. 기둥 축에 수직인 면
    const wheel = new THREE.Group();
    wheel.position.copy(colTop);
    const axis = colTop.clone().sub(colBase).normalize();
    wheel.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    const wb = new Bag();
    const R = 0.165;
    wb.add(COL.rubber, new THREE.TorusGeometry(R, 0.017, 8, s.tire).rotateX(Math.PI / 2));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      wb.add(COL.black, barG([0, 0, 0], [Math.cos(a) * R, -0.02, Math.sin(a) * R], 0.011, 8));
    }
    wb.add(COL.black, cylY(0.045, 0.05, 0, -0.01, 0, s.round));
    // 노브 (돌리는 손잡이): 림 위에 선 짧은 원통 — 핸들 돌린 만큼 돌아간다
    wb.add(COL.rubber, cylY(0.02, 0.07, R * Math.cos(-Math.PI / 4), 0.04, R * Math.sin(-Math.PI / 4), s.round));
    wb.build(this.wheelSpin);
    wheel.add(this.wheelSpin);
    this.root.add(wheel);

    // 작업 레버 2개 (카울 오른쪽 위): 리프트(앞), 틸트(뒤). 앞뒤로 기울어진다
    const lever = (g: THREE.Group, x: number, z: number, knob: number) => {
      g.position.set(x, 1.3, z);
      const lb = new Bag();
      lb.add(COL.rubber, barG([0, 0, 0], [-0.04, 0.24, 0], 0.009, 8));
      lb.add(knob, new THREE.SphereGeometry(0.026, s.round, 8).scale(1, 1.25, 1).translate(-0.042, 0.26, 0));
      lb.add(COL.rubber, cylY(0.022, 0.03, 0, 0.01, 0, s.round));
      lb.build(g);
      this.root.add(g);
    };
    lever(this.liftLever, 0.1, 0.25, COL.rubber);
    lever(this.tiltLever, 0.06, 0.33, COL.rubber);
  }

  // ---------------- 마스트·캐리지·포크 ----------------
  private buildMast() {
    const PIVOT = this.m.mastPivot;
    const m = this.m;
    const s = this.seg;
    const a = m.a;
    this.mast.position.set(PIVOT.x, PIVOT.y, 0);
    this.root.add(this.mast);
    // 마스트 안의 좌표는 회전축 기준이 아니라 차체 좌표로 그리고 한 번 옮긴다
    const L = (g: THREE.BufferGeometry) => g.translate(-PIVOT.x, -PIVOT.y, 0);

    // 바깥 레일: 안쪽이 열린 C형 강 (위에서 보면 ㄷ자) — 운전석에서 앞 시야 양옆을 세로로 가르는 기둥
    const ob = new Bag();
    const oy0 = 0.08;
    const oy1 = 2.02;
    const oh = oy1 - oy0;
    for (const side of [-1, 1]) {
      const zw = side * 0.4;
      ob.add(COL.black, L(bevelBox(0.15, oh, 0.03, 0.29, (oy0 + oy1) / 2, zw, 0.006, 1)));
      ob.add(COL.black, L(bevelBox(0.025, oh, 0.07, 0.227, (oy0 + oy1) / 2, side * 0.37, 0.006, 1)));
      ob.add(COL.black, L(bevelBox(0.025, oh, 0.07, 0.353, (oy0 + oy1) / 2, side * 0.37, 0.006, 1)));
      // 리프트 실린더 통 (레일 뒤)
      ob.add(COL.black, L(cylY(0.045, 1.66, 0.165, 0.12 + 0.83, side * 0.4, s.round)));
      ob.add(COL.steel, L(cylY(0.052, 0.05, 0.165, 1.76, side * 0.4, s.round)));
      // 틸트 실린더 받침
      ob.add(COL.black, L(bevelBox(0.08, 0.1, 0.05, 0.2, 0.95, side * 0.44, 0.01, 1)));
    }
    // 위·아래 가로대 (위 가로대는 운전석 앞 시야 위쪽에 걸리는 굵은 띠)
    ob.add(COL.black, L(bevelBox(0.09, 0.08, 0.84, 0.26, 1.98, 0, 0.012, s.bevel)));
    ob.add(COL.black, L(bevelBox(0.07, 0.1, 0.84, 0.22, 0.3, 0, 0.012, 1)));
    // 체인 고정점 (실린더 머리)
    for (const side of [-1, 1]) ob.add(COL.steel, L(bevelBox(0.05, 0.04, 0.06, 0.23, 1.8, side * 0.2, 0.008, 1)));
    ob.build(this.mast);

    // 안쪽 레일: 바깥 레일 안에서 미끄러져 오름
    this.mast.add(this.inner);
    const ib = new Bag();
    const iy0 = 0.1;
    const iy1 = 2.04;
    for (const side of [-1, 1]) {
      ib.add(COL.black, L(bevelBox(0.11, iy1 - iy0, 0.025, 0.29, (iy0 + iy1) / 2, side * 0.325, 0.005, 1)));
      ib.add(COL.black, L(bevelBox(0.02, iy1 - iy0, 0.05, 0.245, (iy0 + iy1) / 2, side * 0.31, 0.005, 1)));
      ib.add(COL.black, L(bevelBox(0.02, iy1 - iy0, 0.05, 0.335, (iy0 + iy1) / 2, side * 0.31, 0.005, 1)));
      // 체인 도르래
      ib.add(COL.steel, L(cylZ(0.065, 0.04, 0.3, iy1 + 0.02, side * 0.2, s.round)));
      ib.add(COL.black, L(cylZ(0.02, 0.07, 0.3, iy1 + 0.02, side * 0.2, 8)));
    }
    ib.add(COL.black, L(bevelBox(0.1, 0.07, 0.68, 0.27, iy1 - 0.02, 0, 0.01, s.bevel)));
    ib.add(COL.black, L(bevelBox(0.06, 0.06, 0.68, 0.25, iy0 + 0.1, 0, 0.01, 1)));
    ib.build(this.inner);

    // 리프트 실린더 로드 (길이가 변함: 단위 길이 메시를 늘림)
    for (const side of [-1, 1]) {
      const rb = new Bag();
      rb.add(COL.chrome, cylY(0.028, 1, 0, 0.5, 0, s.round));
      const g = new THREE.Group();
      g.position.set(0.165 - PIVOT.x, 1.78 - PIVOT.y, side * 0.4);
      rb.build(g);
      this.mast.add(g);
      this.rods.push(g);
    }

    // 체인: 앞줄(도르래 → 캐리지)은 운전석에서 레일 사이로 똑똑히 보인다 → 링크 모양
    const chain = () => {
      const g = new THREE.Group();
      const cb = new Bag();
      if (this.quality === 0) cb.add(COL.chain, boxG(0.018, 1, 0.034, 0, 0.5, 0));
      else {
        const n = 32;
        for (let i = 0; i < n; i++) {
          const wide = i % 2 === 0;
          cb.add(COL.chain, boxG(wide ? 0.012 : 0.018, 1 / n - 0.004, wide ? 0.036 : 0.026, 0, (i + 0.5) / n, 0));
        }
      }
      cb.build(g);
      return g;
    };
    for (const side of [-1, 1]) {
      const f = chain();
      f.position.set(0.37 - PIVOT.x, 0, side * 0.2);
      this.mast.add(f);
      this.chainsFront.push(f);
      const k = chain();
      k.position.set(0.235 - PIVOT.x, 0, side * 0.2);
      this.mast.add(k);
      this.chainsBack.push(k);
    }

    // 캐리지 (핑거바 + 백레스트) — 원점 = 포크 아랫면 높이
    this.mast.add(this.carriage);
    const cb = new Bag();
    const fb = a - 0.045; // 핑거바 앞면 = 포크 세로대 뒷면
    const C = (g: THREE.BufferGeometry) => g.translate(-PIVOT.x, 0, 0);
    cb.add(COL.black, C(bevelBox(0.035, 0.14, 1.04, fb - 0.0175, 0.49, 0, 0.008, s.bevel)));
    cb.add(COL.black, C(bevelBox(0.035, 0.12, 1.04, fb - 0.0175, 0.14, 0, 0.008, s.bevel)));
    for (const side of [-1, 1]) cb.add(COL.black, C(bevelBox(0.06, 0.48, 0.03, fb - 0.04, 0.32, side * 0.29, 0.006, 1)));
    // 롤러 (안쪽 레일 안)
    for (const side of [-1, 1]) for (const y of [0.15, 0.48]) cb.add(COL.steel, C(cylZ(0.04, 0.03, 0.29, y, side * 0.29, 12)));
    // 백레스트: 짐이 뒤로 넘어오지 않게 막는 창살 — 포크를 올리면 운전석 앞을 가로지름
    const by0 = 0.56;
    const by1 = 1.22;
    for (const z of [-0.5, -0.25, 0, 0.25, 0.5]) cb.add(COL.black, C(bevelBox(0.03, by1 - by0, 0.035, fb - 0.02, (by0 + by1) / 2, z, 0.006, 1)));
    cb.add(COL.black, C(bevelBox(0.035, 0.04, 1.04, fb - 0.02, by1, 0, 0.008, 1)));
    cb.add(COL.black, C(bevelBox(0.03, 0.03, 1.04, fb - 0.02, 0.9, 0, 0.006, 1)));
    // 체인 고정 (캐리지 위)
    for (const side of [-1, 1]) cb.add(COL.steel, C(bevelBox(0.05, 0.05, 0.05, 0.37, 0.58, side * 0.2, 0.008, 1)));

    // 포크: 옆에서 본 ㄴ자 (세로대 + 날). 날 끝은 얇고 뾰족하게, 윗면은 닳은 쇠색
    this.carriage.add(this.forks);
    const fk = cb;
    const len = m.forkLen;
    const t = m.forkT;
    for (const side of [-1, 1]) {
      // 포크 간격: 바깥 날(0.42)이 마스트 레일(0.415)보다 살짝 밖 → 운전석에서 레일 옆으로 포크 끝이 보임.
      // 파렛트 구멍(받침목 사이 0.05~0.45) 안에 들어감
      const z = side * FORK_Z;
      const prof: [number, number][] = [
        [a - t, 0],
        [a + len, 0],
        [a + len, 0.008],
        [a + len - 0.16, t],
        [a, t],
        [a, 0.56],
        [a - t, 0.56],
      ];
      fk.add(COL.black, C(extrudeXY(prof, 0.12, z, 0.004, 1)));
      // 닳은 윗면 (보통 화질 이상)
      if (this.quality > 0) fk.add(COL.steel, C(boxG(len - 0.2, 0.003, 0.1, a + (len - 0.2) / 2 + 0.02, t + 0.0055, z)));
      // 걸쇠
      fk.add(COL.black, C(bevelBox(0.03, 0.05, 0.1, a - t - 0.015, 0.53, z, 0.006, 1)));
    }
    // 포크 메시는 캐리지에 직접. forks 그룹에는 날 부분만 덮는 보이지 않는 상자 (판정 기준: 안쪽 면 a ~ 끝, 시뮬 forkGeom과 같은 범위)
    fk.build(this.carriage);
    const bladeBox = new THREE.Mesh(C(boxG(len, t, 0.78, a + len / 2, t / 2, 0)), new THREE.MeshBasicMaterial());
    bladeBox.visible = false;
    this.forks.add(bladeBox);
    // 포크 끝 가운데: 캐리지를 따라 오르내리고 기운다
    this.forkTips.position.set(a + len - PIVOT.x, 0, 0);
    this.carriage.add(this.forkTips);
    // 틸트 실린더 (차체 ↔ 마스트, 길이가 변함)
    for (const side of [-1, 1]) {
      const g = new THREE.Group();
      const tb = new Bag();
      tb.add(COL.black, cylY(0.04, 0.5, 0, 0.25, 0, s.round));
      tb.add(COL.black, cylY(0.025, 0.5, 0, 0.75, 0, s.round));
      tb.build(g);
      g.userData.side = side;
      this.root.add(g);
      this.tiltRods.push(g);
    }
  }

  // ---------------- 자세 ----------------
  setPose(p: ForkliftPose) {
    const PIVOT = this.m.mastPivot;
    const m = this.m;
    this.root.position.set(p.x, 0, p.z);
    this.root.rotation.y = -p.heading;
    for (const s of this.frontSpin) s.rotation.z = -p.roll;
    const rr = (p.roll * m.tireF.r) / m.tireR.r;
    for (const s of this.rearSpin) s.rotation.z = -rr;
    for (const g of this.rearSteer) g.rotation.y = -p.steer;
    this.wheelSpin.rotation.y = -(p.wheel ?? 0);
    // 레버 값 + = 당김: 손잡이가 운전석 쪽(−x)으로 넘어옴
    this.liftLever.rotation.z = (p.liftLever ?? 0) * 0.35;
    this.tiltLever.rotation.z = (p.tiltLever ?? 0) * 0.35;

    // 마스트: 경사, 안쪽 레일 = (높이 − 자유 인상)의 절반, 캐리지 = 높이
    this.mast.rotation.z = p.tilt;
    const h = Math.max(0, p.lift);
    const innerUp = Math.max(0, h - FREE_LIFT) / 2;
    this.inner.position.y = innerUp;
    this.carriage.position.y = h - PIVOT.y;
    // 리프트 로드: 실린더 머리(1.78)에서 안쪽 위 가로대 밑까지
    const rodLen = 2.0 + innerUp - 1.78;
    for (const r of this.rods) r.scale.y = Math.max(0.02, rodLen);
    // 체인: 앞줄 = 도르래(안쪽 위) → 캐리지 고정(포크높이 + 0.58), 뒷줄 = 도르래 → 실린더 머리(1.8)
    const sheave = 2.04 + 0.02 + innerUp;
    const cTop = h + 0.6;
    for (const c of this.chainsFront) {
      c.position.y = cTop - PIVOT.y;
      c.scale.y = Math.max(0.02, sheave - cTop);
    }
    for (const c of this.chainsBack) {
      c.position.y = 1.82 - PIVOT.y;
      c.scale.y = Math.max(0.02, sheave - 1.82);
    }
    // 틸트 실린더: 차체 고정점 → 마스트 받침(경사 따라 움직임)
    const cosT = Math.cos(p.tilt);
    const sinT = Math.sin(p.tilt);
    const mx = 0.2 - PIVOT.x;
    const my = 0.95 - PIVOT.y;
    const bx = PIVOT.x + mx * cosT - my * sinT;
    const by = PIVOT.y + mx * sinT + my * cosT;
    for (const g of this.tiltRods) {
      const ax = -0.05;
      const ay = 0.72;
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy);
      g.position.set(ax, ay, g.userData.side * 0.44);
      g.rotation.z = -Math.atan2(dx, dy);
      g.scale.y = len;
    }
    this.root.updateMatrixWorld(true);
  }

  /** 운전석 눈 위치 (월드) */
  eyeWorld(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return out.copy(this.eyeLocal).applyMatrix4(this.root.matrixWorld);
  }
  /** 몸 내밀기 등으로 눈을 옮길 때: 로컬 눈 위치 */
  eyeAt(local: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return out.copy(local).applyMatrix4(this.root.matrixWorld);
  }
  get eyeBase(): THREE.Vector3 {
    return this.eyeLocal.clone();
  }
  /** 운전석 시점: 머리 근처에 걸리는 것 숨김 */
  setCabView(on: boolean) {
    for (const o of this.cabHide) o.visible = !on;
  }
}
