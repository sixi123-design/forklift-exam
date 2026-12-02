/** 고정 60Hz 시뮬: 프레임마다 몇 스텝 돌릴지. 탭이 뒤로 갔다 오면 dt가 커도 MAX_STEPS까지만 (순간이동 방지) */
export const SIM_DT = 1 / 60;
export const MAX_STEPS = 8;

export function fixedSteps(acc: number, frameDt: number): { steps: number; acc: number } {
  let a = acc + Math.max(0, frameDt);
  let steps = Math.floor(a / SIM_DT + 1e-9);
  if (steps > MAX_STEPS) {
    steps = MAX_STEPS;
    a = a % SIM_DT;
  } else a -= steps * SIM_DT;
  return { steps, acc: Math.max(0, a) };
}
