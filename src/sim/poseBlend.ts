
/**
 * 화면에 그릴 상태 = 마지막 두 시뮬 스텝 사이를 섞은 것 (고정 60Hz 시뮬 + 렌더 보간).
 * 보간이 없으면 화면 한 프레임에 시뮬이 0번·2번 도는 프레임이 섞여 선회·코너에서 화면 전체가 뚝뚝 끊긴다
 * (헤드리스 측정 2026-11-20, 선회 중 튀는 프레임: 120Hz 19% · 50fps 42% → 보간 후 0% — 앱 주인 "선회할 때 끊김").
 * 그 대신 화면은 시뮬보다 한 스텝(17ms) 늦다.
 */
export class Blend<K extends string> {
  private prev: Record<K, number>;
  private last: Record<K, number>;
  private owner: unknown = null;
  readonly view: Record<K, number>;

  /** jump: 한 스텝에 이보다 크게 바뀌면 조작이 아니라 순간이동 → 섞지 않음 */
  constructor(
    private keys: readonly K[],
    private jump: Record<K, number>,
  ) {
    const z = () => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
    this.prev = z();
    this.last = z();
    this.view = z();
  }
  private copy(a: Record<K, number>, b: Record<K, number>) {
    for (const k of this.keys) a[k] = b[k];
  }
  /** 프레임 시작: 새 판이거나 시뮬 밖에서 바뀌었으면(setPose·연출·되감기) 섞지 않고 그 자리로 */
  begin(owner: unknown, cur: Record<K, number>) {
    if (owner !== this.owner || this.keys.some((k) => this.last[k] !== cur[k])) {
      this.owner = owner;
      this.copy(this.prev, cur);
      this.copy(this.last, cur);
    }
  }
  /** 시뮬 한 스텝 직전 */
  before(cur: Record<K, number>) {
    this.copy(this.prev, cur);
  }
  /** 시뮬 한 스텝 직후 */
  after(cur: Record<K, number>) {
    if (this.keys.some((k) => Math.abs(cur[k] - this.prev[k]) > this.jump[k])) this.copy(this.prev, cur);
    this.copy(this.last, cur);
  }
  /** 그릴 상태: alpha = 남은 시간 / 스텝 (0~1) */
  blend(cur: Record<K, number>, alpha: number): Record<K, number> {
    const a = Math.min(1, Math.max(0, alpha));
    for (const k of this.keys) this.view[k] = this.prev[k] + (cur[k] - this.prev[k]) * a;
    return this.view;
  }
}

/** 주행: 앞차축 위치·방향·조향·바퀴 굴림 (주행 최고 약 3m/s → 한 스텝 5cm) + 포크 높이·마스트 경사 */
export type DriveView = Record<'x' | 'z' | 'heading' | 'steer' | 'roll' | 'lift' | 'tilt', number>;
export const driveBlend = () =>
  new Blend<keyof DriveView>(['x', 'z', 'heading', 'steer', 'roll', 'lift', 'tilt'], { x: 1, z: 1, heading: 0.3, steer: 0.3, roll: 5, lift: 0.5, tilt: 0.3 });
