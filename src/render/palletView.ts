/**
 * 화물 소품: 나무 파렛트·드럼통·화물 상자.
 * 파렛트는 포크를 꽂는 쪽(구멍)이 로컬 −x를 본다 (그룹을 돌려서 놓음). 원점 = 바닥면 가운데.
 * 운전석에서 포크를 맞출 때 구멍 모양이 또렷해야 하므로 나무판·받침목 사이 틈을 실제처럼 띄운다.
 */
import * as THREE from 'three';
import { DRUM_H, PALLET_DIM, PALLET_H } from '../sim/load/props';
import { Bag, bevelBox, cylY } from './geo';

const WOOD = 0xc9a070;
const WOOD_DARK = 0x9c7346;
const DRUM = 0x2f5fa8;
const DRUM_RIB = 0x274f8c;
const CARGO = 0xb8875a;

// 치수는 판정과 같은 곳(sim/load/props)에서
export { DRUM_H, PALLET_DIM, PALLET_H };

export function makePallet(seg = 1): THREE.Group {
  const g = new THREE.Group();
  const b = new Bag();
  const S = PALLET_DIM.size;
  const { deck, gap, bottom, runnerW } = PALLET_DIM;
  // 받침목 3줄: x 방향(포크 들어가는 방향)으로 길게 → 그 사이가 포크 구멍
  for (const z of [-S / 2 + runnerW / 2, 0, S / 2 - runnerW / 2]) b.add(WOOD_DARK, bevelBox(S, gap, runnerW, 0, bottom + gap / 2, z, 0.006, seg));
  // 윗판 7장 (z 방향), 아랫판 3장
  for (let i = 0; i < 7; i++) {
    const x = -S / 2 + 0.065 + (i * (S - 0.13)) / 6;
    b.add(WOOD, bevelBox(0.13, deck, S, x, bottom + gap + deck / 2, 0, 0.004, seg));
  }
  for (const x of [-S / 2 + 0.07, 0, S / 2 - 0.07]) b.add(WOOD, bevelBox(0.14, bottom, S, x, bottom / 2, 0, 0.004, seg));
  b.build(g);
  return g;
}

/** 200L 드럼통 [가정: 지름 0.58m, 높이 0.88m], 띠 3단 (도면 정면도) */
export function makeDrum(r: number, seg = 18): THREE.Group {
  const g = new THREE.Group();
  const b = new Bag();
  const h = DRUM_H;
  b.add(DRUM, cylY(r, h, 0, h / 2, 0, seg));
  for (const y of [h / 3, (2 * h) / 3]) b.add(DRUM_RIB, cylY(r + 0.012, 0.03, 0, y, 0, seg));
  b.add(DRUM_RIB, cylY(r + 0.006, 0.025, 0, h - 0.012, 0, seg), cylY(r + 0.006, 0.025, 0, 0.012, 0, seg));
  b.build(g);
  return g;
}

/** 화물 30kg [도면]: 묶은 상자 하나 [가정: 0.45 × 0.35 × 0.45m] */
export function makeCargo(): THREE.Group {
  const g = new THREE.Group();
  const b = new Bag();
  b.add(CARGO, bevelBox(0.45, 0.35, 0.45, 0, 0.175, 0, 0.015, 1));
  b.add(0x3a3a3a, bevelBox(0.46, 0.36, 0.04, 0, 0.175, 0, 0.004, 1));
  b.build(g);
  return g;
}
