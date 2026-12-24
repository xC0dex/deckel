import { useLayoutEffect, useRef } from 'preact/hooks';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export type Travel = 'deeper' | 'back' | 'open' | 'close' | 'rise' | 'sink';

const MOVE = 440;
const LEAVE = 130;
const curve = (name: '--glide' | '--spring') => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

let running: Animation[] = [];
let ghost: HTMLElement | null = null;
let turning = false;

function stop() {
  for (const animation of running) animation.cancel();
  running = [];
  ghost?.remove();
  ghost = null;
  delete document.documentElement.dataset.nav;
}

export function travel(kind: Travel | null, render: () => void) {
  stop();
  const old = document.querySelector<HTMLElement>('#app .page');
  const still = calm();
  const copy = kind && old && !still ? copyOf(old) : null;
  const card = copy && old!.querySelector<HTMLElement>('[data-card]');
  const cards = copy ? [...old!.querySelectorAll<HTMLElement>('[data-card]')].map((el) => ({ id: el.dataset.card, ...look(el) })) : [];
  const scrolled = scrollY;

  turning = true;
  try { render(); } finally { turning = false; }
  const page = document.querySelector<HTMLElement>('#app .page');
  if (!kind || !page) return;
  if (!copy) {
    if (still) page.animate({ opacity: [0, 1] }, 160);
    return;
  }

  ghost = copy;
  document.documentElement.dataset.nav = kind;
  document.body.appendChild(copy);
  copy.scrollTop = scrolled;
  const glide = curve('--glide');
  const run = (el: Element | undefined | null, frames: PropertyIndexedKeyframes, options: KeyframeAnimationOptions = {}) => {
    if (el) running.push(el.animate(frames, { duration: MOVE, easing: glide, fill: 'backwards', ...options }));
  };
  const gone = copy.firstElementChild as HTMLElement;
  const sheet = matchMedia('(max-width: 599px)').matches;

  if (kind === 'open' && sheet) {
    run(page, { translate: [`0 ${innerHeight}px`, '0 0'] });
    run(gone, { scale: [1, 0.95], opacity: [1, 0.35] }, { fill: 'both' });
    gone.style.transformOrigin = `50% ${scrolled + innerHeight / 2}px`;
  } else if (kind === 'close' && sheet) {
    copy.classList.add('over');
    run(gone, { translate: ['0 0', `0 ${innerHeight}px`] }, { fill: 'both', duration: 400 });
    page.style.transformOrigin = `50% ${scrollY + innerHeight / 2}px`;
    run(page, { scale: [0.95, 1], opacity: [0.35, 1] }, { duration: 400 });
  } else {
    const pair = card ? match(cards, page, gone) : null;
    const upright = kind === 'rise' || kind === 'sink' || kind === 'open' || kind === 'close' || pair !== null;
    const sign = kind === 'back' || kind === 'sink' || kind === 'close' ? -1 : 1;
    const from = (px: number) => (upright ? `0 ${sign * px}px` : `${sign * px}px 0`);

    const [backNew, backOld] = [page.querySelector('.back'), gone.querySelector('.back')];
    const [dockNew, dockOld] = [page.querySelector('.dock:has(> :not(.notices))'), gone.querySelector('.dock:has(> :not(.notices))')];
    const steady = backNew && backOld;
    if (steady) (backOld as HTMLElement).style.visibility = 'hidden';
    if (dockNew && dockOld) {
      const alike = Math.abs(dockNew.clientHeight - dockOld.clientHeight) < 2;
      run(dockNew, { opacity: [0, 1] }, { duration: 140, delay: alike ? 0 : 50, easing: 'ease-out' });
      run(dockOld, { opacity: [1, 0] }, { duration: alike ? 100 : 60, delay: alike ? 90 : 0, fill: 'both' });
    }

    for (const el of parts(page, [steady ? backNew : null, dockOld ? dockNew : null, pair?.now])) {
      run(el, { translate: [from(pair ? 14 : 32), '0 0'] });
      run(el, { opacity: [0, 1] }, { duration: 240, delay: 40, easing: 'ease-out' });
    }
    for (const el of parts(gone, [dockNew ? dockOld : null, pair?.was])) {
      run(el, { opacity: [1, 0], translate: ['0 0', from(-12)] }, { duration: LEAVE, easing: 'ease-out', fill: 'both' });
    }
    if (pair) morph(pair, run);
  }

  const mine = running;
  void Promise.allSettled(mine.map((animation) => animation.finished)).then(() => {
    page.style.transformOrigin = '';
    if (running === mine) stop();
  });
}

type Run = (el: Element | undefined | null, frames: PropertyIndexedKeyframes, options?: KeyframeAnimationOptions) => void;

function copyOf(page: HTMLElement): HTMLElement {
  const copy = document.createElement('div');
  copy.className = 'ghost';
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  const clone = page.cloneNode(true) as HTMLElement;
  const typed = page.querySelectorAll('input');
  clone.querySelectorAll('input').forEach((input, i) => { input.value = typed[i]!.value; });
  for (const el of clone.querySelectorAll('[id]')) el.removeAttribute('id');
  for (const el of clone.querySelectorAll<HTMLElement>('[data-down]')) delete el.dataset.down;
  for (const el of clone.querySelectorAll('.haptic, .leaving, .notice')) el.remove();
  copy.appendChild(clone);
  return copy;
}

const seen = (el: Element) => { const { top, bottom } = el.getBoundingClientRect(); return bottom > 0 && top < innerHeight; };

function parts(root: Element, keep: (Element | null | undefined)[]): Element[] {
  return [...root.children].flatMap((el) =>
    keep.includes(el) ? [] : keep.some((k) => k && el.contains(k)) ? parts(el, keep) : seen(el) ? [el] : []);
}

interface Look { top: number; height: number; color: string; sum: { text: string; x: number; y: number; size: number } | null }
function look(card: HTMLElement): Look {
  const { top, height } = card.getBoundingClientRect();
  const sum = card.querySelector<HTMLElement>('.sum');
  let place: Look['sum'] = null;
  if (sum) {
    const range = document.createRange();
    range.selectNodeContents(sum);
    const box = range.getBoundingClientRect();
    place = { text: sum.textContent!, x: box.x, y: box.y + box.height / 2, size: parseFloat(getComputedStyle(sum).fontSize) };
  }
  return { top, height, color: getComputedStyle(card).backgroundColor, sum: place };
}

interface Pair { was: HTMLElement; now: HTMLElement; before: Look; after: Look }
function match(cards: (Look & { id: string | undefined })[], page: HTMLElement, gone: HTMLElement): Pair | null {
  for (const now of page.querySelectorAll<HTMLElement>('[data-card]')) {
    const before = cards.find((c) => c.id === now.dataset.card);
    const was = [...gone.querySelectorAll<HTMLElement>('[data-card]')].find((el) => el.dataset.card === now.dataset.card);
    const after = look(now);
    if (before && was && before.top < innerHeight && after.top < innerHeight && before.top + before.height > 0 && after.top + after.height > 0) return { was, now, before, after };
  }
  return null;
}

function morph({ was, now, before, after }: Pair, run: Run) {
  const way = before.top - after.top;
  const sum = now.querySelector<HTMLElement>('.sum');
  const own = sum?.getBoundingClientRect();
  const color = [before.color, after.color];
  const cut = (px: number) => `inset(0 0 ${Math.max(0, px)}px 0 round 24px)`;
  run(was, { translate: ['0 0', `0 ${-way}px`], clipPath: [cut(0), cut(before.height - after.height)], backgroundColor: color }, { fill: 'both' });
  run(now, { translate: [`0 ${way}px`, '0 0'], clipPath: [cut(after.height - before.height), cut(0)], backgroundColor: color, zIndex: ['1', '1'] });
  for (const el of was.children) run(el, { opacity: [1, 0] }, { duration: 90, fill: 'both' });

  const [a, b] = [before.sum, after.sum];
  const same = sum && own && a && b && a.text === b.text;
  for (const el of parts(now, [same ? sum : null])) run(el, { opacity: [0, 1] }, { duration: 260, delay: 80, easing: 'ease-out' });
  if (!same) return;
  sum.style.transformOrigin = `${b.x - own.x}px ${b.y - own.y}px`;
  run(sum, { translate: [`${a.x - b.x}px ${a.y - before.top - (b.y - after.top)}px`, '0 0'], scale: [a.size / b.size, 1] });
}

interface Place { x: number; y: number; width: number }
function placeIn(parent: HTMLElement, el: HTMLElement): Place {
  const inside = el.offsetParent === parent;
  return { x: el.offsetLeft - (inside ? 0 : parent.offsetLeft), y: el.offsetTop - (inside ? 0 : parent.offsetTop), width: el.offsetWidth };
}

function moveFrom(el: HTMLElement, dx: number, dy: number, options: KeyframeAnimationOptions = {}) {
  const [x = 0, y = 0] = getComputedStyle(el).translate.split(' ').map((n) => parseFloat(n) || 0);
  for (const old of el.getAnimations()) if (old.id === 'glide') old.cancel();
  el.animate({ translate: [`${dx + x}px ${dy + y}px`, '0 0'] }, { id: 'glide', duration: 380, easing: curve('--glide'), fill: 'backwards', ...options });
}

export function useGlide<T extends HTMLElement>(plain = false) {
  const box = useRef<T>(null);
  const places = useRef<Map<HTMLElement, Place> | null>(null);
  useLayoutEffect(() => {
    const parent = box.current;
    if (!parent) return;
    const before = places.current;
    const now = new Map(([...parent.children] as HTMLElement[]).filter((el) => !el.matches('.thumb, .leaving')).map((el) => [el, placeIn(parent, el)]));
    places.current = now;
    if (!before || turning || calm()) return;
    const { top, left } = parent.getBoundingClientRect();
    const near = (y: number) => top + y < innerHeight + 100 && top + y > -400;
    for (const [el, at] of now) {
      const was = before.get(el);
      if (was ? !near(at.y) && !near(was.y) : !near(at.y)) continue;
      if (was && (was.x !== at.x || was.y !== at.y)) moveFrom(el, was.x - at.x, was.y - at.y, plain ? { duration: 220 } : {});
      if (!was && !plain) el.animate({ opacity: [0, 1], scale: [0.96, 1] }, { duration: 260, easing: 'ease-out' });
    }
    for (const [el, was] of before) {
      if (now.has(el) || el.isConnected || !near(was.y)) continue;
      const copy = el.cloneNode(true) as HTMLElement;
      copy.classList.add('leaving');
      copy.inert = true;
      copy.setAttribute('aria-hidden', 'true');
      Object.assign(copy.style, { position: 'fixed', top: `${top + was.y}px`, left: `${left + was.x}px`, width: `${was.width}px`, margin: '0' });
      parent.appendChild(copy);
      void copy.animate({ opacity: [1, 0], scale: [1, 0.94] }, { duration: LEAVE, easing: 'ease-out', fill: 'both' }).finished.catch(() => undefined).then(() => copy.remove());
    }
  });
  return box;
}

export function makeRoom(row: HTMLElement) {
  if (calm()) return;
  const day = row.closest<HTMLElement>('[data-day]');
  const lone = row.parentElement!.children.length === 1 && day;
  const added = lone || row;
  const after: HTMLElement[] = [];
  for (const start of lone ? [added] : [added, day]) {
    for (let el = start?.nextElementSibling; el; el = el.nextElementSibling) if (seen(el)) after.push(el as HTMLElement);
  }
  const timing = { duration: 460, delay: 150 };
  for (const el of after) moveFrom(el, 0, -added.offsetHeight, timing);
  added.animate({ opacity: [0, 1], scale: [0.96, 1] }, { duration: 300, delay: 230, easing: 'ease-out', fill: 'backwards' });
}

export const appear = (el: Element | null) => void el?.animate({ opacity: [0, 1] }, { duration: 200, easing: 'ease-out' });

export const settling = () => (document.documentElement.dataset.nav ? 220 : 0);
