import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { outlineMat, toon } from './toon';
import { sceneryLevel } from './scenery';

/**
 * 모델링 (2026-11-23 처음부터 다시): 팔다리는 굵기가 줄어드는 캡슐, 머리·몸통·안전모는 회전체 한 덩어리.
 * 보통 화질은 면을 촘촘히, 저가폰은 같은 모양을 성기게 (색 수 = 그리기 호출은 같음). 사람을 만들 때 한 번 읽는다
 */
let HI = false;
const seg = (lo: number, hi: number) => (HI ? hi : lo);

/**
 * 실제 시험 감독위원 (원본 디자인: 흰 안전모·에메랄드 감독위원 조끼·완장·서류판).
 * 뼈대(골반·허리·목·머리, 어깨·팔꿈치·손목, 엉덩이·무릎·발목)에 부품을 붙이고 2관절 IK로 팔다리를 놓는다.
 * 평소엔 숨쉬고 체중을 옮기며 둘러보고, 가끔 서류판에 적거나 초시계를 본다.
 * 실격이면 어깨부터 팔을 들어 올리고, 시간 초과면 초시계를 든다.
 */
const C = {
  // 남색 작업복 + 형광 연두 조끼 (앱 주인 2026-11-23): 흰 면적을 줄여 굴착기를 가리지 않고, 조끼만 멀리서 읽힘
  vest: 0xbfe03c,
  stripe: 0xe4e8ee,
  shirt: 0x2d4263,
  pants: 0x474c55,
  trim: 0x22324f, // 조끼 테두리·지퍼·주머니
  hatMark: 0x2f9a5e,
  shoe: 0x15171a,
  sole: 0x2a2c30,
  belt: 0x1b1c20,
  band: 0xffc23a,
  hatBand: 0x22324f,
  skin: 0xf0c49a,
  hat: 0xffffff,
  hatRib: 0xe9edf2,
  board: 0x8a5a32,
  paper: 0xf7f7f2,
  clip: 0x9aa0a8,
  watch: 0xd8dde3,
  shade: 0x14161c, // 선글라스
  pen: 0x2b4fa8,
  hair: 0x2a2420,
};

let vestTex: THREE.CanvasTexture | null = null;
/** 조끼 글자: 위 절반 = 등판 '감독위원', 아래 절반 = 왼가슴 '감독' (한 장에 담아 그리기 한 번) */
function vestText() {
  if (vestTex) return vestTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1d2a40';
  g.font = '800 52px system-ui, "Malgun Gothic", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('감독위원', 128, 42);
  g.font = '800 60px system-ui, "Malgun Gothic", sans-serif';
  g.fillText('감독', 128, 122);
  vestTex = new THREE.CanvasTexture(c);
  vestTex.colorSpace = THREE.SRGBColorSpace;
  return vestTex;
}

type V3 = [number, number, number];
/**
 * 뼈마다 같은 색 부품을 한 덩어리로 합친다 (그리기 호출 줄이기).
 * 외곽선도 부품별로 제 크기만큼 부풀린 뒤 뼈 하나에 한 덩어리.
 */
class Kit {
  private bones = new Map<THREE.Object3D, { geo: THREE.BufferGeometry; color: number; line: THREE.BufferGeometry | null }[]>();
  add(bone: THREE.Object3D, geo: THREE.BufferGeometry, color: number, outline: number, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) {
    geo.scale(...scale);
    let line: THREE.BufferGeometry | null = null;
    if (outline > 0) {
      geo.computeBoundingBox();
      const b = geo.boundingBox!;
      const c = b.getCenter(new THREE.Vector3());
      const s = b.getSize(new THREE.Vector3());
      line = geo.clone().translate(-c.x, -c.y, -c.z);
      line.scale(1 + (2 * outline) / Math.max(s.x, 1e-3), 1 + (2 * outline) / Math.max(s.y, 1e-3), 1 + (2 * outline) / Math.max(s.z, 1e-3));
      line.translate(c.x, c.y, c.z);
    }
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(1, 1, 1));
    geo.applyMatrix4(m);
    line?.applyMatrix4(m);
    let list = this.bones.get(bone);
    if (!list) this.bones.set(bone, (list = []));
    list.push({ geo, color, line });
  }
  build() {
    for (const [bone, list] of this.bones) {
      const byColor = new Map<number, THREE.BufferGeometry[]>();
      const lines: THREE.BufferGeometry[] = [];
      for (const p of list) {
        let a = byColor.get(p.color);
        if (!a) byColor.set(p.color, (a = []));
        a.push(p.geo);
        if (p.line) lines.push(p.line);
      }
      // 둥근 상자(작업화·안전모 능선)는 인덱스가 없어 다른 부품과 그냥은 못 합친다 → 섞여 있으면 모두 인덱스 없이
      const flat = (a: THREE.BufferGeometry[]) => (a.some((g) => !g.index) ? a.map((g) => (g.index ? g.toNonIndexed() : g)) : a);
      for (const [color, raw] of byColor) {
        const geos = flat(raw);
        bone.add(new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos) : geos[0], toon(color)));
        if (geos.length > 1) geos.forEach((g) => g.dispose());
      }
      if (lines.length) {
        const ls = flat(lines);
        const o = new THREE.Mesh(ls.length > 1 ? mergeGeometries(ls) : ls[0], outlineMat);
        o.renderOrder = -1;
        bone.add(o);
        if (lines.length > 1) lines.forEach((g) => g.dispose());
      }
    }
    this.bones.clear();
  }
}

// 분할 수: 보통 화질은 둥글게, 저가폰은 예전 수준
const ball = (r: number, w = 10, h = 7) => new THREE.SphereGeometry(r, seg(w, Math.round(w * 1.45)), seg(h, Math.round(h * 1.4)));
const cyl = (rt: number, rb: number, h: number, s = 12, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg(s, Math.round(s * 1.5)), 1, open);
const cube = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const V2 = (pts: [number, number][]) => pts.map(([r, y]) => new THREE.Vector2(r, y));

/**
 * 팔다리 한 마디: 위 관절(0)에서 아래 관절(-len)까지 굵기가 줄어드는 캡슐.
 * 양 끝이 관절 중심에서 둥글게 닫혀 있어 팔꿈치·무릎을 굽혀도 이음매가 안 보인다 (공+원통 조합 대신)
 */
function limb(r0: number, r1: number, len: number) {
  const cap = seg(1, 4); // 저가폰: 끝을 한 마디로 (관절 속에 묻혀 안 보임)
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= cap; i++) {
    const a = -Math.PI / 2 + (i / cap) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.max(1e-4, r1 * Math.cos(a)), -len + r1 * Math.sin(a)));
  }
  for (let i = 0; i <= cap; i++) {
    const a = (i / cap) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.max(1e-4, r0 * Math.cos(a)), r0 * Math.sin(a)));
  }
  return new THREE.LatheGeometry(pts, seg(8, 11));
}

/**
 * 몸통 옆모습 (반지름, 허리 기준 높이): 친근한 아저씨 체형 (앱 주인 2026-11-23) —
 * 가슴은 밋밋하고 배·허리가 가장 둥글게 나옴 → 어깨 경사 → 목
 */
const TORSO: [number, number][] = [
  [0.178, -0.075],
  [0.186, 0.0],
  [0.188, 0.08],
  [0.184, 0.16],
  [0.174, 0.24],
  [0.164, 0.3],
  [0.148, 0.35],
  [0.114, 0.43],
  [0.078, 0.478],
  [0.05, 0.505],
];
const DEPTH = 0.71; // 몸통 앞뒤 (배가 둥글게 나오게 예전보다 두툼)
/** 높이 y에서 몸통 반지름 */
function torsoR(y: number) {
  if (y <= TORSO[0][1]) return TORSO[0][0];
  for (let i = 1; i < TORSO.length; i++) {
    const [r0, y0] = TORSO[i - 1];
    const [r1, y1] = TORSO[i];
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return TORSO[TORSO.length - 1][0];
}
/** 조끼 겉면 반지름: 몸통을 따라 목 바로 밑(VEST_TOP)까지 덮음 — 어깨가 셔츠색으로 비지 않게 (앱 주인 2026-11-23) */
const VEST_TOP = 0.482;
/** 빅사이즈 (앱 주인 2026-11-23): 몸에서 넉넉히 뜨고 아랫단이 살짝 퍼짐, 어깨에서 목 쪽으로만 붙음 */
const VEST_LOOSE = 0.042;
const vestR = (y: number) => {
  // 삼각형 실루엣 (앱 주인 2026-11-23): 어깨는 좁고 가슴 아래부터 텐트처럼 퍼짐
  if (y <= 0.2) return torsoR(y) + VEST_LOOSE + (0.2 - y) * 0.1;
  if (y <= 0.38) return torsoR(y) + VEST_LOOSE;
  return torsoR(y) + VEST_LOOSE - ((VEST_LOOSE - 0.008) * (Math.min(y, VEST_TOP) - 0.38)) / (VEST_TOP - 0.38);
};
/** 조끼 회전체 꼭짓점 높이 */
const VEST_YS = [-0.11, -0.075, 0, 0.08, 0.16, 0.2, 0.24, 0.3, 0.35, 0.38, 0.43, 0.478, VEST_TOP];
const VEST_D = DEPTH * 1.02;
/** 몸통 둘레 분할 (조끼·반사띠·벨트가 같은 각도로 맞물려 톱니가 안 생기게) */
let LATHE_SEG = 11;
const lathe = (pts: [number, number][], s = LATHE_SEG) => new THREE.LatheGeometry(V2(pts), s);

/** 조끼 겉면을 따라 붙는 조각: 높이 y마다 왼쪽 xl(y) ~ 오른쪽 xr(y) (V넥·테두리) */
function vestPatch(y0: number, y1: number, xl: (y: number) => number, xr: (y: number) => number, front: boolean, off = 0.004, cols = 1) {
  // 줄 높이: 고르게 + 조끼 회전체 꺾이는 높이 (그래야 조각이 조끼 겉면 아래로 파고들지 않음)
  const step = seg(2, 8);
  const ys = [...new Set([...Array.from({ length: step + 1 }, (_, j) => y0 + ((y1 - y0) * j) / step), ...VEST_YS.filter((v) => v > (cols > 1 || HI ? y0 : Math.max(y0, 0.4)) && v < y1)])].sort((a, b) => a - b);
  const n = ys.length - 1;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= n; j++) {
    const y = ys[j];
    const R = vestR(y) + off;
    // 넓은 조각은 가로로도 나눠야 가운데가 겉면 아래로 꺼지지 않음 (cols)
    for (let k = 0; k <= cols; k++) {
      const x = xl(y) + ((xr(y) - xl(y)) * k) / cols;
      const z = VEST_D * Math.sqrt(Math.max(R * R - x * x, 0));
      pos.push(x, y, front ? z : -z);
    }
  }
  const w = cols + 1;
  for (let j = 0; j < n; j++) {
    for (let k = 0; k < cols; k++) {
      const a = j * w + k;
      const b = a + w;
      if (front) idx.push(a, a + 1, b + 1, a, b + 1, b);
      else idx.push(a, b + 1, a + 1, a, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2)); // 다른 부품과 합치려면 uv가 있어야 함
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** 조끼 둘레 가로 띠 (겉면 경사 그대로) */
const vestBand = (y: number, h: number) =>
  lathe([
    [vestR(y - h / 2) + 0.004, y - h / 2],
    [vestR(y + h / 2) + 0.004, y + h / 2],
  ]);

/** 전체 키 (안전모 꼭대기 약 1.76m) */
const SCALE = 0.96;
// 팔다리 길이 (m, SCALE 전)
const UP = 0.29; // 위팔
const FORE = 0.255; // 아래팔 (팔꿈치 → 손목)
const THIGH = 0.33; // 아케이드 비율: 다리 짧게 (앱 주인 2026-11-23, 두 번 줄임)
const SHIN = 0.33;
const HIP_Y = 0.775;
const ANKLE_Y = 0.085;

const _t = new THREE.Vector3();
const _h = new THREE.Vector3();
const _e = new THREE.Vector3();
const _p = new THREE.Vector3();
const _x = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
/**
 * 2관절 IK: upper(어깨·엉덩이)에서 target(부모 좌표, upper 기준)까지 닿게.
 * 뼈는 -Y로 뻗는다. sign 1: 아래 마디가 +Z로 접힘(팔꿈치), -1: -Z로 접힘(무릎). pole 쪽으로 가운데 관절이 향함.
 */
function solve2(upper: THREE.Object3D, lower: THREE.Object3D, l1: number, l2: number, target: THREE.Vector3, pole: THREE.Vector3, sign: 1 | -1) {
  _t.copy(target);
  const d = THREE.MathUtils.clamp(_t.length(), Math.abs(l1 - l2) + 0.01, l1 + l2 - 1e-4);
  const cosI = THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1);
  const bend = Math.PI - Math.acos(cosI);
  lower.rotation.set(-sign * bend, 0, 0);
  _h.set(0, -l1 - l2 * Math.cos(bend), sign * l2 * Math.sin(bend)).normalize();
  _t.normalize();
  _q.setFromUnitVectors(_h, _t);
  _e.set(0, -l1, 0).applyQuaternion(_q);
  _e.addScaledVector(_t, -_e.dot(_t));
  _p.copy(pole).addScaledVector(_t, -pole.dot(_t));
  if (_e.lengthSq() > 1e-8 && _p.lengthSq() > 1e-8) {
    const ang = Math.atan2(_t.dot(_x.crossVectors(_e, _p)), _e.dot(_p));
    _q2.setFromAxisAngle(_t, ang);
    _q.premultiply(_q2);
  }
  upper.quaternion.copy(_q);
}

const smooth = (k: number) => k * k * (3 - 2 * k);
const ease = (cur: number, want: number, dt: number, rate: number) => cur + (want - cur) * (1 - Math.exp(-dt * rate));

type Act = 'none' | 'glance' | 'write' | 'check';

/** 감독위원 (또는 candidate: 앞 수험자 — 회색 작업복, 조끼 글자·완장·서류판 없음) */
export class Person {
  readonly root = new THREE.Group();
  readonly watch = new THREE.Group();
  /** 팔 들기 0~1 */
  raise = 0;
  raiseTarget = 0;
  /** 시작 준비 0~1: 호각을 입에 물고 초시계를 가슴 앞에 들어 엄지를 단추에 (앱 주인 2026-11-21) */
  ready = 0;
  readyTarget = 0;
  readonly whistle = new THREE.Group();
  private yaw = 0;
  private phase = Math.random() * 6;
  private rig = new THREE.Group();
  private hips = new THREE.Group();
  private spine = new THREE.Group();
  private chest = new THREE.Group(); // 숨쉬는 몸통 부품만
  private neck = new THREE.Group();
  private head = new THREE.Group();
  private arm: { sh: THREE.Group; el: THREE.Group; hand: THREE.Group; side: number; base: THREE.Vector3 }[] = [];
  private leg: { hip: THREE.Group; knee: THREE.Group; foot: THREE.Group; side: number }[] = [];
  private board = new THREE.Group();
  private pen = new THREE.Group();
  private miniWatch = new THREE.Group();
  private candidate: boolean;
  private hasWatch: boolean;
  // 평소 동작
  private act: Act = 'none';
  private actT = 0;
  private actLen = 0;
  private nextAct = 2 + Math.random() * 4;
  private glanceYaw = 0;
  private wWrite = 0;
  private wCheck = 0;
  private headYaw = 0;
  private headPitch = 0;
  // 걷기
  private lastPos = new THREE.Vector3();
  private lastT = -1;
  private walk = 0;
  private stride = 0;
  // 미리 계산한 손 자리 (허리 좌표)
  private gripL = new THREE.Vector3();
  private writeAt = new THREE.Vector3();
  private paperN = new THREE.Vector3();

  constructor(withWatch: boolean, candidate = false) {
    this.candidate = candidate;
    this.hasWatch = withWatch;
    this.root.name = candidate ? 'candidate' : 'examiner';
    HI = sceneryLevel() >= 1;
    LATHE_SEG = HI ? 16 : 10;
    const kit = new Kit();
    this.root.add(this.rig);
    this.rig.scale.setScalar(SCALE);
    this.rig.add(this.hips);
    this.hips.position.set(0, HIP_Y, 0);
    const pants = candidate ? 0x3a3f48 : C.pants;
    const vestC = candidate ? 0x5d6878 : C.vest;
    const hatC = candidate ? 0xffc23a : C.hat;

    // ── 골반: 엉덩이가 살짝 넓은 회전체 + 벨트·버클
    kit.add(this.hips, lathe([[0.13, -0.15], [0.15, -0.09], [0.16, -0.01], [0.163, 0.07]]), pants, 0.018, [0, 0, 0], [0, 0, 0], [1, 1, 0.76]);
    kit.add(this.hips, lathe([[0.166, 0.052], [0.168, 0.098]]), C.belt, 0, [0, 0, 0], [0, 0, 0], [1, 1, 0.77]);
    kit.add(this.hips, cube(0.05, 0.036, 0.014), C.clip, 0, [0, 0.075, 0.13]);

    // ── 다리: 엉덩이 → 무릎 → 발목 (발은 늘 바닥에 평평)
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.09, -0.05, 0);
      this.hips.add(hip);
      // 허벅지·종아리: 굵기가 줄어드는 캡슐 (무릎은 두 캡슐 끝이 겹쳐 둥글게)
      kit.add(hip, limb(0.092, 0.069, THIGH), pants, 0.016);
      if (HI) kit.add(hip, cube(0.026, 0.095, 0.085), pants, 0, [side * 0.083, -0.23, 0.004], [0, 0, side * 0.04]); // 건빵 주머니
      const knee = new THREE.Group();
      knee.position.set(0, -THIGH, 0);
      hip.add(knee);
      kit.add(knee, limb(0.069, 0.058, SHIN - 0.07), pants, 0.015);
      // 바짓단: 작업화 목을 살짝 덮음
      kit.add(knee, cyl(0.07, 0.077, 0.065, 10, true), pants, 0, [0, -SHIN + 0.045, 0.004]);
      const foot = new THREE.Group();
      foot.position.set(0, -SHIN, 0);
      knee.add(foot);
      // 작업화: 발목 목 + 앞코가 둥근 갑피(누운 캡슐) + 두꺼운 밑창
      kit.add(foot, cyl(0.064, 0.068, 0.07, 10, true), C.shoe, 0, [0, -0.005, -0.008]);
      const upper = new THREE.CapsuleGeometry(0.05, 0.14, seg(2, 3), seg(6, 10)).rotateX(Math.PI / 2);
      kit.add(foot, upper, C.shoe, 0.012, [0, -0.034, 0.052], [0, 0, 0], [1.1, 0.76, 1]);
      kit.add(foot, cube(0.118, 0.024, 0.272), C.sole, 0, [0, -0.073, 0.05]);
      this.leg.push({ hip, knee, foot, side });
    }

    // ── 허리 위: 셔츠 몸통 + 조끼
    this.hips.add(this.spine);
    this.spine.position.set(0, 0.1, 0); // 허리 길게 (앱 주인 2026-11-23)
    this.spine.add(this.chest);
    kit.add(this.chest, lathe(TORSO), C.shirt, 0.016, [0, 0, 0], [0, 0, 0], [1, 1, DEPTH]);
    const vestPts = VEST_YS.map((y): [number, number] => [vestR(y), y]);
    kit.add(this.chest, lathe(vestPts), vestC, 0.012, [0, 0, 0], [0, 0, 0], [1, 1, VEST_D]);
    // V넥: 조끼 앞을 V로 파 셔츠가 보이게 + 남색 테두리 (조끼가 민소매 티처럼 안 보이게)
    const VY0 = 0.33;
    const VY1 = VEST_TOP;
    const vx = (y: number) => (0.064 * (y - VY0)) / (VY1 - VY0);
    kit.add(this.chest, vestPatch(VY0 - 0.006, VY1, (y) => -vx(y) - 0.006, (y) => vx(y) + 0.006, true, 0.005, seg(2, 4)), C.shirt, 0);
    kit.add(this.chest, vestPatch(VY0 - 0.012, VY1, (y) => -vx(y) - 0.011, (y) => -vx(y) + 0.001, true, 0.008, seg(1, 2)), C.trim, 0);
    kit.add(this.chest, vestPatch(VY0 - 0.012, VY1, (y) => vx(y) - 0.001, (y) => vx(y) + 0.011, true, 0.008, seg(1, 2)), C.trim, 0);
    // 아랫단 테두리
    if (HI) kit.add(this.chest, lathe([[vestR(-0.11) + 0.004, -0.11], [vestR(-0.082) + 0.004, -0.082]]), C.trim, 0, [0, 0, 0], [0, 0, 0], [1, 1, VEST_D]);
    // 셔츠 깃: 목둘레를 감싸는 둥근 깃 (각진 조각 대신 고리 하나)
    kit.add(this.chest, new THREE.TorusGeometry(0.064, 0.017, seg(2, 5), seg(8, 14)), C.shirt, 0, [0, 0.482, 0.004], [Math.PI / 2 - 0.12, 0, 0], [1, 0.82, 1]);
    // 반사띠: 커진 조끼 아래쪽 절반에 가로 두 줄 + 어깨에서 아랫단까지 세로 두 줄 (조끼가 퍼지는 만큼 바깥으로 벌어짐)
    for (const by of [0.04, 0.17]) kit.add(this.chest, vestBand(by, 0.036), C.stripe, 0, [0, 0, 0], [0, 0, 0], [1, 1, VEST_D]);
    for (const sx of [-1, 1]) {
      const sxc = (y: number) => sx * (0.105 + Math.max(0, 0.2 - y) * 0.2);
      for (const fr of [true, false]) kit.add(this.chest, vestPatch(-0.095, 0.44, (y) => sxc(y) - 0.015, (y) => sxc(y) + 0.015, fr, seg(0.008, 0.004)), C.stripe, 0);
    }
    const front = (y: number) => vestR(y) * VEST_D;
    kit.add(this.chest, vestPatch(-0.1, VY0, () => -0.006, () => 0.006, true, 0.006), C.trim, 0); // 지퍼: 퍼진 앞면을 따라
    if (HI) {
      // 아래 주머니 둘 (덮개는 조끼색이라 그리기 호출 그대로)
      for (const sx of [-1, 1]) {
        kit.add(this.chest, cube(0.07, 0.065, 0.014), C.trim, 0, [sx * 0.075, -0.05, front(-0.05) + 0.003]);
        kit.add(this.chest, cube(0.074, 0.016, 0.02), vestC, 0, [sx * 0.075, -0.014, front(-0.014) + 0.005]);
      }
    }
    if (!candidate) {
      // 글자: 등 '감독위원' + 왼가슴 '감독' (한 덩어리, 글자 한 장)
      const back = new THREE.PlaneGeometry(0.19, 0.06); // 등 세로 띠 사이에 들어가게
      const uvB = back.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uvB.count; i++) uvB.setY(i, 0.5 + uvB.getY(i) * 0.5);
      back.rotateY(Math.PI).translate(0, 0.3, -front(0.3) - 0.014);
      const chestX = 0.14;
      const chestY = 0.31;
      const R = vestR(chestY) + 0.006;
      const cz = VEST_D * Math.sqrt(R * R - chestX * chestX);
      const yaw = Math.atan2(chestX, cz / (VEST_D * VEST_D));
      const tag = new THREE.PlaneGeometry(0.058, 0.029);
      const uvT = tag.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uvT.count; i++) uvT.setXY(i, 0.22 + uvT.getX(i) * 0.56, uvT.getY(i) * 0.5);
      tag.rotateY(yaw).translate(chestX, chestY, cz + 0.004);
      const txt = new THREE.Mesh(mergeGeometries([back, tag]), new THREE.MeshBasicMaterial({ map: vestText(), alphaTest: 0.5 }));
      this.chest.add(txt);
    }

    // ── 목·머리 (아케이드 비율: 머리를 처음부터 조금 크게)
    this.spine.add(this.neck);
    this.neck.position.set(0, 0.49, 0.0);
    kit.add(this.neck, cyl(0.046, 0.053, 0.12, 10), C.skin, 0, [0, 0.04, 0]);
    this.neck.add(this.head);
    this.head.position.set(0, 0.08, 0.008);
    this.head.rotation.order = 'YXZ';
    this.head.scale.setScalar(1.34); // 머리 크게 (안전모 포함)
    const H = this.head;
    // 머리통: 턱이 갸름한 달걀형 회전체 (공 두 개 겹친 얼룩 대신 한 덩어리)
    const SKULL: [number, number][] = [
      [0.0, -0.026],
      [0.05, -0.022],
      [0.076, -0.004],
      [0.092, 0.014],
      [0.103, 0.045],
      [0.106, 0.088],
      [0.108, 0.125],
      [0.099, 0.16],
      [0.074, 0.19],
      [0.036, 0.205],
      [0.0, 0.21],
    ];
    const hs = seg(10, 18);
    kit.add(H, new THREE.LatheGeometry(V2(HI ? SKULL : SKULL.filter((_, i) => i !== 1 && i !== 3 && i !== 9)), hs), C.skin, 0.016, [0, 0, 0.012], [0, 0, 0], [0.95, 1, 1]); // 볼이 통통한 둥근 얼굴
    // 뒷머리·옆머리 (짧게 깎음): 머리통 뒤쪽만 조금 크게
    const hairPts = SKULL.filter(([, y]) => y > 0.02 && y <= 0.16) // 위쪽은 안전모 속이라 뺌
     .map(([r, y]): [number, number] => [r * 1.045 + 0.002, y]);
    kit.add(H, new THREE.LatheGeometry(V2(hairPts), hs, Math.PI / 2 + 0.15, Math.PI - 0.3), C.hair, 0, [0, 0, 0.012], [0, 0, 0], [0.95, 1, 1]);
    // 앞머리 (안전모 챙 밑으로 살짝) · 구레나룻: 머리를 넣어 민머리 마네킹처럼 안 보이게
    kit.add(H, new THREE.LatheGeometry(V2([[0.113, 0.11], [0.112, 0.126]]), seg(6, 10), -1.05, 2.1), C.hair, 0, [0, 0, 0.012], [0, 0, 0], [0.95, 1, 1]);
    for (const x of [-1, 1]) kit.add(H, cube(0.014, 0.05, 0.03), C.hair, 0, [x * 0.1, 0.09, 0.03], [0, x * 0.25, 0]);
    // 귀·코
    if (HI) for (const x of [-1, 1]) kit.add(H, ball(1, 5, 4), C.skin, 0, [x * 0.1, 0.075, 0.004], [0, 0, 0], [0.016, 0.03, 0.022]);
    if (HI) kit.add(H, ball(1, 5, 4), C.skin, 0, [0, 0.068, 0.118], [0, 0, 0], [0.021, 0.02, 0.02]);
    // 눈·눈썹·입: 머리카락색 하나로 (그리기 호출 늘리지 않게)
    for (const x of [-1, 1]) {
      kit.add(H, HI ? ball(1, 5, 4) : cube(2, 2, 2), C.hair, 0, [x * 0.037, 0.093, 0.108], [0, 0, 0], HI ? [0.013, 0.017, 0.008] : [0.009, 0.012, 0.005]);
      kit.add(H, cube(0.036, 0.009, 0.01), C.hair, 0, [x * 0.038, 0.107, 0.106], [0, x * 0.3, -x * 0.1]);
    }
    // 웃는 입: 아래로 휜 호 (진지한 일자 입 대신)
    kit.add(H, new THREE.TorusGeometry(0.024, 0.0045, seg(2, 3), seg(6, 8), Math.PI).rotateZ(Math.PI), C.hair, 0, [0, 0.042, 0.1], [-0.25, 0, 0]);
    // 호각 (시작 준비 때만 입에)
    H.add(this.whistle);
    kit.add(this.whistle, cyl(0.016, 0.016, 0.03, 10), 0x22242a, 0.006, [0, 0.032, 0.13], [0, 0, Math.PI / 2]);
    kit.add(this.whistle, cube(0.016, 0.012, 0.035), 0x22242a, 0, [0, 0.034, 0.112]);
    this.whistle.visible = false;
    // 안전모: 둥근 돔 + 정수리 능선 3줄(앞뒤로 모임) + 둘레 테두리 + 큰 앞챙 + 앞 마크 + 턱끈
    const HB = 0.116; // 모자 아래 둘레 높이
    kit.add(H, lathe([[0.136, 0], [0.138, 0.016], [0.133, 0.05], [0.116, 0.088], [0.085, 0.116], [0.044, 0.131], [0, 0.135]], seg(10, 18)), hatC, 0.014, [0, HB, 0.006], [0, 0, 0], [0.95, 1, 1.1]);
    for (const tilt of [0]) {
      const rib = new THREE.TorusGeometry(0.132, HI ? 0.011 : 0.009, seg(3, 4), seg(8, 14), Math.PI).rotateY(Math.PI / 2).rotateZ(tilt);
      kit.add(H, rib, C.hatRib, 0, [0, HB, 0.006], [0, 0, 0], [0.95, 1.0, 1.1]);
    }
    kit.add(H, new THREE.TorusGeometry(0.139, 0.009, seg(3, 4), seg(10, 15)).rotateX(Math.PI / 2), hatC, 0.006, [0, HB + 0.004, 0.006], [0, 0, 0], [0.95, 0.7, 1.1]);
    kit.add(H, new THREE.CylinderGeometry(0.152, 0.158, 0.012, seg(8, 14), 1, false, -0.95, 1.9), hatC, 0.008, [0, HB + 0.004, 0.006], [-0.1, 0, 0], [0.95, 1, 1.42]);
    kit.add(H, cyl(0.124, 0.124, 0.026, 14, true), C.hatBand, 0, [0, HB + 0.006, 0.006], [0, 0, 0], [0.95, 1, 1.09]);
    if (HI && !candidate) {
      // 앞 마크 (초록 원) · 턱끈 (귀에서 턱 아래로)
      kit.add(H, cyl(0.024, 0.024, 0.008, 12), C.hatMark, 0, [0, HB + 0.052, 0.006 + 0.131 * 1.1 + 0.012], [Math.PI / 2 - 0.42, 0, 0]);
      kit.add(H, new THREE.TorusGeometry(0.102, 0.0045, 3, 14, Math.PI).rotateZ(Math.PI), C.hatBand, 0, [0, 0.085, 0.022], [0, 0, 0], [0.93, 1.12, 1]);
    }

    // ── 팔: 어깨 → 위팔 → 팔꿈치 → 아래팔 → 손목·손
    for (const side of [-1, 1]) {
      const sh = new THREE.Group();
      const base = new THREE.Vector3(side * 0.148, 0.33, -0.008); // 어깨 낮고 좁게
      sh.position.copy(base);
      this.spine.add(sh);
      kit.add(sh, limb(0.066, 0.054, UP), C.shirt, 0.013);
      if (side === 1 && !candidate) kit.add(sh, cyl(0.068, 0.066, 0.066, 12, true), C.band, 0, [0, -0.1, 0]);
      const el = new THREE.Group();
      el.position.set(0, -UP, 0);
      sh.add(el);
      // 소매를 팔꿈치까지 걷음: 접힌 소매 + 맨 아래팔
      kit.add(el, cyl(0.062, 0.06, 0.05, 12, true), C.shirt, 0.01, [0, -0.012, 0]);
      kit.add(el, limb(0.047, 0.04, FORE - 0.025), C.skin, 0.012);
      const hand = new THREE.Group();
      hand.position.set(0, -FORE, 0);
      el.add(hand);
      // 손 (조금 크게: 손짓이 읽히게): 손바닥 + 모은 네 손가락 + 엄지 (손바닥이 몸 쪽)
      const p = -side;
      kit.add(hand, ball(1, 6, 5), C.skin, 0.008, [0, -0.046, 0.002], [0, 0, 0], [0.025, 0.052, 0.045]);
      kit.add(hand, ball(1, 6, 4), C.skin, 0.006, [p * 0.009, -0.1, 0.0], [0, 0, p * 0.4], [0.02, 0.038, 0.04]);
      if (HI) kit.add(hand, ball(1, 5, 4), C.skin, 0.005, [p * 0.013, -0.056, 0.04], [-0.55, 0, p * 0.35], [0.015, 0.036, 0.015]);
      this.arm.push({ sh, el, hand, side, base });
    }

    // ── 서류판 (감독위원 왼손): 배 앞, 위쪽이 살짝 앞으로 기울어 종이가 눈을 향함
    if (!candidate) {
      this.spine.add(this.board);
      this.board.position.set(0.1, 0.07, 0.26); // 큰 조끼 앞으로
      this.board.rotation.set(0.5, Math.PI + 0.35, -0.1);
      kit.add(this.board, cube(0.23, 0.31, 0.014), C.board, 0.01);
      kit.add(this.board, cube(0.2, 0.26, 0.004), C.paper, 0, [0, -0.015, 0.009]);
      kit.add(this.board, cube(0.08, 0.03, 0.02), C.clip, 0, [0, 0.15, 0.012]);
      this.board.updateMatrix();
      const m = this.board.matrix;
      this.gripL.set(-0.118, -0.04, 0.0).applyMatrix4(m);
      this.writeAt.set(0.02, -0.01, 0.012).applyMatrix4(m);
      this.paperN.set(0, 0, 1).transformDirection(m);
      // 볼펜 (오른손, 적을 때만)
      const rh = this.arm[0].hand;
      rh.add(this.pen);
      kit.add(this.pen, cyl(0.006, 0.005, 0.13, 6), C.pen, 0, [0.01, -0.075, 0.044], [0.9, 0, 0]);
      this.pen.visible = false;
    }

    // ── 오른손 초시계 (시간 감독관만): 들 때 보이는 큰 것 + 평소 손에 쥔 작은 것
    const rh = this.arm[0].hand;
    kit.add(this.watch, cyl(0.055, 0.055, 0.028, 14), C.watch, 0.01, [0, 0, 0], [Math.PI / 2, 0, 0]);
    kit.add(this.watch, cube(0.02, 0.03, 0.02), C.watch, 0, [0, 0.068, 0]);
    kit.add(this.watch, cyl(0.045, 0.045, 0.004, 10, true), C.paper, 0, [0, 0, 0.015], [Math.PI / 2, 0, 0]);
    this.watch.position.set(0, -0.12, 0.022);
    this.watch.visible = false;
    rh.add(this.watch);
    if (withWatch) {
      rh.add(this.miniWatch);
      kit.add(this.miniWatch, cyl(0.033, 0.033, 0.016, 8), C.watch, 0.006, [0.04, -0.06, 0.009], [0, 0, Math.PI / 2]);
      kit.add(this.miniWatch, cyl(0.026, 0.026, 0.004, 8, true), C.paper, 0, [0.05, -0.06, 0.009], [0, 0, Math.PI / 2]);
    }
    kit.build();
    this.pose(0, 0);
  }

  /** 바로 그쪽을 보게 (처음 서 있을 때) */
  snap(look: THREE.Vector3) {
    this.yaw = Math.atan2(look.x - this.root.position.x, look.z - this.root.position.z);
    this.root.rotation.y = this.yaw;
  }

  update(dt: number, t: number, look: THREE.Vector3) {
    // 지켜보는 쪽으로 천천히 몸을 돌림 (고개가 먼저 돌아감)
    const want = Math.atan2(look.x - this.root.position.x, look.z - this.root.position.z);
    let d = want - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * (1 - Math.exp(-dt * 1.5));
    this.root.rotation.y = this.yaw;
    const rest = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
    this.raise += (this.raiseTarget - this.raise) * (1 - Math.exp(-dt * 7));
    this.ready += (this.readyTarget - this.ready) * (1 - Math.exp(-dt * 5));
    // 걷기: 실제 이동 속도로 판단
    if (this.lastT >= 0 && t > this.lastT) {
      const moved = Math.hypot(this.root.position.x - this.lastPos.x, this.root.position.z - this.lastPos.z);
      const v = moved / (t - this.lastT);
      this.walk = ease(this.walk, v > 0.25 ? 1 : 0, t - this.lastT, 6);
      this.stride += (moved / 1.25) * Math.PI * 2;
    }
    this.lastT = t;
    this.lastPos.copy(this.root.position);
    this.think(dt);
    this.pose(t, THREE.MathUtils.clamp(rest * 0.8, -0.7, 0.7));
  }

  /** 가끔 하는 일 고르기: 둘러보기 · 서류판에 적기 · 초시계 보기 */
  private think(dt: number) {
    const busy = this.raiseTarget > 0 || this.raise > 0.05 || this.readyTarget > 0 || this.ready > 0.05 || this.walk > 0.3;
    if (busy) {
      this.act = 'none';
      this.nextAct = Math.max(this.nextAct, 3);
    }
    this.actT += dt;
    if (this.act === 'none') {
      this.nextAct -= dt;
      if (this.nextAct <= 0 && !busy) {
        const r = Math.random();
        const tool: Act = this.hasWatch ? 'check' : this.candidate ? 'glance' : 'write';
        this.act = r < 0.55 ? 'glance' : tool;
        this.actT = 0;
        this.actLen = this.act === 'glance' ? 1.4 + Math.random() * 1.4 : this.act === 'write' ? 2.6 + Math.random() * 1.6 : 1.8 + Math.random() * 0.8;
        this.glanceYaw = (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.4);
      }
    } else if (this.actT >= this.actLen) {
      this.act = 'none';
      this.nextAct = 3 + Math.random() * 5;
    }
    this.wWrite = ease(this.wWrite, this.act === 'write' ? 1 : 0, dt, 4);
    this.wCheck = ease(this.wCheck, this.act === 'check' ? 1 : 0, dt, 4);
    const glance = this.act === 'glance' ? this.glanceYaw : 0;
    const wantYaw = glance + this.wWrite * 0.12 - this.wCheck * 0.15;
    const wantPitch = this.wWrite * 0.55 + this.wCheck * 0.45 + (this.act === 'glance' ? 0.06 : 0);
    this.headYaw = ease(this.headYaw, wantYaw, dt, 3.2);
    this.headPitch = ease(this.headPitch, wantPitch, dt, 3.2);
  }

  /** 시간 t의 자세 (lead: 몸보다 먼저 돌아간 고개) */
  private pose(t: number, lead: number) {
    const ph = this.phase;
    const raise = smooth(THREE.MathUtils.clamp(this.raise, 0, 1));
    const walk = this.walk;
    // 숨: 약 4.2초 한 번, 가슴이 앞뒤로 부풀고 어깨가 살짝 오름
    const br = Math.sin((t * Math.PI * 2) / 4.2 + ph);
    this.chest.scale.set(1 + 0.006 * br, 1 + 0.004 * br, 1 + 0.018 * br);
    // 체중 옮기기: 약 11초 주기로 한쪽 다리에 오래 머묾 (걸을 땐 없음)
    const sw = Math.tanh(2.4 * Math.sin((t * Math.PI * 2) / 11 + ph * 1.7)) / Math.tanh(2.4);
    const shift = sw * (1 - walk) * (1 - 0.6 * raise);
    this.hips.position.set(0.024 * shift, HIP_Y - 0.008 * Math.abs(shift) - 0.012 * walk, 0);
    this.hips.rotation.set(0, 0.05 * shift, 0.04 * shift);
    this.spine.rotation.set(-0.035 + 0.06 * walk - 0.04 * raise, -0.03 * shift, -0.06 * shift);
    this.neck.rotation.set(-0.01 * br, 0, 0.02 * shift);
    // 고개: 버킷 쪽으로 먼저 + 둘러보기 + 적기·초시계 볼 때 숙임
    const rd = smooth(THREE.MathUtils.clamp(this.ready, 0, 1));
    this.head.rotation.set(this.headPitch * (1 - raise) * (1 - rd) - 0.05 * raise, lead + this.headYaw * (1 - raise), 0.04 * shift);

    // 다리: 발은 땅에 고정 (걸을 땐 앞뒤로)
    const s = this.stride;
    for (const L of this.leg) {
      const free = shift * L.side < 0 ? Math.abs(shift) : 0; // 체중 안 실린 다리
      const ws = Math.sin(s + (L.side > 0 ? 0 : Math.PI));
      const lift = Math.max(0, Math.cos(s + (L.side > 0 ? 0 : Math.PI))) * 0.07 * walk;
      _ank.set(L.side * 0.112, ANKLE_Y + lift + 0.012 * free, 0.035 * free + 0.2 * ws * walk);
      // 허리 좌표 → 엉덩이 기준
      _ank.sub(this.hips.position).applyQuaternion(_qi.copy(this.hips.quaternion).invert()).sub(L.hip.position);
      _pole.set(L.side * 0.15, 0, 1);
      solve2(L.hip, L.knee, THIGH, SHIN, _ank, _pole, -1);
      // 발은 바닥에 평평, 앞코는 살짝 바깥
      L.knee.updateMatrix();
      _qa.copy(this.hips.quaternion).multiply(L.hip.quaternion).multiply(L.knee.quaternion).invert();
      _qb.setFromEuler(_eu.set(0, L.side * 0.14, 0));
      L.foot.quaternion.copy(_qa.multiply(_qb));
    }

    // 팔
    for (const A of this.arm) {
      A.sh.position.copy(A.base);
      A.sh.position.y += 0.004 * br + 0.035 * raise * (A.side < 0 ? 1 : 0);
      const swing = Math.sin(s + (A.side > 0 ? Math.PI : 0)) * 0.13 * walk;
      // 편히 내린 팔: 팔꿈치 살짝 굽고 손은 허벅지 옆 조금 앞
      _tgt.set(A.side * 0.14, -0.475, 0.085 + swing); // 퍼진 조끼 옆으로 팔이 비스듬히 (삼각형 실루엣)
      _pole.set(A.side * 0.35, -0.1, -1);
      _wr.set(0, 0, 0);
      if (A.side > 0 && !this.candidate) {
        // 왼손: 서류판 쥠 (걸을 때도)
        _tgt.copy(this.gripL).add(_off.set(0.03, -0.012, -0.075)).sub(A.base);
        _pole.set(0.7, -1, -0.5);
        _wr.set(-0.15, 0.25, -0.2);
      } else if (A.side < 0) {
        // 오른손: 적기 / 초시계 보기 (평소)
        if (this.wWrite > 0.001) {
          const sc = Math.sin(t * 14) * 0.012 + Math.sin(t * 2.3) * 0.02;
          _w.copy(this.writeAt).addScaledVector(this.paperN, 0.05).add(_off.set(-0.05 + sc, -0.02, -0.05)).sub(A.base);
          _tgt.lerp(_w, this.wWrite);
          _pole.lerp(_off.set(-0.6, -1, -0.2), this.wWrite);
          _wr.set(0.2 * this.wWrite, 0, -0.5 * this.wWrite);
        }
        if (this.wCheck > 0.001) {
          _w.set(-0.06, 0.26, 0.3).sub(A.base);
          _tgt.lerp(_w, this.wCheck);
          _pole.lerp(_off.set(-0.5, -1, -0.3), this.wCheck);
          _wr.set(0, -1.6 * this.wCheck, 0); // 손바닥(초시계)이 얼굴 쪽
        }
        // 시작 준비: 초시계를 가슴 앞에, 화면(얼굴)이 위로 오게 들고 엄지를 단추에
        if (rd > 0.001) {
          _w.set(-0.16, 0.3, 0.32).sub(A.base);
          _tgt.lerp(_w, rd);
          _pole.lerp(_off.set(-0.6, -1, -0.2), rd);
          _wr.lerp(_off.set(-0.2, -1.1, 0), rd);
        }
        // 실격 신호: 어깨부터 앞옆으로 들어 올림 (가는 길에 팔꿈치가 굽었다 펴짐)
        if (raise > 0.001) {
          const len0 = _tgt.length();
          _dir.copy(_tgt).normalize();
          _up.set(-0.05, 0.99, 0.07).normalize(); // 어깨가 낮아져서 더 곧게 들어야 안전모 위로
          _qa.setFromUnitVectors(_dir, _up);
          _qb.identity().slerp(_qa, raise);
          const len = THREE.MathUtils.lerp(len0, 0.535, raise) - Math.sin(Math.PI * raise) * 0.12;
          _tgt.copy(_dir).applyQuaternion(_qb).multiplyScalar(len);
          _pole.lerp(_off.set(-1, 0.1, 0.35), raise);
          _wr.lerp(_off.set(0, 0, 0), raise);
        }
      }
      solve2(A.sh, A.el, UP, FORE, _tgt, _pole, 1);
      A.hand.rotation.set(_wr.x, _wr.y, _wr.z);
    }
    this.pen.visible = this.wWrite > 0.3;
    this.miniWatch.visible = !this.watch.visible;
    this.whistle.visible = rd > 0.3;
  }
}
const _ank = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _tgt = new THREE.Vector3();
const _off = new THREE.Vector3();
const _w = new THREE.Vector3();
const _wr = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3();
const _qi = new THREE.Quaternion();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _eu = new THREE.Euler();

export class ExaminerView {
  readonly group = new THREE.Group();
  readonly people: Person[] = [];
  /** 시간을 재는 감독관 번호 */
  readonly timer = 2;
  private look = new THREE.Vector3();
  private moves = new Map<number, { from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number }>();
  /** 사람 i만 따로 바라볼 곳 (없으면 버킷) */
  private lookAt = new Map<number, THREE.Vector3>();
  constructor(spots: [number, number][]) {
    spots.forEach(([x, z], i) => {
      const p = new Person(i === this.timer);
      p.root.position.set(x, 0, z);
      this.people.push(p);
      this.group.add(p.root);
    });
  }
  /** 버킷을 지켜봄 */
  update(dt: number, t: number, bucket: THREE.Vector3) {
    this.look.copy(bucket);
    this.people.forEach((p, i) => {
      const m = this.moves.get(i);
      if (m) {
        // 걸어서 자리 옮김: 가는 쪽을 보며 (살짝 출렁)
        m.t = Math.min(m.dur, m.t + dt);
        const k = m.t / m.dur;
        const e = k * k * (3 - 2 * k);
        p.root.position.lerpVectors(m.from, m.to, e);
        p.root.position.y = Math.abs(Math.sin(m.t * 9)) * 0.02;
        p.update(dt * 3, t, m.to);
        if (m.t >= m.dur) {
          p.root.position.y = 0;
          this.moves.delete(i);
        }
        return;
      }
      p.update(dt, t, this.lookAt.get(i) ?? this.look);
    });
  }
  /** 사람 i를 (x, z)로 dur초 동안 걸어가게 */
  moveTo(i: number, x: number, z: number, dur: number) {
    const p = this.people[i];
    this.moves.set(i, { from: p.root.position.clone(), to: new THREE.Vector3(x, 0, z), t: 0, dur });
  }
  /** 사람 i가 처음부터 그곳을 보고 서 있게 (계속 봄) */
  face(i: number, at: THREE.Vector3) {
    this.people[i].snap(at);
    this.lookAt.set(i, at.clone());
  }
  /** 사람 i가 바라볼 곳 (null이면 다시 버킷) */
  watchPoint(i: number, at: THREE.Vector3 | null) {
    if (at) this.lookAt.set(i, at.clone());
    else this.lookAt.delete(i);
  }
  /** 팔 내림 */
  lower(i: number) {
    const p = this.people[i];
    p.raiseTarget = 0;
    p.watch.visible = false;
  }
  /** 새 판: 모두 팔 내리고 준비 자세도 풂 (다시 하기에서 지난 판의 실격 신호가 남지 않게) */
  reset() {
    this.people.forEach((p, i) => {
      this.lower(i);
      p.readyTarget = 0;
    });
  }
  /** 치울 때: 합친 지오메트리 반납 (재질은 toon() 캐시라 그대로) */
  dispose() {
    this.group.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.dispose());
  }
  nearest(at: { x: number; z: number }): number {
    let best = 0;
    let bd = Infinity;
    this.people.forEach((p, i) => {
      const d = Math.hypot(p.root.position.x - at.x, p.root.position.z - at.z);
      if (d < bd) (bd = d), (best = i);
    });
    return best;
  }
  /** 실격 신호: 팔을 번쩍 (시간 초과면 초시계를 든 손) */
  signal(i: number, watch = false) {
    const p = this.people[i];
    p.raiseTarget = 1;
    p.watch.visible = watch;
  }
  /** 사람 i를 (x, z)에 바로 세움 (걷지 않음) */
  place(i: number, x: number, z: number) {
    this.moves.delete(i);
    this.people[i].root.position.set(x, 0, z);
  }
  /** 시작 준비: 호각을 물고 초시계를 누를 준비 (false면 내림) */
  ready(i: number, on: boolean) {
    const p = this.people[i];
    p.readyTarget = on ? 1 : 0;
    p.watch.visible = on;
  }
  /** 사람 i의 얼굴 높이 위치 (연출 카메라 기준점: 예전 값 그대로) */
  headOf(i: number, out: THREE.Vector3) {
    return out.copy(this.people[i].root.position).setY(1.395);
  }
}
