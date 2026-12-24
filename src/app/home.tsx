import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { formatCents } from '../core/money';
import { keyFrom, newId, newKey } from '../shared/key';
import { LIMITS } from '../shared/limits';
import { createGroup, explain } from './api';
import { say } from './notice';
import { atOnce, brokenLink, go, here, redraw, replace } from './router';
import { standOf } from './session';
import { storage, type SavedGroup } from './storage';
import { cardOf, Dock, Field, focusNow, LEAVING, Page, Sum, tone, useAction } from './ui';

export function Home() {
  const groups = storage.groups();
  const form = useCreateForm();
  return (
    <main class="page home">
      <div class="body">
        <h1 class="lead" tabIndex={-1}>Deckel</h1>
        {brokenLink() && <p class="claim" role="status">Dieser Link ist nicht vollständig. Lass ihn dir noch einmal schicken.</p>}
        {groups.length === 0
          ? <>{!brokenLink() && <p class="claim">Ausgaben teilen, am Ende fair abrechnen. Ohne Konto.</p>}{form.fields}</>
          : <ul class="groups">{groups.map((g) => <li key={g.key}><GroupCard group={g} /></li>)}</ul>}
        <p class="version">Version {__APP_VERSION__}</p>
      </div>
      <Dock>
        {groups.length === 0 ? form.button : <button type="button" class="primary" onClick={() => go({ name: 'create' }, null)}>Neue Gruppe</button>}
        <LinkField />
      </Dock>
    </main>
  );
}

function GroupCard({ group }: { group: SavedGroup }) {
  const snapshot = storage.snapshot(group.key);
  const pending = storage.pending(group.key);
  const undone = new Set(pending.filter((p) => p.undone).map((p) => p.id));
  const known = new Set(snapshot?.entries.map((e) => e.id));
  const stand = standOf(snapshot, (snapshot?.entries ?? []).filter((e) => !undone.has(e.id)), pending.filter((p) => !p.undone && !known.has(p.id)), group.me);
  return (
    <button type="button" class={`card ${tone(stand)}`} {...cardOf(group.key)} onClick={() => go({ name: 'main' }, group.key)}>
      <span><b>{group.name}</b>{stand !== null && <span class="state">{stand > 0 ? 'Du bekommst noch' : stand < 0 ? 'Du zahlst noch' : 'Alles bezahlt'}</span>}</span>
      {stand !== null && <Sum>{stand === 0 ? 'quitt' : formatCents(Math.abs(stand))}</Sum>}
    </button>
  );
}

function LinkField() {
  const [link, setLink] = useState<string | null>(null);
  if (link === null) return <button type="button" class="text center" onClick={() => atOnce(() => setLink(''))}>Ich habe schon einen Link</button>;
  return (
    <div>
      <input class="input" ref={focusNow} aria-label="Link zur Gruppe" placeholder="Link hier einfügen" autocomplete="off" value={link} onInput={(e) => {
        const key = keyFrom(e.currentTarget.value);
        if (key) go({ name: 'main' }, key);
        else setLink(e.currentTarget.value);
      }} />
      {link.trim() !== '' && <p class="hint" role="status">Dieser Link ist nicht vollständig.</p>}
    </div>
  );
}

export function Create() {
  const form = useCreateForm(true);
  return <Page title="Neue Gruppe" dock={form.button}>{form.fields}</Page>;
}

function useCreateForm(focus = false) {
  const [name, setName] = useState('');
  const [me, setMe] = useState(() => storage.ownName());
  const [missing, setMissing] = useState<'name' | 'me' | null>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const meField = useRef<HTMLInputElement>(null);
  // Nur beim Öffnen. Im ref liefe es bei jedem Buchstaben und zöge den Fokus aus dem anderen Feld.
  useLayoutEffect(() => { if (focus) focusNow(nameField.current); }, []);
  // Bleibt bei einem zweiten Versuch gleich. So entsteht nach einem Netzabbruch keine doppelte Gruppe.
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
    // Wer inzwischen zurückging, bleibt dort und sieht die neue Gruppe in der Liste.
    if (still()) replace({ name: 'main' }, ids.key);
    else redraw();
    if (!saved) say('Dein Browser speichert hier nichts. Sichere dir den Link, sonst findest du die Gruppe nicht wieder.');
    return LEAVING;
  });

  return {
    fields: (
      <form id="create" noValidate onSubmit={(e) => { e.preventDefault(); void start(); }}>
        <Field label="Wie heißt eure Gruppe?" placeholder="z. B. Skiurlaub" maxLength={LIMITS.groupName} enterKeyHint={me.trim() ? 'done' : 'next'} value={name}
          error={missing === 'name' ? 'Name der Gruppe fehlt.' : null} onInput={(e) => setName(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (me.trim()) void start(); else meField.current?.focus(); } }}
          inputRef={nameField} />
        <Field label="Wie heißt du?" placeholder="Dein Vorname" autocomplete="given-name" maxLength={LIMITS.memberName} enterKeyHint="done" value={me}
          error={missing === 'me' ? 'Dein Name fehlt.' : null} onInput={(e) => setMe(e.currentTarget.value)} inputRef={meField} />
      </form>
    ),
    button: <button type="submit" form="create" class="primary" disabled={busy}>Gruppe anlegen</button>,
  };
}
