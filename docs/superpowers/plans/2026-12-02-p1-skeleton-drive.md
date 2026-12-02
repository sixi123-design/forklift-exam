# 지게차앱 1차: 뼈대 + 차 몰기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 새 저장소에 굴착앱 공용 파일을 옮기고, 공개문제 도면 코스 위에서 지게차를 운전석 시점으로 몰 수 있게 한다. 바퀴가 라인에 닿으면 경고가 뜬다(자유 연습).

**Architecture:**
- 순수 TS 시뮬(장비 사양, 코스 도면, 후륜 조향 차량, 라인 접촉)은 렌더와 분리한다. 고정 60Hz로 돌린다.
- Three.js 렌더는 시뮬 두 스텝 사이를 보간(`Blend`)해서 그린다.
- 굴착앱의 검증된 파일은 골라서 복사한다. 굴착앱 원본은 건드리지 않는다.

**Tech Stack:** TypeScript 5.6.3, Vite 5.4.11, Three.js 0.170.0, Vitest 2.1.8. 굴착앱과 같은 버전으로 고정한다.

**Spec:** `docs/superpowers/specs/2026-12-02-forklift-design.md`
- 이 계획은 마일스톤 1(뼈대)과 2(차 몰기)를 다룬다.
- 포크·짐·판정·모드·결제는 다음 계획에서 다룬다.

**경로 표기:**
- 원본 `EXC` = `C:\2026\excavator_test\app`
- 대상 `FK` = `C:\2026\forklift\app`
- 명령은 모두 `FK`에서 실행한다.

## Global Constraints

- 굴착앱(`EXC`)은 읽기만 한다. 수정·커밋하지 않는다.
- 화면에 각도·cm·초·% 같은 숫자 HUD를 띄우지 않는다. `?debug`에서만 허용한다.
- 앱 문구는 라벨만 쓴다. 괄호 설명이나 부연은 넣지 않는다.
- 미니뷰·보조 뷰어를 쓰지 않는다. 피드백은 3D 장면으로 준다.
- localStorage 키 접두어는 `fk-`다.
- 장비·코스 수치에는 주석으로 근거를 단다. `[출처: …]`, `[도면]`, `[가정]` 중 하나다.
- 코스 치수는 D(차폭) 배수로 둔다. 라인 폭은 `LINE_W = 0.1`m다. 도면 치수는 **라인 안쪽 끝** 기준이고, 라인은 주행 영역 바깥쪽으로 칠한다.
- 시뮬 dt는 `1/60`으로 고정한다. 렌더는 보간한다.
- 커밋은 태스크마다 한다. 원격 저장소 생성·푸시·배포는 하지 않는다. 배포는 앱 주인이 "배포해"라고 할 때만 한다.
- 커밋 메시지 끝에는 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`를 붙인다.
- 공개문제 원문은 저장소에 넣지 않는다. 조항 번호와 요약만 쓴다.

## Review Focus

1. **진행 중 F↔R 바꾸기:** 움직이는 중에는 기어가 바뀌지 않아야 한다. 멈춘 뒤에만 바뀐다. → Task 5 테스트 `gear change refused while moving`
2. **빠르게 지나가면서 라인을 스치는 경우:** 한 스텝에 0.1m 넘게 이동해도 접촉을 놓치지 않아야 한다. → Task 6 테스트 `swept touch caught at speed`
3. **핸들을 끝까지 감은 채 더 돌리기:** 바퀴는 최대각에서 멈추고 핸들도 더 감기지 않아야 한다. → Task 5 테스트 `steer clamps at lock`
4. **탭이 백그라운드에 갔다가 돌아온 큰 dt:** 시뮬이 한 번에 수백 스텝을 돌거나 차가 순간이동하면 안 된다. 프레임당 최대 스텝을 제한한다. → Task 9 테스트 `fixedSteps caps catch-up`
5. **세로 화면:** 운전석 화면이 세로에서도 핸들·레버가 겹치지 않고 앞이 보여야 한다. → Task 9 스크린샷 확인 단계

---

### Task 1: 저장소 뼈대

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, `.env.example`, `index.html`, `src/main.ts`(빈 진입점), `scripts/deploy.mjs`, `scripts/cleanTree.mjs`, `tests/cleanTree.test.ts`, `README.md`

**Interfaces:**
- Produces: `npm test`, `npm run build`, `npm run dev`, `npm run deploy`
- Produces: `isClean(porcelain: string): boolean` (`scripts/cleanTree.mjs`, 순수 함수)

- [ ] **Step 1: 설정 파일 복사**
  - `EXC`의 `tsconfig.json`, `vite.config.ts`, `.gitignore`, `.env.example`을 그대로 복사한다.
  - `package.json`은 굴착앱 것을 복사한 뒤 `"name": "forklift-practice"`로 바꾼다. 의존성 버전은 그대로 둔다.
  - `scripts/deploy.mjs`도 복사한다.
- [ ] **Step 2: 실패하는 테스트 작성**

```ts
// tests/cleanTree.test.ts
import { isClean } from '../scripts/cleanTree.mjs';
test('clean porcelain', () => expect(isClean('')).toBe(true));
test('modified file blocks', () => expect(isClean(' M src/main.ts\n')).toBe(false));
test('untracked file blocks', () => expect(isClean('?? src/new.ts\n')).toBe(false));
```

- [ ] **Step 3: 실패 확인**
  - 실행: `npx vitest run tests/cleanTree.test.ts`
  - 기대: FAIL (모듈 없음)
- [ ] **Step 4: 배포 전 검사 구현**
  - `scripts/cleanTree.mjs`에 `isClean`을 export한다. 직접 실행되면 `git status --porcelain`을 읽어 깨끗하지 않을 때 `커밋 안 된 변경이 있어 배포를 멈춥니다`를 출력하고 `process.exit(1)` 한다.
  - `package.json`의 deploy를 `node scripts/cleanTree.mjs && npm test && npm run build && node scripts/deploy.mjs`로 바꾼다.
  - `tests/node-fs.d.ts`는 Task 2에서 오므로, `.mjs` import 타입 오류가 나면 `// @ts-expect-error` 대신 `scripts/cleanTree.d.mts`(`export function isClean(p: string): boolean;`)를 둔다.
- [ ] **Step 5: index.html 작성**
  - `<html lang="ko">`, viewport 메타는 굴착앱과 같게 한다.
  - title은 `도전! 지게차 실기`다.
  - `<div id="app"></div>`과 `<script type="module" src="./src/main.ts">`를 넣는다.
  - og 태그는 마일스톤 7에서 넣는다.
- [ ] **Step 6: 통과 확인**
  - 실행: `npm install && npm test && npm run build`
  - 기대: 테스트 3개 PASS, `dist/` 생성
- [ ] **Step 7: git 초기화와 커밋**
  - `git init -b main`, `git add -A`, `git commit -m "뼈대: 빌드·테스트·배포 전 커밋 검사"`
  - `docs/`의 spec과 plan도 함께 커밋한다.

### Task 2: 굴착앱 공용 파일 이식

**Files (EXC → FK, 같은 상대 경로로 복사):**
- `src/core/`: `ruleEngine.ts`, `practiceLog.ts`, `recentLog.ts`, `dailyPass.ts`, `entitlement.ts`
- `src/ui/`: `prefs.ts`, `quality.ts`, `buzz.ts`, `gamepad.ts`, `stats.ts`, `icons.ts`, `machineBuzz.ts`, `driveControls.ts`, `joystick.ts`
- `src/sim/`: `vec.ts`, `poseBlend.ts`
- `src/render/`: `toon.ts`, `groundTex.ts`, `parts.ts`, `scenery.ts`, `backdrop.ts`, `examinerView.ts`
- `tests/`: `fakeStorage.ts`, `node-fs.d.ts`, `entitlement.test.ts`, `dailyPass.test.ts`, `prefs.test.ts`, `quality.test.ts`, `buzz.test.ts`, `poseBlend.test.ts`, `practiceLog.test.ts`, `recentLog.test.ts`, `machineBuzz.test.ts`, `examinerView.test.ts`
- `scripts/review/cdp.mjs`, `tools/layout-lint.js`

**Interfaces:**
- Produces (변경 없이 쓰는 것): `RuleEngine`, `ModeFlags`, `FREE`·`PRACTICE`·`EXAM`·`TUTORIAL`, `Violation`, `RuleDef`(`core/ruleEngine.ts`), `Blend<K>`(`sim/poseBlend.ts`), `SteeringWheel`·`Pedal`(`ui/driveControls.ts`), `Joystick`·`Keys`·`DEADZONE`(`ui/joystick.ts`), `toon`·`toonMachine`·`box`·`withOutline`·`PALETTE`(`render/toon.ts`), `ExaminerView`(`render/examinerView.ts`)
- Produces (바뀌는 것): `PassKind = 'course'`(`core/dailyPass.ts`)

- [ ] **Step 1: 파일 복사**
- [ ] **Step 2: 굴착 전용 의존 끊기**
  - `poseBlend.ts`: `PoseBlend` 클래스와 kinematics import를 지운다. `Blend`, `DriveView`, `driveBlend`는 남긴다.
  - `joystick.ts`: `KEY_ACTIONS`를 지게차용으로 바꾼다. `lift-up`, `lift-down`, `tilt-back`, `tilt-fwd`, `steer-l`, `steer-r`, `accel`, `brake`이고 기본 키는 각각 `I`, `K`, `J`, `L`, `A`, `D`, `W`, `S`다.
  - `dailyPass.ts`: `PassKind`를 `'course'` 하나로 줄인다.
  - 컴파일이 깨지는 굴착 import는 해당 함수째 지운다. 무엇을 지웠는지 커밋 메시지에 적는다.
- [ ] **Step 3: 키 접두어 바꾸기**
  - 모든 이식 파일의 `exc-`를 `fk-`로 바꾼다.
  - 테스트 기대값도 같이 바꾼다.
- [ ] **Step 4: 테스트 추가**

```ts
// tests/prefix.test.ts — 굴착앱 키가 남아 있지 않다
import { readFileSync, readdirSync } from 'node:fs';
test('no exc- storage keys', () => {
  for (const d of ['src/core', 'src/ui'])
    for (const f of readdirSync(d)) expect(readFileSync(`${d}/${f}`, 'utf8')).not.toMatch(/['`]exc-/);
});
```

- [ ] **Step 5: 확인**
  - 실행: `npm test && npm run typecheck`
  - 기대: 모두 PASS, 타입 오류 0
- [ ] **Step 6: 커밋** — `굴착앱 공용 파일 이식 (키 fk-, 굴착 전용 제거)`

### Task 3: 장비 사양

**Files:**
- Create: `src/config/forklift.ts`, `tests/forklift.test.ts`

**Interfaces:**
- Produces:

```ts
export interface ForkliftSpec {
  D: number;            // 차폭 = 좌우 최외측 타이어 바깥 사이 (m) — 코스 단위
  wheelbase: number;    // 앞·뒤 차축 거리
  treadF: number;       // 앞바퀴 좌우 중심 거리
  treadR: number;
  tireF: { w: number; r: number };
  tireR: { w: number; r: number };
  a: number;            // 앞차축 중심 ~ 포크 안쪽 면 (도면 a)
  forkLen: number;      // 포크 길이 (도면 b)
  bodyLen: number;      // 포크 제외 전장
  rearOverhang: number; // 뒷차축 ~ 카운터웨이트 끝
  guardH: number;       // 오버헤드가드 높이
  eye: { back: number; up: number }; // 앞차축 기준 눈 위치 (뒤로, 위로)
  maxSteer: number;     // 뒷바퀴 최대 조향각 rad
  lockTurns: number;    // 핸들 끝↔끝 바퀴 수
}
export const FORKLIFT: ForkliftSpec;
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('D is outer tire span', () => expect(FORKLIFT.D).toBeCloseTo(FORKLIFT.treadF + FORKLIFT.tireF.w, 3));
test('2.5t class ranges', () => {
  expect(FORKLIFT.D).toBeGreaterThan(1.05); expect(FORKLIFT.D).toBeLessThan(1.25);
  expect(FORKLIFT.wheelbase).toBeGreaterThan(1.5); expect(FORKLIFT.wheelbase).toBeLessThan(1.8);
  expect(FORKLIFT.forkLen).toBeCloseTo(1.07, 2);
});
```

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/forklift.test.ts`
- [ ] **Step 3: 값 채우기**
  - 2.5톤급 좌식 디젤 카운터밸런스 카탈로그 2개 이상(예: 두산·현대·클라크 2.5t)에서 전폭, 축간거리, 윤거, 타이어, 포크 길이, 오버헤드가드 높이, 프런트 오버행을 찾아 `[출처: 제조사 모델명, 문서]`로 주석을 단다.
  - 못 찾은 값은 `[가정]`으로 표시한다. 시작점: D≈1.15, wheelbase 1.6, forkLen 1.07, a≈0.47, guardH≈2.1, maxSteer≈75°, lockTurns≈4.
  - `D = treadF + tireF.w`가 성립하게 둔다.
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `장비 사양: 2.5톤급 (근거 주석)`

### Task 4: 코스 도면

**Files:**
- Create: `src/sim/course/courseGeo.ts`, `tests/courseGeo.test.ts`, `docs/코스도면.md`

**Interfaces:**
- Consumes: `ForkliftSpec`(Task 3)
- Produces:

```ts
export type P = { x: number; z: number };        // 평면 좌표 m. 도면 위쪽(하역 스텁) = -z, 드럼통 쪽 = +x, 원점 = 십자 교차점
export const LINE_W = 0.1;
export type LineId = 'ring' | 'island' | 'stub' | 'unload' | 'box' | 'start' | 'parkAux' | 'park' | 'load' | 'backLine';
export interface PaintLine { id: LineId; quad: P[] }   // 칠한 띠 하나 = 볼록 사각형 (곡선은 잘게 나눔)
export interface Course {
  D: number;
  lines: PaintLine[];
  drum: { c: P; r: number };                       // 드럼통 (평면 원)
  stdPallet: { c: P; heading: number };            // 표준 파렛트 중심
  startPose: { frontAxle: P; heading: number };    // 출발 전 원위치 (주차구역 가운데, 드럼통 쪽을 봄)
  zones: { work1: P[]; work2: P[]; park: P[] };    // 구역 다각형 (판정은 다음 계획)
}
export function buildCourse(m: ForkliftSpec): Course;
export function inDrivable(c: Course, p: P): boolean; // 라인 안쪽 주행 영역 안인가
```

**도면 값 (단위 D, 출처: 공개문제 p4) — 실행자는 이 값을 그대로 쓴다:**
- 링 주행면: 7.2 ≤ r ≤ 9.4
- 세로 통로 |x| ≤ 1.1, 가로 통로 |z| ≤ 1.1 (r ≤ 7.2 안). 섬 4개 = r < 7.2 이면서 |x| > 1.1, |z| > 1.1 (모서리는 각짐)
- 위 스텁: |x| ≤ 1.1, z = −9.4 … −11.6. **화물하차선** = z = −11.6 가로선
- 표준 파렛트: 화물하차선 너머 a/2에 파렛트 앞면이 오도록 중심을 둔다 (파렛트 규격 1.1m 정사각, `[가정]`)
- **후진선:** z = −√(7.2² − 1.1²) ≈ −7.12, |x| ≤ 1.1 (섬 위끝 높이. 도면을 비율로 읽음, 강사 확인 대상)
- 아래 박스: z = +9.4 … +11.8, x = −9.0 … +3.0
  - 세로선: 주차선 x = −9.0(박스 왼끝), 주차보조선 x = −5.0, 출발선/도착선 x = −3.0, 화물적재선 x = +3.0(박스 오른끝)
- 박스↔링 개구부: |x| ≤ 1.3, 모서리 필렛 r = 0.8D `[가정]`
- 링 바깥 원 라인은 개구부와 스텁 폭만큼 끊긴다. 박스 윗변은 개구부만큼 끊긴다.
- 드럼통: 중심 (3.0D + 0.29 + LINE_W, 10.6D), r = 0.29m `[가정 200L]`
- 출발 원위치: 앞차축 중심이 주차구역(x −9.0 … −5.0) 가운데, z = 10.6D, heading = +x(드럼통 쪽)
- 구역: 작업구역① = x −3.0 … +3.0 박스 / 작업구역② = 화물하차선 ~ 후진선 / 주차구역 = x −9.0 … −5.0

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
const c = buildCourse(FORKLIFT); const D = FORKLIFT.D;
test('ring lane is drivable', () => { const k = 8.3 * D / Math.SQRT2; expect(inDrivable(c, { x: k, z: k })).toBe(true); expect(inDrivable(c, { x: 9.6 * D, z: 0 })).toBe(false); });
test('island is not drivable', () => { expect(inDrivable(c, { x: 4 * D, z: 4 * D })).toBe(false); });
test('cross channel drivable', () => { expect(inDrivable(c, { x: 0, z: -5 * D })).toBe(true); });
test('stub drivable up to unload line', () => {
  expect(inDrivable(c, { x: 0, z: -11.5 * D })).toBe(true);
  expect(inDrivable(c, { x: 0, z: -11.7 * D })).toBe(false);
});
test('box and opening drivable', () => {
  expect(inDrivable(c, { x: -7 * D, z: 10.6 * D })).toBe(true);
  expect(inDrivable(c, { x: 0, z: 9.35 * D })).toBe(true);
});
test('lines lie outside drivable area (inner-edge rule)', () => {
  for (const l of c.lines.filter((l) => !['start', 'parkAux', 'backLine'].includes(l.id))) {
    const m = centroid(l.quad); expect(inDrivable(c, m)).toBe(false);
  }
});
test('back line height', () => {
  const b = c.lines.filter((l) => l.id === 'backLine'); const zs = b.flatMap((l) => l.quad.map((q) => q.z));
  expect(Math.max(...zs)).toBeCloseTo(-Math.sqrt(7.2 ** 2 - 1.1 ** 2) * D, 1);
});
test('total height 23.4D', () => {
  const zs = c.lines.flatMap((l) => l.quad.map((q) => q.z));
  expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(23.4 * D + 2 * LINE_W, 1);
});
test('start pose sits in park zone facing drum', () => {
  expect(c.startPose.heading).toBeCloseTo(0); expect(c.startPose.frontAxle.x).toBeGreaterThan(-9 * D);
  expect(c.startPose.frontAxle.x).toBeLessThan(-5 * D);
});
```

  - `centroid`는 테스트 파일 안의 도우미다.
  - 가로지르는 선(출발선, 주차보조선, 후진선)은 주행 영역 **안**에 칠해진다.
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현**
  - 곡선(링 원, 섬 사분원, 필렛)은 0.25m 이하 길이의 사각형 조각으로 나눈다.
  - `inDrivable`은 위 영역식(링·통로·스텁·박스·개구부·필렛)의 합으로 계산한다. 라인 다각형에 의존하지 않는다.
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: `docs/코스도면.md` 작성**
  - 좌표계, 위 값 표, `[가정]` 목록(필렛, 드럼통, 파렛트, 후진선)을 적는다.
  - 공개문제 원문은 옮기지 않는다.
- [ ] **Step 6: 커밋** — `코스 도면 (D 기반, 라인 안쪽 끝 기준)`

### Task 5: 후륜 조향 차량

**Files:**
- Create: `src/sim/vehicle.ts`, `tests/vehicle.test.ts`
- 참고(복사 아님): `EXC/src/sim/drive/driveSession.ts:225-300`의 조향·속도 로직

**Interfaces:**
- Consumes: `ForkliftSpec`, `P`
- Produces:

```ts
export type Gear = 'F' | 'N' | 'R';
export interface VehicleInput { wheelDelta: number; steerRate: number; accel: number; brake: number } // accel·brake 0..1, wheelDelta = 이번 프레임에 손으로 돌린 핸들 각(rad, +왼쪽)
export interface VehicleParams { vFwd: number; vRev: number; creep: number; accel: number; brakeDecel: number; coastDecel: number; parkDrag: number; steerDrift: number; steerRate: number; rpmIdle: number; rpmRise: number; stopSpeed: number }
export const VEHICLE_PARAMS: VehicleParams;
export class Vehicle {
  constructor(m: ForkliftSpec, start: { frontAxle: P; heading: number }, p?: Partial<VehicleParams>);
  frontAxle: P; heading: number; steer: number; wheelAngle: number; lockPush: number;
  speed: number; gear: Gear; parking: boolean; rpm: number; roll: number;
  input: VehicleInput;
  get fwd(): P; get left(): P; get rearAxle(): P;
  setGear(g: Gear): boolean;          // 움직이는 중이면 false, 안 바뀜
  wheelRects(): P[][];                // [왼앞, 오앞, 왼뒤, 오뒤] 접지 사각형, 뒷바퀴는 조향각만큼 돌림
  step(dt: number): void;
}
```

**동작 규칙 (스펙 §6·§7):**
- 기준점은 **앞차축 가운데**다(앞바퀴는 고정, 뒷바퀴가 조향).
  - heading은 `atan2(z, x)`이고 `fwd = (cos h, sin h)`, `left = (sin h, −cos h)`다. 굴착앱과 같다. 도면 위쪽이 −z라서 왼쪽으로 돌면 heading이 **줄어든다**.
  - 운동학: `heading −= ds · tan(steer) / wheelbase`. steer가 +이면 차가 왼쪽으로 돈다. 뒷바퀴를 반대로 꺾어 뒤가 바깥으로 돌아 나간다.
- 핸들: `steerRatio = lockTurns·2π / (2·maxSteer)`. 나머지(끝 lock, `lockPush`, drift)는 굴착앱 `DriveSession` 조향 블록과 같다. drift 기본은 0.5°/s `[가정, 강사 확인]`.
- 엔진 rpm: 0..1. `rpm → rpmIdle + (1−rpmIdle)·accel`로 `rpmRise`/s 속도로 따라간다. rpmIdle = 0.3이다.
- 구동(토크컨버터): 기어가 들어가 있으면 목표 속도 = `dir · (creep + (vmax − creep)·(rpm − rpmIdle)/(1 − rpmIdle))`다. 공회전에서도 creep(0.3m/s)으로 기어간다.
- 브레이크 페달(인칭 겸용):
  - 0~0.5 구간은 구동을 끊는다. 구동력에 `1 − brake/0.5`를 곱한다.
  - 0.5~1 구간은 제동한다. 감속 = `brakeDecel · (brake − 0.5)/0.5`다.
  - 브레이크를 밟은 채 가속하면 rpm만 오르고 차는 안 간다.
- 주차브레이크가 걸리면 속도 상한은 `parkDrag`(0.2m/s)다.
- 시작 값: vFwd 3.0, vRev 2.5, accel 1.0, brakeDecel 3.5, coastDecel 1.2, rpmRise 1.5 `[가정, 강사 확인]`

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
const start = { frontAxle: { x: 0, z: 0 }, heading: 0 };
const run = (v: Vehicle, s: number) => { for (let i = 0; i < s * 60; i++) v.step(1 / 60); };
test('creeps at idle in F', () => { const v = new Vehicle(FORKLIFT, start); v.parking = false; v.setGear('F'); run(v, 3); expect(v.speed).toBeCloseTo(0.3, 1); });
test('brake+accel revs without moving', () => { const v = new Vehicle(FORKLIFT, start); v.parking = false; v.setGear('F'); v.input = { wheelDelta: 0, steerRate: 0, accel: 1, brake: 1 }; run(v, 2); expect(v.rpm).toBeGreaterThan(0.9); expect(Math.abs(v.speed)).toBeLessThan(0.01); });
test('gear change refused while moving', () => { const v = new Vehicle(FORKLIFT, start); v.parking = false; v.setGear('F'); v.input.accel = 1; run(v, 1); expect(v.setGear('R')).toBe(false); expect(v.gear).toBe('F'); });
test('rear swings out on left turn', () => {
  const v = new Vehicle(FORKLIFT, start); v.parking = false; v.setGear('F'); v.steer = FORKLIFT.maxSteer * 0.6;
  const r0 = v.rearAxle; v.input.accel = 0.3; run(v, 0.5);
  expect(v.heading).toBeLessThan(0); // 왼쪽 = −z 쪽으로 돎
  // 왼쪽으로 돌 때 뒷차축은 오른쪽(left 반대)으로 밀려난다
  const d = { x: v.rearAxle.x - r0.x, z: v.rearAxle.z - r0.z }; expect(d.x * v.left.x + d.z * v.left.z).toBeLessThan(0);
});
test('steer clamps at lock', () => { const v = new Vehicle(FORKLIFT, start); v.input.wheelDelta = 100; v.step(1 / 60); expect(v.steer).toBeCloseTo(FORKLIFT.maxSteer); expect(v.lockPush).toBeGreaterThan(0); });
test('parking brake caps speed', () => { const v = new Vehicle(FORKLIFT, start); v.setGear('F'); v.input.accel = 1; run(v, 3); expect(v.speed).toBeLessThanOrEqual(0.2 + 1e-6); });
test('min turn radius ~ 2.2m class', () => {
  const v = new Vehicle(FORKLIFT, start); v.parking = false; v.setGear('F'); v.steer = FORKLIFT.maxSteer; v.input.accel = 0;
  const pts: P[] = []; for (let i = 0; i < 60 * 20; i++) { v.step(1 / 60); pts.push(v.rearAxle); }
  const R = radiusOf(pts); expect(R).toBeGreaterThan(1.4); expect(R).toBeLessThan(2.6);
});
```

  - `radiusOf`는 테스트 파일 안에 둔다. 점들의 중심까지 거리 평균을 낸다.
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `후륜 조향 차량: 크리프·인칭·rpm`

### Task 6: 라인 접촉

**Files:**
- Create: `src/sim/course/lineTouch.ts`, `tests/lineTouch.test.ts`

**Interfaces:**
- Consumes: `Course`, `PaintLine`, `LineId`(Task 4), `Vehicle.wheelRects()`(Task 5)
- Produces:

```ts
export function polysOverlap(a: P[], b: P[]): boolean;            // 볼록 다각형 SAT
export function touchedLines(c: Course, rects: P[][]): Set<LineId>; // 지금 자세
export function sweptTouch(c: Course, before: P[][], after: P[][], step?: number): Set<LineId>; // 두 자세 사이를 step(기본 0.1m) 간격으로 보간
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('overlap basic', () => { expect(polysOverlap(sq(0, 0, 1), sq(0.5, 0, 1))).toBe(true); expect(polysOverlap(sq(0, 0, 1), sq(2, 0, 1))).toBe(false); });
test('start pose touches nothing', () => { const v = new Vehicle(FORKLIFT, c.startPose); expect(touchedLines(c, v.wheelRects()).size).toBe(0); });
test('wheel on ring outer line detected', () => { /* 차를 바퀴 바깥면이 r = 9.4D + 0.05 에 오게 놓는다 */ expect(touchedLines(c, rectsAt(9.4 * D + 0.05 - FORKLIFT.D / 2)).has('ring')).toBe(true); });
test('swept touch caught at speed', () => {
  const a = rectsAtX(-0.3), b = rectsAtX(+0.3); // 한 스텝에 0.6m, 둘 다 가로선(출발선 폭 0.1) 밖
  expect(touchedLines(c, a).has('start') || touchedLines(c, b).has('start')).toBe(false);
  expect(sweptTouch(c, a, b).has('start')).toBe(true);
});
```

  - `sq`, `rectsAt`, `rectsAtX`는 테스트 도우미다. `rectsAtX`는 출발선 중심 x 기준으로 앞바퀴 사각형을 놓는다.
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현**
  - 먼저 라인 띠마다 바운딩 박스로 거른 뒤 SAT를 돌린다. 저가폰 대비다.
  - 보간은 각 꼭짓점 선형 보간이다. 조각 수 = `ceil(max 꼭짓점 이동 / step)`.
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `라인 접촉 (SAT, 스윕 0.1m)`

### Task 7: 지게차 3D 모델

**Files:**
- Create: `src/render/forkliftView.ts`, `tests/forkliftView.test.ts`

**Interfaces:**
- Consumes: `ForkliftSpec`, `toonMachine`·`box`·`withOutline`·`PALETTE`(Task 2)
- Produces:

```ts
export interface ForkliftPose { x: number; z: number; heading: number; steer: number; roll: number; lift: number; tilt: number } // lift(m)·tilt(rad, +후경)는 이번 계획에선 0 고정
export class ForkliftView {
  readonly root: THREE.Group;
  constructor(m: ForkliftSpec, quality: QLevel);
  setPose(p: ForkliftPose): void;      // 앞차축 가운데 = (x, 0, z)
  eyeWorld(out: THREE.Vector3): THREE.Vector3;
  setCabView(on: boolean): void;       // 운전석 시점: 머리 안쪽에 걸리는 지붕 안쪽면·좌석 숨김
  readonly forkTips: THREE.Object3D;   // 포크 끝 (다음 계획의 시선·판정 기준)
}
```

- 구성: 차체, 카운터웨이트, 오버헤드가드(기둥 4개 + 지붕 격자), 좌석, 핸들+노브, 계기판, 마스트(아우터·이너 레일, 리프트 실린더, 체인), 핑거바, 포크 2개, 바퀴 4개(앞 복륜 아님, 뒤 조향)
- 색은 시험장 지게차 보편색인 노랑 차체 + 검정 마스트다 `[가정]`. 특정 제조사 로고·디자인은 흉내 내지 않는다.
- 삼각형 예산은 화질 0단 6천, 2단 2만 이하다.
- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('wheel span equals D', () => { const v = new ForkliftView(FORKLIFT, 1); v.setPose(P0); const b = boundsOf(v.wheels); expect(b.max.x - b.min.x).toBeCloseTo(FORKLIFT.D, 2); /* heading 0 = +x 진행, 차폭은 z축 */ });
test('fork inner face at a ahead of front axle', () => { /* 포크 뒷면(핑거바 앞면) x ≈ a */ });
test('triangle budget', () => { expect(triCount(new ForkliftView(FORKLIFT, 0).root)).toBeLessThan(6000); expect(triCount(new ForkliftView(FORKLIFT, 2).root)).toBeLessThan(20000); });
test('eye above seat, behind front axle', () => { const e = new ForkliftView(FORKLIFT, 1).eyeWorld(new THREE.Vector3()); expect(e.y).toBeGreaterThan(1.5); expect(e.x).toBeLessThan(0); });
```

  - 첫 테스트는 실제 측정 방향에 맞게 x/z를 고른다. `heading 0`이 `+x` 진행이므로 차폭은 z 방향이다.
  - `wheels`는 테스트용으로 노출하는 `Object3D[]`다.
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `지게차 3D 모델 (치수 = 사양)`

### Task 8: 코스 장면

**Files:**
- Create: `src/render/courseView.ts`, `tests/courseView.test.ts`

**Interfaces:**
- Consumes: `Course`(Task 4), `groundTex`·`Parts`·`scenery`·`backdrop`(Task 2)
- Produces: `class CourseView { readonly group: THREE.Group; constructor(c: Course, quality: QLevel); flashLine(id: LineId): void }`

- 바닥은 콘크리트 마감이다. 라인은 `c.lines` 사각형을 그대로 흰 페인트 메시로 그린다(판정 모양 = 화면 모양).
  - 사각형을 병합해 드로우콜 1개로 만든다.
- 드럼통(3단 띠), 그 위에 이동 파렛트와 화물 상자 30kg를 두고, 표준 파렛트를 놓는다. 이번 계획에서는 정적 메시다.
- 배경은 굴착앱 기조대로 낮은 담장·하늘만 둔다. 화질 0단에서는 배경을 덜어낸다.
- `flashLine`은 닿은 라인 조각을 잠깐 붉게 표시한다. 자유 연습 피드백이고 3D 장면 안에서 보여 준다.
- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('line mesh matches course quads', () => { const v = new CourseView(c, 1); const g = lineGeometry(v); expect(bounds(g)).toEqual(boundsOfQuads(c.lines)); });
test('lines are one draw call', () => { expect(countMeshes(new CourseView(c, 1).group, 'lines')).toBe(1); });
```

- [ ] **Step 2: 실패 확인** · **Step 3: 구현** · **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `코스 장면: 라인·드럼통·파렛트`

### Task 9: 앱 조립 (자유 운전)

**Files:**
- Create: `src/app/loop.ts`, `src/app/cabCamera.ts`, `src/app/driveScreen.ts`, `src/ui/styles.css`, `tests/loop.test.ts`, `tests/cabCamera.test.ts`
- Modify: `src/main.ts`, `index.html`

**Interfaces:**
- Consumes: `Vehicle`(Task 5), `sweptTouch`(Task 6), `ForkliftView`(Task 7), `CourseView`(Task 8), `Blend`·`SteeringWheel`·`Pedal`·`Keys`·`Gamepad`·`quality`(Task 2)
- Produces:

```ts
// loop.ts — 순수
export const SIM_DT = 1 / 60; export const MAX_STEPS = 8;
export function fixedSteps(acc: number, frameDt: number): { steps: number; acc: number }; // 남은 누적 시간 반환, steps ≤ MAX_STEPS, 넘치면 버림
// cabCamera.ts — 순수
export interface Gaze { yaw: number; pitch: number } // 차체 기준
export function cabGaze(gear: Gear, steer: number, speed: number, lean: boolean): Gaze;
```

**카메라 규칙:**
- 전진: 진행 방향에서 조향 쪽으로 최대 15° 돌려 본다.
- 후진(R): 오른쪽 어깨 너머로 160° 돌아 아래로 15° 내려 본다. 뒷바퀴와 라인이 보여야 한다.
- 몸 내밀기(`lean`): 눈을 왼쪽으로 0.35m 옮기고 포크 쪽 아래를 본다.
- 바뀔 때는 0.3초 동안 부드럽게 옮긴다(굴착앱 `driveApp` 방식).
- 마스트가 앞 시야 가운데를 가리는 것이 정상이다. 가림을 줄이려고 마스트를 투명하게 만들지 않는다.

**화면(가로 주):**
- 왼쪽 아래: `SteeringWheel`(노브 표시)
- 왼쪽 위: F·N·R 레버 버튼
- 오른쪽 아래: 브레이크·가속 `Pedal`
- 위: 주차브레이크·몸 내밀기·시점 버튼
- 리프트·틸트 레버 자리는 비워 둔다(다음 계획).
- 키보드는 `Keys` 매핑, 게임패드도 지원한다.
- 라인에 닿으면 `flashLine` + `buzz` 짧게, 그리고 화면 위 한 줄 `라인에 닿았어요`를 띄운다.
- `?debug`에서는 fps, 속도, rpm, 조향각을 표시한다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('fixedSteps normal frame', () => { const r = fixedSteps(0, 1 / 60); expect(r.steps).toBe(1); });
test('fixedSteps caps catch-up', () => { const r = fixedSteps(0, 5); expect(r.steps).toBe(MAX_STEPS); expect(r.acc).toBeLessThan(SIM_DT); });
test('reverse looks back', () => { expect(Math.abs(cabGaze('R', 0, -0.5, false).yaw)).toBeGreaterThan((150 * Math.PI) / 180); });
test('forward follows steer, bounded', () => { expect(Math.abs(cabGaze('F', 1.3, 1, false).yaw)).toBeLessThanOrEqual((15 * Math.PI) / 180 + 1e-9); });
```

- [ ] **Step 2: 실패 확인** · **Step 3: 구현** · **Step 4: 통과 확인** (`npm test && npm run typecheck`)
- [ ] **Step 5: 직접 해 보기 (Edge 헤드리스)**
  - `npm run dev -- --port 5199`를 띄우고 `scripts/review/cdp.mjs`로 `http://localhost:5199/?debug`를 연다.
  - 순서: 주차브레이크 풀기 → F → 가속 → 출발선 넘기 → 개구부로 좌회전 → 세로 통로 북진 → R로 후진
  - 가로 844×390, 세로 390×844, 360×740에서 스크린샷을 찍어 확인한다.
  - 확인 항목:
    - 마스트 너머로 길이 보인다.
    - 후진 시점에서 뒷바퀴와 라인이 보인다.
    - 버튼이 겹치지 않는다.
    - 터치 영역이 44px 이상이다(`tools/layout-lint.js`).
  - 끝나면 브라우저와 서버를 끈다. 모든 msedge를 강제 종료하지는 않는다.
- [ ] **Step 6: 커밋** — `자유 운전: 운전석 시점·핸들·페달·라인 경고`

### Task 10: 강사 검수 1차 (조작감)

**Files:**
- Create: `docs/reviews/2026-12-xx-강사-조작감.md`, `scripts/review/instructor.md`(페르소나 프롬프트)

- [ ] **Step 1: 강사 검수자 투입**
  - 새 서브에이전트에 아래 자료를 준다.
    - 페르소나: 20년 차 지게차 학원 강사, 시험 감독 경험, 공개문제 숙지
    - 자료: 스펙 §5~§8, `src/config/forklift.ts`와 `VEHICLE_PARAMS` 값과 근거 주석, Task 9 스크린샷, `docs/코스도면.md`
  - 묻는 것:
    - 크리프·가속·제동·조향 수치가 시험장 2.5톤과 비슷한가
    - 핸들 바퀴 수와 drift가 맞는가
    - 후진 시선이 맞는가
    - 개구부 필렛, 후진선 위치, 라인 폭이 실제 시험장 감각과 맞는가
  - 정석·야매 구분을 표시하게 한다.
- [ ] **Step 2: 판정**
  - 지적을 공개문제와 사양 근거로 하나씩 수용하거나 반박한다.
  - 수용한 수치는 고치고 주석에 `[강사 검토 2026-12-xx]`를 단다.
  - 정석 여부가 애매한 것은 앱 주인에게 물을 목록으로 남긴다.
- [ ] **Step 3: 확인** — `npm test`, 고친 값으로 Task 9 Step 5를 다시 해 본다.
- [ ] **Step 4: 커밋** — `강사 검수 1차 반영`

---

## 다음 계획 (이 계획이 끝난 뒤 따로 작성)

- **P2 포크와 짐:** 마스트 기구학, 유압-rpm, 리프트·틸트 레버, 파렛트 삽입·상하차, 드럼통 접촉. 끝나면 아스트라 검토(상태 머신)
- **P3 코스 판정:** 실격 18개 1:1, 경로 구간 순서, 시간·점수, 판정명세. 끝나면 아스트라 검토
- **P4 모드:** 배우기 레슨·시범, 자유·연습 시험·실제 시험, 결과표
- **P5 결제·홈·마감:** 검로드, 하루 무료판, 홈(세로), 사운드, 배경, 성능, 최종 검수
