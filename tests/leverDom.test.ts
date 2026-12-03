import { afterEach, beforeEach, expect, test } from 'vitest';
import { Lever } from '../src/ui/lever';

type H = Record<string, ((e: unknown) => void)[]>;
const on = (h: H) => (t: string, f: (e: unknown) => void) => (h[t] ??= []).push(f);
const g = globalThis as unknown as Record<string, unknown>;
let saved: Record<string, unknown>;
beforeEach(() => {
  saved = { addEventListener: g.addEventListener, document: g.document };
  g.addEventListener = () => {};
  g.document = { addEventListener: () => {}, hidden: false };
});
afterEach(() => Object.assign(g, saved));

function fake() {
  const elH: H = {};
  const trackH: H = {};
  const rect = { top: 0, height: 200, left: 0, width: 52 };
  const knob = { style: { transform: '' } };
  const track = { addEventListener: on(trackH), getBoundingClientRect: () => rect, offsetHeight: 200 };
  const el = {
    addEventListener: on(elH),
    querySelector: (q: string) => (q === '.lv-track' ? track : knob),
    setPointerCapture() {},
    releasePointerCapture() {},
    classList: { add() {}, remove() {} },
  };
  return { el, elH, trackH };
}
const down = (y: number) => ({ pointerId: 1, clientY: y, preventDefault() {} });

test('pointer down on the label (below the track) does not move the lever', () => {
  const f = fake();
  const lv = new Lever(f.el as unknown as HTMLElement);
  // 라벨은 트랙 밖(아래)이라 트랙이 아닌 레버 전체에만 이벤트가 감
  for (const fn of f.elH.pointerdown ?? []) fn(down(230));
  expect(lv.value).toBe(0);
});
test('pointer down on the track moves the lever', () => {
  const f = fake();
  const lv = new Lever(f.el as unknown as HTMLElement);
  for (const fn of [...(f.trackH.pointerdown ?? []), ...(f.elH.pointerdown ?? [])]) fn(down(190));
  expect(lv.value).toBeGreaterThan(0.5);
});
