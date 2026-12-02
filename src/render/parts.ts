import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { groundTex, worldUv, type GroundKind } from './groundTex';
import { gradientMap, toonAo } from './toon';

/**
 * 배경 부품 모음: 같은 색 부품은 합쳐 색당 메시 1개 (저가폰 드로우콜).
 * 세운 물체는 바닥 그늘(toonAo)로 땅에 붙어 보이게, 바닥 칠(floor 색)은 그늘 없이 바닥 잔무늬를 얹는다.
 * 은은한 외곽선(뒷면 확대 상자)도 한 메시로.
 */
export class Parts {
  private byColor = new Map<number, THREE.BufferGeometry[]>();
  private ink: THREE.BufferGeometry[] = [];
  /** 바닥에 칠한 색 → 잔무늬 종류 (그늘 없음, 월드 uv) */
  private floor = new Map<number, GroundKind>();
  /** 설정하면 이후 추가하는 조각에 이 변환을 더 적용 (한 덩어리를 통째로 돌려 놓을 때) */
  xf: THREE.Matrix4 | null = null;
  constructor(private inkColor: number) {}
  /** 이 색은 바닥 칠: 그늘 없이 잔무늬 */
  floorColor(color: number, kind: GroundKind = 'concrete') {
    this.floor.set(color, kind);
    return this;
  }
  /** ol: 외곽선 두께(m). 0이면 없음 */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, ry = 0, ol = 0) {
    this.add(new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z), color);
    if (ol > 0) {
      const g = new THREE.BoxGeometry(w + 2 * ol, h + 2 * ol, d + 2 * ol).rotateY(ry).translate(x, y, z);
      if (this.xf) g.applyMatrix4(this.xf);
      this.ink.push(Parts.strip(g));
    }
  }
  add(g: THREE.BufferGeometry, color: number) {
    if (this.xf) g.applyMatrix4(this.xf);
    const list = this.byColor.get(color) ?? [];
    list.push(Parts.strip(g));
    this.byColor.set(color, list);
  }
  private static strip(g: THREE.BufferGeometry) {
    const n = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
    return n;
  }
  build(parent: THREE.Object3D) {
    for (const [color, geos] of this.byColor) {
      const g = mergeGeometries(geos);
      const kind = this.floor.get(color);
      if (kind) {
        worldUv(g, kind);
        parent.add(new THREE.Mesh(g, floorToon(color, kind)));
      } else parent.add(new THREE.Mesh(g, toonAo(color)));
    }
    if (this.ink.length) {
      const o = new THREE.Mesh(mergeGeometries(this.ink), new THREE.MeshBasicMaterial({ color: this.inkColor, side: THREE.BackSide }));
      o.renderOrder = -1;
      parent.add(o);
    }
  }
}

/** 바닥용 툰 재질: 잔무늬 얹고 그늘 없음 (색·종류별 캐시) */
const floorCache = new Map<string, THREE.MeshToonMaterial>();
export function floorToon(color: number, kind: GroundKind) {
  const k = `${color}:${kind}`;
  let m = floorCache.get(k);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), map: groundTex(kind) });
    floorCache.set(k, m);
  }
  return m;
}
