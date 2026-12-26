import { useEffect, useState } from 'preact/hooks';
import type { Entry, HistoryItem } from '../shared/types';
import { explain, request, type Failure } from './api';
import type { GroupProps } from './group';
import { t } from './i18n';
import { say } from './notice';
import { Action, Page, useLate } from './ui';
import { byDay, historyText, timeOf } from './words';

export function HistoryPage({ session, state, me }: GroupProps) {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState<Failure['error'] | null>(null);
  const late = useLate();
  useEffect(() => {
    let current = true;
    void request<HistoryItem[]>(session.key, 'GET', '/history').then((result) => {
      if (!current) return;
      setError(result.ok ? null : result.error);
      if (result.ok) setItems(result.data);
    });
    return () => { current = false; };
  }, [state.rev]);

  async function restore(entry: Entry) {
    const result = await session.put(me, entry, { deleted: false });
    if (!result.ok) return say(explain(result.error));
    const still = session.snapshot?.entries.find((e) => e.id === entry.id)?.deleted;
    say(still ? explain('already_paid') : t.common.restored);
  }

  return (
    <Page title={t.info.history}>
      {error ? <p class="claim">{explain(error)}</p> : !items && late && <p class="claim">{t.group.loading}</p>}
      {byDay(items ?? []).map(({ day, items: some }) => <div key={day}><h2 class="day">{day}</h2><ul>{some.map((item) => {
        const entry = state.entries.find((e) => e.id === item.target);
        const restorable = item.action === 'entry_deleted' && entry?.deleted && entry.rev === item.rev;
        return (
          <li key={item.rev} class="line">
            <span>{historyText({ members: state.members, me }, item, entry)}</span>
            <span class="sub">{timeOf(item.at)}</span>
            {restorable && <span class="effect"><Action class="text" run={() => restore(entry)}>{t.common.restore}</Action></span>}
          </li>
        );
      })}</ul></div>)}
    </Page>
  );
}
