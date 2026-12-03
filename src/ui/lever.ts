/**
 * 세로 1축 스프링 레버 (리프트·틸트). 손을 떼면 가운데로.
 * 값 + = 당김(화면 아래로). 어느 방향이 상승인지는 화면이 정한다 (fk-lever-flip).
 * 손 떼기 처리는 Joystick과 같다: 화면 밖에서 손을 떼도, 탭이 숨겨져도 레버가 끝에 걸려 남지 않게.
 */
import { DEADZONE } from './joystick';

/** 화면 세로 이동(px, 아래 +)을 레버 값으로. 데드존 적용, ±1로 자름 */
export function leverShape(dyPx: number, travelPx: number): number {
  const d = Math.max(-1, Math.min(1, dyPx / Math.max(1, travelPx)));
  return Math.abs(d) < DEADZONE ? 0 : Math.sign(d) * ((Math.abs(d) - DEADZONE) / (1 - DEADZONE));
}

/** 여러 입력 중 절댓값이 가장 큰 것 하나 (합치지 않음) */
export function pickAxis(...xs: number[]): number {
  let best = 0;
  for (const x of xs) if (Math.abs(x) > Math.abs(best)) best = x;
  return best;
}

export class Lever {
  value = 0;
  private id: number | null = null;
  private knob: HTMLElement;
  private track: HTMLElement;
  private cy = 0;
  private travel = 60;
  constructor(readonly el: HTMLElement) {
    this.track = el.querySelector('.lv-track') as HTMLElement;
    this.knob = el.querySelector('.knob') as HTMLElement;
    // 잡기는 트랙에서만: 아래 이름표를 누르면 트랙 밖이라 레버가 한 번에 끝까지 당겨짐 (최종 리뷰)
    this.track.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.up(e));
    el.addEventListener('lostpointercapture', (e) => this.up(e));
    addEventListener('pointerup', (e) => this.up(e), true);
    addEventListener('pointercancel', (e) => this.up(e), true);
    const touchEnd = (e: TouchEvent) => {
      if (this.id === null) return;
      for (const t of Array.from(e.touches)) if (t.target instanceof Node && el.contains(t.target)) return;
      this.release();
    };
    addEventListener('touchend', touchEnd, true);
    addEventListener('touchcancel', touchEnd, true);
    addEventListener('blur', () => this.release());
    document.addEventListener('visibilitychange', () => document.hidden && this.release());
  }
  private down(e: PointerEvent) {
    if (this.id !== null) return;
    this.id = e.pointerId;
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* 합성 이벤트 등 캡처 불가 시 무시 */
    }
    const r = this.track.getBoundingClientRect();
    this.cy = r.top + r.height / 2;
    this.travel = r.height * 0.42;
    this.el.classList.add('active');
    this.move(e);
    e.preventDefault();
  }
  private move(e: PointerEvent) {
    if (e.pointerId !== this.id) return;
    const dy = Math.max(-this.travel, Math.min(this.travel, e.clientY - this.cy));
    // 레버 크기 설정(scale)으로 키운 경우 화면 px → 트랙 안 px
    const s = this.track.getBoundingClientRect().height / Math.max(1, this.track.offsetHeight);
    this.knob.style.transform = `translateY(${dy / s}px)`;
    this.value = leverShape(dy, this.travel);
    e.preventDefault();
  }
  private up(e: PointerEvent) {
    if (e.pointerId !== this.id) return;
    this.release();
  }
  /** 레버 놓기 (가운데로) */
  release() {
    const id = this.id;
    if (id === null) return;
    this.id = null;
    try {
      this.el.releasePointerCapture(id);
    } catch {
      /* 이미 풀림 */
    }
    this.value = 0;
    this.knob.style.transform = '';
    this.el.classList.remove('active');
  }
}
