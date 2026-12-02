/**
 * 주행 조작: 왼쪽은 돌리는 핸들, 오른쪽은 브레이크·가속 페달.
 * 핸들은 손가락으로 원을 그리듯 돌린 각만큼 감기고, 놓으면 그 자리에 머문다 (휠 굴착기 유압 조향처럼).
 */

/**
 * 핸들 감는 각 : 바퀴 조향각 = DRIVE_PARAMS.steerRatio (끝↔끝 3.5바퀴).
 * 기종별 공식 수치 없음. 조향 유닛 일반 설계 범위 3~5바퀴(Danfoss) 안의 추정값, 세 기종 공통.
 */
export class SteeringWheel {
  /** 마지막으로 가져간 뒤 돌린 각(rad, +면 왼쪽) */
  private delta = 0;
  touching = false;
  private id: number | null = null;
  private last = 0;
  private cx = 0;
  private cy = 0;
  private rim: HTMLElement;
  constructor(readonly el: HTMLElement) {
    this.rim = el.querySelector('.wh-rim') as HTMLElement;
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.up(e));
    el.addEventListener('lostpointercapture', (e) => this.up(e));
  }
  private at(e: PointerEvent) {
    return Math.atan2(e.clientY - this.cy, e.clientX - this.cx);
  }
  private down(e: PointerEvent) {
    if (this.id !== null) return;
    this.id = e.pointerId;
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* 합성 이벤트 등 */
    }
    const r = this.el.getBoundingClientRect();
    this.cx = r.left + r.width / 2;
    this.cy = r.top + r.height / 2;
    this.last = this.at(e);
    this.touching = true;
    this.el.classList.add('active');
    e.preventDefault();
  }
  private move(e: PointerEvent) {
    if (e.pointerId !== this.id) return;
    // 가운데 근처는 각이 튀므로 무시
    if (Math.hypot(e.clientX - this.cx, e.clientY - this.cy) < 14) return;
    const a = this.at(e);
    let d = a - this.last;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    this.last = a;
    // 화면에서 시계 방향(d>0)으로 돌리면 오른쪽 = 각 감소
    this.delta -= d;
  }
  private up(e: PointerEvent) {
    if (e.pointerId !== this.id) return;
    this.id = null;
    this.touching = false;
    this.el.classList.remove('active');
  }
  /** 이번 프레임에 돌린 각을 가져감 */
  take() {
    const d = this.delta;
    this.delta = 0;
    this.lastDelta = d;
    return d;
  }
  private lastDelta = 0;
  /** 끝에 닿은 채 더 미는 양(rad): 손을 떼거나 반대로 돌리면 0 */
  private push = 0;
  /** 이번 프레임에 끝을 새로 쳤으면 true (소리·진동 한 번) */
  hitLock = false;
  /**
   * 핸들 그림: 시뮬레이션의 핸들 각 그대로.
   * 끝에서 더 돌리면 고무줄처럼 조금(최대 9°)만 따라오다 손을 떼면 되돌아가고, 테두리에 '끝' 표시
   */
  draw(angle: number, lockPush: number, side: number) {
    const was = this.push !== 0;
    if (!this.touching) this.push = 0;
    else if (lockPush !== 0) this.push = Math.sign(lockPush) === Math.sign(this.push) || this.push === 0 ? this.push + lockPush : lockPush;
    else if (this.lastDelta !== 0 && Math.sign(this.lastDelta) !== Math.sign(this.push)) this.push = 0;
    this.hitLock = !was && this.push !== 0;
    const extra = Math.sign(this.push) * 9 * Math.tanh(Math.abs(this.push) / 1.2);
    this.rim.style.transform = `rotate(${(-angle * 180) / Math.PI - extra}deg)`;
    this.el.classList.toggle('springing', !this.touching);
    // 끝에 닿아 있음: 어느 쪽 끝인지 (side: +1 왼쪽 끝, -1 오른쪽 끝, 0 아님)
    this.el.classList.toggle('at-lock', side !== 0);
    this.el.classList.toggle('lock-l', side > 0);
    this.el.classList.toggle('lock-r', side < 0);
    this.el.classList.toggle('pushing', this.push !== 0);
  }
}

/**
 * 페달: 누른 자리로 깊이가 정해지고, 손을 그대로 두면 그 깊이가 유지된다 (발끝으로 살짝 밟은 채 가는 실차처럼).
 * 위쪽 = 살짝, 아래쪽 = 깊게. 누른 채 위아래로 밀면 깊이가 바뀐다. 떼면 0.
 * 예전엔 누르면 0.5초 만에 끝까지 가서 반만 밟고 갈 수가 없었다 → 톡톡 끊어 밟는 버릇 (강사 검토 2026-11-21)
 */
export class Pedal {
  value = 0;
  private id: number | null = null;
  private top = 0;
  private h = 1;
  constructor(readonly el: HTMLElement) {
    el.addEventListener('pointerdown', (e) => {
      if (this.id !== null) return;
      this.id = e.pointerId;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* 합성 이벤트 등 */
      }
      // 눌리면 페달 그림이 기울어 크기가 바뀌므로, 누르기 전 자리로 잰다
      const r = el.getBoundingClientRect();
      this.top = r.top;
      this.h = Math.max(1, r.height);
      this.at(e);
      el.classList.add('active');
      e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.id) this.at(e);
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== this.id) return;
      this.id = null;
      this.value = 0;
      el.classList.remove('active');
      el.style.setProperty('--press', '0');
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }
  /** 위 끝 0.12 → 아래 끝 1. 가운데쯤이 살짝(약 0.4) 되도록 곡선 */
  private at(e: PointerEvent) {
    const t = Math.min(1, Math.max(0, (e.clientY - this.top) / this.h));
    this.value = 0.12 + 0.88 * t ** 1.4;
    this.el.style.setProperty('--press', this.value.toFixed(2));
  }
  update(_dt: number) {
    /* 깊이는 손 자리로 정해짐 */
  }
}
