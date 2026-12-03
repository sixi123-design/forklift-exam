/**
 * 결과표 '제일 고칠 것': 실격·고칠 점 코드마다 [무슨 일이 있었나(사실), 다음엔 이렇게(처방), 연습할 레슨].
 * 굴착앱 src/sim/fixTips.ts와 같은 기준: 사실 한 줄 + 확신 있는 처방만 + 그 부분 레슨.
 * 처방은 docs/실기공식.md의 다수 요령 하나만 (정답 하나). 숫자 없이 몸 기준 말. 강사 검수 대상 문구 파일입니다.
 */
import type { Stage } from './judge/judge';

export interface FixTip {
  /** 무슨 일이 있었나 (짧게, 사실) */
  what: string;
  /** 다음에 할 행동. 확신할 수 없으면 null (사실만) */
  tip: string | null;
  /** 연습할 레슨 id (src/sim/lessons.ts) */
  lesson: string | null;
}

/** 실격·고칠 점이 난 단계로 어느 레슨인지 */
function lessonOf(stage: Stage | null): string {
  switch (stage) {
    case 'toStart':
      return 'straight';
    case 'load1':
      return 'load';
    case 'unload':
    case 'backLine':
    case 'reload':
      return 'unload';
    case 'courseRev':
    case 'place':
    case 'home':
    case 'park':
    case 'done':
      return 'rev';
    default:
      return 'fwd';
  }
}
const isRev = (s: Stage | null) => lessonOf(s) === 'rev';

const TURN_FWD = '도는 쪽 선에 어깨 하나만큼 붙여 가다가, 흙받이(앞바퀴 위 덮개)가 라인 끝에 오면 멈춰서 핸들을 끝까지 감고, 일자가 되면 풀어요';
const TURN_REV = '후진은 도는 반대쪽 선에 붙이고, 앞바퀴 가운데가 라인 끝에 오면 멈춰서 감아요';

/** 실격 (첫 실격 하나). detail = 판정 상세 (어느 선 등), stage = 그때 단계 */
export function failTip(code: string, detail: string, stage: Stage | null): FixTip {
  const l = lessonOf(stage);
  switch (code) {
    case 'D-TIME':
      return { what: '제한 시간을 넘었어요', tip: '직선에서는 가속 페달을 밟아요', lesson: 'fwd'  /* [강사 검토 2026-12-04] */ };
    case 'D-START':
      return { what: '신호 뒤 출발이 늦었어요', tip: '신호가 나면 바로 주차브레이크를 풀고 포크를 들어 출발해요', lesson: 'straight' };
    case 'D-FORKDRAG':
      return { what: '포크를 땅에 댄 채 출발선까지 갔어요', tip: '출발 전에 서서 포크를 정강이 높이쯤 들어요', lesson: 'straight' };
    case 'D-LINE':
      if (detail === '출발선') return { what: '실은 채 출발선을 밟았어요', tip: '실은 채 물러날 때는 출발선 앞에서 멈춰요', lesson: 'load' };
      if (stage === 'courseFwd') return { what: `바퀴가 ${detail}에 닿았어요`, tip: TURN_FWD, lesson: 'fwd' };
      if (stage === 'courseRev') return { what: `바퀴가 ${detail}에 닿았어요`, tip: TURN_REV, lesson: 'rev' };
      return { what: `바퀴가 ${detail}에 닿았어요`, tip: null, lesson: l };
    case 'D-COURSE':
      // [초심자 검수 2026-12-04] '후진선 터치'만으로는 모름: 어느 선에 무엇을 대는지
      if (detail.includes('후진선')) return { what: '하차 뒤 후진선(뒤쪽 가로선)에 포크 끝을 대지 않았어요', tip: '내려놓고 물러나 포크 끝을 후진선에 댄 뒤 다시 꽂아요', lesson: 'unload' };
      if (detail.includes('드럼통')) return { what: '드럼통 위에 내려놓지 않고 도착했어요', tip: '출발 구역에 들어오면 드럼통 위에 파렛트를 내려놓고 주차해요', lesson: 'rev' };
      if (detail.includes('표준 파렛트')) return { what: '표준 파렛트를 들었어요', tip: '포크는 위 파렛트 구멍에만 꽂아요', lesson: 'unload' };
      return {
        what: '코스대로 가지 않았어요',
        tip: isRev(stage) ? '후진 코스는 가운데에서 왼쪽, 링을 따라 아래쪽 통로로' : '전진 코스는 가운데에서 오른쪽, 링을 따라 위쪽 통로로',
        lesson: isRev(stage) ? 'rev' : 'fwd',
      };
    case 'D-DROP':
      return { what: '파렛트가 떨어졌어요', tip: '실으면 틸트를 뒤로 당기고, 급하게 서지 않아요', lesson: l === 'rev' ? 'rev' : 'load' };
    case 'D-DRUMFALL':
    case 'D-DRUMTOUCH': {
      const what = code === 'D-DRUMFALL' ? '드럼통이 넘어졌어요' : '드럼통에 닿았어요';
      return isRev(stage)
        ? { what, tip: '드럼통보다 높게 들고 다가가, 멈춘 뒤에 천천히 내려요', lesson: 'rev' } // [강사 검토 2026-12-04]
        : { what, tip: '서서 구멍 높이를 먼저 맞추고, 핸들은 그대로 곧게 꽂아요', lesson: 'load' };
    }
    case 'D-NOLOAD':
      return detail.includes('②')
        ? { what: '하차한 뒤 작업구역을 벗어났어요', tip: '후진선에 포크 끝을 대고, 다시 꽂아 들고 나서 나가요', lesson: 'unload' }
        : { what: '상차하지 않고 작업구역을 벗어났어요', tip: '파렛트를 들고 나서 출발 구역을 나가요', lesson: 'load' };
    case 'D-GROUND':
      return { what: '포크나 파렛트가 땅에 닿았어요', tip: '움직일 때는 정강이 높이쯤, 내려놓는 건 받침 위에서만', lesson: l };
    case 'D-BACKLINE':
      return { what: '후진선 밖 땅에 포크가 닿았어요', tip: '포크 끝이 후진선 가운데에 오면 멈춘 뒤에 내려요', lesson: 'unload' };
    case 'D-HIGH':
      return { what: '포크를 높이 든 채 달렸어요', tip: '작업구역을 나가기 전에 포크를 정강이 높이쯤으로 내려요', lesson: l };
    case 'D-OFFSET':
      return { what: '하차 자리가 어긋났어요', tip: '흰 표시가 덮이는지 보고, 아래 파렛트가 보이면 조금 더 가서 내려요', lesson: 'unload' };
    case 'D-SHIFT':
      return { what: '내려놓은 파렛트가 밀려 어긋났어요', tip: '파렛트가 다 내려앉고 포크만 내려가는 걸 본 뒤 후진해 빼요' /* [강사 검토 2026-12-04] */, lesson: 'unload' };
    case 'D-STDPUSH':
      return { what: '표준 파렛트를 밀었어요', tip: '틸트를 먼저 수평으로, 표준 파렛트보다 높게 들고 다가가요', lesson: 'unload' };
    case 'D-SHORT':
      return { what: '포크를 덜 꽂고 들었어요', tip: '노란 표시가 안 보일 때까지 끝까지 꽂아요', lesson: 'load' };
    default:
      return { what: detail, tip: null, lesson: null };
  }
}

/** 고칠 점 [해석] */
export const FIX_TIPS: Record<string, FixTip> = {
  'W-HEIGHT': { what: '주행 때 포크가 높거나 낮았어요', tip: '움직일 때는 정강이 높이쯤', lesson: 'fwd' },
  'W-TILTFWD': { what: '실은 채 마스트가 앞으로 숙었어요', tip: '실으면 틸트를 뒤로 당긴 채 가요', lesson: 'load' },
  'W-INSERT': { what: '포크를 끝까지 꽂지 않았어요', tip: '노란 표시가 안 보일 때까지 꽂아요', lesson: 'load' },
  'W-PUSH': { what: '꽂다가 파렛트를 많이 밀었어요', tip: '백레스트가 닿으면 바로 멈춰요', lesson: 'load' },
  'W-REDO': { what: '내려놓은 파렛트를 다시 들었어요', tip: '높이는 다가가기 전에 맞추고, 한 번에 내려놓아요', lesson: 'unload' },
  'W-DRUMTILT': { what: '드럼통 위에서 틸트를 맞췄어요', tip: '틸트는 드럼통 앞에서 미리 수평으로', lesson: 'rev' },
  'W-BACKFLAT': { what: '후진선에 포크 전체를 댔어요', tip: '틸트를 앞으로 숙여 포크 끝만 대요', lesson: 'unload' },
  'W-PARKAUX': { what: '주차보조선이 아닌 곳에 포크를 내렸어요', tip: '도착선을 지나 주차보조선까지 후진한 뒤 내려요', lesson: 'rev' },
};
