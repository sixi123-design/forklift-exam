/**
 * 시험장 둘레 (판정과 무관, 설계 §8 배경 기조 — 굴착앱 examSite를 지게차 크기로 줄임).
 * 장비가 주인공: 코스 판 안에는 아무것도 두지 않고, 운전석에서 고개를 돌리면 보이는 곳만.
 *  - 둘레: 코스 판 밖에 낮은 파이프 난간 (비쳐 보여 답답하지 않음). 남쪽(출발 구역 쪽)에 출입구
 *  - 남쪽 밖: 시험 사무실(컨테이너형) + 수험자 대기 차양, 사무실 → 출입구 보행 통로
 *  - 동쪽 밖(출발 자리에서 정면): 장비 정비동 (셔터 2칸)
 *  - 모서리 조명탑 2개, 먼 나무 띠 (저가폰도: 그리기 1회)
 * 응시 장비가 노랑이라 배경엔 노랑·주황을 쓰지 않는다 (석재·회색·세이지·짙은 녹색).
 * 저가폰(화질 0): 난간·사무실·통로·나무 띠만. 같은 색은 합쳐 색당 메시 1개 (Parts). 그리기: 부드럽게 4회 안팎, 보통 10회 안팎.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { forestBand } from './backdrop';
import { Parts } from './parts';
import { toon } from './toon';

/** 코스 판(아스팔트) 바깥 경계 (m). courseView 바닥과 같은 식 */
export function padBounds(D: number) {
  return { xL: -9.4 * D - 3, xR: 9.4 * D + 3, zTop: -11.6 * D - 3, zBot: 11.8 * D + 2.5 };
}

const COL = {
  sage: 0x7f9e88, // 난간·기둥·띠
  wall: 0xd3d0c6, // 사무실·정비동 벽 (석재. 더 밝으면 먼 정비동이 안개에 바래 유령처럼 보였다 — 헤드리스 확인)
  glass: 0x4a5b74, // 어두운 유리 (굴착앱 연습장과 같은 재료 언어)
  roof: 0xf1f0ec,
  shed: 0x8e9089, // 정비동 벽 (콘크리트 블록: 밝은 벽은 빛을 받아 하늘과 섞여 바래 보였다 — 헤드리스 확인)
  shutter: 0x6f7672,
  gray: 0x868c88, // 조명탑·의자
  walk: 0xcfccc3, // 보행 통로 (콘크리트보다 한 단 밝게)
  forest: 0x6f8f78,
};
/** 난간이 코스 판에서 떨어진 거리 (m) [가정: 판 가장자리 경계석 너머 걸어 다닐 틈] */
const RAIL_GAP = 3.5;
/** 난간 높이 (m) [가정: 허리 높이 파이프 난간] */
const RAIL_H = 1.1;
/** 남쪽 출입구 폭 (m) [가정] */
const GATE_W = 3;

/** 시험장 둘레를 group에 붙임 (quality 0이면 덜어냄) */
export function buildYard(D: number, quality: 0 | 1 | 2): THREE.Group {
  const g = new THREE.Group();
  g.name = 'yard';
  const lite = quality === 0;
  const P = new Parts(0x56605a);
  const pad = padBounds(D);
  const x0 = pad.xL - RAIL_GAP;
  const x1 = pad.xR + RAIL_GAP;
  const z0 = pad.zTop - RAIL_GAP;
  const z1 = pad.zBot + RAIL_GAP;
  const gateX = -2; // 출입구 가운데: 출발선 근처 남쪽 (사무실에서 바로 들어옴)

  // ---------- 둘레 난간: 기둥 + 위·가운데 파이프 두 줄 (상자 단면: 삼각형 적게) ----------
  const post = 0.08;
  const pipe = 0.05;
  const run = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 2.5)); // 기둥 간격 약 2.5m
    const ry = -Math.atan2(bz - az, bx - ax);
    const cx = (ax + bx) / 2;
    const cz = (az + bz) / 2;
    for (const y of [RAIL_H, RAIL_H * 0.5]) P.box(len, pipe, pipe, cx, y, cz, COL.sage, ry);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      P.box(post, RAIL_H + 0.04, post, ax + (bx - ax) * t, (RAIL_H + 0.04) / 2, az + (bz - az) * t, COL.sage);
    }
  };
  run(x0, z0, x1, z0);
  run(x1, z0, x1, z1);
  run(x0, z0, x0, z1);
  run(x0, z1, gateX - GATE_W / 2, z1);
  run(gateX + GATE_W / 2, z1, x1, z1);

  // ---------- 시험 사무실 (남쪽 밖, 긴 면이 코스를 봄) ----------
  const ox = -8;
  const oz = z1 + 4.5;
  const ow = 7;
  const od = 2.6;
  const oh = 2.7;
  P.box(ow, oh, od, ox, oh / 2, oz, COL.wall, 0, lite ? 0 : 0.03);
  P.box(ow + 0.3, 0.14, od + 0.3, ox, oh + 0.07, oz, COL.roof);
  // 창 띠 (코스 쪽 −z 면) + 문
  P.box(ow * 0.62, 0.9, 0.04, ox - ow * 0.12, 1.55, oz - od / 2 - 0.01, COL.glass);
  P.box(0.9, 2.0, 0.04, ox + ow / 2 - 0.9, 1.0, oz - od / 2 - 0.01, COL.glass);
  P.box(ow + 0.02, 0.12, od + 0.02, ox, 0.06, oz, COL.sage);

  if (!lite) {
    // ---------- 수험자 대기 차양 + 의자 두 줄 ----------
    const sx = 5;
    const sz = z1 + 4;
    const sw = 4.4;
    const sd = 2.2;
    P.box(sw + 0.3, 0.1, sd + 0.3, sx, 2.4, sz, COL.roof, 0, 0.02);
    for (const [px, pz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      P.box(0.08, 2.4, 0.08, sx + (px * sw) / 2, 1.2, sz + (pz * sd) / 2, COL.sage);
    for (const dz of [-0.4, 0.5]) {
      P.box(sw - 0.6, 0.06, 0.4, sx, 0.45, sz + dz, COL.gray);
      P.box(sw - 0.6, 0.4, 0.05, sx, 0.68, sz + dz + 0.2, COL.gray);
    }

    // ---------- 장비 정비동 (동쪽 밖: 출발 자리에서 정면) ----------
    const gx = x1 + 8;
    const gw = 4.5;
    const gd = 12;
    const gh = 4.2;
    P.box(gw, gh, gd, gx, gh / 2, 0, COL.shed, 0, 0.04);
    P.box(gw + 0.4, 0.2, gd + 0.4, gx, gh + 0.1, 0, COL.roof);
    for (const z of [-3, 3]) P.box(0.05, 3.2, 3.6, gx - gw / 2 - 0.02, 1.6, z, COL.shutter);
    P.box(0.05, 0.5, gd * 0.8, gx - gw / 2 - 0.02, gh - 0.5, 0, COL.sage);

    // ---------- 조명탑 (북쪽 모서리 둘) ----------
    for (const x of [x0 - 1, x1 + 1]) {
      P.box(0.22, 9, 0.22, x, 4.5, z0 - 1, COL.gray);
      P.box(1.4, 0.5, 0.3, x, 9.1, z0 - 1, COL.gray);
    }
  }
  P.build(g);

  // ---------- 보행 통로: 사무실 문 → 출입구 (바닥 칠, 그늘 없는 툰) ----------
  const walkW = 1.6;
  const wx0 = ox + ow / 2 - 0.9;
  const plate = (w: number, d: number, x: number, z: number) => new THREE.BoxGeometry(w, 0.012, d).translate(x, 0.006, z);
  const geos = [plate(walkW, oz - od / 2 - z1, wx0, (z1 + oz - od / 2) / 2), plate(Math.abs(gateX - wx0) + walkW, walkW, (gateX + wx0) / 2, z1 + walkW / 2)];
  // 두 판을 합쳐 그리기 1회 — 저가폰도 둠 (출입구를 읽게)
  const walk = new THREE.Mesh(mergeGeometries(geos), toon(COL.walk));
  walk.name = 'walk';
  g.add(walk);

  // ---------- 먼 나무 띠: 그리기 1회라 저가폰도 둠 (능선을 빼는 저가폰 수평선이 맨 콘크리트 끝으로 보였다) ----------
  if (typeof document !== 'undefined') g.add(forestBand(COL.forest, 0xdbe9f2, 52, 'yardForest'));
  return g;
}
