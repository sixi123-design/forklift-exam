import { describe, expect, it } from 'vitest';
import { BEEP, firingHz, MachineSound, SILENT, soundMix, thunkOf, VOL, type SoundState } from '../src/ui/machineSound';
import type { LoadEvent } from '../src/sim/load/pallet';

const base = (o: Partial<SoundState> = {}): SoundState => ({ active: true, paused: false, rpm: 0.3, lift: 0, tilt: 0, atEnd: false, gear: 'N', ...o });

describe('엔진 소리', () => {
  it('공회전 약 25Hz(750rpm 4기통), 최고 약 83Hz, rpm이 오르면 높고 크고 밝아짐', () => {
    expect(firingHz(0.3)).toBeCloseTo(25, 1);
    expect(firingHz(1)).toBeCloseTo(83.3, 1);
    const idle = soundMix(base());
    const rev = soundMix(base({ rpm: 0.8 }));
    expect(rev.engHz).toBeGreaterThan(idle.engHz);
    expect(rev.engGain).toBeGreaterThan(idle.engGain);
    expect(rev.engCut).toBeGreaterThan(idle.engCut);
    // 공회전에도 들림
    expect(idle.engGain).toBeGreaterThan(0);
  });
  it('크기는 작게: 엔진 최대도 전체 크기의 절반 아래, 유압·경보는 엔진보다 작음', () => {
    const top = soundMix(base({ rpm: 1, lift: 1, atEnd: true }));
    expect(top.engGain).toBeLessThan(0.5);
    expect(VOL.master).toBeLessThanOrEqual(0.5);
    expect(VOL.pump + VOL.relief).toBeLessThan(VOL.eng);
    expect(VOL.beep).toBeLessThan(VOL.eng);
  });
});

describe('유압 소리', () => {
  it('레버를 안 잡으면 펌프·흐름·릴리프 0', () => {
    const m = soundMix(base({ rpm: 1 }));
    expect(m.pumpGain).toBe(0);
    expect(m.flowGain).toBe(0);
    expect(m.relief).toBe(0);
  });
  it('올림은 rpm이 높을수록 크고 높음 (유압 속도 = 엔진 회전)', () => {
    const lo = soundMix(base({ lift: 1, rpm: 0.3 }));
    const hi = soundMix(base({ lift: 1, rpm: 1 }));
    expect(lo.pumpGain).toBeGreaterThan(0);
    expect(hi.pumpGain).toBeGreaterThan(lo.pumpGain);
    expect(hi.pumpHz).toBeGreaterThan(lo.pumpHz);
    expect(hi.flowGain).toBeGreaterThan(lo.flowGain);
  });
  it('내림은 자중이라 펌프는 조용하고 흐름만 작게', () => {
    const up = soundMix(base({ lift: 1 }));
    const down = soundMix(base({ lift: -1 }));
    expect(down.pumpGain).toBe(0);
    expect(down.flowGain).toBeGreaterThan(0);
    expect(down.flowGain).toBeLessThan(up.flowGain + 1e-9);
  });
  it('틸트도 소리 남, 살짝 잡으면 작게 (레버 곡선)', () => {
    const half = soundMix(base({ tilt: -0.5 }));
    const full = soundMix(base({ tilt: -1 }));
    expect(half.pumpGain).toBeGreaterThan(0);
    expect(full.pumpGain).toBeGreaterThan(half.pumpGain);
  });
  it('끝에 닿아 더 밀면 릴리프, 엔진이 살짝 처짐', () => {
    const free = soundMix(base({ lift: 1, rpm: 0.8 }));
    const end = soundMix(base({ lift: 1, rpm: 0.8, atEnd: true }));
    expect(end.relief).toBeGreaterThan(0);
    expect(end.engHz).toBeLessThan(free.engHz);
  });
});

describe('후진 경보', () => {
  it('R일 때만, 멈춤(메뉴)엔 안 울림', () => {
    expect(soundMix(base({ gear: 'R' })).beep).toBe(true);
    expect(soundMix(base({ gear: 'F' })).beep).toBe(false);
    expect(soundMix(base({ gear: 'N' })).beep).toBe(false);
    expect(soundMix(base({ gear: 'R', paused: true })).beep).toBe(false);
  });
  it('박자: 울림이 쉼보다 짧지 않게 삑 — 삑, 높이 1kHz 안팎', () => {
    expect(BEEP.on).toBeLessThan(BEEP.period);
    expect(BEEP.period).toBeGreaterThan(0.6);
    expect(BEEP.period).toBeLessThan(1.5);
    expect(BEEP.hz).toBeGreaterThan(800);
    expect(BEEP.hz).toBeLessThan(2000);
  });
});

describe('언제 나나', () => {
  it('소리 끔·운전 화면 아님이면 모두 0', () => {
    for (const m of [soundMix(base({ rpm: 1, lift: 1, gear: 'R' }), false), soundMix(base({ active: false, rpm: 1, lift: 1, gear: 'R' }))]) {
      expect(m).toEqual(SILENT);
      expect(m.engGain).toBe(0);
      expect(m.beep).toBe(false);
    }
  });
  it('메뉴로 멈추면 엔진은 공회전 그대로, 유압은 0', () => {
    const m = soundMix(base({ paused: true, lift: 1, atEnd: true }));
    expect(m.engGain).toBeGreaterThan(0);
    expect(m.pumpGain).toBe(0);
    expect(m.relief).toBe(0);
  });
  it('소리 장치가 없는 곳(노드)에서는 아무 일 없이 넘어감', () => {
    const s = new MachineSound();
    expect(() => {
      s.update(base({ rpm: 1, gear: 'R' }));
      s.thunk({ t: 'fall' });
      s.click();
    }).not.toThrow();
  });
});

describe('쿵 (짐 사건)', () => {
  it('들림·놓임·땅 닿음·떨어짐·드럼은 소리, 밀림은 없음', () => {
    const ev: LoadEvent[] = [
      { t: 'pickup', shortfall: 0 },
      { t: 'place', on: 'std', dx: 0, dz: 0, dYaw: 0 },
      { t: 'forkGround' },
      { t: 'palletGround' },
      { t: 'fall' },
      { t: 'drumTouch' },
      { t: 'drumTopple' },
    ];
    for (const e of ev) {
      const k = thunkOf(e)!;
      expect(k, e.t).not.toBeNull();
      expect(k.v).toBeGreaterThan(0);
      expect(k.v).toBeLessThanOrEqual(1);
    }
    expect(thunkOf({ t: 'pushed', who: 'std', dist: 0.01 })).toBeNull();
    // 떨어짐이 놓음보다 큼
    expect(thunkOf({ t: 'fall' })!.v).toBeGreaterThan(thunkOf({ t: 'place', on: 'drum', dx: 0, dz: 0, dYaw: 0 })!.v);
  });
});
