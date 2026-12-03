/**
 * 시험장 장면: 바닥 마감 + 칠한 라인 + 드럼통·파렛트.
 * 라인은 sim/course/courseGeo의 사각형 조각을 그대로 그린다 (판정 모양 = 화면 모양). 조각 전부 메시 하나.
 * 배경 기조 (굴착앱): 장비가 주인공, 소품 대신 마감, 운전석에서 보이는 곳만 공들임, 저가폰은 덜어냄.
 */
import * as THREE from 'three';
import type { Course, LineId, P } from '../sim/course/courseGeo';
import type { PalletPose } from '../sim/load/pallet';
import type { QLevel } from '../ui/quality';
import { farRidge, skyDome } from './backdrop';
import { buildYard, padBounds } from './examYard';
import { groundTex, worldUv } from './groundTex';
import { DRUM_H, makeCargo, makeDrum, makePallet, PALLET_H } from './palletView';
import { gradientMap } from './toon';

const PAINT = new THREE.Color(0xf4f3ee);
const HIT = new THREE.Color(0xff3b30);
/** 닿은 라인이 붉게 남는 시간 (s) */
const FLASH_T = 0.8;
const AXIS = new THREE.Vector3();

export class CourseView {
  readonly group = new THREE.Group();
  readonly drum: THREE.Group;
  /** 이동 파렛트 (처음엔 드럼통 위) — 다음 계획에서 포크에 실림 */
  readonly movingPallet: THREE.Group;
  readonly cargo: THREE.Group;
  readonly stdPallet: THREE.Group;
  private lineMesh: THREE.Mesh;
  private lineIds: LineId[] = [];
  private flash = new Map<LineId, number>();

  constructor(
    readonly c: Course,
    readonly quality: QLevel,
  ) {
    this.buildGround();
    this.lineMesh = this.buildLines();
    const seg = quality === 0 ? 12 : 20;
    this.drum = makeDrum(c.drum.r, seg);
    this.drum.position.set(c.drum.c.x, 0, c.drum.c.z);
    this.movingPallet = makePallet(quality === 0 ? 1 : 2);
    this.movingPallet.position.set(c.drum.c.x, DRUM_H, c.drum.c.z);
    // 드럼통 위 파렛트: 구멍이 출발선 쪽(−x)을 봄
    this.cargo = makeCargo();
    this.cargo.position.set(0, PALLET_H, 0);
    this.movingPallet.add(this.cargo);
    this.stdPallet = makePallet(quality === 0 ? 1 : 2, true);
    this.stdPallet.position.set(c.stdPallet.c.x, 0, c.stdPallet.c.z);
    // 표준 파렛트: 구멍이 스텁 쪽(+z)을 봄 → 로컬 −x를 +z로
    this.stdPallet.rotation.y = -c.stdPallet.heading;
    this.group.add(this.drum, this.movingPallet, this.stdPallet);
    this.buildBackdrop();
  }

  private buildGround() {
    const c = this.c;
    const D = c.D;
    const hasDom = typeof document !== 'undefined';
    const mat = (color: number, kind: 'asphalt' | 'concrete') => {
      const m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap() });
      if (hasDom) m.map = groundTex(kind);
      return m;
    };
    // 코스 판 (아스팔트): 링 바깥 + 2m
    const { zTop, zBot, xL, xR } = padBounds(D);
    const pad = new THREE.PlaneGeometry(xR - xL, zBot - zTop).rotateX(-Math.PI / 2).translate((xL + xR) / 2, 0, (zTop + zBot) / 2);
    worldUv(pad, 'asphalt');
    const padMesh = new THREE.Mesh(pad, mat(0x8d8f92, 'asphalt'));
    padMesh.name = 'pad';
    this.group.add(padMesh);
    // 바깥 바닥 (콘크리트), 판보다 살짝 아래
    const outer = new THREE.PlaneGeometry(160, 160, 1, 1).rotateX(-Math.PI / 2).translate(0, -0.01, 0);
    worldUv(outer, 'concrete');
    this.group.add(new THREE.Mesh(outer, mat(0xb9b6ae, 'concrete')));
    // 판 가장자리 경계석 (보통 화질 이상)
    if (this.quality > 0) {
      const curb = new THREE.MeshToonMaterial({ color: 0xd8d6cf, gradientMap: gradientMap() });
      const k = 0.12;
      const add = (w: number, d: number, x: number, z: number) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d).translate(x, 0.03, z), curb);
        this.group.add(m);
      };
      add(xR - xL + 2 * k, k, (xL + xR) / 2, zTop - k / 2);
      add(xR - xL + 2 * k, k, (xL + xR) / 2, zBot + k / 2);
      add(k, zBot - zTop, xL - k / 2, (zTop + zBot) / 2);
      add(k, zBot - zTop, xR + k / 2, (zTop + zBot) / 2);
    }
  }

  private buildLines() {
    const lines = this.c.lines;
    const pos = new Float32Array(lines.length * 6 * 3);
    const col = new Float32Array(lines.length * 6 * 3);
    const y = 0.004;
    let i = 0;
    for (const l of lines) {
      const q = l.quad;
      // 두 삼각형 (위를 보게: 감기는 방향은 재질 양면으로 해결)
      for (const k of [0, 1, 2, 0, 2, 3]) {
        pos.set([q[k].x, y, q[k].z], i * 3);
        col.set([PAINT.r, PAINT.g, PAINT.b], i * 3);
        i++;
      }
      this.lineIds.push(l.id);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(
      g,
      new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap(), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    m.name = 'lines';
    this.group.add(m);
    return m;
  }

  private buildBackdrop() {
    // 시험장 둘레 (난간·사무실·차양·정비동·조명탑): 노드 테스트에서도 만듦 (그리기 수 확인)
    this.group.add(buildYard(this.c.D, this.quality));
    if (typeof document === 'undefined') return;
    this.group.add(skyDome(0x7fb6e6, 0xdbe9f2, 'sky'));
    if (this.quality > 0) this.group.add(farRidge(0x8fa79a, 0xdbe9f2, 'ridge'));
  }

  /**
   * 파렛트 자세 (새 객체 없이 위치·회전만). pose.y = 바닥면, rotation.y = −heading.
   * pitch = 마스트 틸트 (+ 후경): 그룹 로컬에서 구멍이 −x, 포크가 +x로 들어가므로 z축 +회전이 먼 쪽(+x) 끝을 올림
   */
  setPallet(g: 'moving' | 'std', p: PalletPose, pitch: number) {
    const o = g === 'moving' ? this.movingPallet : this.stdPallet;
    o.position.set(p.x, p.y, p.z);
    o.rotation.set(0, -p.heading, pitch);
  }

  /**
   * 드럼통 흔들림·전도: 바닥 모서리(dir 쪽)를 축으로 lean만큼 기울임. 넘어지면 lean = π/2라 옆으로 누움.
   * 원점이 밑면 가운데라 축 = up × dir, 모서리 P = c + dir·r에서 회전한 자리로 옮김
   */
  setDrum(lean: number, dir: P, toppled: boolean) {
    const d = this.drum;
    const a = toppled ? Math.PI / 2 : lean;
    const r = this.c.drum.r;
    const c = this.c.drum.c;
    // R·dir = cos·dir − sin·up → 위치 = c + dir·r(1−cos) + up·r·sin
    d.position.set(c.x + dir.x * r * (1 - Math.cos(a)), r * Math.sin(a), c.z + dir.z * r * (1 - Math.cos(a)));
    d.quaternion.setFromAxisAngle(AXIS.set(dir.z, 0, -dir.x), a);
  }

  /** 라인에 닿음: 그 라인 조각이 잠깐 붉게 */
  flashLine(id: LineId) {
    this.flash.set(id, FLASH_T);
    this.paint();
  }

  update(dt: number) {
    if (!this.flash.size) return;
    for (const [id, t] of this.flash) {
      const n = t - dt;
      if (n <= 0) this.flash.delete(id);
      else this.flash.set(id, n);
    }
    this.paint();
  }

  private paint() {
    const col = this.lineMesh.geometry.getAttribute('color') as THREE.BufferAttribute;
    const tmp = new THREE.Color();
    for (let i = 0; i < this.lineIds.length; i++) {
      const t = this.flash.get(this.lineIds[i]);
      if (t === undefined) tmp.copy(PAINT);
      else tmp.copy(PAINT).lerp(HIT, Math.min(1, t / (FLASH_T * 0.5)));
      for (let k = 0; k < 6; k++) col.setXYZ(i * 6 + k, tmp.r, tmp.g, tmp.b);
    }
    col.needsUpdate = true;
  }
}
