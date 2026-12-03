/**
 * 지게차 배우기 레슨 (설계 §9): 레버 익히기 → 직진·후진 → 상차 → 하차 → 코스 전반 → 코스 후반.
 *
 * 문구 원칙 (설계 §1·§8, docs/실기공식.md):
 *  - 정답 하나: 학원 다수 요령만 (출처끼리 갈리면 다수, 큐넷 공개문제가 먼저). 인칭은 가르치지 않음 (§7).
 *  - 숫자 없이 몸 기준 말: 주행 높이 20~30cm = "정강이 높이쯤", 무릎 높이쯤, 어깨 하나만큼 (실기공식 2차 조사).
 *  - 칭찬 없이 사실만. 끝 조건은 판정·시뮬 값 비교 몇 개 (가볍게).
 * 강사·초심자 검수 대상 문구 파일입니다.
 */
import { FORKLIFT } from '../config/forklift';
import { BACK_LINE, COURSE_D } from './course/courseGeo';
import { cellOf } from './judge/area';
import { JUDGE } from './judge/rules';
import { DRUM_H, PALLET_DIM, PALLET_H } from './load/props';
import type { Rig } from './rig';
import { hold, type Lesson, type Mem, type Step } from './tutorial';

/** 레슨이 보는 것: 리그 + 화면 상태 (몸 내밀기, 레버 방향 반대 설정) */
export interface LessonCtx extends Rig {
  lean: boolean;
  /** 설정에서 레버 방향을 반대로 (밀면 상승) */
  flip: boolean;
}
type S = LessonCtx;

const deg = Math.PI / 180;
const m = FORKLIFT;
const SZ = PALLET_DIM.size;
/** 주행 높이 20~30cm [공개문제 요구사항] 의 판정 폭 (= W-HEIGHT 폭, 몸 기준 "정강이 높이쯤") */
const [BAND_LO, BAND_HI] = JUDGE.heightBand;
/** 무릎 높이쯤 [가정: 성인 무릎 약 0.45~0.5m] */
const KNEE = 0.45;
/** 수평으로 볼 각 [강사 검토 2026-12-04: 눈으로 맞춘 수평은 ±1~2°] */
const LEVEL = 1.5 * deg;
/** 섰다고 볼 속도 (m/s) [가정] */
const STILL = 0.03;
/** 파렛트 구멍 가운데에 포크가 오는 리프트 값 (자동 운전과 같은 식) */
const holeLift = (base: number) => base + PALLET_DIM.bottom + (PALLET_DIM.gap - m.forkT) / 2;
const HOLE_DRUM = holeLift(DRUM_H);
const HOLE_STD = holeLift(PALLET_H);
/** 구멍 가운데에서 이만큼 안이면 맞춤 (m) [강사 검토 2026-12-04: ±3cm쯤] */
const HOLE_BAND = 0.03;

const pull = (s: S) => (s.flip ? '밀어' : '당겨');
const push = (s: S) => (s.flip ? '당겨' : '밀어');
const still = (s: S) => Math.abs(s.v.speed) < STILL;
const heel = (s: S) => s.mast.geom.heelY;
const inBand = (s: S) => heel(s) >= BAND_LO && heel(s) <= BAND_HI;
const level = (s: S) => Math.abs(s.mast.tilt) <= LEVEL;
const t = (x: string) => () => x;

/** 코스 위: 포크를 높이 들고 가면 (주행 높이) */
const heightCoach = (s: S): string | null => (Math.abs(s.v.speed) > 0.1 && heel(s) > BAND_HI + 0.05 ? '포크가 높아요 → 정강이 높이쯤으로 내려요' : null);
const routeMax = (s: S) => s.judge.route?.max ?? 0;
/** 핸들을 감았다고 볼 조향 (최대의 절반) [가정] */
const WOUND = m.maxSteer * 0.5;
/** 핸들을 풀었다고 볼 조향 [가정] */
const STRAIGHT = 6 * deg;

// ---------- 1. 레버 익히기 (판정 끔, 서서) ----------
const levers: Lesson<S> = {
  id: 'levers',
  title: '레버 익히기',
  sub: '리프트·틸트·기어를 서서 익혀요',
  demoUntil: null,
  noJudge: true,
  steps: [
    {
      text: (s) => `리프트 레버를 ${pull(s)} 포크를 무릎 높이쯤까지 올려요`,
      labels: ['리프트'],
      done: (s, mem, dt) => hold(mem, heel(s) >= KNEE, dt, 0.1),
      auto: (s) => (s.mast.input.lift = 1),
    },
    {
      text: (s) => `리프트 레버를 ${push(s)} 정강이 높이쯤으로 내려요`,
      labels: ['리프트'],
      done: (s, mem, dt) => hold(mem, inBand(s), dt, 0.5),
      auto: (s) => (s.mast.input.lift = heel(s) > 0.27 ? -0.6 : 0),
    },
    {
      text: (s) => `틸트(기울기) 레버를 ${pull(s)} 마스트를 뒤로 기울여요`,
      labels: ['틸트'],
      done: (s) => s.mast.tilt >= 3 * deg,
      auto: (s) => (s.mast.input.tilt = 1),
    },
    {
      text: (s) => `틸트 레버를 ${push(s)} 포크를 땅과 나란히 맞춰요`,
      labels: ['틸트'],
      done: (s, mem, dt) => hold(mem, level(s), dt, 0.5),
      coach: (s) => (s.mast.tilt < -LEVEL ? '앞으로 숙었어요 → 조금 되돌려요' : null),
      auto: (s) => (s.mast.input.tilt = Math.max(-1, Math.min(1, -s.mast.tilt * 20))),
    },
    {
      text: t('몸 내밀기를 눌러 포크를 옆에서 봐요. 수평인지 여기서 봐요'),
      labels: ['몸 내밀기'],
      done: (s) => s.lean,
      auto: (s) => (s.lean = true),
    },
    {
      text: (s) => `리프트 레버를 ${push(s)} 포크를 땅에 내려놓아요`,
      labels: ['리프트'],
      done: (s, mem, dt) => hold(mem, s.load.forkOnGround || s.mast.onGround, dt, 0.3),
      auto: (s) => (s.mast.input.lift = -1),
    },
    {
      // [강사 검토 2026-12-04] 실제 레버는 달리는 중에도 들어가요: 시뮬이 막아 주는 걸 사실처럼 말하지 않음
      text: t('기어는 꼭 멈춘 뒤에 바꿔요. R(후진)을 눌러 넣고 들어갔는지 봐요'),
      labels: ['R'],
      done: (s) => s.v.gear === 'R',
      auto: (s) => void s.v.setGear('R'),
    },
    {
      text: t('N(중립)을 눌러 돌려놓아요'),
      labels: ['N'],
      done: (s) => s.v.gear === 'N',
      auto: (s) => void s.v.setGear('N'),
    },
  ],
  end: '레버 익히기 끝. 다음은 직진·후진',
};

// ---------- 2. 직진·후진 (출발 원위치 → 드럼 앞에서 섬 → 조금 후진) ----------
const xStart = (s: S) => COURSE_D.X_START * s.c.D;
const drumX = (s: S) => s.c.drum.c.x;
const straight: Lesson<S> = {
  id: 'straight',
  title: '직진·후진',
  sub: '출발 순서대로 나가서 서고, 뒤로 물러나요',
  demoUntil: 'end',
  demoPlan: { backOff: true },
  // [강사 검토 2026-12-04] 출발 순서 = 실기공식 2차 (신호 → 브레이크 밟고 주차브레이크 풀기 → 리프트 → 틸트 수평 → 뒷바퀴 확인 → 전진)
  steps: [
    {
      text: t('브레이크를 밟은 채 주차브레이크를 풀어요'),
      labels: ['브레이크', '주차'],
      done: (s) => !s.v.parking,
    },
    {
      text: t('포크를 정강이 높이쯤 들고 수평으로 맞춰요'),
      labels: ['리프트', '틸트'],
      done: (s, mem, dt) => hold(mem, inBand(s) && Math.abs(s.mast.tilt) <= 2 * deg, dt, 0.3),
    },
    {
      // [강사 검토 2026-12-04] 출발 전과 직진 전: 핸들 손잡이 자리는 믿지 않고 뒷바퀴를 봄
      // [강사 최종 2026-12-04 §5-2] 이 단계의 몸 내밀기는 왼쪽 뒷바퀴를 봄. 버튼만 누르면 넘어가지 않게 바퀴가 일자여야 끝
      text: t('몸을 내밀어 뒷바퀴가 일자인지 봐요'),
      labels: ['몸 내밀기'],
      rearLean: true,
      done: (s, mem, dt) => hold(mem, s.lean && Math.abs(s.v.steer) <= STRAIGHT, dt, 0.4),
      coach: (s) => (s.lean && Math.abs(s.v.steer) > STRAIGHT ? '뒷바퀴가 비뚤어요 → 핸들을 돌려 일자로' : null),
      auto: (s) => (s.lean = true),
    },
    { text: t('기어를 F(전진)에 넣어요'), labels: ['F'], done: (s) => s.v.gear === 'F' },
    {
      text: t('핸들은 그대로, 브레이크를 살살 떼며 곧게 출발선을 넘어요'),
      labels: ['브레이크', '가속'],
      done: (s) => s.judge.stage === 'load1',
    },
    {
      text: t('드럼통 앞 두세 걸음에서 브레이크로 멈춰요'),
      labels: ['브레이크'],
      done: (s, mem, dt) => hold(mem, still(s) && s.v.frontAxle.x > xStart(s) + 2.0, dt, 0.2),
      coach: (s) => (still(s) && s.v.frontAxle.x <= xStart(s) + 2.0 ? '조금 더 가서 멈춰요' : null),
    },
    { text: t('기어를 R에 넣고 고개를 돌려 뒤를 봐요'), labels: ['R'], done: (s) => s.v.gear === 'R' },
    {
      text: t('천천히 물러나 출발선 앞에서 멈춰요'),
      labels: ['브레이크'],
      // 드럼 앞 자리에서 차 한 대 반쯤 물러남 [가정] (출발선까지는 안 감: 상차 전 작업구역을 벗어나면 실격 11)
      done: (s, mem, dt) => hold(mem, s.v.gear === 'R' && still(s) && s.v.frontAxle.x < drumX(s) - SZ / 2 - m.a - m.forkLen - 1.8, dt, 0.3),
    },
  ],
  end: '직진·후진 끝. 다음은 상차',
};

// ---------- 3. 상차 (드럼 앞 → 꽂기 → 들기 → 물러나기 → 주행 높이) ----------
const load: Lesson<S> = {
  id: 'load',
  title: '상차',
  sub: '드럼통 위 파렛트를 끝까지 꽂아 들어요',
  from: 'drumFront',
  demoUntil: 'fwdStart',
  steps: [
    {
      // [강사 검토 2026-12-04] 학원 다수는 '구멍 가운데'. 판정 폭은 가운데 ±3cm (위아래 판에 안 닿는 만큼)
      text: t('멈춘 채 포크를 위에서 천천히 내려 구멍 가운데에 맞춰요. 틸트는 수평'),
      labels: ['리프트', '틸트'],
      done: (s, mem, dt) => hold(mem, Math.abs(s.mast.lift - HOLE_DRUM) <= HOLE_BAND && level(s), dt, 0.3),
      coach: (s) => (s.mast.lift > HOLE_DRUM + HOLE_BAND + 0.03 ? '높아요 → 조금 내려요' : null),
    },
    {
      text: t('몸 내밀기로 왼쪽 포크와 파렛트 왼쪽 면을 맞춰요'),
      labels: ['몸 내밀기'],
      done: (s) => s.lean,
      auto: (s) => (s.lean = true),
    },
    {
      text: t('핸들은 그대로, 천천히 끝까지 꽂아요. 노란 표시가 안 보일 때까지'),
      labels: ['브레이크'],
      done: (s, mem, dt) => hold(mem, s.load.moving.gap <= JUDGE.insertMark && still(s), dt, 0.3),
    },
    {
      text: (s) => `살짝 들고 틸트 레버를 ${pull(s)} 뒤로 기울여요`,
      labels: ['리프트', '틸트'],
      done: (s) => s.load.moving.state === 'forks' && s.mast.tilt >= 3 * deg,
    },
    {
      text: t('기어 R, 천천히 물러나 출발선 앞에서 멈춰요'),
      labels: ['R', '브레이크'],
      done: (s, mem, dt) => hold(mem, s.v.gear === 'R' && still(s) && s.v.frontAxle.x < drumX(s) - SZ / 2 - m.a - m.forkLen - 0.6, dt, 0.3),
    },
    {
      text: t('포크를 정강이 높이쯤으로 내려요'),
      labels: ['리프트'],
      done: (s, mem, dt) => hold(mem, inBand(s) && still(s), dt, 0.3),
    },
    { text: t('기어를 F에 넣어요. 이제 전진 코스로 나가요'), labels: ['F'], done: (s) => s.v.gear === 'F' },
  ],
  end: '상차 끝. 다음은 하차',
};

// ---------- 4. 하차 (표준 파렛트 앞 → 내려놓기 → 후진선 터치 → 다시 구멍 높이) ----------
const backZ = (s: S) => -BACK_LINE * s.c.D;
const tipZ = (s: S) => s.v.frontAxle.z + s.v.fwd.z * s.mast.geom.tipX;
const unload: Lesson<S> = {
  id: 'unload',
  title: '하차',
  sub: '표준 파렛트 위에 내려놓고 후진선을 터치해요',
  from: 'stubFront',
  demoUntil: 'reloadReady',
  steps: [
    {
      text: t('멈춘 채 틸트를 먼저 수평으로 맞춰요'),
      labels: ['틸트'],
      done: (s, mem, dt) => hold(mem, level(s) && still(s), dt, 0.2),
    },
    {
      text: t('포크를 들어 실은 파렛트를 표준 파렛트보다 높게 올려요'),
      labels: ['리프트'],
      done: (s) => s.load.moving.pose.y >= PALLET_H + 0.05,
    },
    {
      text: t('천천히 가서 흰 표시가 덮이면 멈춰요. 아래 파렛트가 보이면 조금 더'),
      labels: ['브레이크'],
      done: (s, mem, dt) => {
        const a = s.load.moving.pose;
        const b = s.load.std.pose;
        return hold(mem, still(s) && Math.hypot(a.x - b.x, a.z - b.z) <= 0.12, dt, 0.3);
      },
    },
    {
      text: t('포크를 내려 파렛트를 내려놓아요. 닿은 뒤 조금 더'),
      labels: ['리프트'],
      done: (s, mem, dt) => hold(mem, s.load.moving.state === 'rest' && s.load.moving.support === 'std' && still(s), dt, 0.3),
    },
    {
      text: t('기어 R, 파렛트는 두고 포크만 빠지게 천천히 후진해요'),
      labels: ['R'],
      done: (s) => s.judge.stage === 'backLine',
    },
    {
      text: t('포크 끝이 후진선(뒤쪽 가로선) 가운데에 오면 멈춰요'),
      labels: ['브레이크'],
      done: (s, mem, dt) => hold(mem, still(s) && Math.abs(tipZ(s) - backZ(s)) <= 0.35, dt, 0.3),
    },
    {
      // [강사 검토 2026-12-04] 정지 → 중립 → 틸트 앞 → 내림 (R에 둔 채 레버를 만지다 차가 밀리는 사고)
      text: t('기어 N, 틸트를 앞으로 숙이고 포크를 내려 끝을 선에 대요'),
      labels: ['N', '틸트', '리프트'],
      done: (s) => s.judge.backTouched,
      coach: (s) => (s.v.gear === 'R' && still(s) ? '기어를 먼저 N에 넣어요' : null),
    },
    {
      text: t('포크를 들어 파렛트 구멍 높이로, 틸트는 수평으로'),
      labels: ['리프트', '틸트'],
      done: (s, mem, dt) => hold(mem, !s.load.forkOnGround && Math.abs(s.mast.lift - HOLE_STD) <= 0.03 && level(s), dt, 0.3),
    },
  ],
  end: '하차 끝. 다시 꽂아 들면 후진 코스예요',
};

// ---------- 5. 코스 전반: 전진 (박스 → 세로 통로 → 중앙 우회전 → 3시 → 링 → 12시 → 스텁) ----------
const fwd: Lesson<S> = {
  id: 'fwd',
  title: '코스 전반 (전진)',
  sub: '파렛트를 싣고 하차 통로까지',
  from: 'fwdStart',
  demoUntil: 'stubFront',
  steps: [
    {
      text: t('포크는 정강이 높이쯤, 틸트는 뒤로. 출발 구역을 나가 세로 통로로'),
      labels: ['가속', '브레이크'],
      done: (s) => routeMax(s) >= 2,
      coach: heightCoach,
    },
    // [강사 검토 2026-12-04] 붙이기는 턴 전에 → 기준점에서 감기 → 일자가 되면 풀기
    {
      text: t('오른쪽 선에 어깨 하나만큼 붙여 가운데까지 가요'),
      labels: ['핸들'],
      done: (s) => routeMax(s) >= 3,
      coach: heightCoach,
    },
    {
      text: t('흙받이(앞바퀴 위 덮개)가 라인 끝에 오면 멈춰서 핸들을 끝까지 감아요'),
      labels: ['핸들'],
      done: (s) => routeMax(s) >= 3 && Math.abs(s.v.steer) >= WOUND,
      coach: heightCoach,
    },
    {
      text: t('차가 일자가 되면 바로 핸들을 풀어요'),
      labels: ['핸들'],
      done: (s, mem, dt) => hold(mem, routeMax(s) >= 4 && Math.abs(s.v.steer) <= STRAIGHT, dt, 0.2),
      coach: heightCoach,
    },
    {
      text: t('링을 따라 위쪽 통로까지 가요. 턴마다 같은 요령이에요'),
      labels: ['핸들'],
      done: (s) => routeMax(s) >= 7,
      coach: heightCoach,
    },
    {
      text: t('하차 통로로 들어가 표준 파렛트 앞에서 멈춰요'),
      labels: ['브레이크'],
      done: (s, mem, dt) => hold(mem, cellOf(s.c, s.v.frontAxle) === 'stub' && still(s), dt, 0.3),
    },
  ],
  end: '코스 전반 끝. 다음은 하차',
};

// ---------- 6. 코스 후반: 후진 (스텁 → 세로 통로 → 중앙 서쪽 → 9시 → 링 → 6시 → 박스 → 드럼 하차 → 주차) ----------
const rev: Lesson<S> = {
  id: 'rev',
  title: '코스 후반 (후진)',
  sub: '후진 코스를 돌아 드럼통에 내려놓고 주차까지',
  from: 'revStart',
  demoUntil: 'end',
  steps: [
    {
      // [강사 최종 2026-12-04 §1] R에서 몸 내밀기 = 왼쪽 뒷바퀴와 선
      text: t('후진으로 세로 통로를 따라 가운데까지. 몸을 내밀어 왼쪽 뒷바퀴와 선을 봐요'),
      labels: ['R', '몸 내밀기', '브레이크'],
      done: (s) => routeMax(s) >= 3,
      coach: heightCoach,
    },
    {
      // [강사 검토 2026-12-04] 붙이기를 먼저 (fixTips TURN_REV와 같은 순서)
      text: t('도는 반대쪽 선에 붙여 가다가, 앞바퀴 가운데가 라인 끝에 오면 감아요'),
      labels: ['핸들'],
      done: (s) => routeMax(s) >= 5,
      coach: heightCoach,
    },
    { text: t('링을 따라 아래쪽 통로까지 후진해요'), labels: ['핸들'], done: (s) => routeMax(s) >= 7, coach: heightCoach },
    // [강사 검토 2026-12-04] 실기공식 2차 "마지막은 백레스트"
    { text: t('마지막 턴은 백레스트가 라인 끝에 오면 감아요'), labels: ['핸들'], done: (s) => !!s.judge.route?.done, coach: heightCoach },
    {
      text: t('출발 구역에 곧게 들어가 멈춰요. 기어를 먼저 F, 핸들은 그다음'),
      labels: ['F', '핸들'],
      done: (s, mem, dt) => hold(mem, !!s.judge.route?.done && cellOf(s.c, s.v.frontAxle) === 'box' && s.v.gear === 'F' && still(s), dt, 0.3),
    },
    {
      text: t('드럼통보다 높게 들고, 틸트는 여기서 미리 수평으로'),
      labels: ['리프트', '틸트'],
      done: (s) => s.load.moving.pose.y > DRUM_H + 0.02 && level(s),
    },
    {
      // [강사 검토 2026-12-04] 움직이며 내리면 드럼에 닿고 밀림: 멈춘 뒤 내림
      text: t('천천히 가서 파렛트가 드럼통 위에 오면 멈추고 내려놓아요'),
      labels: ['브레이크', '리프트'],
      done: (s) => s.load.moving.state === 'rest' && s.load.moving.support === 'drum',
    },
    {
      text: t('포크를 빼고 정강이 높이로, 주차보조선까지 후진해요'),
      labels: ['R', '리프트'],
      done: (s) => s.judge.stage === 'park' || s.judge.stage === 'done',
    },
    {
      text: t('멈춰서 포크를 수평으로 땅에 내려놓아요'),
      labels: ['리프트'],
      done: (s) => s.judge.stage === 'done',
    },
    {
      // [강사 검토 2026-12-04] 마무리: 포크 내리고 → 중립 → 주차브레이크 (판정과 무관)
      text: t('기어 N, 주차브레이크를 걸어요'),
      labels: ['N', '주차'],
      done: (s) => s.v.gear === 'N' && s.v.parking,
      auto: (s) => {
        s.v.setGear('N');
        s.v.parking = true;
      },
    },
  ],
  end: '코스 후반 끝. 이제 연습 시험으로 한 판',
};

export const LESSONS: readonly Lesson<S>[] = [levers, straight, load, unload, fwd, rev];
export const lessonById = (id: string) => LESSONS.find((l) => l.id === id) ?? null;

/** 테스트·검수용: 레슨 글자 전부 (지시·안내·끝) */
export function lessonTexts(ctx: S): string[] {
  const out: string[] = [];
  for (const l of LESSONS) {
    out.push(l.title, l.sub, l.end);
    for (const st of l.steps as Step<S>[]) out.push(st.text(ctx));
  }
  return out.filter(Boolean);
}
export type { Mem };
