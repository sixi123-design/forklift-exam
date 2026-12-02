import * as THREE from 'three';

/**
 * 원경: 하늘 돔 + 먼 산 능선 두 겹 (연습장·시험장 공통). 안개를 무시하고 깊이를 맨 뒤에 그린다.
 * 수평선이 '초록 판 + 하늘' 두 겹뿐이라 비어 보였다 (배경 디자인 검토 2026-11-21).
 * 저가폰: 하늘 1 + 능선 1 = 드로우콜 2회, 삼각형 ≈ 700.
 */
const SKY_R = 100;

/** 하늘 돔 색칠: 꼭대기 → 지평선 */
export function paintSky(g: THREE.BufferGeometry, top: THREE.Color, hor: THREE.Color) {
  const pos = g.getAttribute('position');
  let ca = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!ca) {
    ca = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    g.setAttribute('color', ca);
  }
  const col = ca.array as Float32Array;
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, pos.getY(i) / SKY_R / 0.6));
    c.copy(hor).lerp(top, Math.pow(t, 0.6));
    col.set([c.r, c.g, c.b], i * 3);
  }
  ca.needsUpdate = true;
}

export function skyDome(top: number, hor: number, tag: string) {
  const g = new THREE.SphereGeometry(SKY_R, 16, 10);
  paintSky(g, new THREE.Color(top), new THREE.Color(hor));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.renderOrder = -10;
  m.frustumCulled = false;
  m.userData[tag] = true;
  return m;
}

/** 능선 두 겹: 가까운 겹(반경 82m) · 먼 겹(92m). 높이는 사인 몇 개를 겹쳐 들쭉날쭉하게 (같은 시드 → 늘 같은 모양) */
const RINGS = [
  { R: 82, h0: 9, h1: 17, mix: 0.25, seed: 1.3 },
  { R: 92, h0: 13, h1: 24, mix: 0.55, seed: 4.1 },
];
const SEG = 96;

/** 연습장용 겹 (아트 디렉션 2026-11-22): 먼 겹을 확실히 옅게, 높이를 낮춰 숲 띠가 주인공 */
export const RINGS_PRACTICE = [
  { R: 82, h0: 9, h1: 14, mix: 0.35, seed: 1.3 },
  { R: 92, h0: 13, h1: 20, mix: 0.7, seed: 4.1 },
];
export function farRidge(ridge: number, hor: number, tag: string, rings = RINGS) {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const r of rings) {
    const base = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const n = 0.5 + 0.22 * Math.sin(a * 3 + r.seed) + 0.16 * Math.sin(a * 7 + r.seed * 2.3) + 0.1 * Math.sin(a * 13 + r.seed * 0.7);
      const h = r.h0 + (r.h1 - r.h0) * Math.min(1, Math.max(0, n));
      const x = Math.cos(a) * r.R;
      const z = Math.sin(a) * r.R;
      pos.push(x, -3, z, x, h, z);
    }
    for (let i = 0; i < SEG; i++) {
      const a = base + i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setIndex(idx);
  paintRidge(g, new THREE.Color(ridge), new THREE.Color(hor), rings);
  // 링 안쪽에서 보므로 양면
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
  m.renderOrder = -9;
  m.frustumCulled = false;
  m.userData[tag] = true;
  return m;
}

/** 능선 색: 아래는 지평선색(땅·안개와 이어지게), 위는 능선색. 먼 겹일수록 하늘 쪽으로 옅게 */
export function paintRidge(g: THREE.BufferGeometry, ridge: THREE.Color, hor: THREE.Color, rings = RINGS) {
  const ca = g.getAttribute('color') as THREE.BufferAttribute;
  const col = ca.array as Float32Array;
  const top = new THREE.Color();
  const low = new THREE.Color();
  const per = (SEG + 1) * 2;
  rings.forEach((r, k) => {
    top.copy(ridge).lerp(hor, r.mix);
    low.copy(top).lerp(hor, 0.7);
    for (let i = 0; i < per; i++) {
      const c = i % 2 ? top : low;
      col.set([c.r, c.g, c.b], (k * per + i) * 3);
    }
  });
  ca.needsUpdate = true;
}

/**
 * 숲 띠: 연습장 둘레 먼 곳(반경 R)에 둥근 나무 꼭대기가 이어진 실루엣 한 겹. 그리기 1번 · 삼각형 ≈ 800.
 * 집·소품을 늘리지 않고 수평선을 풍성하게 (앱 주인 2026-11-22: 싸게, 안 심심하면서 멋지게. 마을은 답답했다)
 * 아래는 안개색(땅과 이어짐) → 위는 숲색, 꼭대기 둥근 혹이 크기 제각각
 */
export function forestBand(color: number, hor: number, R = 58, tag = 'forest') {
  const N = 360;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  // 안개를 끄고 색을 미리 섞는다: 안개에 맡기면 거의 다 지워져 띠가 안 보였다
  // 원경 중 가장 어두운 층 (근경 나무 → 숲 띠 → 능선 → 하늘 명도 단계, 아트 디렉션 2026-11-22)
  const top = new THREE.Color(color).lerp(new THREE.Color(hor), 0.08);
  const low = new THREE.Color(color).lerp(new THREE.Color(hor), 0.3);
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    // 나무 꼭대기 혹: 짧은 주기(한 그루) × 긴 주기(무리) — 군데군데 낮아져 하늘·산이 보인다
    // 둥근 혹 (예전 sin×41 톱니는 싸 보였다)
    const tree = 1 - Math.pow(Math.abs(Math.cos(a * 23 + Math.sin(a * 5) * 1.4)), 2.5);
    const grove = 0.55 + 0.45 * Math.sin(a * 5 + 1.1) * Math.sin(a * 3 - 0.4);
    // 낮게: 높고 짙으면 깊은 산기슭에 갇힌 느낌이었다 (앱 주인 2026-11-22)
    const h = Math.max(1.5, 2.5 + 4.5 * grove + 1.6 * tree * grove);
    const r = R + 3 * Math.sin(a * 9 + 0.7);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    pos.push(x, -0.5, z, x, h, z);
    col.push(low.r, low.g, low.b, top.r, top.g, top.b);
  }
  for (let i = 0; i < N; i++) {
    const b = i * 2;
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
  m.renderOrder = -8;
  m.frustumCulled = false;
  m.userData[tag] = true;
  return m;
}

/** 구름: 부드러운 솜 몇 장을 하늘 돔 안쪽에 (가운데를 봄). 그리기 1번 · 저가폰은 부르지 않는다 */
export function clouds(seed = 3) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g2 = c.getContext('2d')!;
  for (const [x, y, r] of [
    [70, 78, 40],
    [118, 60, 52],
    [170, 74, 42],
    [205, 86, 28],
    [45, 92, 24],
  ]) {
    const gr = g2.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.6)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g2.fillStyle = gr;
    g2.fillRect(0, 0, 256, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geos: THREE.BufferGeometry[] = [];
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rnd() * 0.6;
    const w = 26 + rnd() * 18;
    const y = 24 + rnd() * 14;
    const q = new THREE.PlaneGeometry(w, w * 0.45);
    q.lookAt(new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a)));
    q.translate(Math.cos(a) * 88, y, Math.sin(a) * 88);
    geos.push(q);
  }
  const pos: number[] = [];
  const uv: number[] = [];
  for (const q of geos) {
    const n = q.toNonIndexed();
    pos.push(...(n.getAttribute('position').array as Float32Array));
    uv.push(...(n.getAttribute('uv').array as Float32Array));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0.85 }));
  m.renderOrder = -9.5;
  m.frustumCulled = false;
  return m;
}
