/**
 * 지게차 소리 (설계 §8): 엔진·유압·쿵·후진 경보. 녹음 파일 없이 Web Audio 합성음만 (굴착앱 audio.ts 구조를 따름).
 *  - 엔진: rpm을 따르는 디젤 폭발음 (톱니파 + 한 옥타브 아래 세모파 → 저역 통과)
 *  - 유압: 레버를 여는 만큼 펌프 '위잉' + 흐름 '쉬익'. 끝에 닿아 레버를 더 밀면 릴리프 '끼익' 작게
 *  - 쿵: 파렛트가 들리고 놓이고, 포크·파렛트가 땅에 닿을 때 (짐 사건)
 *  - 후진 경보: R이면 삑 — 삑 (산업안전보건기준에 관한 규칙 제179조 ② 후진경보기 [출처, 시험장 장비가 모두 그런지는 가정])
 * 계산(soundMix·thunkOf)은 순수 함수로 두고 테스트한다. 소리 장치는 signal.ts 하나.
 * 가볍게: 노드는 처음 한 번 만들어 계속 돌리고, 값 예약은 초당 약 20번 (매 프레임 예약하면 목록이 쌓임).
 * 게임 효과음(딩동·칭찬)은 없다 (설계 §1).
 */
import type { LoadEvent } from '../sim/load/pallet';
import { leverCurve } from '../sim/mast';
import type { Gear } from '../sim/vehicle';
import { audioCtx, restAudio, soundOn, wakeAudio } from './signal';

/** 소리 계산에 쓰는 장비 상태 (운전 화면이 같은 객체를 매 프레임 채움) */
export interface SoundState {
  /** 운전석에 앉아 엔진이 도는 화면 (운전·시범·시작 점검). 아니면 모두 0 */
  active: boolean;
  /** 시뮬이 멈춤 (메뉴): 엔진은 공회전 그대로, 유압·경보는 없음 */
  paused: boolean;
  /** 엔진 회전 0.3(공회전) ~ 1 (vehicle.rpm) */
  rpm: number;
  /** 리프트·틸트 레버 −1..1 (+ = 올림·뒤로) */
  lift: number;
  tilt: number;
  /** 마스트가 끝에 닿았는데 레버를 계속 밂 */
  atEnd: boolean;
  gear: Gear;
}

export interface SoundMix {
  /** 엔진 폭발 주파수 (Hz), 크기, 저역 통과 (Hz) */
  engHz: number;
  engGain: number;
  engCut: number;
  /** 펌프 '위잉' 높이·크기, 흐름 '쉬익' 크기·가운데 높이 */
  pumpHz: number;
  pumpGain: number;
  flowGain: number;
  flowHz: number;
  /** 릴리프 크기 */
  relief: number;
  /** 후진 경보를 울릴 때 */
  beep: boolean;
}

/** 공회전 rpm 값 (vehicle.ts rpmIdle) */
const RPM_IDLE = 0.3;
/** [가정] 2.5톤 디젤 지게차: 공회전 약 750rpm, 최고 약 2500rpm, 4기통 4행정 = 한 바퀴에 폭발 2번 */
const ENG_RPM = [750, 2500] as const;
export const firingHz = (rpm: number) => {
  const k = Math.max(0, Math.min(1, (rpm - RPM_IDLE) / (1 - RPM_IDLE)));
  return ((ENG_RPM[0] + (ENG_RPM[1] - ENG_RPM[0]) * k) / 60) * 2;
};

/** 크기 [가정: 엔진이 바탕, 유압·경보는 그보다 작게. 폰 스피커에서 귀에 거슬리지 않게 낮게 잡음] */
export const VOL = { master: 0.5, eng: 0.16, engRev: 0.08, pump: 0.035, flow: 0.05, relief: 0.03, beep: 0.05, thunk: 0.35 } as const;

export const SILENT: SoundMix = { engHz: firingHz(RPM_IDLE), engGain: 0, engCut: 300, pumpHz: 300, pumpGain: 0, flowGain: 0, flowHz: 600, relief: 0, beep: false };

/** 장비 상태 → 소리 목표값 (순수) */
export function soundMix(s: SoundState, on = true): SoundMix {
  if (!on || !s.active) return SILENT;
  const rpm = Math.max(RPM_IDLE, Math.min(1, s.rpm));
  const thr = (rpm - RPM_IDLE) / (1 - RPM_IDLE);
  // 유압: 밸브가 여는 만큼 (레버 곡선은 마스트와 같음). 올림·틸트는 펌프가 밀어 rpm만큼, 내림은 자중이라 펌프 부하 없이 흐름만
  const lv = s.paused ? 0 : leverCurve(s.lift);
  const tv = s.paused ? 0 : Math.abs(leverCurve(s.tilt));
  const up = Math.max(0, lv);
  const down = Math.max(0, -lv);
  const load = Math.min(1, Math.max(up, tv)) * (0.5 + 0.5 * thr);
  const relief = !s.paused && s.atEnd ? 1 : 0;
  // 펌프는 엔진에 물려 rpm에 비례하는 높이 [가정: 기어 펌프 위잉, 공회전 약 320Hz]
  const pumpHz = 320 + 480 * thr;
  return {
    // 유압이 힘을 쓰면 엔진이 살짝 처짐
    engHz: firingHz(rpm) * (1 - 0.04 * (load + relief)),
    engGain: VOL.eng + VOL.engRev * thr + 0.03 * (load + relief),
    engCut: 280 + 900 * thr,
    pumpHz,
    pumpGain: VOL.pump * (load + 0.6 * relief),
    flowGain: VOL.flow * Math.min(1, up * (0.5 + 0.5 * thr) + 0.6 * tv * (0.5 + 0.5 * thr) + 0.45 * down),
    flowHz: 700 + 500 * thr - 200 * down,
    relief: VOL.relief * relief,
    beep: !s.paused && s.gear === 'R',
  };
}

/** 후진 경보 박자 [가정: 보통 경보기 약 1.1kHz, 0.4초 울림 · 0.5초 쉼] */
export const BEEP = { hz: 1100, on: 0.4, period: 0.9 } as const;

/** 짐 사건 → 쿵 (세기 0..1, 높이 Hz). 소리가 없는 사건은 null */
export function thunkOf(e: LoadEvent): { v: number; hz: number } | null {
  switch (e.t) {
    case 'pickup':
      return { v: 0.45, hz: 95 }; // 파렛트가 포크에 얹힘
    case 'place':
      return { v: 0.55, hz: 85 }; // 내려놓음
    case 'forkGround':
      return { v: 0.4, hz: 120 }; // 포크 날이 땅에 탁
    case 'palletGround':
      return { v: 0.8, hz: 75 };
    case 'fall':
      return { v: 1, hz: 65 };
    case 'drumTouch':
      return { v: 0.35, hz: 180 }; // 드럼통 철판
    case 'drumTopple':
      return { v: 1, hz: 70 };
    default:
      return null; // pushed: 매 스텝 나는 밀림은 소리 없음
  }
}

/** 값 예약 간격 (s): 초당 약 20번 */
const UPD = 0.045;
/** 운전 화면을 떠난 뒤 소리 장치를 쉬기까지 (s): 줄어드는 소리가 끝까지 들리게 */
const REST_AFTER = 2;

export class MachineSound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engA!: OscillatorNode;
  private engB!: OscillatorNode;
  private engLp!: BiquadFilterNode;
  private engGain!: GainNode;
  private pump!: OscillatorNode;
  private pumpGain!: GainNode;
  private flowBp!: BiquadFilterNode;
  private flowGain!: GainNode;
  private relGain!: GainNode;
  private relTone!: OscillatorNode;
  private noise!: AudioBuffer;
  private lastUpd = 0;
  private idleSince = 0;
  private nextBeep = 0;
  private beeping = false;

  /** 소리 장치가 생겼으면 노드를 한 번 만듦 */
  private ensure(): AudioContext | null {
    const a = audioCtx();
    if (!a) return null;
    if (this.ctx === a) return a;
    this.ctx = a;
    this.master = a.createGain();
    this.master.gain.value = VOL.master;
    this.master.connect(a.destination);
    // 백색 잡음 1초 (흐름·릴리프·쿵 공용)
    this.noise = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 엔진
    this.engLp = a.createBiquadFilter();
    this.engLp.type = 'lowpass';
    this.engLp.frequency.value = 300;
    this.engLp.Q.value = 0.9;
    this.engGain = a.createGain();
    this.engGain.gain.value = 0;
    this.engLp.connect(this.engGain).connect(this.master);
    this.engA = a.createOscillator();
    this.engA.type = 'sawtooth';
    this.engB = a.createOscillator();
    this.engB.type = 'triangle';
    const bGain = a.createGain();
    bGain.gain.value = 0.7;
    this.engA.connect(this.engLp);
    this.engB.connect(bGain).connect(this.engLp);
    this.engA.start();
    this.engB.start();
    // 펌프 위잉
    this.pump = a.createOscillator();
    this.pump.type = 'sawtooth';
    const pumpLp = a.createBiquadFilter();
    pumpLp.type = 'lowpass';
    pumpLp.frequency.value = 1400;
    this.pumpGain = a.createGain();
    this.pumpGain.gain.value = 0;
    this.pump.connect(pumpLp).connect(this.pumpGain).connect(this.master);
    this.pump.start();
    // 흐름 쉬익
    this.flowBp = a.createBiquadFilter();
    this.flowBp.type = 'bandpass';
    this.flowBp.Q.value = 0.9;
    this.flowGain = a.createGain();
    this.flowGain.gain.value = 0;
    this.loopNoise().connect(this.flowBp).connect(this.flowGain).connect(this.master);
    // 릴리프: 좁은 대역 고음 잡음 + 떨리는 세모파
    const relBp = a.createBiquadFilter();
    relBp.type = 'bandpass';
    relBp.frequency.value = 2400;
    relBp.Q.value = 9;
    this.relGain = a.createGain();
    this.relGain.gain.value = 0;
    this.loopNoise().connect(relBp).connect(this.relGain);
    this.relTone = a.createOscillator();
    this.relTone.type = 'triangle';
    this.relTone.frequency.value = 1350;
    const rt = a.createGain();
    rt.gain.value = 0.3;
    this.relTone.connect(rt).connect(this.relGain);
    this.relTone.start();
    this.relGain.connect(this.master);
    return a;
  }
  private loopNoise() {
    const n = this.ctx!.createBufferSource();
    n.buffer = this.noise;
    n.loop = true;
    n.start();
    return n;
  }

  /** 매 프레임: 상태를 소리에 (예약은 초당 약 20번만) */
  update(s: SoundState) {
    const on = soundOn();
    const live = on && s.active;
    const a = this.ensure();
    if (!a) return;
    // 운전 화면이 아니거나 소리 끔: 줄인 뒤 2초 지나면 장치를 쉼 (배터리)
    if (!live) {
      const now = a.currentTime;
      if (!this.idleSince) {
        this.idleSince = now || 1e-6;
        this.apply(SILENT, now);
        this.beeping = false;
      } else if (now - this.idleSince > REST_AFTER) restAudio();
      return;
    }
    if (this.idleSince) {
      this.idleSince = 0;
      wakeAudio();
    }
    const t = a.currentTime;
    // 후진 경보: 박자에 맞춰 미리 하나씩 예약
    const m = soundMix(s, on);
    if (m.beep) {
      if (!this.beeping) {
        this.beeping = true;
        this.nextBeep = t + 0.05;
      }
      while (this.nextBeep < t + 0.12) {
        this.beepAt(this.nextBeep);
        this.nextBeep += BEEP.period;
      }
    } else this.beeping = false;
    if (t - this.lastUpd < UPD) return;
    this.lastUpd = t;
    this.apply(m, t);
  }

  private apply(m: SoundMix, t: number) {
    const k = 0.08;
    this.engA.frequency.setTargetAtTime(m.engHz, t, 0.12);
    this.engB.frequency.setTargetAtTime(m.engHz / 2, t, 0.12);
    this.engLp.frequency.setTargetAtTime(m.engCut, t, 0.15);
    this.engGain.gain.setTargetAtTime(m.engGain, t, 0.2);
    this.pump.frequency.setTargetAtTime(m.pumpHz, t, 0.15);
    this.pumpGain.gain.setTargetAtTime(m.pumpGain, t, k);
    this.flowGain.gain.setTargetAtTime(m.flowGain, t, k);
    this.flowBp.frequency.setTargetAtTime(m.flowHz, t, k);
    this.relGain.gain.setTargetAtTime(m.relief, t, 0.04);
  }

  private beepAt(at: number) {
    const a = this.ctx!;
    const o = a.createOscillator();
    o.type = 'square';
    o.frequency.value = BEEP.hz;
    const lp = a.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    const g = a.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(VOL.beep, at + 0.01);
    g.gain.setValueAtTime(VOL.beep, at + BEEP.on - 0.02);
    g.gain.linearRampToValueAtTime(0, at + BEEP.on);
    o.connect(lp).connect(g).connect(this.master);
    o.start(at);
    o.stop(at + BEEP.on + 0.02);
  }

  /** 짐 사건 하나: 짧은 낮은 쿵 + 잡음 한 조각 */
  thunk(e: LoadEvent) {
    const k = thunkOf(e);
    const a = this.ctx;
    if (!k || !a || !soundOn() || this.idleSince) return;
    const t = a.currentTime + 0.005;
    const o = a.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(k.hz, t);
    o.frequency.exponentialRampToValueAtTime(k.hz * 0.45, t + 0.18);
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(VOL.thunk * k.v, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.26);
    const n = a.createBufferSource();
    n.buffer = this.noise;
    const lp = a.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = k.hz * 6;
    const ng = a.createGain();
    ng.gain.setValueAtTime(VOL.thunk * 0.5 * k.v, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    n.connect(lp).connect(ng).connect(this.master);
    n.start(t, Math.random() * 0.5);
    n.stop(t + 0.08);
  }

  /** 시작 점검: 안전벨트 딸깍 */
  click() {
    const a = this.ensure();
    if (!a || !soundOn()) return;
    wakeAudio();
    const t = a.currentTime + 0.005;
    for (const [at, hz] of [
      [0, 2300],
      [0.035, 1700],
    ] as const) {
      const o = a.createOscillator();
      o.type = 'triangle';
      o.frequency.value = hz;
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(0.06, t + at + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.03);
      o.connect(g).connect(this.master);
      o.start(t + at);
      o.stop(t + at + 0.04);
    }
  }
}
