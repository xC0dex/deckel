import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { keyFrom, newId, newKey } from '../shared/key';
import { LIMITS } from '../shared/limits';
import { createGroup, explain } from './api';
import { language, t, type Language } from './i18n';
import { formatCents } from './money';
import { say } from './notice';
import { atOnce, brokenLink, go, here, redraw, replace } from './router';
import { balanceOf } from './session';
import { storage, type SavedGroup } from './storage';
import { applyLanguage, cardOf, Dock, Field, focusNow, LEAVING, Page, Sum, tone, useAction } from './ui';

export function Home() {
  const groups = storage.groups();
  const form = useCreateForm();
  return (
    <main class="page home">
      <div class="body">
        <h1 class="lead" tabIndex={-1}>Deckel</h1>
        {brokenLink() && <p class="claim" role="status">{t.home.brokenLink}</p>}
        {groups.length === 0
          ? <>{!brokenLink() && <p class="claim">{t.home.claim}</p>}{form.fields}</>
          : <ul class="groups">{groups.map((g) => <li key={g.key}><GroupCard group={g} /></li>)}</ul>}
        <p class="version">{t.home.version} {__APP_VERSION__}</p>
        <LanguageSwitch />
      </div>
      <Dock>
        {groups.length === 0 ? form.button : <button type="button" class="primary" onClick={() => go({ name: 'create' }, null)}>{t.home.newGroup}</button>}
        <LinkField />
      </Dock>
    </main>
  );
}

const LANGUAGES: Record<Language, string> = { de: 'Deutsch', en: 'English' };

function LanguageSwitch() {
  const choose = (next: Language) => {
    storage.saveLanguage(next);
    applyLanguage(next);
    say(null);
    redraw();
  };
  return (
    <div class="languages" role="group" aria-label={t.home.language}>{(Object.keys(LANGUAGES) as Language[]).map((code) => (
      <button type="button" key={code} class="text" lang={code} aria-pressed={code === language} onClick={() => choose(code)}>{LANGUAGES[code]}</button>
    ))}</div>
  );
}

function GroupCard({ group }: { group: SavedGroup }) {
  const snapshot = storage.snapshot(group.key);
  const pending = storage.pending(group.key);
  const undone = new Set(pending.filter((p) => p.undone).map((p) => p.id));
  const known = new Set(snapshot?.entries.map((e) => e.id));
  const balance = balanceOf(snapshot, (snapshot?.entries ?? []).filter((e) => !undone.has(e.id)), pending.filter((p) => !p.undone && !known.has(p.id)), group.me);
  return (
    <button type="button" class={`card ${tone(balance)}`} {...cardOf(group.key)} onClick={() => go({ name: 'main' }, group.key)}>
      <span><b>{group.name}</b>{balance !== null && <span class="state">{balance > 0 ? t.common.youGet : balance < 0 ? t.common.youOwe : t.home.allPaid}</span>}</span>
      {balance !== null && <Sum>{balance === 0 ? t.common.settled : formatCents(Math.abs(balance))}</Sum>}
    </button>
  );
}

function LinkField() {
  const [link, setLink] = useState<string | null>(null);
  if (link === null) return <button type="button" class="text center" onClick={() => atOnce(() => setLink(''))}>{t.home.haveLink}</button>;
  return (
    <div>
      <input class="input" ref={focusNow} aria-label={t.home.linkLabel} placeholder={t.home.linkPlaceholder} autocomplete="off" value={link} onInput={(e) => {
        const key = keyFrom(e.currentTarget.value);
        if (key) go({ name: 'main' }, key);
        else setLink(e.currentTarget.value);
      }} />
      {link.trim() !== '' && <p class="hint" role="status">{t.home.incompleteLink}</p>}
    </div>
  );
}

export function Create() {
  const form = useCreateForm(true);
  return <Page title={t.home.newGroup} dock={form.button}>{form.fields}</Page>;
}

function useCreateForm(focus = false) {
  const [name, setName] = useState('');
  const [me, setMe] = useState(() => storage.ownName());
  const [missing, setMissing] = useState<'name' | 'me' | null>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const meField = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => { if (focus) focusNow(nameField.current); }, []);
  const ids = useMemo(() => ({ key: newKey(), me: newId() }), []);

  const { busy, start } = useAction(async () => {
    const lacks = !name.trim() ? 'name' : !me.trim() ? 'me' : null;
    setMissing(lacks);
    if (lacks) return (lacks === 'name' ? nameField : meField).current?.focus();

    const still = here();
    const result = await createGroup(ids.key, { name: name.trim(), members: [{ id: ids.me, name: me.trim() }] });
    if (!result.ok) return say(explain(result.error));
    const { since, ...snapshot } = result.data;
    const saved = storage.saveGroup({ key: ids.key, name: result.data.group.name, me: ids.me });
    storage.saveSnapshot(ids.key, snapshot);
    void navigator.storage?.persist?.().catch(() => false);
    if (still()) replace({ name: 'main' }, ids.key);
    else redraw();
    if (!saved) say(t.home.notSaved);
    return LEAVING;
  });

  return {
    fields: (
      <form id="create" noValidate onSubmit={(e) => { e.preventDefault(); void start(); }}>
        <Field label={t.home.groupName} placeholder={t.home.groupNameExample} maxLength={LIMITS.groupName} enterKeyHint={me.trim() ? 'done' : 'next'} value={name}
          error={missing === 'name' ? t.home.groupNameMissing : null} onInput={(e) => setName(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (me.trim()) void start(); else meField.current?.focus(); } }}
          inputRef={nameField} />
        <Field label={t.home.yourName} placeholder={t.home.yourNameExample} autocomplete="given-name" maxLength={LIMITS.memberName} enterKeyHint="done" value={me}
          error={missing === 'me' ? t.home.yourNameMissing : null} onInput={(e) => setMe(e.currentTarget.value)} inputRef={meField} />
      </form>
    ),
    button: <button type="submit" form="create" class="primary" disabled={busy}>{t.home.create}</button>,
  };
}
