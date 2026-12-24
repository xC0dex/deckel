import { useEffect, useState } from 'preact/hooks';
import { t } from './i18n';
import { useGlide } from './motion';

interface Notice { text: string; undo?: () => unknown }

let current: Notice | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<(notice: Notice | null) => void>();

export function say(text: string | null, undo?: () => unknown) {
  clearTimeout(timer);
  current = text === null ? null : undo ? { text, undo } : { text };
  for (const show of listeners) show(current);
  if (current) timer = setTimeout(() => say(null), undo ? 10_000 : 6_000);
}

function useNotice() {
  const [notice, set] = useState(current);
  useEffect(() => {
    set(current);
    listeners.add(set);
    return () => { listeners.delete(set); };
  }, []);
  return notice;
}

export function NoticeBar() {
  const notice = useNotice();
  const spot = useGlide<HTMLDivElement>(true);
  return (
    <div class="notices" ref={spot}>{notice && (
      <div class="notice" key={notice.text}>
        <p>{notice.text}</p>
        {notice.undo && <button type="button" onClick={() => { const { undo } = notice; say(null); void undo!(); }}>{t.common.undo}</button>}
      </div>
    )}</div>
  );
}

export const NoticeReader = () => <div class="hidden-text" role="status">{useNotice()?.text}</div>;
