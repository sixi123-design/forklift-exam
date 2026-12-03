/**
 * 골든 런: 자동 운전이 페달·레버·핸들 입력만으로 실제 Vehicle·Mast·LoadSim을 몰아 한 판을 끝까지.
 * 맞게 하면 합격, 일부러 틀리면 맞는 사유로 실격 (판정 모양 = 화면 모양, 맞게 했는데 실격 없음).
 */
import { expect, test } from 'vitest';
import { FORKLIFT } from '../src/config/forklift';
import { PRACTICE } from '../src/core/ruleEngine';
import { Autopilot, type PilotPlan } from '../src/dev/autopilot';
import { buildCourse } from '../src/sim/course/courseGeo';
import { Judge, type JudgeEvent } from '../src/sim/judge/judge';
import { LoadSim } from '../src/sim/load/loadSim';
import { Mast } from '../src/sim/mast';
import { Vehicle } from '../src/sim/vehicle';

const DT = 1 / 60;

export function runPilot(plan: Partial<PilotPlan> = {}, maxT = 300, onFail?: (v: Vehicle) => void) {
  const m = FORKLIFT;
  const c = buildCourse(m);
  const v = new Vehicle(m, c.startPose);
  const mast = new Mast(m);
  const load = new LoadSim(c, m);
  const judge = new Judge(c, m, PRACTICE);
  const pilot = new Autopilot({ v, mast, load, c }, plan);
  const ev: JudgeEvent[] = [];
  const where: string[] = [];
  judge.signal();
  let t = 0;
  for (; t < maxT && (judge.stage as string) !== 'done'; t += DT) {
    pilot.control(DT);
    const prev = { x: v.frontAxle.x, z: v.frontAxle.z, heading: v.heading, speed: v.speed };
    v.step(DT);
    mast.step(DT, v.rpm);
    load.step(DT, v, mast, prev);
    const je = judge.step(DT, v, mast, load);
    for (const e of je) if (e.t === 'fail' && onFail) onFail(v);
    for (const e of je) if (e.t === 'fail') where.push(`${e.v.id} ${e.v.detail} @${t.toFixed(1)}s ${pilot.task} axle (${v.frontAxle.x.toFixed(2)}, ${v.frontAxle.z.toFixed(2)}) h ${((v.heading * 180) / Math.PI).toFixed(0)}° steer ${((v.steer * 180) / Math.PI).toFixed(0)}° v ${v.speed.toFixed(2)} lines ${[...judge.lineHits].join(',')}`);
    ev.push(...je);
    
  }
  const fails = ev.filter((e) => e.t === 'fail').map((e) => (e as Extract<JudgeEvent, { t: 'fail' }>).v);
  return { judge, pilot, fails, result: judge.result(), t, ev, where };
}

test('golden run: a correct run passes within four minutes', () => {
  const r = runPilot();
  if (r.fails.length || !r.result.pass) console.log([...r.pilot.log, 'FAILS', ...r.where, `stage ${r.judge.stage} ${r.pilot.task}`].join('\n'));
  expect(r.fails.map((f) => `${f.id} ${f.detail}`)).toEqual([]);
  expect(r.result.finished).toBe(true);
  expect(r.result.pass).toBe(true);
  expect(r.result.taskTime!).toBeLessThan(240);
  expect(r.result.score).toBeGreaterThanOrEqual(60);
  console.log(`golden: task ${r.result.taskTime!.toFixed(1)}s, score ${r.result.score}, fixes ${JSON.stringify(r.result.fixes)}`);
});

test.each([
  ['skipBackLine', { skipBackLine: true }, 'D-COURSE'],
  ['hitLine', { hitLine: true }, 'D-LINE'],
  ['shortInsert', { shortInsert: 0.25 }, 'D-SHORT'],
  ['wrongTurn', { wrongTurn: true }, 'D-COURSE'],
] as const)('faulty run %s fails first with %s and never passes', (_n, plan, code) => {
  const r = runPilot(plan as Partial<PilotPlan>, 250);
  console.log(`${_n}: ${r.where.map((w) => w.split(' axle')[0]).join(' | ')}`);
  expect(r.fails[0]?.id).toBe(code);
  expect(r.result.pass).toBe(false);
  expect(r.result.score).toBe(0);
});
