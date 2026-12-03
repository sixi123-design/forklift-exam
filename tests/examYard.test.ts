import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FORKLIFT } from '../src/config/forklift';
import { buildYard, padBounds } from '../src/render/examYard';

const D = FORKLIFT.D;
const meshes = (g: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  g.traverse((o) => (o as THREE.Mesh).isMesh && out.push(o as THREE.Mesh));
  return out;
};
const tris = (g: THREE.Object3D) => meshes(g).reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0);

describe('시험장 둘레 (배경 기조: 장비가 주인공, 저가폰은 덜어냄)', () => {
  it('코스 판 안에는 아무것도 없음 (라인과 헷갈리지 않게, 판정과 무관)', () => {
    const pad = padBounds(D);
    for (const q of [0, 1, 2] as const) {
      const g = buildYard(D, q);
      g.updateMatrixWorld(true);
      for (const m of meshes(g)) {
        const pos = m.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          const inside = x > pad.xL + 0.5 && x < pad.xR - 0.5 && z > pad.zTop + 0.5 && z < pad.zBot - 0.5;
          expect(inside, `${m.name || 'mesh'} q${q} (${x.toFixed(1)}, ${z.toFixed(1)})`).toBe(false);
        }
      }
    }
  });
  it('그리기 수: 부드럽게 6회 이하, 보통 12회 이하 (노드에선 나무 띠 빼고)', () => {
    const lo = meshes(buildYard(D, 0)).length;
    const hi = meshes(buildYard(D, 1)).length;
    console.log('yard meshes', lo, hi, 'tris', tris(buildYard(D, 0)), tris(buildYard(D, 1)));
    expect(lo).toBeLessThanOrEqual(6);
    expect(hi).toBeLessThanOrEqual(12);
    expect(hi).toBeGreaterThan(lo);
  });
  it('삼각형 예산: 부드럽게 2500 미만, 보통 5000 미만', () => {
    expect(tris(buildYard(D, 0))).toBeLessThan(2500);
    expect(tris(buildYard(D, 1))).toBeLessThan(5000);
  });
  it('남쪽 난간에 출입구가 있음 (사무실에서 걸어 들어옴)', () => {
    const pad = padBounds(D);
    const g = buildYard(D, 0);
    const zRail = pad.zBot + 3.5;
    // 출입구 가운데(x = −2) 위 난간 높이에 꼭짓점이 없음
    let blocked = false;
    for (const m of meshes(g)) {
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i) - zRail) < 0.1 && Math.abs(p.getX(i) + 2) < 1 && p.getY(i) > 0.3) blocked = true;
    }
    expect(blocked).toBe(false);
  });
});
