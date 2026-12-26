import type { ComponentChildren, JSX, Ref } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { linkFor, newId } from '../shared/key';
import { setLanguage, t, type Language } from './i18n';
import { NoticeBar, say } from './notice';
import { useGlide } from './motion';
import { back } from './router';

export function applyLanguage(next: Language) {
  setLanguage(next);
  document.documentElement.lang = next;
}

export function Page({ title, extra, children, dock, onBack }: {
  title: string; extra?: ComponentChildren; children: ComponentChildren; dock?: ComponentChildren; onBack?: () => void;
}) {
  const body = useGlide<HTMLDivElement>();
  return (
    <main class="page">
      <Bar title={title} {...(onBack && { onBack })}>{extra}</Bar>
      <div class="body" ref={body}>{children}</div>
      <Dock>{dock}</Dock>
    </main>
  );
}

export const Bar = ({ title, onBack = back, children }: { title: string; onBack?: () => void; children?: ComponentChildren }) => (
  <header class="bar"><button type="button" class="back" aria-label={t.common.back} onClick={() => onBack()} /><h1 tabIndex={-1}>{title}</h1>{children}</header>
);

export const Dock = ({ children }: { children?: ComponentChildren }) => <footer class="dock"><NoticeBar />{children}</footer>;

export const Sum = ({ children, class: tone = '' }: { children: string; class?: string }) => (
  <span class={`sum ${children.length > 10 ? 'long' : ''} ${tone}`}>{children}</span>
);
export const cardOf = (key: string) => ({ 'data-card': key.slice(0, 4) });
export const tone = (cents: number | null) => (!cents ? '' : cents > 0 ? 'get' : 'owe');

export const focusNow = (input: HTMLInputElement | null) => input?.focus();

export function Field({ label, error, inputRef, ...input }: { label: string; error?: string | null; inputRef?: Ref<HTMLInputElement> } & JSX.IntrinsicElements['input']) {
  return (
    <>
      <label class="field"><span>{label}</span><input class="input" autocomplete="off" {...input} aria-invalid={!!error} ref={inputRef ?? null} /></label>
      {error && <p class="bad" role="alert">{error}</p>}
    </>
  );
}

export function useLate() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 300);
    return () => clearTimeout(timer);
  }, []);
  return late;
}

export const LEAVING = Symbol('leaving');

export function useAction(run: () => unknown) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  async function start() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    let result: unknown;
    try { result = await run(); } finally {
      if (result !== LEAVING) {
        running.current = false;
        setBusy(false);
      }
    }
  }
  return { busy, start };
}

const TICKS = !('vibrate' in Navigator.prototype) && navigator.maxTouchPoints > 0 && 'switch' in HTMLInputElement.prototype;
export const Tick = () => (TICKS ? <input type="checkbox" {...{ switch: true }} class="haptic" tabIndex={-1} aria-hidden="true" /> : null);

export function Action({ run, class: className = 'primary', disabled, label, children }: {
  run: () => unknown; class?: string; disabled?: boolean; label?: string; children: ComponentChildren;
}) {
  const { busy, start } = useAction(run);
  return <button type="button" class={className} disabled={disabled || busy} aria-busy={busy} aria-label={label} onClick={start}>{children}<Tick /></button>;
}

export function InlineForm({ label, button, value, onValue, run, class: className = 'primary', focus, onLeave, ...input }: {
  label: string; button: string; value: string; onValue: (value: string) => void; run: (value: string) => unknown; class?: string; focus?: boolean;
  onLeave?: () => void;
} & Pick<JSX.IntrinsicElements['input'], 'maxLength' | 'placeholder' | 'enterKeyHint' | 'autocomplete'>) {
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => { if (focus) focusNow(field.current); }, []);
  const { busy, start } = useAction(() => (value.trim() ? run(value.trim()) : onLeave ? field.current?.blur() : field.current?.focus()));
  return (
    <form class="inline" noValidate onSubmit={(e) => { e.preventDefault(); void start(); }}>
      <input class="input" aria-label={label} autocomplete="off" enterKeyHint="done" {...input} value={value} onInput={(e) => onValue(e.currentTarget.value)} onBlur={() => { if (!value.trim()) onLeave?.(); }} ref={field} />
      <button type="submit" class={className} disabled={busy}>{button}</button>
    </form>
  );
}

export function usePersonId() {
  const last = useRef({ name: '', id: '' });
  return {
    idFor(name: string) {
      if (last.current.name !== name) last.current = { name, id: newId() };
      return last.current.id;
    },
    added() { last.current = { name: '', id: '' }; },
  };
}

// Text only: with a separate `url`, "Copy" in the iOS share sheet pastes just the text and drops the link.
export async function share(text: string, copied: string) {
  try {
    if (navigator.share) return void await navigator.share({ text });
    await navigator.clipboard.writeText(text);
    say(copied);
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) say(t.share.failed);
  }
}

export async function copyLink(key: string) {
  try {
    await navigator.clipboard.writeText(linkFor(location.origin, key));
    say(t.share.copied);
  } catch {
    say(t.share.copyFailed);
  }
}

export const shareLink = (key: string, name: string) =>
  share(`${t.share.invitation(name)}\n${linkFor(location.origin, key)}`, t.share.copied);
