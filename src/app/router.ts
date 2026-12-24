import { options } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { keyFrom } from '../shared/key';
import { travel, type Travel } from './motion';
import { say } from './notice';

export type View =
  | { name: 'main' }
  | { name: 'entry'; id: string | null }
  | { name: 'settle' }
  | { name: 'info' }
  | { name: 'history' }
  | { name: 'create' }
  | { name: 'who' };

export interface Place {
  key: string | null;
  view: View;
}

const read = (): Place => ({
  key: location.pathname.startsWith('/g') ? keyFrom(location.href) : null,
  view: (history.state as View | null) ?? { name: 'main' },
});

export function atOnce(change: () => void) {
  const before = options.debounceRendering;
  options.debounceRendering = (draw) => draw();
  try {
    change();
  } finally {
    options.debounceRendering = before;
  }
}

const DEPTH = { main: 1, create: 1, entry: 2, settle: 2, info: 2, history: 3, who: 3 } satisfies Record<View['name'], number>;
const depth = ({ key, view }: Place) => (key === null && view.name === 'main' ? 0 : DEPTH[view.name]);
function wayTo(from: Place, to: Place): Travel {
  if (to.view.name === 'entry') return 'open';
  if (from.view.name === 'entry') return 'close';
  if (to.view.name === 'create') return 'rise';
  if (from.view.name === 'create' && to.key === null) return 'sink';
  return depth(to) < depth(from) ? 'back' : 'deeper';
}

let current = read();
let draw = () => {};
const scrolls = new Map<string, number>();
const idOf = (place: Place) => JSON.stringify(place);
let landing: { top?: boolean; then?: () => void } = {};

function show(moved = false) {
  const [from, to] = [current, read()];
  const way = wayTo(from, to);
  const { top, then } = landing;
  landing = {};
  current = to;
  scrolls.set(idOf(from), scrollY);
  travel(moved ? null : way, () => {
    atOnce(draw);
    scrollTo(0, !top && ['back', 'close', 'sink'].includes(way) ? scrolls.get(idOf(to)) ?? 0 : 0);
  });
  then?.();
}
const url = (key: string | null) => (key ? `/g#${key}` : '/');

export function here(): () => boolean {
  const place = idOf(read());
  return () => idOf(read()) === place;
}
export const redraw = () => draw();
export const brokenLink = () => location.pathname.startsWith('/g') && read().key === null;

export function go(view: View, key = read().key) {
  say(null);
  history.pushState(view, '', url(key));
  show();
}
export function replace(view: View, key = read().key) {
  history.replaceState(view, '', url(key));
  show();
}
export function back(land: typeof landing = {}) {
  landing = land;
  if (history.state && history.length > 1) history.back();
  else replace({ name: 'main' });
}

export function openOnly(keys: string[]) {
  if (location.pathname !== '/' || history.state !== null || keys.length !== 1) return;
  history.replaceState({ name: 'main' } satisfies View, '', '/');
  history.pushState({ name: 'main' } satisfies View, '', url(keys[0]!));
}

export function usePlace(): Place {
  const [place, set] = useState(read);
  useEffect(() => {
    history.scrollRestoration = 'manual';
    draw = () => set(read());
    current = read();
    const changed = (event: Event) => {
      if (event.type === 'hashchange' && idOf(current) === idOf(read())) return;
      show((event as PopStateEvent).hasUAVisualTransition);
    };
    addEventListener('popstate', changed);
    addEventListener('hashchange', changed);
    return () => {
      removeEventListener('popstate', changed);
      removeEventListener('hashchange', changed);
    };
  }, []);
  return place;
}
