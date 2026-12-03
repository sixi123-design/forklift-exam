import { describe, expect, it } from 'vitest';
import { Blend, driveBlend } from '../src/sim/poseBlend';

type K = 'swing' | 'boom' | 'arm' | 'bucket';
const mk = () => new Blend<K>(['swing', 'boom', 'arm', 'bucket'], { swing: 0.2, boom: 0.2, arm: 0.2, bucket: 0.2 });

const P = (swing: number) => ({ swing, boom: 0.3, arm: -1.5, bucket: 0.5 });
/** 일정한 속도로 도는 시뮬을 화면 주사율 hz로 그렸을 때, 프레임마다 그려진 각 변화 */
function drawn(hz: number, blend: boolean) {
  const b = mk();
  const STEP = 1 / 60;
  const w = 1.0; // rad/s
  const owner = {};
  const pose = P(0);
  let acc = STEP - 0.0003; // 실제 rAF는 스텝 경계 근처에서 흔들린다
  const out: number[] = [];
  let lastDrawn = 0;
  b.begin(owner, pose);
  for (let f = 0; f < 240; f++) {
    // 주사율 흔들림 (실제 rAF처럼 ±0.7ms)
    acc += 1 / hz + (f % 3 === 0 ? 0.0007 : f % 3 === 1 ? -0.0007 : 0);
    b.begin(owner, pose);
    while (acc >= STEP) {
      b.before(pose);
      pose.swing += w * STEP;
      b.after(pose);
      acc -= STEP;
    }
    const s = blend ? b.blend(pose, acc / STEP).swing : pose.swing;
    if (f > 10) out.push(s - lastDrawn);
    lastDrawn = s;
  }
  const ideal = w / hz;
  return out.filter((d) => Math.abs(d / ideal - 1) > 0.3).length / out.length;
}

describe('렌더 보간 (선회 끊김)', () => {
  it('보간 없으면 120Hz·60Hz 흔들림에서 튀는 프레임이 많다', () => {
    expect(drawn(120, false)).toBeGreaterThan(0.3);
    expect(drawn(60, false)).toBeGreaterThan(0.1);
  });
  it('보간하면 60·120·50Hz 모두 고르게', () => {
    for (const hz of [60, 120, 50]) expect(drawn(hz, true)).toBeLessThan(0.02);
  });
  it('순간이동·새 판·시뮬 밖 setPose는 섞지 않고 바로 그 자리', () => {
    const b = mk();
    const o = {};
    const p = P(1);
    b.begin(o, p);
    b.before(p);
    p.swing = 3; // 되감기
    b.after(p);
    expect(b.blend(p, 0.5).swing).toBe(3);
    p.swing = 2; // 연출이 setPose
    b.begin(o, p);
    expect(b.blend(p, 0).swing).toBe(2);
    const q = P(0.5);
    b.begin({}, q); // 새 판
    expect(b.blend(q, 0.3).swing).toBe(0.5);
  });
});

describe('주행 보간', () => {
  it('위치를 섞고, 1m 넘게 튀면(순간이동) 섞지 않는다', async () => {
    const { driveBlend } = await import('../src/sim/poseBlend');
    const b = driveBlend();
    const o = {};
    const c = { x: 0, z: 0, heading: 0, steer: 0, roll: 0, lift: 0, tilt: 0 };
    b.begin(o, c);
    b.before(c);
    c.x = 0.05;
    b.after(c);
    expect(b.blend(c, 0.5).x).toBeCloseTo(0.025, 6);
    b.before(c);
    c.x = 5;
    b.after(c);
    expect(b.blend(c, 0.5).x).toBe(5);
  });
});

it('drive blend carries lift and tilt', () => {
  const b = driveBlend();
  const owner = {};
  const v = { x: 0, z: 0, heading: 0, steer: 0, roll: 0, lift: 0, tilt: 0 };
  b.begin(owner, v);
  b.before(v);
  v.lift = 0.01;
  v.tilt = 0.002;
  b.after(v);
  const out = b.blend(v, 0.5);
  expect(out.lift).toBeCloseTo(0.005, 9);
  expect(out.tilt).toBeCloseTo(0.001, 9);
});
