import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import { LIMITS } from '../shared/limits';
import type { Entry } from '../shared/types';
import { sameName } from '../shared/validate';
import { explain } from './api';
import { EntryPage } from './entry';
import { useRoll } from './feel';
import { HistoryPage } from './history';
import { t } from './i18n';
import { InfoPage, QrCode } from './info';
import { formatCents } from './money';
import { appear, makeRoom, useGlide } from './motion';
import { say } from './notice';
import { back, go, here, replace, type View } from './router';
import { balanceOf, Session } from './session';
import { SettlePage } from './settle';
import { storage, type Snapshot } from './storage';
import { Action, Bar, cardOf, Dock, InlineForm, Page, shareLink, Sum, Tick, tone, usePersonId } from './ui';
import { byDay, dateOf, effectOn, paidText, signed, transferText, who } from './words';

export interface GroupProps {
  session: Session;
  state: Snapshot;
  me: string;
}

const toList = () => go({ name: 'main' }, null);

export function Group({ groupKey, view }: { groupKey: string; view: View }) {
  const session = useMemo(() => new Session(groupKey, storage, location.origin), [groupKey]);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [me, setMe] = useState(() => storage.group(groupKey)?.me ?? null);

  useEffect(() => {
    const unsubscribe = session.subscribe(() => redraw(0));
    const wake = () => { if (!document.hidden) session.wake(); };
    session.start();
    document.addEventListener('visibilitychange', wake);
    addEventListener('online', wake);
    return () => {
      unsubscribe();
      session.stop();
      document.removeEventListener('visibilitychange', wake);
      removeEventListener('online', wake);
    };
  }, [session]);

  const state = session.snapshot;
  const name = state?.group.name;
  useEffect(() => {
    if (!name) return;
    document.title = name;
    const saved = storage.group(groupKey);
    if (saved && saved.name !== name) storage.saveGroup({ ...saved, name });
    return () => { document.title = 'Deckel'; };
  }, [name]);

  const loaded = !!state;
  const wasLoaded = useRef(loaded);
  useLayoutEffect(() => {
    if (loaded && !wasLoaded.current) appear(document.querySelector('.page'));
    wasLoaded.current = loaded;
  }, [loaded]);

  if (session.problem) return <Gone session={session} me={me} />;
  if (!state) return <Loading session={session} />;

  const known = me !== null && state.members.some((m) => m.id === me);
  if (!known || view.name === 'who') {
    return <Who session={session} state={state} known={known} onChosen={(id, stay) => {
      storage.saveGroup({ ...storage.group(groupKey), key: groupKey, name: state.group.name, me: id });
      setMe(id);
      if (!stay) return;
      if (view.name === 'who') back();
      else replace({ name: 'main' });
    }} />;
  }

  const props: GroupProps = { session, state, me };
  switch (view.name) {
    case 'entry': return <EntryPage key={view.id ?? 'new'} {...props} id={view.id} />;
    case 'settle': return <SettlePage {...props} />;
    case 'info': return <InfoPage {...props} />;
    case 'history': return <HistoryPage {...props} />;
    default: return <Overview {...props} />;
  }
}

function Loading({ session }: { session: Session }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 300);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Page title={storage.group(session.key)?.name ?? t.common.group} onBack={toList}
      dock={session.offline && <button type="button" class="primary" onClick={() => session.wake()}>{t.group.retry}</button>}>
      <p class="claim">{session.offline ? t.group.noConnection : late && t.group.loading}</p>
    </Page>
  );
}

function Gone({ session, me }: { session: Session; me: string | null }) {
  const { error, name, until } = session.problem!;
  const forget = () => {
    storage.forget(session.key);
    replace({ name: 'main' }, null);
  };
  async function restore() {
    const result = await session.send('PATCH', '/group', { actor: me, deleted: false });
    if (!result.ok) return say(explain(result.error));
    session.wake();
  }
  return (
    <Page title={name ?? storage.group(session.key)?.name ?? t.common.group} onBack={toList} dock={<>
      {error === 'deleted' && <Action run={restore}>{t.common.restore}</Action>}
      {storage.group(session.key) && <button type="button" class="quiet" onClick={forget}>{t.group.forget}</button>}
    </>}>
      <p class="claim">{error === 'deleted'
        ? t.group.deletedUntil(dateOf(until!))
        : t.group.unknown}</p>
    </Page>
  );
}

function Who({ session, state, known, onChosen }: { session: Session; state: Snapshot; known: boolean; onChosen: (id: string, stay: boolean) => void }) {
  const [name, setName] = useState(() => {
    const own = known ? '' : storage.ownName();
    return state.members.some((m) => sameName(m.name, own)) ? '' : own;
  });
  const person = usePersonId();
  const same = state.members.find((m) => sameName(m.name, name.trim()));

  async function join(value: string) {
    if (same && !same.hidden) return onChosen(same.id, true);
    const [id, base, name] = same ? [same.id, same.rev, same.name] : [person.idFor(value), 0, value];
    const still = here();
    const result = await session.send('PUT', `/members/${id}`, { actor: id, base, name, hidden: false });
    if (result.ok) onChosen(id, still());
    else say(explain(result.error));
  }

  return (
    <main class="page">
      <Bar title={state.group.name} onBack={known ? () => back() : toList} />
      <div class="body">
        <h2 class="lead">{t.group.whoAreYou}</h2>
        <div class="names">{state.members.filter((m) => !m.hidden).map((m) => (
          <button type="button" key={m.id} class="quiet" onClick={() => onChosen(m.id, true)}>{m.name}<Tick /></button>
        ))}</div>
      </div>
      <Dock>
        <p role="status" class={same ? '' : 'sub'}>{same ? t.group.nameExists(same.name) : t.group.notListed}</p>
        <InlineForm label={t.group.yourName} placeholder={t.group.yourName} autocomplete="given-name" enterKeyHint="go" maxLength={LIMITS.memberName}
          button={same ? t.group.thatsMe : t.group.join} value={name} onValue={setName} run={join} />
      </Dock>
    </main>
  );
}

let fresh: { id: string; at: number; added: boolean } | null = null;
export const markFresh = (id: string, added = false) => { fresh = { id, at: Date.now(), added }; };

function Balance({ session, balance }: { session: Session; balance: number }) {
  const shown = useRoll(session.key, balance);
  return (
    <section class={`card balance ${tone(shown)}`} {...cardOf(session.key)} aria-label={t.group.yourBalance}>
      <p>{shown > 0 ? t.common.youGet : shown < 0 ? t.common.youOwe : t.group.youAre}</p>
      <Sum>{shown ? formatCents(Math.abs(shown)) : t.common.settled}</Sum>
      <button type="button" class="quiet" onClick={() => go({ name: 'settle' })}>{t.common.settleUp}<Tick /></button>
    </section>
  );
}

function Day({ name, children }: { name: string; children: ComponentChildren }) {
  const list = useGlide<HTMLUListElement>();
  return <div data-day><h2 class="day">{name}</h2><ul ref={list}>{children}</ul></div>;
}

function Overview({ session, state, me }: GroupProps) {
  const { members, group } = state;
  const circle = { members, me };
  const [glow] = useState(() => (fresh && Date.now() - fresh.at < 2000 ? fresh : null));
  const body = useGlide<HTMLDivElement>();
  useLayoutEffect(() => {
    const row = glow?.added && body.current?.querySelector<HTMLElement>('.fresh');
    if (row) makeRoom(row);
  }, []);
  const visible = members.filter((m) => !m.hidden);
  const waiting = session.waiting;
  const held = waiting.filter((p) => p.failed || session.stuck);
  const sending = waiting.filter((p) => !held.includes(p)).map((p): Entry => ({ ...p.value, id: p.id, rev: 0 }));
  const entries = [...sending, ...session.entries.filter((e) => !e.deleted)].sort((a, b) => b.at - a.at);
  const none = entries.length === 0 && held.length === 0;
  const alone = none && members.length === 1;
  const balance = balanceOf(state, session.entries, waiting, me)!;

  const names = session.offline && !session.live ? t.group.offline
    : visible.length === 1 && visible[0]!.id === me ? t.common.onlyYou
      : [...visible].sort((a, b) => Number(b.id === me) - Number(a.id === me)).map((m) => who(circle, m.id)).join(', ');

  return (
    <main class="page">
      <header class="bar">
        <button type="button" class="back" aria-label={t.group.allGroups} onClick={toList} />
        <h1 class="hidden-text" tabIndex={-1}>{group.name}</h1>
        <button type="button" class="group-title" aria-label={t.group.open(group.name)} onClick={() => go({ name: 'info' })}><b>{group.name}</b><span class="sub">{names}</span></button>
        {!alone && <Action class="quiet" run={() => shareLink(session.key, group.name)}>{t.group.invite}</Action>}
      </header>

      <div class="body" ref={body}>
        {alone ? <>
          <section class="card balance" {...cardOf(session.key)}><p class="claim">{t.group.ready}</p><QrCode groupKey={session.key} class="big-qr" /></section>
          <p class="hint">{t.group.linkIsAccess}</p>
        </> : none ? <section class="card balance" {...cardOf(session.key)}><p class="claim">{t.group.empty}</p><p>{t.group.emptyHint}</p></section>
          : <Balance session={session} balance={balance} />}

        {held.length > 0 && <ul>{held.map((p) => (
          <li key={p.id} class="line waiting">
            <span class="what">{p.value.note || t.common.expense}</span><span class="sub">{paidText(circle, p.value)}</span>
            {p.failed
              ? <div class="wide"><p class="sub bad">{t.group.notSent} {explain(p.failed)}</p>
                <div class="acts"><button type="button" class="quiet" onClick={() => session.retry(p.id)}>{t.group.again}</button><button type="button" class="quiet" onClick={() => session.discard(p.id)}>{t.group.discard}</button></div></div>
              : <span class="sub wide">{session.offline ? t.group.waitsForInternet : t.group.waitsForRetry}</span>}
          </li>
        ))}</ul>}

        {byDay(entries).map(({ day, items }) => <Day key={day} name={day}>{items.map((e) => {
          const effect = e.type === 'payment' ? 0 : effectOn(me, e);
          return (
            <li key={e.id} class={glow?.id === e.id ? 'fresh' : ''}>
              <button type="button" class="line" onClick={() => { if (e.rev > 0) go({ name: 'entry', id: e.id }); }}>
                {e.type === 'payment' ? <span class="wide">{transferText(circle, e)}</span> : <>
                  <span class="what">{e.note || t.common.expense}</span>
                  <span class="sub">{paidText(circle, e)}</span>
                  {effect === null ? <span class="effect sub">{t.group.withoutYou}</span>
                    : effect !== 0 && <span class={`effect sum ${effect > 0 ? 'plus' : 'minus'}`}><span class="hidden-text">{t.group.forYou} </span>{signed(effect)}</span>}
                </>}
              </button>
            </li>
          );
        })}</Day>)}
      </div>

      <Dock>
        {alone && <Action run={() => shareLink(session.key, group.name)}>{t.share.link}</Action>}
        <button type="button" class={alone ? 'quiet' : 'primary'} onClick={() => go({ name: 'entry', id: null })}>{t.common.addExpense}<Tick /></button>
      </Dock>
    </main>
  );
}
