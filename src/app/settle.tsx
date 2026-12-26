import { plan, totals, type PlanRow } from '../core/settle';
import { newId } from '../shared/key';
import type { Delta } from '../shared/types';
import { explain } from './api';
import type { GroupProps } from './group';
import { t } from './i18n';
import { formatCents } from './money';
import { say } from './notice';
import { Action, cardOf, Page, share, Sum, Tick, useAction } from './ui';
import { planText, signed, who, type Circle } from './words';

export function SettlePage({ session, state, me }: GroupProps) {
  const { members, entries, group } = state;
  const circle = { members, me };
  const rows = plan(members, entries, group.planRev);
  const isMine = (r: PlanRow) => r.from === me || r.to === me;
  const [mine, others] = [rows.filter(isMine), rows.filter((r) => !isMine(r))];
  const people = totals(members, entries).filter((p) => p.paid || p.share || p.open);
  const spent = people.reduce((sum, p) => sum + p.paid, 0);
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
  const color = mine.every((r) => r.paidBy !== null) ? '' : mine[0]!.to === me ? 'get' : 'owe';

  return (
    <Page title={t.common.settleUp} dock={!done && <Action class="quiet" disabled={waiting > 0} run={() => share(summary(state), t.settle.copied)}>{t.settle.share}</Action>}>
      {waiting > 0 && <p class="hint">{t.settle.waiting(waiting, session.offline)}</p>}
      {(done || mine.length === 0) && <p class="lead">{done ? t.settle.allSettled : t.settle.youSettled}</p>}
      {mine.length > 0 && list(mine, `card mine ${color}`)}
      {others.length > 0 && <><h2>{t.settle.others}</h2>{list(others)}</>}
      <details>
        <summary>{t.settle.explain}</summary>
        {spent > 0 && <p class="hint">{t.settle.total(formatCents(spent))}</p>}
        <ul>{people.map((p) => (
          <li key={p.id} class="line">
            <span class="what">{who(circle, p.id)}</span>
            <span class="sub">{t.settle.totals(formatCents(p.paid), formatCents(p.share))}</span>
            <span class={`effect ${p.open ? `sum ${p.open > 0 ? 'plus' : 'minus'}` : 'sub'}`}>{p.open ? signed(p.open) : t.common.settled}</span>
          </li>
        ))}</ul>
      </details>
    </Page>
  );
}

function Row({ row, circle, locked, onToggle }: { row: PlanRow; circle: Circle; locked: boolean; onToggle: () => Promise<void> }) {
  const { busy, start } = useAction(onToggle);
  const paid = row.paidBy !== null;
  const text = planText(circle, row.from, row.to);
  return (
    <li class={paid ? 'transfer paid' : 'transfer'}>
      <span>{text}</span>
      <Sum>{formatCents(row.cents)}</Sum>
      <button type="button" role="checkbox" class="quiet check" aria-checked={paid} aria-busy={busy} aria-label={t.settle.paidLabel(text, formatCents(row.cents))}
        disabled={locked} onClick={start}>{paid ? t.settle.paid : t.settle.markPaid}<Tick /></button>
    </li>
  );
}

export function summary({ members, entries, group }: Omit<Delta, 'since' | 'rev'>): string {
  const open = plan(members, entries, group.planRev).filter((r) => r.paidBy === null);
  return [group.name, '', ...(open.length
    ? open.map((r) => `${planText({ members, me: null }, r.from, r.to)} ${formatCents(r.cents)}`)
    : [`${t.settle.allSettled}.`])].join('\n');
}
