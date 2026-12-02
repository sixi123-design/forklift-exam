import * as THREE from 'three';
import { current as qNow } from '../ui/quality';

/**
 * 바닥 잔무늬 텍스처 (콘크리트·잔디·흙·아스팔트). 단색 바닥이 장난감처럼 보여서 (앱 주인 2026-11-21).
 * 그림 파일 없이 시작할 때 한 번 캔버스로 그린다 (각 256×256, 이음매 없이 반복되는 무늬).
 * 색을 곱하는 회색조라 바닥색은 그대로 두고 결만 얹는다. 평균 밝기 ≈ 0.95 (약간만 어두워짐).
 * 저가폰: 재질당 텍스처 1장 샘플 추가뿐. 드로우콜·삼각형 변화 없음.
 */
export type GroundKind = 'concrete' | 'grass' | 'dirt' | 'asphalt';
/** 무늬 한 장이 덮는 길이(m). 콘크리트는 줄눈 간격(2.5m)과 맞춰 반복이 줄눈에 숨는다 */
export const TILE: Record<GroundKind, number> = { concrete: 2.5, grass: 4, dirt: 1.6, asphalt: 3 };

const S = 256;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
/** 주기 n으로 감기는 값 노이즈 (이음매 없음) */
function vnoise(n: number, r: () => number) {
  const a = new Float32Array(n * n);
  for (let i = 0; i < a.length; i++) a[i] = r();
  const g = (i: number, j: number) => a[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
  return (u: number, v: number) => {
    const x = u * n;
    const y = v * n;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let fx = x - xi;
    let fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a0 = g(xi, yi) + (g(xi + 1, yi) - g(xi, yi)) * fx;
    const a1 = g(xi, yi + 1) + (g(xi + 1, yi + 1) - g(xi, yi + 1)) * fx;
    return a0 + (a1 - a0) * fy; // 0..1
  };
}

/** 한 픽셀 값(회색 + 살짝 색조). 반환: [r, g, b] 0..1 */
function painter(kind: GroundKind): (u: number, v: number, grain: number) => [number, number, number] {
  const r = rng(kind.length * 977 + 13);
  const big = vnoise(4, r);
  const mid = vnoise(16, r);
  const fine = vnoise(64, r);
  if (kind === 'grass') {
    const patch = vnoise(6, r);
    return (u, v, gr) => {
      const p = patch(u, v);
      const k = 0.9 + 0.08 * big(u, v) + 0.07 * (mid(u, v) - 0.5) + 0.1 * (fine(u, v) - 0.5) + 0.1 * (gr - 0.5);
      // 군데군데 누렇게 바랜 자리
      const y = Math.max(0, p - 0.6) * 0.5;
      return [k * (1 + 0.6 * y), k * (1 + 0.15 * y), k * (1 - 0.8 * y)];
    };
  }
  if (kind === 'dirt') {
    return (u, v, gr) => {
      const k = 0.92 + 0.08 * (big(u, v) - 0.5) + 0.08 * (mid(u, v) - 0.5) + 0.07 * (fine(u, v) - 0.5) + 0.08 * (gr - 0.5);
      return [k, k, k];
    };
  }
  // 콘크리트·아스팔트: 은은한 얼룩 + 고운 알갱이
  const g = kind === 'asphalt' ? 0.14 : 0.07;
  return (u, v, gr) => {
    const k = 0.95 + 0.05 * (big(u, v) - 0.5) + 0.04 * (mid(u, v) - 0.5) + 0.03 * (fine(u, v) - 0.5) + g * (gr - 0.5);
    return [k, k, k];
  };
}

/**
 * 무늬 끔 (앱 주인 2026-11-23: 무늬 텍스처 빼자): 그린 무늬의 평균색 한 점짜리 텍스처로 바꾼다.
 * 밝기는 무늬 있을 때와 같고, 재질·uv 코드는 그대로 둬서 되돌리기 쉽다 (PLAIN = false)
 */
const PLAIN = true;
function flatten(c: HTMLCanvasElement): HTMLCanvasElement {
  if (!PLAIN) return c;
  try {
    const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height)?.data;
    if (!d || !d.length || typeof d[0] !== 'number') return c; // 캔버스가 없는 환경(테스트)
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < d.length; i += 4) {
      r += d[i];
      g += d[i + 1];
      b += d[i + 2];
    }
    const n = d.length / 4;
    const o = document.createElement('canvas');
    o.width = o.height = 1;
    const ctx = o.getContext('2d');
    if (!ctx) return c;
    ctx.fillStyle = `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`;
    ctx.fillRect(0, 0, 1, 1);
    return o;
  } catch {
    return c;
  }
}

const cache = new Map<GroundKind, THREE.CanvasTexture>();
export function groundTex(kind: GroundKind): THREE.CanvasTexture {
  const hit = cache.get(kind);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const paint = painter(kind);
  const r = rng(kind.length * 31 + 7);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const [R, G, B] = paint(x / S, y / S, r());
      const o = (y * S + x) * 4;
      img.data[o] = Math.min(255, R * 255);
      img.data[o + 1] = Math.min(255, G * 255);
      img.data[o + 2] = Math.min(255, B * 255);
      img.data[o + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  // 콘크리트 골재·흙 자갈: 작은 점 몇 개 (이음매 걸치지 않게 안쪽에만)
  const dots = kind === 'concrete' ? 140 : kind === 'dirt' ? 90 : kind === 'asphalt' ? 220 : 0;
  for (let i = 0; i < dots; i++) {
    const x = 3 + r() * (S - 6);
    const y = 3 + r() * (S - 6);
    const rad = kind === 'dirt' ? 1 + r() * 2.2 : 0.6 + r() * 1.1;
    const light = r() < (kind === 'dirt' ? 0.45 : 0.3);
    ctx.fillStyle = light ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(flatten(c));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // 회색조 곱셈용이라 색 공간 변환 없이 (선형 값 그대로)
  t.colorSpace = THREE.NoColorSpace;
  // 운전석에서 비스듬히 보는 바닥이 뭉개지지 않게. 부드럽게(0단)는 끔
  t.anisotropy = qNow().level === 0 ? 1 : 4;
  cache.set(kind, t);
  return t;
}

/**
 * 큰 얼룩(젖은 자국·타이어 자국 느낌): 마당 전체에 한 장만 깔리는 저주파 무늬.
 * 2.5m 무늬만으로는 넓은 빈 바닥이 단조로웠다 (가로 화면 검토 2026-11-21).
 * 그늘(aoMap) 칸에 넣어 간접광만 살짝 어둡게 — uv1(월드 x·z ÷ 26m)을 쓴다
 */
let stain: THREE.CanvasTexture | null = null;
export function stainTex(): THREE.CanvasTexture {
  if (stain) return stain;
  const N = 128;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(N, N);
  const r = rng(91);
  const a = vnoise(3, r);
  const b = vnoise(7, r);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const v = y / N;
      const n = 0.6 * a(u, v) + 0.4 * b(u, v);
      const k = 1 - 0.55 * Math.max(0, n - 0.45) / 0.55; // 얼룩 자리만 어둡게, 나머지는 1
      const o = (y * N + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = k * 255;
      img.data[o + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  stain = new THREE.CanvasTexture(flatten(c));
  stain.wrapS = stain.wrapT = THREE.RepeatWrapping;
  stain.colorSpace = THREE.NoColorSpace;
  stain.channel = 1;
  return stain;
}
export function stainUv(geo: THREE.BufferGeometry, tile = 26) {
  const p = geo.getAttribute('position');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = p.getX(i) / tile;
    uv[i * 2 + 1] = p.getZ(i) / tile;
  }
  geo.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** 바닥 메시 uv를 월드 x·z(m) ÷ 무늬 길이로. 모양이 달라도 무늬 크기가 같다 */
export function worldUv(geo: THREE.BufferGeometry, kind: GroundKind) {
  const p = geo.getAttribute('position');
  const s = 1 / TILE[kind];
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = p.getX(i) * s;
    uv[i * 2 + 1] = p.getZ(i) * s;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
