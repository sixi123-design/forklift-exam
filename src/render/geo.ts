/**
 * 모델링 도우미 (굴착앱 excavatorView.ts의 검증된 도우미를 옮김) + 재질별 묶음(Bag).
 * 같은 색 부품은 한 메시로 합쳐 드로우콜을 줄인다 (저가폰).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toonMachine } from './toon';

/** mergeGeometries 호환: position·normal·uv만 남김 */
export function clean(g: THREE.BufferGeometry) {
  const n = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') n.deleteAttribute(k);
  if (!n.getAttribute('uv')) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.getAttribute('position').count * 2), 2));
  if (!n.getAttribute('normal')) n.computeVertexNormals();
  return n;
}

export const boxG = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** 모서리를 깎은 상자 (b: 깎는 폭). 날 선 상자는 장난감처럼 보인다. seg: 깎은 면 단수 */
export function bevelBox(w: number, h: number, d: number, x: number, y: number, z: number, b = 0.03, seg = 2) {
  b = Math.min(b, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
  const hw = w / 2 - b;
  const hh = h / 2 - b;
  const sh = new THREE.Shape([new THREE.Vector2(-hw, -hh), new THREE.Vector2(hw, -hh), new THREE.Vector2(hw, hh), new THREE.Vector2(-hw, hh)]);
  const g = new THREE.ExtrudeGeometry(sh, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: seg, curveSegments: 1 });
  return g.translate(x, y, z - (d - 2 * b) / 2);
}

/** xy 평면 윤곽을 z 방향 두께 d로 (z 중심 zc), b > 0이면 모서리 깎음 */
export function extrudeXY(pts: [number, number][], d: number, zc = 0, b = 0, seg = 2) {
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: d - 2 * b,
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: seg,
    curveSegments: 6,
  });
  return g.translate(0, 0, zc - (d - 2 * b) / 2);
}

/** 평면(x, z) 윤곽을 y 방향 높이로 (y0 ~ y1). 카운터웨이트처럼 위에서 본 모양이 중요한 덩어리 */
export function extrudeXZ(pts: [number, number][], y0: number, y1: number, b = 0, seg = 2) {
  // xy 평면에서 (x, −z)로 그린 뒤 x축으로 −90° 돌리면 y가 위로
  const g = extrudeXY(
    pts.map(([x, z]) => [x, -z]),
    y1 - y0,
    0,
    b,
    seg,
  );
  return g.rotateX(-Math.PI / 2).translate(0, (y0 + y1) / 2, 0);
}

/** 두 점 사이 원통 봉 */
export function barG(a: [number, number, number], b: [number, number, number], r = 0.025, seg = 12) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  return new THREE.CylinderGeometry(r, r, d.length(), seg)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()))
    .translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
}

/** 두 점 사이 각관 (사각 단면 w×d, 단면 방향은 up 기준) */
export function beamG(a: [number, number, number], b: [number, number, number], w: number, d: number, bevel = 0.008) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const g = bevelBox(w, len, d, 0, 0, 0, bevel, 1);
  g.translate(0, 0, 0);
  const dir = B.clone().sub(A).normalize();
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
  return g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
}

/** 관 (호스·배선): 점들을 지나는 곡선 */
export function tubeG(pts: [number, number, number][], r = 0.015, seg = 20) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(curve, seg, r, 6, false);
}

/**
 * 타이어: 옆면이 둥근 어깨로 이어지는 회전체 (z축). 평평한 원통은 장난감 바퀴처럼 보였다 (굴착앱).
 * r 바깥 반지름, w 폭, ri 림 쪽 안 반지름
 */
export function tireG(r: number, w: number, ri: number, seg = 40) {
  const h = w / 2;
  const sh = Math.min(h * 0.7, 0.06);
  const pts: THREE.Vector2[] = [new THREE.Vector2(ri, -h * 0.82)];
  pts.push(new THREE.Vector2(ri + (r - sh - ri) * 0.5, -h * 0.97), new THREE.Vector2(r - sh, -h));
  for (let i = 1; i < 5; i++) {
    const a = -Math.PI / 2 + (i / 5) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - sh + sh * Math.cos(a), -h + sh + sh * Math.sin(a)));
  }
  const n = pts.length;
  for (let i = n - 1; i >= 0; i--) pts.push(new THREE.Vector2(pts[i].x, -pts[i].y));
  return new THREE.LatheGeometry(pts, seg).rotateX(Math.PI / 2);
}

/** z축 원통 */
export const cylZ = (r: number, w: number, x: number, y: number, z = 0, seg = 20) => new THREE.CylinderGeometry(r, r, w, seg).rotateX(Math.PI / 2).translate(x, y, z);
/** y축 원통 */
export const cylY = (r: number, h: number, x: number, y: number, z = 0, seg = 16) => new THREE.CylinderGeometry(r, r, h, seg).translate(x, y, z);

/** 색별로 형상을 모아 색마다 메시 하나로 */
export class Bag {
  private m = new Map<number, THREE.BufferGeometry[]>();
  add(color: number, ...g: THREE.BufferGeometry[]) {
    let a = this.m.get(color);
    if (!a) this.m.set(color, (a = []));
    for (const x of g) a.push(clean(x));
    return this;
  }
  /** 모은 것을 parent에 붙임. 붙인 메시 목록 */
  build(parent: THREE.Object3D, edge = true): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [color, gs] of this.m) {
      if (!gs.length) continue;
      const g = mergeGeometries(gs);
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, toonMachine(color, false, edge));
      mesh.castShadow = false;
      parent.add(mesh);
      out.push(mesh);
    }
    this.m.clear();
    return out;
  }
}
