/**
 * 배경 품질 단계 = 화질 단계 (0 부드럽게 · 1 보통 · 2 선명하게). 판을 만들 때 읽으니 바뀌면 다음 판부터.
 * 판정·코스(선·정지선·주차구역)는 이 값과 무관 — 눈에 보이는 배경만 바뀐다.
 *
 * - 0 (저가폰): 곁가지 소품을 빼고, 면이 적은 모양, 접지 그늘 없음. 일부러 가볍고 거칠게 (앱 주인 2026-11-22)
 * - 1 이상: 매끈한 모양(면 2~4배) + 나무·건물 밑동 접지 그늘. 보통 폰은 삼각형 여유가 커서(최대 7만, 20만 안팎 무난) 여기에 쓴다
 */
import * as THREE from 'three';

let level: 0 | 1 | 2 = 1;
export const setSceneryLevel = (v: 0 | 1 | 2) => {
  level = v;
};
export const sceneryLevel = () => level;
/** 저가폰: 곁가지 소품 뺌 */
export const sceneryLite = () => level === 0;

// ---------- 접지 그늘: 나무·건물 밑동에 바닥으로 번지는 옅은 그늘 (실시간 그림자 없이 '땅에 서 있다'를 읽히게) ----------
type Shade = [x: number, z: number, rx: number, rz: number, ry: number];
let sink: Shade[] | null = null;
/** 이제부터 tree·건물이 그늘 자리를 모은다 */
export function beginShade() {
  sink = level >= 1 ? [] : null;
}
/** 그늘 한 자리 (타원 반지름 rx·rz, y축 회전 ry) */
export function shade(x: number, z: number, rx: number, rz = rx, ry = 0) {
  sink?.push([x, z, rx, rz, ry]);
}
let tex: THREE.Texture | null = null;
function shadeTex() {
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,1)');
  gr.addColorStop(0.55, 'rgba(0,0,0,0.55)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  tex = new THREE.CanvasTexture(c);
  return tex;
}
/** 모은 그늘을 한 메시로 (그리기 1번). 모은 게 없으면 null */
export function endShade(opacity = 0.32): THREE.Mesh | null {
  const list = sink;
  sink = null;
  if (!list || !list.length) return null;
  const pos: number[] = [];
  const uv: number[] = [];
  for (const [x, z, rx, rz, ry] of list) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const P = (u: number, v: number) => {
      const lx = u * rx;
      const lz = v * rz;
      pos.push(x + lx * c - lz * s, 0.02, z + lx * s + lz * c);
      uv.push((u + 1) / 2, (v + 1) / 2);
    };
    P(-1, -1);
    P(1, -1);
    P(1, 1);
    P(-1, -1);
    P(1, 1);
    P(-1, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({ color: 0x1d2a22, map: shadeTex(), transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  m.renderOrder = 1;
  return m;
}
