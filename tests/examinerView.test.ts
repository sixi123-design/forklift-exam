import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';

// 노드 환경: 조끼 글자용 canvas만 흉내
beforeAll(() => {
  const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx }),
  };
});

const load = () => import('../src/render/examinerView');

function tris(o: THREE.Object3D, withOutline: boolean) {
  let n = 0;
  o.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    if (!withOutline && mesh.renderOrder === -1) return;
    const g = mesh.geometry;
    n += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });
  return n;
}
/** 이름 없는 뼈 대신: 오른손 = 초시계를 단 그룹의 부모 */
function box(o: THREE.Object3D) {
  o.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(o);
}

describe('감독위원 모델', () => {
  it('삼각형 예산 (저가폰): 한 사람 2500개 미만 (외곽선 제외), 외곽선 포함해도 4500 미만', async () => {
    const { Person } = await load();
    const { setSceneryLevel } = await import('../src/render/scenery');
    setSceneryLevel(0);
    for (const p of [new Person(true), new Person(false), new Person(false, true)]) {
      const main = tris(p.root, false);
      const all = tris(p.root, true);
      console.log('tris lo', p.root.name, main, all);
      expect(main).toBeLessThan(2500);
      expect(all).toBeLessThan(4500);
    }
    setSceneryLevel(1);
  });
  it('삼각형 예산 (보통 화질): 매끈하게 다시 만든 모델도 한 사람 6500개 미만, 외곽선 포함 11000 미만 (감독위원 4명 ≈ 4만)', async () => {
    const { Person } = await load();
    const { setSceneryLevel } = await import('../src/render/scenery');
    setSceneryLevel(1);
    for (const p of [new Person(true), new Person(false), new Person(false, true)]) {
      const main = tris(p.root, false);
      const all = tris(p.root, true);
      console.log('tris hi', p.root.name, main, all);
      expect(main).toBeLessThan(6500);
      expect(all).toBeLessThan(11000);
    }
  });
  it('키 약 1.7~1.8m, 발바닥이 땅에 닿음', async () => {
    const { Person } = await load();
    const p = new Person(false);
    p.update(1 / 60, 1, new THREE.Vector3(0, 0, 10));
    const b = box(p.root);
    expect(b.max.y).toBeGreaterThan(1.7);
    expect(b.max.y).toBeLessThan(1.82);
    expect(b.min.y).toBeGreaterThan(-0.03);
    expect(b.min.y).toBeLessThan(0.02);
  });
  it('실격 신호: 오른팔이 머리 위로, 내리면 다시 허벅지 옆', async () => {
    const { ExaminerView } = await load();
    const ex = new ExaminerView([[0, 0], [5, 0], [10, 0]]);
    const p = ex.people[ex.timer];
    const hand = p.watch.parent!;
    const y = () => {
      p.root.updateMatrixWorld(true);
      return hand.getWorldPosition(new THREE.Vector3()).y;
    };
    const look = new THREE.Vector3(0, 0, 10);
    ex.update(1 / 60, 0, look);
    const down = y();
    expect(down).toBeLessThan(1.0);
    const hatTop = box(p.root).max.y; // 팔을 내린 상태의 꼭대기 = 안전모
    ex.signal(ex.timer, true);
    expect(p.watch.visible).toBe(true);
    for (let i = 0; i < 90; i++) ex.update(1 / 60, i / 60, look);
    // 손(손목 + 손바닥 약 0.1m)이 안전모 위로 (체형을 바꿔도 비율로 확인)
    expect(y() + 0.1).toBeGreaterThan(hatTop);
    expect(y()).toBeGreaterThan(hatTop - 0.06);
    ex.lower(ex.timer);
    expect(p.watch.visible).toBe(false);
    for (let i = 0; i < 120; i++) ex.update(1 / 60, 2 + i / 60, look);
    expect(y()).toBeLessThan(1.0);
  });
  it('새 판(reset): 실격 신호·시작 준비가 모두 풀리고 팔이 내려옴 [6차 재검토 빈 곳]', async () => {
    const { ExaminerView } = await load();
    const ex = new ExaminerView([[0, 0], [5, 0], [10, 0]]);
    const look = new THREE.Vector3(0, 0, 10);
    ex.signal(0);
    ex.ready(ex.timer, true);
    for (let i = 0; i < 60; i++) ex.update(1 / 60, i / 60, look);
    expect(ex.people[0].raiseTarget).toBe(1);
    expect(ex.people[ex.timer].watch.visible).toBe(true);
    ex.reset();
    for (const p of ex.people) {
      expect(p.raiseTarget).toBe(0);
      expect(p.readyTarget).toBe(0);
      expect(p.watch.visible).toBe(false);
    }
    // 팔이 다시 허벅지 옆으로
    const hand = ex.people[0].watch.parent!;
    for (let i = 0; i < 150; i++) ex.update(1 / 60, 1 + i / 60, look);
    ex.people[0].root.updateMatrixWorld(true);
    expect(hand.getWorldPosition(new THREE.Vector3()).y).toBeLessThan(1.0);
  });
  it('치우기(dispose): 그린 형상을 모두 반납 (재질은 공용 캐시라 그대로)', async () => {
    const { ExaminerView } = await load();
    const ex = new ExaminerView([[0, 0], [5, 0]]);
    const geos = new Set<THREE.BufferGeometry>();
    ex.group.traverse((o) => (o as THREE.Mesh).isMesh && geos.add((o as THREE.Mesh).geometry));
    expect(geos.size).toBeGreaterThan(0);
    const gone = new Set<THREE.BufferGeometry>();
    for (const g of geos) g.addEventListener('dispose', () => gone.add(g));
    let matGone = 0;
    ex.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if ((o as THREE.Mesh).isMesh && m) m.addEventListener('dispose', () => matGone++);
    });
    ex.dispose();
    expect(gone.size).toBe(geos.size);
    expect(matGone).toBe(0);
  });
  it('평소 동작: 10초 동안 손·머리가 조금씩 움직이고 NaN이 없음', async () => {
    const { Person } = await load();
    const p = new Person(false);
    const look = new THREE.Vector3(3, 0, 10);
    const ys: number[] = [];
    for (let i = 0; i < 600; i++) {
      p.update(1 / 60, i / 60, look);
      p.root.updateMatrixWorld(true);
      p.root.traverse((o) => {
        for (const v of o.matrixWorld.elements) if (!Number.isFinite(v)) throw new Error('NaN in ' + o.type);
      });
      ys.push(box(p.root).max.y);
    }
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.002);
  });
});
