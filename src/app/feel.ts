import { useEffect, useState } from 'preact/hooks';
import { calm, settling } from './motion';

const VISIBLE = 120;
const SCROLLABLE = '.line, .row, .groups .card';

export function showPresses() {
  const presses = new Map<number, { button: HTMLElement; at: number; timer: ReturnType<typeof setTimeout> | undefined }>();
  const show = (button: HTMLElement) => { button.dataset.down = ''; };
  const end = (id: number, done: boolean) => {
    const press = presses.get(id);
    if (!press) return;
    presses.delete(id);
    clearTimeout(press.timer);
    if (!done) return void delete press.button.dataset.down;
    show(press.button);
    setTimeout(() => { delete press.button.dataset.down; }, Math.max(60, VISIBLE - (performance.now() - press.at)));
  };
  addEventListener('pointerdown', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('button:not(:disabled), summary');
    if (!button || event.button !== 0) return;
    const wait = button.matches(SCROLLABLE);
    presses.set(event.pointerId, { button, at: performance.now(), timer: wait ? setTimeout(() => show(button), 70) : undefined });
    if (wait) return;
    show(button);
    if (event.pointerType === 'touch') navigator.vibrate?.(8);
  });
  addEventListener('pointerup', (event) => end(event.pointerId, true));
  addEventListener('pointercancel', (event) => end(event.pointerId, false));
}

const shownBefore = new Map<string, number>();

export function useRoll(key: string, value: number): number {
  const [shown, setShown] = useState(() => shownBefore.get(key) ?? value);
  useEffect(() => {
    const from = shownBefore.get(key) ?? value;
    shownBefore.set(key, value);
    if (from === value || calm()) return setShown(value);
    const start = performance.now() + settling();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, (now - start) / 650));
      setShown(Math.round(from + (value - from) * (1 - (1 - t) ** 4)));
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return shown;
}
