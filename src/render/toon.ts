import * as THREE from 'three';

export const PALETTE = {
  ink: 0x1d1b2e,
  sun: 0xffc23a,
  sunDeep: 0xf29a1f,
  steel: 0x3a3850,
  glass: 0x8fe3ff,
  tire: 0x2b2a3a,
  dirt: 0x8c5a32, // 흙: 따뜻한 갈색 (판 흙·흙더미, 바닥보다 밝고 붉게)
  yard: 0xbfbdb6, // 포장 바닥 (콘크리트)
  sand: 0x9b968e, // 굴착장 다진 바닥 (회갈색). 짙은 회색이 무거워 밝게 — 앱 주인, 2026-11-18
  // 버킷: 짙은 건메탈 + 밝은 강철 이빨·날. 중간 회색은 하늘·콘크리트·석재 담과 명도가 겹쳐 버킷이 안 읽혔다 (디자이너 검토 2026-11-21).
  // 어떤 배경보다 확실히 어둡게 → 실루엣 + 밝은 이빨 줄로 각도가 읽힘. 흙(밝은 갈색)도 셸 위에서 더 잘 보인다
  rust: 0x3f454b,
  rustDark: 0x5c636a, // 옆판·브래킷: 몸통보다 한 단 밝게 — 면이 나뉘어 상자처럼 안 보이게 (2026-11-21)
  wear: 0x9aa2a8, // 버킷 마모판·닳은 모서리·핀 (페인트 벗겨진 쇠)
  rib: 0x5a6168, // 버킷 등판 가로 보강띠 (몸체보다 한 단 밝게)
  metal: 0xe6e8ea, // 이빨·날
  cabin: 0x2e3136, // 운전석 내부 프레임 (거의 검정 0x24232e는 판지처럼 보여 한 단 밝게, 2026-11-21)
  grass: 0x86a466, // 잔디: 라임은 장난감 같았다 → 차분한 풀색, 2026-11-22 채도 한 단계 더 낮춤 (배경은 장비보다 덜 쨍하게)
  rope: 0xff7a1a,
  pole: 0xff4d5e,
  poleCap: 0xffffff,
  pass: 0x2fd27a,
};

let gradient: THREE.DataTexture | null = null;
export function gradientMap() {
  if (gradient) return gradient;
  // 명암 4단 (예전 3단은 면이 납작해 보였다). 툰 느낌은 남기고 둥근 면의 입체감만 더함
  const data = new Uint8Array([105, 105, 105, 255, 160, 160, 160, 255, 212, 212, 212, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.needsUpdate = true;
  return gradient;
}

/**
 * 툰 셰이더 보강 (모든 MeshToonMaterial, 픽셀당 몇 번의 곱셈이라 저가폰에도 부담 없음):
 *  - 가장자리 빛(rim): 둥근 면의 윤곽이 하늘빛으로 살짝 밝아져 납작한 면이 입체로 읽힘
 *  - 바닥 그늘(CONTACT_AO, 장비만): 땅에 가까운 아래쪽일수록 어둡게 — 바퀴·하부가 땅에 붙어 보임
 * 예전 3단 명암만으로는 큰 면이 한 색으로 칠해져 '로우폴'로 보였다 (앱 주인 2026-11-21)
 */
const toonLib = THREE.ShaderLib.toon;
if (!toonLib.vertexShader.includes('vAoY')) {
  toonLib.vertexShader = toonLib.vertexShader
    .replace('#include <common>', `#include <common>
varying float vAoY;`)
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
  vec4 aoP = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    aoP = instanceMatrix * aoP;
  #endif
  vAoY = ( modelMatrix * aoP ).y;`,
    );
  toonLib.fragmentShader = toonLib.fragmentShader.replace('#include <common>', `#include <common>
varying float vAoY;`).replace(
    '#include <opaque_fragment>',
    `#ifdef CONTACT_AO
    outgoingLight *= mix( 0.7, 1.0, smoothstep( 0.05, 1.25, vAoY ) );
  #endif
  float rimF = pow( 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 ), 3.0 );
  outgoingLight += rimF * ( 0.2 * diffuseColor.rgb + vec3( 0.05, 0.06, 0.08 ) );
  #ifdef GLOSS
    // 유광 철판(버킷): 해 쪽 또렷한 반짝임 + 비스듬한 면에 비치는 하늘빛. 픽셀당 곱셈 몇 번
    vec3 gV = normalize( vViewPosition );
    #if NUM_DIR_LIGHTS > 0
      vec3 gH = normalize( directionalLights[ 0 ].direction + gV );
      float gS = pow( max( dot( normal, gH ), 0.0 ), 30.0 );
      outgoingLight += directionalLights[ 0 ].color * ( 0.4 * gS + 1.3 * smoothstep( 0.3, 0.45, gS ) );
    #endif
    float gF = pow( 1.0 - clamp( dot( normal, gV ), 0.0, 1.0 ), 2.0 );
    // 하늘·땅 반사: 반사 방향이 위면 밝은 하늘, 아래면 어두운 땅. 그 사이 또렷한 지평선 띠가 유광 도장으로 읽힌다
    vec3 gR = reflect( -gV, normal );
    vec3 gUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
    float gY = dot( gR, gUp );
    vec3 gEnv = mix( vec3( 0.0 ), vec3( 0.55, 0.6, 0.68 ), smoothstep( -0.01, 0.03, gY ) ) * ( 0.45 + 0.55 * smoothstep( 0.0, 0.6, gY ) );
    // 정면으로 보이는 면은 어둡게 두고(배경과 명도 대비 유지), 비스듬한 모서리일수록 하늘이 강하게 비침 (프레넬)
    // 대비 강하게: 바탕은 더 어둡게, 하늘 비침·모서리는 더 밝게 (앱 주인 2026-11-22)
    outgoingLight = outgoingLight * 0.6 + gEnv * ( 0.1 + 2.0 * gF );
  #endif
  #ifdef EDGE_LINE
    // 윤곽선을 메시 대신 셰이더로 (앱 주인 2026-11-23: 같은 색 선이면 합치기): 시선에 비스듬한 가장자리를 장비 외곽선 색으로. 추가 그리기 0번
    float eD = clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
    outgoingLight = mix( outgoingLight, vec3( 0.023, 0.022, 0.03 ), 1.0 - smoothstep( 0.36, 0.46, eD ) );
  #endif
  #include <opaque_fragment>`,
  );
}

const toonCache = new Map<number, THREE.MeshToonMaterial>();
export function toon(color: number) {
  let m = toonCache.get(color);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap() });
    toonCache.set(color, m);
  }
  return m;
}
/** 장비용: 바닥 그늘(CONTACT_AO) 켠 툰 재질 */
const aoCache = new Map<number, THREE.MeshToonMaterial>();
export function toonAo(color: number) {
  let m = aoCache.get(color);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap() });
    m.defines = { CONTACT_AO: '' };
    aoCache.set(color, m);
  }
  return m;
}

/**
 * 장비 전용 재질: 배경보다 만화 같다 (앱 주인 2026-11-21) → 명암을 끊지 않고 부드럽게 이어
 * 도장한 철판처럼 보이게. 바닥 그늘(CONTACT_AO)·가장자리 빛은 그대로 (셰이더 같음, 비용 같음)
 */
let gradSoft: THREE.DataTexture | null = null;
function softGradient() {
  if (gradSoft) return gradSoft;
  const v = [92, 128, 160, 188, 212, 232, 246, 255];
  const data = new Uint8Array(v.flatMap((x) => [x, x, x, 255]));
  gradSoft = new THREE.DataTexture(data, v.length, 1, THREE.RGBAFormat);
  gradSoft.minFilter = THREE.LinearFilter;
  gradSoft.magFilter = THREE.LinearFilter;
  gradSoft.needsUpdate = true;
  return gradSoft;
}
const machineCache = new Map<string, THREE.MeshToonMaterial>();
/** vc: 꼭짓점 색(명암 굽기)을 쓰는 판. 색 속성이 있는 형상에만 (없으면 검게 나온다) */
/** 유광(반짝임)으로 칠할 장비 색: 버킷 몸통·옆판·마모판·보강띠·날 (매트하면 어두운 상자처럼 보였다 — 앱 주인 2026-11-22) */
export const GLOSSY = new Set<number>([PALETTE.rust, PALETTE.rustDark, PALETTE.wear, PALETTE.rib, PALETTE.metal]);
/** edge: 윤곽선을 셰이더로 칠함 (움직이는 둥근 막대처럼 외곽선 메시를 따로 붙이면 그리기가 늘어나는 부품) */
export function toonMachine(color: number, vc = false, edge = false) {
  const key = `${color}:${vc ? 1 : 0}:${edge ? 1 : 0}`;
  let m = machineCache.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: softGradient(), vertexColors: vc });
    m.defines = GLOSSY.has(color) ? { CONTACT_AO: '', GLOSS: '' } : { CONTACT_AO: '' };
    if (edge) m.defines.EDGE_LINE = '';
    machineCache.set(key, m);
  }
  return m;
}
/** 장비 외곽선: 먹선(거의 검정) 대신 짙은 회색으로, 두께도 절반 — 배경 담·건물의 은은한 선과 맞춤 */
export const machineLine = new THREE.MeshBasicMaterial({ color: 0x2a2931, side: THREE.BackSide });
/** 장비 외곽선 두께 배율 */
export const MACHINE_LINE = 0.8;

export const outlineMat = new THREE.MeshBasicMaterial({ color: PALETTE.ink, side: THREE.BackSide });

/** 뒷면 외곽선: 절대 두께 t(m)만큼 바깥으로 */
export function withOutline(mesh: THREE.Mesh, size: THREE.Vector3, t = 0.05) {
  const o = new THREE.Mesh(mesh.geometry, outlineMat);
  o.scale.set(1 + (2 * t) / Math.max(size.x, 1e-3), 1 + (2 * t) / Math.max(size.y, 1e-3), 1 + (2 * t) / Math.max(size.z, 1e-3));
  o.renderOrder = -1;
  mesh.add(o);
  return mesh;
}

export function box(w: number, h: number, d: number, color: number, outline = 0.05) {
  const g = new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(g, toon(color));
  if (outline > 0) withOutline(m, new THREE.Vector3(w, h, d), outline);
  return m;
}
