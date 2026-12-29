import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { currencyOf, isWhole, type Currency, type Foreign, type Rates } from '../shared/currency';
import { LIMITS } from '../shared/limits';
import type { Entry } from '../shared/types';
import { explain, type Result } from './api';
import { check, choicesFor, currencyChoices, draftOf, include, isChanged, newDraft, packDraft, press, ratesFor, toggle, typed, typedFee, unpackDraft, withFee, type Draft, type Missing } from './draft';
import { markFresh, type GroupProps } from './group';
import { t } from './i18n';
import { formatCents } from './money';
import { calm, useGlide } from './motion';
import { NoticeBar, say } from './notice';
import { loadRates } from './rates';
import { atOnce, back, here } from './router';
import { drafts, storage } from './storage';
import { Action, Bar, focusNow, InlineForm, LEAVING, Page, Tick, useAction, usePersonId } from './ui';
import { dayOf, eachText, priceOf, timeOf, transferText, who } from './words';

export function EntryPage({ id, ...props }: GroupProps & { id: string | null }) {
  const [entry, setEntry] = useState(() => props.state.entries.find((e) => e.id === id) ?? null);
  const reload = () => setEntry(props.session.snapshot?.entries.find((e) => e.id === id) ?? null);
  if (id !== null && !entry) return <Page title={t.entry.entry}><p class="claim">{t.entry.gone}</p></Page>;
  if (entry?.deleted) return <Deleted {...props} entry={entry} reload={reload} />;
  if (entry?.type === 'payment') return <Payment {...props} entry={entry} reload={reload} />;
  return <Expense key={entry?.rev ?? 0} {...props} entry={entry} reload={reload} />;
}

type EditProps = GroupProps & { entry: Entry; reload: () => void };

const confirmedRow = (result: Result, id: string) => (result.ok ? result.data.entries.find((e) => e.id === id) : undefined);

async function change({ session, me, entry, reload }: EditProps, values: Partial<Entry>, text: string) {
  const still = here();
  const result = await session.put(me, entry, values);
  if (!result.ok) {
    say(explain(result.error));
    if (result.error === 'stale') reload();
    return;
  }
  const after = confirmedRow(result, entry.id);
  const { payer, participants, cents, original, note, deleted } = entry;
  markFresh(entry.id);
  const report = () => say(text, after && (async () => {
    const undone = await session.put(me, after, { payer, participants, cents, original, note, deleted });
    if (!undone.ok) say(explain(undone.error));
  }));
  if (!still()) return report();
  back({ then: report });
  return LEAVING;
}

function Deleted(props: EditProps) {
  const payment = props.entry.type === 'payment';
  return (
    <Page title={payment ? t.entry.transfer : t.common.expense} dock={<Action run={() => change(props, { deleted: false }, t.common.restored)}>{t.common.restore}</Action>}>
      <p class="claim">{payment ? t.entry.transferUndone : t.entry.expenseGone(props.entry.note)}</p>
    </Page>
  );
}

function Payment(props: EditProps) {
  const { entry, state, me } = props;
  return (
    <Page title={t.entry.transfer} dock={<Action class="quiet" run={() => change(props, { deleted: true }, t.entry.tookBack)}>{t.entry.takeBack}</Action>}>
      <p class="lead">{transferText({ members: state.members, me }, entry)}</p>
      <p class="sub">{t.entry.markedPaid(dayOf(entry.at), timeOf(entry.at))}</p>
    </Page>
  );
}

const atDesk = () => matchMedia('(hover: hover) and (pointer: fine) and (min-width: 600px)').matches;

const missingText = (missing: Missing) =>
  ({ amount: t.entry.amountMissing, amount_invalid: t.entry.amountInvalid, rate: t.entry.rateMissing, who: t.entry.nobodyChosen })[missing];

function Expense({ entry, reload, ...props }: GroupProps & { entry: Entry | null; reload: () => void }) {
  const { session, state: { members, entries }, me } = props;
  const circle = { members, me };
  const [input, setDraft] = useState(() => (entry ? draftOf(entry) : unpackDraft(drafts.read(session.key), members) ?? newDraft(me, currencyOf(storage.group(session.key)?.currency))));
  const [mine] = useState(() => storage.paidBy(me));
  const draft = withFee(input, [...entries, ...session.waiting.map((p) => p.value)], mine);
  const [today, setToday] = useState<Rates>(() => storage.rates()?.rates ?? {});
  const rates = ratesFor(today, entry);
  const updateRates = () => void loadRates(session.key).then(setToday);
  useEffect(updateRates, []);
  const [whole, setWhole] = useState(entry !== null);
  const [hint, setHint] = useState('');
  const [newName, setNewName] = useState<string | null>(null);
  const person = usePersonId();
  const amount = useRef<HTMLInputElement>(null);
  const money = useGlide<HTMLDivElement>(true);
  const digits = useGlide<HTMLElement>(true);
  const body = useGlide<HTMLDivElement>();
  const track = useGlide<HTMLDivElement>();
  const tiles = useGlide<HTMLDivElement>();
  useEffect(() => { if (!entry && atDesk()) focusNow(amount.current); }, []);
  useEffect(() => { if (!entry) drafts.save(session.key, packDraft(input)); }, [input]);
  useEffect(() => () => { if (!entry) drafts.clear(session.key); }, []);

  const people = choicesFor(draft, members).sort((a, b) => Number(b.id === me) - Number(a.id === me));
  const { cents, original, participants, missing } = check(draft, members, rates);
  const foreign = draft.currency !== 'EUR';
  const all = people.every((m) => participants.includes(m.id));
  const alone = people.length === 1;
  const columns = [1, 2, 4].includes(people.length) ? 2 : 3;
  const two = columns === 2 ? ' two' : '';
  const payerAt = people.findIndex((m) => m.id === draft.payer);

  const long = draft.amount.length > 6;
  const size = useRef<number | null>(null);
  useLayoutEffect(() => {
    const now = parseFloat(getComputedStyle(money.current!).fontSize);
    if (size.current && size.current !== now && !calm()) money.current!.animate({ scale: [size.current / now, 1] }, { duration: 260, easing: 'ease-out' });
    size.current = now;
  }, [long]);

  function wave() {
    const { dataset } = tiles.current!;
    dataset.wave = '';
    setTimeout(() => { delete dataset.wave; }, 500);
  }

  const edit = (next: (draft: Draft) => Draft) => { setDraft(next); setHint(''); };
  const setAmount = (next: (before: string) => string) => { edit((d) => ({ ...d, amount: next(d.amount) })); setWhole(false); };
  function setCurrency(currency: Currency) {
    edit((d) => ({ ...d, currency }));
    if (currency !== 'EUR' && !rates[currency]) updateRates();
  }
  const markWhole = () => { if (whole) amount.current?.select(); };

  async function addPerson(name: string) {
    const id = person.idFor(name);
    const result = await session.send('PUT', `/members/${id}`, { actor: me, base: 0, name, hidden: false });
    if (!result.ok) return say(explain(result.error));
    person.added();
    edit((d) => include(d, id));
    setNewName(null);
  }

  const { busy, start: save } = useAction(async () => {
    if (missing || cents === null) {
      setHint(missingText(missing!));
      if (!calm()) money.current?.animate({ translate: ['0', '-7px', '6px', '-4px', '2px', '0'] }, 320);
      if (missing !== 'who' && atDesk()) amount.current?.focus();
      return;
    }
    if (newName?.trim()) {
      setHint(t.entry.addPersonFirst);
      document.querySelector<HTMLInputElement>('.for .input')?.focus();
      return;
    }
    const values = { payer: draft.payer, participants, cents, original, note: draft.note.trim() };
    if (entry) return change({ ...props, entry, reload }, values, t.entry.changed);
    const id = session.add(me, values);
    if (!id) return say(t.entry.notSaved);
    drafts.clear(session.key);
    const saved = storage.group(session.key);
    if (saved && saved.currency !== draft.currency) storage.saveGroup({ ...saved, currency: draft.currency });
    markFresh(id, true);
    back({ top: true, then: () => say(t.entry.added(priceOf(values)), async () => {
      const undone = await session.undoAdd(me, id);
      if (undone && !undone.ok) say(explain(undone.error));
    }) });
    return LEAVING;
  });

  function choosePayer(e: KeyboardEvent) {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const at = (payerAt + by + people.length) % people.length;
    edit((d) => ({ ...d, payer: people[at]!.id }));
    track.current!.querySelectorAll<HTMLElement>('[role=radio]')[at]?.focus();
  }

  return (
    <main class="page entry">
      <Bar title={entry ? t.entry.edit : t.common.addExpense}>
        {entry && <Action class="text" run={() => change({ ...props, entry, reload }, { deleted: true }, t.entry.deleted)}>{t.entry.delete}</Action>}
      </Bar>

      <div class="body" ref={body} onClickCapture={() => say(null)}>
        <div class="total">
          <div ref={money} class={`money ${long ? 'long' : ''} ${whole ? 'whole' : ''} ${draft.amount ? '' : 'empty'}`}>
            <label class="digits"><i aria-hidden="true" ref={digits}>{[...(draft.amount || '0')].map((digit, i) => <b key={`${i}${digit}`}>{digit}</b>)}</i>
              <input ref={amount} inputMode="none" autocomplete="off" placeholder="0" aria-label={t.entry.amountIn(t.currencies[draft.currency])} value={draft.amount} onFocus={markWhole} onClick={markWhole}
                onInput={(e) => { const next = typed(e.currentTarget.value, draft.amount, draft.currency); e.currentTarget.value = next; setAmount(() => next); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }} /></label>
            <CurrencyPicker value={draft.currency} rates={rates} entries={entries} onPick={setCurrency} />
          </div>
          <p class="each">{hint ? <span class="bad" role="alert">{hint}</span> : cents !== null ? <>
            {original && <span class="euro">= {formatCents(cents)}</span>}{eachText(circle, { payer: draft.payer, participants, cents })}
          </> : missing === 'rate' && t.entry.noRate}</p>
        </div>

        {(!alone || foreign) && <section class="payer">
          <header>
            {!alone && <h2 id="payer">{t.entry.whoPaid}</h2>}
            {foreign && <label class="fee"><span aria-hidden="true">{t.entry.fee}</span>
              <span class="percent"><input inputMode="decimal" autocomplete="off" enterKeyHint="done" placeholder="0" aria-label={t.entry.feeLabel} value={draft.fee ?? ''} onFocus={(e) => e.currentTarget.select()}
                onInput={(e) => { const fee = typedFee(e.currentTarget.value, draft.fee ?? ''); e.currentTarget.value = fee; edit((d) => ({ ...d, fee })); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (atDesk()) void save(); else e.currentTarget.blur(); } }} />%</span></label>}
          </header>
          {!alone && <div class={`track${two}`} ref={track} role="radiogroup" aria-labelledby="payer" onKeyDown={choosePayer}>
            <span class="thumb" style={{ '--col': payerAt % columns, '--row': Math.floor(payerAt / columns), '--cols': columns, '--rows': Math.ceil(people.length / columns) }} />
            {people.map((m) => (
            <button type="button" key={m.id} role="radio" aria-checked={draft.payer === m.id} tabIndex={draft.payer === m.id ? 0 : -1} onClick={() => edit((d) => ({ ...d, payer: m.id }))}>{who(circle, m.id)}<Tick /></button>
          ))}</div>}
        </section>}

        <section class="for">
          <header>{newName !== null
            ? <InlineForm label={t.common.name} placeholder={t.common.name} button={t.common.add} maxLength={LIMITS.memberName} focus value={newName} onValue={(name) => { setNewName(name); setHint(''); }} onLeave={() => setNewName(null)} run={addPerson} />
            : <>
              <h2>{t.entry.forWhom}</h2>
              <button type="button" class="text" onClick={() => atOnce(() => setNewName(''))}>{t.common.newPerson}</button>
              {people.length > 2 && <button type="button" class="check" aria-pressed={all}
                onClick={() => { wave(); edit((d) => ({ ...d, who: all ? new Set() : entry ? new Set(people.map((m) => m.id)) : 'all' })); }}><span>{t.entry.everyone}</span><Tick /></button>}
            </>}</header>
          <div class={`tiles${two}`} ref={tiles} role="group" aria-label={t.entry.forWhom}>{people.map((m, i) => (
            <button type="button" key={m.id} class="check" style={{ '--i': i }} aria-pressed={participants.includes(m.id)} onClick={() => edit((d) => toggle(d, members, m.id))}><span>{who(circle, m.id)}</span><Tick /></button>
          ))}</div>
          {alone && <p class="card alone">{t.entry.alone}</p>}
        </section>
      </div>

      <footer class="pad">
        <Pad whole={isWhole(draft.currency)} onKey={(key) => { say(null); setAmount((before) => press(before, key, whole, draft.currency)); }} />
        <div class="inline">
          <input class="input" autocomplete="off" maxLength={LIMITS.note} placeholder={t.entry.note} aria-label={t.entry.note} enterKeyHint="done" value={draft.note}
            onInput={(e) => { const note = e.currentTarget.value; setDraft((d) => ({ ...d, note })); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (atDesk()) void save(); else e.currentTarget.blur(); } }} />
          <button type="button" class="primary" disabled={busy || (entry !== null && !isChanged(draft, entry, members))} aria-busy={busy} onClick={save}>{entry ? t.common.save : t.entry.submit}<Tick /></button>
        </div>
        <NoticeBar />
      </footer>
    </main>
  );
}

const rateText = (rate: number) => rate.toLocaleString(t.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function CurrencyPicker({ value, rates, entries, onPick }: { value: Currency; rates: Rates; entries: Entry[]; onPick: (currency: Currency) => void }) {
  const { used, others } = useMemo(() => currencyChoices(entries, (code) => t.currencies[code], t.locale), [entries]);
  const options = (codes: Foreign[]) => codes.map((code) => (
    <option key={code} value={code}>{t.currencies[code]}{rates[code] ? ` (${t.entry.rate(rateText(rates[code]))})` : ''}</option>
  ));
  return (
    <span class="unit"><span aria-hidden="true">{value === 'EUR' ? '€' : value}</span>
      <select aria-label={t.entry.currency} value={value} onChange={(e) => onPick(currencyOf(e.currentTarget.value))}>
        <option value="EUR">{t.currencies.EUR}</option>
        {used.length > 0 && <optgroup label={t.entry.usedCurrencies}>{options(used)}</optgroup>}
        <optgroup label={t.entry.otherCurrencies}>{options(others)}</optgroup>
      </select></span>
  );
}

const Pad = ({ whole, onKey }: { whole: boolean; onKey: (key: string) => void }) => (
  <div class="keys" role="group" aria-label={t.entry.digits}>
    {[...`123456789${t.decimal}0`].map((key) => <Key key={key} label={key === t.decimal ? t.entry.decimalKey : key} disabled={whole && key === t.decimal} onKey={() => onKey(key)}>{key}</Key>)}
    <Key label={t.entry.deleteDigit} onKey={() => onKey('x')}>
      <svg viewBox="0 0 28 22" aria-hidden="true"><path d="M9 2h15a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9l-7-9zM13 7.5l7 7M20 7.5l-7 7" /></svg>
    </Key>
  </div>
);

let touched = -Infinity;

function Key({ label, disabled = false, onKey, children }: { label: string; disabled?: boolean; onKey: () => void; children: ComponentChildren }) {
  const release = () => { touched = performance.now(); };
  return (
    <button type="button" class="key" aria-label={label} disabled={disabled} onPointerCancel={release} onPointerUp={release}
      onPointerDown={(e) => { if (e.button !== 0) return; touched = Infinity; onKey(); }}
      onClick={() => { if (performance.now() - touched >= 500) onKey(); }}>{children}<Tick /></button>
  );
}
