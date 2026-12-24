import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { formatCents } from '../core/money';
import { currencyOf, FOREIGN_CODES, nameOf, type Currency, type Rates } from '../shared/currency';
import { LIMITS } from '../shared/limits';
import type { Entry } from '../shared/types';
import { explain, type Result } from './api';
import { check, choicesFor, draftOf, include, isChanged, newDraft, packDraft, press, ratesFor, toggle, typed, unpackDraft, type Draft } from './draft';
import { markFresh, type GroupProps } from './group';
import { calm, useGlide } from './motion';
import { NoticeBar, say } from './notice';
import { loadRates } from './rates';
import { atOnce, back, here } from './router';
import { drafts, storage } from './storage';
import { Action, Bar, focusNow, InlineForm, LEAVING, Page, Tick, useAction, usePersonId } from './ui';
import { dayOf, eachText, priceOf, timeOf, transferText, who } from './words';

export function EntryPage({ id, ...props }: GroupProps & { id: string | null }) {
  // Der Stand beim Öffnen. Kommt währenddessen eine Änderung herein, bleibt die Eingabe unberührt.
  const [entry, setEntry] = useState(() => props.state.entries.find((e) => e.id === id) ?? null);
  const reload = () => setEntry(props.session.snapshot?.entries.find((e) => e.id === id) ?? null);
  if (id !== null && !entry) return <Page title="Eintrag"><p class="claim">Diesen Eintrag gibt es nicht mehr.</p></Page>;
  if (entry?.deleted) return <Deleted {...props} entry={entry} reload={reload} />;
  if (entry?.type === 'payment') return <Payment {...props} entry={entry} reload={reload} />;
  return <Expense key={entry?.rev ?? 0} {...props} entry={entry} reload={reload} />;
}

type EditProps = GroupProps & { entry: Entry; reload: () => void };

/** Die eigene Änderung, so wie der Server sie bestätigt hat. Nur darauf darf "Rückgängig" aufbauen. */
const confirmedRow = (result: Result, id: string) => (result.ok ? result.data.entries.find((e) => e.id === id) : undefined);

/** Ändert einen Eintrag, meldet das Ergebnis und bietet Rückgängig an. */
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
  // Wer beim Warten schon zurückging, landete sonst eine Seite zu weit.
  if (!still()) return report();
  back({ then: report });
  return LEAVING;
}

function Deleted(props: EditProps) {
  const payment = props.entry.type === 'payment';
  return (
    <Page title={payment ? 'Überweisung' : 'Ausgabe'} dock={<Action run={() => change(props, { deleted: false }, 'Wiederhergestellt')}>Wiederherstellen</Action>}>
      <p class="claim">{payment ? 'Diese Überweisung wurde zurückgenommen.' : `${props.entry.note ? `„${props.entry.note}“` : 'Diese Ausgabe'} wurde gelöscht.`}</p>
    </Page>
  );
}

function Payment(props: EditProps) {
  const { entry, state, me } = props;
  return (
    <Page title="Überweisung" dock={<Action class="quiet" run={() => change(props, { deleted: true }, 'Überweisung zurückgenommen')}>Zurücknehmen</Action>}>
      <p class="lead">{transferText({ members: state.members, me }, entry)}</p>
      <p class="sub">Abgehakt: {dayOf(entry.at)}, {timeOf(entry.at)}</p>
    </Page>
  );
}

/** Maus und Tastatur: Dort tippt man auf echten Tasten. */
const atDesk = () => matchMedia('(hover: hover) and (pointer: fine) and (min-width: 600px)').matches;

const MISSING = { amount: 'Betrag fehlt', amount_invalid: 'Betrag prüfen', rate: 'Kein Kurs da, bitte Euro eintragen', who: 'Niemand gewählt' };

/** Betrag, Zahler, Beteiligte und Ziffern stehen gleichzeitig da. Jede Entscheidung ist ein Tipp. */
function Expense({ entry, reload, ...props }: GroupProps & { entry: Entry | null; reload: () => void }) {
  const { session, state: { members }, me } = props;
  const circle = { members, me };
  const [draft, setDraft] = useState(() => (entry ? draftOf(entry) : unpackDraft(drafts.read(session.key), members) ?? newDraft(me, currencyOf(storage.group(session.key)?.currency))));
  const [today, setToday] = useState<Rates>(() => storage.rates()?.rates ?? {});
  const rates = ratesFor(today, entry);
  const updateRates = () => void loadRates(session.key).then(setToday);
  useEffect(updateRates, []);
  // Der ganze gespeicherte Betrag ist markiert: Die erste Ziffer ersetzt ihn.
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
  // Übersteht das Neuladen, aber nicht das Verlassen.
  useEffect(() => { if (!entry) drafts.save(session.key, packDraft(draft)); }, [draft]);
  useEffect(() => () => { if (!entry) drafts.clear(session.key); }, []);

  const people = choicesFor(draft, members).sort((a, b) => Number(b.id === me) - Number(a.id === me));
  const { cents, original, participants, missing } = check(draft, members, rates);
  const all = people.every((m) => participants.includes(m.id));
  // Was ich jetzt eintrage, zahle nur ich. Wer später beitritt, übernimmt nichts davon.
  const alone = people.length === 1;
  const columns = [1, 2, 4].includes(people.length) ? 2 : 3;
  const two = columns === 2 ? ' two' : '';
  const payerAt = people.findIndex((m) => m.id === draft.payer);

  // Ein langer Betrag wird kleiner. Er schrumpft dorthin, statt zu springen.
  const long = draft.amount.length > 6;
  const size = useRef<number | null>(null);
  useLayoutEffect(() => {
    const now = parseFloat(getComputedStyle(money.current!).fontSize);
    if (size.current && size.current !== now && !calm()) money.current!.animate({ scale: [size.current / now, 1] }, { duration: 260, easing: 'ease-out' });
    size.current = now;
  }, [long]);

  /** „Alle“ läuft als Welle durch die Haken. Einzelne Tipps wirken ohne Verzögerung. */
  function wave() {
    const { dataset } = tiles.current!;
    dataset.wave = '';
    setTimeout(() => { delete dataset.wave; }, 500);
  }

  const edit = (next: (draft: Draft) => Draft) => { setDraft(next); setHint(''); };
  const setAmount = (next: (before: string) => string) => { edit((d) => ({ ...d, amount: next(d.amount) })); setWhole(false); };
  function setCurrency(currency: Currency) {
    edit((d) => ({ ...d, currency }));
    // Beim Öffnen war vielleicht kein Netz da.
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

  // Knopf und Enter teilen sich die Sperre, sonst bucht ein zweites Enter doppelt.
  const { busy, start: save } = useAction(async () => {
    if (missing || cents === null) {
      setHint(MISSING[missing!]);
      if (!calm()) money.current?.animate({ translate: ['0', '-7px', '6px', '-4px', '2px', '0'] }, 320);
      if (missing !== 'who' && atDesk()) amount.current?.focus();
      return;
    }
    // Getippt, aber nicht hinzugefügt: Ohne diesen Halt fehlte die Person still in der Aufteilung.
    if (newName?.trim()) {
      setHint('Neue Person erst hinzufügen');
      document.querySelector<HTMLInputElement>('.for .input')?.focus();
      return;
    }
    const values = { payer: draft.payer, participants, cents, original, note: draft.note.trim() };
    if (entry) return change({ ...props, entry, reload }, values, 'Geändert');
    const id = session.add(me, values);
    if (!id) return say('Dein Browser speichert hier nichts. Öffne die Seite in einem normalen Fenster.');
    drafts.clear(session.key);
    const saved = storage.group(session.key);
    if (saved && saved.currency !== draft.currency) storage.saveGroup({ ...saved, currency: draft.currency });
    markFresh(id, true);
    back({ top: true, then: () => say(`${priceOf(values)} eingetragen`, async () => {
      const undone = await session.undoAdd(me, id);
      if (undone && !undone.ok) say(explain(undone.error));
    }) });
    return LEAVING;
  });

  /** Pfeiltasten wählen, wie bei jeder Gruppe von Auswahlknöpfen. */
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
      <Bar title={entry ? 'Ausgabe ändern' : 'Ausgabe eintragen'}>
        {entry && <Action class="text" run={() => change({ ...props, entry, reload }, { deleted: true }, 'Ausgabe gelöscht')}>Löschen</Action>}
      </Bar>

      {/* Eine Meldung liegt hier über den Ziffern. Wer weitermacht, hat sie gelesen. */}
      <div class="body" ref={body} onClickCapture={() => say(null)}>
        <div class="total">
          <div ref={money} class={`money ${long ? 'long' : ''} ${whole ? 'whole' : ''} ${draft.amount ? '' : 'empty'}`}>
            <label class="digits"><i aria-hidden="true" ref={digits}>{[...(draft.amount || '0')].map((digit, i) => <b key={`${i}${digit}`}>{digit}</b>)}</i>
              <input ref={amount} inputMode="none" autocomplete="off" placeholder="0" aria-label={`Betrag in ${nameOf(draft.currency)}`} value={draft.amount} onFocus={markWhole} onClick={markWhole}
                onInput={(e) => { const next = typed(e.currentTarget.value, draft.amount); e.currentTarget.value = next; setAmount(() => next); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }} /></label>
            <CurrencyPicker value={draft.currency} rates={rates} onPick={setCurrency} />
          </div>
          <p class="each">{hint ? <span class="bad" role="alert">{hint}</span> : cents !== null ? <>
            {original && <span class="euro">= {formatCents(cents)}</span>}{eachText(circle, { payer: draft.payer, participants, cents })}
          </> : missing === 'rate' && 'Noch kein Kurs'}</p>
        </div>

        {!alone && <section class="payer">
          <h2 id="payer">Wer hat bezahlt?</h2>
          <div class={`track${two}`} ref={track} role="radiogroup" aria-labelledby="payer" onKeyDown={choosePayer}>
            <span class="thumb" style={{ '--col': payerAt % columns, '--row': Math.floor(payerAt / columns), '--cols': columns, '--rows': Math.ceil(people.length / columns) }} />
            {people.map((m) => (
            <button type="button" key={m.id} role="radio" aria-checked={draft.payer === m.id} tabIndex={draft.payer === m.id ? 0 : -1} onClick={() => edit((d) => ({ ...d, payer: m.id }))}>{who(circle, m.id)}<Tick /></button>
          ))}</div>
        </section>}

        <section class="for">
          <header>{newName !== null
            ? <InlineForm label="Name" placeholder="Name" button="Hinzufügen" maxLength={LIMITS.memberName} focus value={newName} onValue={(name) => { setNewName(name); setHint(''); }} onLeave={() => setNewName(null)} run={addPerson} />
            : <>
              <h2>Für wen?</h2>
              <button type="button" class="text" onClick={() => atOnce(() => setNewName(''))}>Neue Person</button>
              {people.length > 2 && <button type="button" class="check" aria-pressed={all}
                onClick={() => { wave(); edit((d) => ({ ...d, who: all ? new Set() : entry ? new Set(people.map((m) => m.id)) : 'all' })); }}><span>Alle</span><Tick /></button>}
            </>}</header>
          <div class={`tiles${two}`} ref={tiles} role="group" aria-label="Für wen?">{people.map((m, i) => (
            <button type="button" key={m.id} class="check" style={{ '--i': i }} aria-pressed={participants.includes(m.id)} onClick={() => edit((d) => toggle(d, members, m.id))}><span>{who(circle, m.id)}</span><Tick /></button>
          ))}</div>
          {alone && <p class="card alone">Noch bist du allein. Füge erst die anderen hinzu, sonst zahlst du alles selbst.</p>}
        </section>
      </div>

      <footer class="pad">
        <Pad onKey={(key) => { say(null); setAmount((before) => press(before, key, whole)); }} />
        <div class="inline">
          <input class="input" autocomplete="off" maxLength={LIMITS.note} placeholder="Wofür? (optional)" aria-label="Wofür? (optional)" enterKeyHint="done" value={draft.note}
            onInput={(e) => { const note = e.currentTarget.value; setDraft((d) => ({ ...d, note })); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (atDesk()) void save(); else e.currentTarget.blur(); } }} />
          <button type="button" class="primary" disabled={busy || (entry !== null && !isChanged(draft, entry, members))} aria-busy={busy} onClick={save}>{entry ? 'Speichern' : 'Eintragen'}<Tick /></button>
        </div>
        <NoticeBar />
      </footer>
    </main>
  );
}

const perEuro = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Sieht aus wie ein Knopf, öffnet aber die Auswahl des Geräts. Die braucht hier keinen Platz, egal wie viele Währungen es gibt. */
const CurrencyPicker = ({ value, rates, onPick }: { value: Currency; rates: Rates; onPick: (currency: Currency) => void }) => (
  <span class="unit"><span aria-hidden="true">{value === 'EUR' ? '€' : value}</span>
    <select aria-label="Währung" value={value} onChange={(e) => onPick(currencyOf(e.currentTarget.value))}>
      <option value="EUR">Euro</option>
      {FOREIGN_CODES.map((code) => <option key={code} value={code}>{nameOf(code)}{rates[code] ? ` (1 € = ${perEuro.format(rates[code])})` : ''}</option>)}
    </select></span>
);

const Pad = ({ onKey }: { onKey: (key: string) => void }) => (
  <div class="keys" role="group" aria-label="Ziffern">
    {[...'123456789,0'].map((key) => <Key key={key} label={key === ',' ? 'Komma' : key} onKey={() => onKey(key)}>{key}</Key>)}
    <Key label="Letzte Ziffer löschen" onKey={() => onKey('x')}>
      <svg viewBox="0 0 28 22" aria-hidden="true"><path d="M9 2h15a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9l-7-9zM13 7.5l7 7M20 7.5l-7 7" /></svg>
    </Key>
  </div>
);

/** Wann zuletzt eine Taste berührt war. Gilt für alle zusammen: Gleitet das Blatt noch, trifft der Klick danach eine andere Taste. */
let touched = -Infinity;

/** Reagiert schon beim Berühren, wie eine echte Taste. Der Klick danach zählt nur, wenn ihn keine Berührung ausgelöst hat. */
function Key({ label, onKey, children }: { label: string; onKey: () => void; children: ComponentChildren }) {
  const release = () => { touched = performance.now(); };
  return (
    <button type="button" class="key" aria-label={label} onPointerCancel={release} onPointerUp={release}
      onPointerDown={(e) => { if (e.button !== 0) return; touched = Infinity; onKey(); }}
      onClick={() => { if (performance.now() - touched >= 500) onKey(); }}>{children}<Tick /></button>
  );
}
