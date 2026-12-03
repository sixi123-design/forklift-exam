/**
 * 소리 장치 하나 (호각·엔진·유압 모두 이것을 씀) + 출발 신호 호각 (합성음, 파일 없음).
 * 소리를 못 내는 창이면 조용히 넘어감 (표시는 화면이 함).
 * 브라우저는 사람이 누른 순간에만 소리를 열어 주므로 첫 터치·클릭·키에서 장치를 만들고 깨운다 (unlockAudio).
 * 아이폰: audioSession 'playback'(iOS 17+)이면 무음 스위치를 켜도 들림, 그 아래는 무음 <audio>를 같이 틀어 둠 (굴착앱 audio.ts).
 * 운전석 화면(wantAudio)에서만 깨움: 홈에서 누르는 것만으로 다른 앱 음악이 끊기지 않게.
 */
import { loadFlag, saveRaw } from './prefs';

let ctx: AudioContext | null = null;
/** 소리 켬/끔 (설정, fk-sound). 호각·엔진·유압·쿵·후진 경보 모두 이것을 따른다 */
let on = loadFlag('fk-sound', true);
export function soundOn(): boolean {
  return on;
}
export function setSound(v: boolean): void {
  on = v;
  saveRaw('fk-sound', v ? '1' : '0');
  if (v && wanted) primeAudio();
  else if (!v) {
    // 끄면 장치를 쉬고 아이폰 무음 반복도 멈춤 (배터리·잠금 화면 '재생 중') [최종 검토 M1]
    restAudio();
    silentEl?.pause();
  }
}

/** 앱이 소리를 낼 화면인가 (운전석: 운전·시범·시작 점검). ModeApp.setPhase가 알림 */
let wanted = false;
/**
 * 운전석에 들어갈 때 참: 누른 순간(카드·다시 하기)이면 그 자리에서 장치를 열고 깨움.
 * 홈·목록·결과에서는 눌러도 장치를 안 깨움: 아이폰 'playback' 세션이 다른 앱 음악을 끊지 않게 [최종 검토 M2]
 */
export function wantAudio(b: boolean): void {
  if (b === wanted) return;
  wanted = b;
  if (b) primeAudio();
}

/** 지금 소리 장치 (없으면 null: 아직 아무것도 안 누름·못 냄) */
export function audioCtx(): AudioContext | null {
  return ctx;
}

/** 사람이 누른 순간에 부름: 장치를 만들고 깨움 (소리 끔이면 안 만듦) */
export function primeAudio(): void {
  if (!on) return;
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const as = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
      if (as) {
        try {
          as.type = 'playback';
        } catch {
          /* 무시 */
        }
      }
      ctx = new AC();
    }
    wakeAudio();
    // 빈 버퍼 한 조각 (아이폰 잠금 풀기)
    const b = ctx.createBuffer(1, 1, ctx.sampleRate);
    const n = ctx.createBufferSource();
    n.buffer = b;
    n.connect(ctx.destination);
    n.start(0);
    silentLoop();
  } catch {
    ctx = null;
  }
}

/** 쉬던 장치를 다시 켬 (아이폰 'interrupted' 포함). 화면이 내려가 있으면 안 켬 */
export function wakeAudio(): void {
  if (!ctx || document.hidden) return;
  if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
}

/** 소리 장치 쉬기 (메뉴·홈·결과에서 배터리) */
export function restAudio(): void {
  if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
}

/** iOS 16 이하(audioSession 없음): 무음 <audio>를 같이 틀어 두면 무음 스위치를 켜도 Web Audio가 들린다 */
let silentEl: HTMLAudioElement | null = null;
function silentLoop() {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!ios || 'audioSession' in navigator) return;
  if (!silentEl) {
    // 0.1초 무음 WAV (8kHz 8bit 모노)
    const n = 800;
    const b = new DataView(new ArrayBuffer(44 + n));
    const w = (o: number, t: string) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF');
    b.setUint32(4, 36 + n, true);
    w(8, 'WAVEfmt ');
    b.setUint32(16, 16, true);
    b.setUint16(20, 1, true);
    b.setUint16(22, 1, true);
    b.setUint32(24, 8000, true);
    b.setUint32(28, 8000, true);
    b.setUint16(32, 1, true);
    b.setUint16(34, 8, true);
    w(36, 'data');
    b.setUint32(40, n, true);
    for (let i = 0; i < n; i++) b.setUint8(44 + i, 128);
    const el = (silentEl = document.createElement('audio'));
    el.setAttribute('x-webkit-airplay', 'deny');
    el.preload = 'auto';
    el.loop = true;
    el.src = URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
  }
  if (silentEl.paused) silentEl.play().catch(() => {});
}

let unlockOn = false;
/** 첫 손짓마다 장치를 깨움 (캡처 단계라 버튼·레버가 먼저 막아도 들어옴). 한 번만 건다 */
export function unlockAudio(): void {
  if (unlockOn || typeof document === 'undefined') return;
  unlockOn = true;
  const onGesture = () => {
    if (!on || !wanted) return;
    if (!ctx || ctx.state !== 'running' || (silentEl && silentEl.paused)) primeAudio();
  };
  for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) document.addEventListener(ev, onGesture, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      restAudio();
      silentEl?.pause();
    }
  });
}

/** 호각 [가정: 약 2.8kHz, 0.18초 두 번] */
export function whistle(): void {
  if (!on) return;
  if (!ctx) primeAudio();
  const a = ctx;
  if (!a) return;
  wakeAudio();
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
