import qrcode from 'qrcode-generator';
import type { ComponentChildren } from 'preact';
import { useMemo, useRef, useState } from 'preact/hooks';
import { linkFor } from '../shared/key';
import { LIMITS } from '../shared/limits';
import type { Member } from '../shared/types';
import { explain, type Result } from './api';
import type { GroupProps } from './group';
import { t } from './i18n';
import { say } from './notice';
import { go } from './router';
import { Action, copyLink, InlineForm, Page, shareLink, useAction, usePersonId } from './ui';

function report(result: Result): Result {
  if (!result.ok) say(explain(result.error));
  return result;
}

export function InfoPage({ session, state, me }: GroupProps) {
  const { members, group } = state;
  const [newName, setNewName] = useState('');
  const person = usePersonId();
  const visible = members.filter((m) => !m.hidden).length;

  async function remove() {
    if (!confirm(t.info.confirmDelete(group.name))) return;
    if (report(await session.send('PATCH', '/group', { actor: me, deleted: true })).ok) await session.refresh();
  }
  async function add(name: string) {
    if (!report(await session.send('PUT', `/members/${person.idFor(name)}`, { actor: me, base: 0, name, hidden: false })).ok) return;
    person.added();
    setNewName('');
  }
  function exportFile() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `deckel-${new Date().toLocaleDateString('sv')}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <Page title={t.common.group}>
      <NameField label={t.info.groupName} class="name-field" saved={group.name} maxLength={LIMITS.groupName}
        onSave={async (name) => report(await session.send('PATCH', '/group', { actor: me, name }))} />
      <section class="card share">
        <QrCode groupKey={session.key} />
        <div>
          <Action run={() => shareLink(session.key, group.name)}>{t.share.link}</Action>
          <button type="button" class="quiet" onClick={() => copyLink(session.key)}>{t.info.copy}</button>
        </div>
      </section>
      <p class="hint">{t.info.linkHint}</p>

      <h2>{visible === 1 ? (members.length === 1 ? t.common.onlyYou : t.info.onePerson) : t.words.people(visible)}</h2>
      <p class="hint">{t.info.renameHint}</p>
      <ul>{members.map((m) => {
        const save = async (base: number, change: Partial<Member>) =>
          report(await session.send('PUT', `/members/${m.id}`, { actor: me, base, name: m.name, hidden: m.hidden, ...change }));
        return (
          <li key={m.id}><NameField label={t.common.name} class={m.hidden ? 'off' : ''} row saved={m.name} rev={m.rev} maxLength={LIMITS.memberName} onSave={(name, base) => save(base, { name })}>
            {m.id === me && !m.hidden ? <button type="button" class="text" onClick={() => go({ name: 'who' })}>{t.info.notYou}</button>
              : <Action class="text" label={m.hidden ? t.info.showPerson(m.name) : t.info.hidePerson(m.name)} run={() => save(m.rev, { hidden: !m.hidden })}>{m.hidden ? t.info.show : t.info.hide}</Action>}
          </NameField></li>
        );
      })}</ul>
      <InlineForm label={t.common.newPerson} placeholder={t.common.newPerson} button={t.common.add} class="quiet" maxLength={LIMITS.memberName} value={newName} onValue={setNewName} run={add} />
      <p class="hint">{t.info.hiddenHint}</p>

      <h2>{t.info.more}</h2>
      <ul>
        <li><button type="button" class="row next" onClick={() => go({ name: 'history' })}>{t.info.history}</button></li>
        <li><button type="button" class="row" onClick={exportFile}>{t.info.export}</button></li>
        <li><Action class="row" run={remove}>{t.info.delete}</Action></li>
      </ul>
    </Page>
  );
}

function NameField({ label, saved, rev = 0, maxLength, class: className = '', row, onSave, children }: {
  label: string; saved: string; rev?: number; maxLength: number; class?: string; row?: boolean;
  onSave: (name: string, base: number) => Promise<Result>; children?: ComponentChildren;
}) {
  const [text, setText] = useState<string | null>(null);
  const base = useRef(rev);
  const field = useRef<HTMLInputElement>(null);
  const name = (text ?? saved).trim();
  const changed = name !== '' && name !== saved;
  const { busy, start } = useAction(async () => {
    const result = changed ? await onSave(name, base.current) : null;
    if (result && !result.ok && result.error !== 'stale') return;
    setText(null);
    field.current?.blur();
  });
  return (
    <form class={row ? 'person' : 'inline'} noValidate onSubmit={(e) => { e.preventDefault(); void start(); }}>
      <input ref={field} class={`input ${className}`} aria-label={label} autocomplete="off" enterKeyHint="done" maxLength={maxLength} value={text ?? saved}
        onFocus={() => { if (text === null) base.current = rev; }} onInput={(e) => setText(e.currentTarget.value)} onBlur={() => { if (!changed) setText(null); }} />
      {changed ? <button type="submit" class="primary" disabled={busy}>{t.common.save}</button> : children}
    </form>
  );
}

export function QrCode({ groupKey, class: className = '' }: { groupKey: string; class?: string }) {
  const { size, path } = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(linkFor(location.origin, groupKey));
    code.make();
    const n = code.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { size: n, path: d };
  }, [groupKey]);
  return <svg class={`qr ${className}`} viewBox={`-4 -4 ${size + 8} ${size + 8}`} role="img" aria-label={t.share.qrCode} shape-rendering="crispEdges"><path d={path} /></svg>;
}
