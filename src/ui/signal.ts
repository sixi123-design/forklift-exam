/**
 * 출발 신호 소리: 호각 두 번 짧게 (합성음, 파일 없음). 소리를 못 내는 창이면 조용히 넘어감 (표시는 화면이 함).
 * 브라우저는 사람이 누른 순간에만 소리를 열어 주므로 준비 버튼을 누를 때 primeAudio를 부른다.
 */
import { loadFlag, saveRaw } from './prefs';

let ctx: AudioContext | null = null;
/** 소리 켬/끔 (설정, fk-sound). 지금 소리는 출발 호각뿐 — 8단계 엔진·유압음도 이것을 따른다 */
let on = loadFlag('fk-sound', true);
export function soundOn(): boolean {
  return on;
}
export function setSound(v: boolean): void {
  on = v;
  saveRaw('fk-sound', v ? '1' : '0');
}

export function primeAudio(): void {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
  } catch {
    ctx = null;
  }
}

/** 호각 [가정: 약 2.8kHz, 0.18초 두 번] */
export function whistle(): void {
  if (!on) return;
  if (!ctx) primeAudio();
  const a = ctx;
  if (!a) return;
  try {
    const t0 = a.currentTime + 0.02;
    for (const s of [0, 0.28]) {
      const o = a.createOscillator();
      const g = a.createGain();
      const lfo = a.createOscillator();
      const lg = a.createGain();
      o.type = 'sine';
      o.frequency.value = 2800;
      lfo.frequency.value = 28;
      lg.gain.value = 90;
      lfo.connect(lg).connect(o.frequency);
      g.gain.setValueAtTime(0, t0 + s);
      g.gain.linearRampToValueAtTime(0.18, t0 + s + 0.02);
      g.gain.setValueAtTime(0.18, t0 + s + 0.16);
      g.gain.linearRampToValueAtTime(0, t0 + s + 0.2);
      o.connect(g).connect(a.destination);
      o.start(t0 + s);
      lfo.start(t0 + s);
      o.stop(t0 + s + 0.22);
      lfo.stop(t0 + s + 0.22);
    }
  } catch {
    /* 소리 없이 */
  }
}
