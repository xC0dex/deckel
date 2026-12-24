import { formatCents } from '../core/money';
import { plan, totals, type PlanRow } from '../core/settle';
import { newId } from '../shared/key';
import type { Delta } from '../shared/types';
import { explain } from './api';
import type { GroupProps } from './group';
import { say } from './notice';
import { Action, cardOf, Page, share, Sum, Tick, useAction } from './ui';
import { signed, who, type Circle } from './words';

export function SettlePage({ session, state, me }: GroupProps) {
  const { members, entries, group } = state;
  const circle = { members, me };
  const rows = plan(members, entries, group.planRev);
  const isMine = (r: PlanRow) => r.from === me || r.to === me;
  const [mine, others] = [rows.filter(isMine), rows.filter((r) => !isMine(r))];
  // Der Server kennt diese Ausgaben noch nicht, also ist der Plan hier noch nicht der richtige.
  const waiting = session.pending.length;
  const done = rows.every((r) => r.paidBy !== null);

  async function toggle(row: PlanRow) {
    const paid = entries.find((e) => e.id === row.paidBy);
    const result = paid
      ? await session.put(me, paid, { deleted: true })
      : await session.send('PUT', `/entries/${newId()}`, {
        actor: me, base: 0, type: 'payment', payer: row.from, participants: [row.to], cents: row.cents,
        note: '', at: Date.now(), planRev: group.planRev, deleted: false,
      });
    if (!result.ok) say(explain(result.error));
  }
  const list = (some: PlanRow[], kind = '') => <ul class={kind} {...(kind && cardOf(session.key))}>{some.map((r) => (
    <Row key={`${r.from}${r.to}`} row={r} circle={circle} locked={waiting > 0} onToggle={() => toggle(r)} />
  ))}</ul>;
  // Ich zahle entweder oder bekomme, nie beides. Ist alles abgehakt, verliert die Karte ihre Farbe.
  const color = mine.every((r) => r.paidBy !== null) ? '' : mine[0]!.to === me ? 'get' : 'owe';

  return (
    <Page title="Abrechnen" dock={!done && <Action class="quiet" disabled={waiting > 0} run={() => share({ text: summary(state) }, 'Abrechnung kopiert')}>Abrechnung teilen</Action>}>
      {waiting > 0 && <p class="hint">{waiting === 1 ? 'Eine Ausgabe wartet' : `${waiting} Ausgaben warten`} noch auf {session.offline ? 'Internet' : 'den Versand'}. Abhaken geht erst danach.</p>}
      {(done || mine.length === 0) && <p class="lead">{done ? 'Alle sind quitt' : 'Du bist quitt'}</p>}
      {mine.length > 0 && list(mine, `card mine ${color}`)}
      {others.length > 0 && <><h2>Die anderen</h2>{list(others)}</>}
      <details>
        <summary>Wie kommt das zustande?</summary>
        <ul>{totals(members, entries).filter((t) => t.paid || t.share || t.open).map((t) => (
          <li key={t.id} class="line">
            <span class="what">{who(circle, t.id)}</span>
            <span class="sub">{formatCents(t.paid)} bezahlt, Anteil {formatCents(t.share)}</span>
            <span class={`effect ${t.open ? `sum ${t.open > 0 ? 'plus' : 'minus'}` : 'sub'}`}>{t.open ? signed(t.open) : 'quitt'}</span>
          </li>
        ))}</ul>
      </details>
    </Page>
  );
}

function Row({ row, circle, locked, onToggle }: { row: PlanRow; circle: Circle; locked: boolean; onToggle: () => Promise<void> }) {
  const { busy, start } = useAction(onToggle);
  const paid = row.paidBy !== null;
  const text = `${who(circle, row.from)} überweist ${who(circle, row.to, 'wem')}`;
  return (
    <li class={paid ? 'transfer paid' : 'transfer'}>
      <span>{text}</span>
      <Sum>{formatCents(row.cents)}</Sum>
      <button type="button" role="checkbox" class="quiet check" aria-checked={paid} aria-busy={busy} aria-label={`${text} ${formatCents(row.cents)}, erledigt`}
        disabled={locked} onClick={start}>{paid ? 'Erledigt' : 'Abhaken'}<Tick /></button>
    </li>
  );
}

/** Text für den Gruppenchat. Den lesen andere, deshalb mit echten Namen. */
export function summary({ members, entries, group }: Omit<Delta, 'since' | 'rev'>): string {
  const nameOf = (id: string) => who({ members, me: null }, id);
  const open = plan(members, entries, group.planRev).filter((r) => r.paidBy === null);
  return [group.name, '', ...(open.length
    ? open.map((r) => `${nameOf(r.from)} überweist ${nameOf(r.to)} ${formatCents(r.cents)}`)
    : ['Alle sind quitt.'])].join('\n');
}
