import { render } from 'preact';
import { useEffect, useLayoutEffect } from 'preact/hooks';
import { showPresses } from './feel';
import { Group } from './group';
import { Create, Home } from './home';
import { pickLanguage } from './i18n';
import { NoticeReader } from './notice';
import { openOnly, usePlace, type View } from './router';
import { flushOthers } from './session';
import { storage } from './storage';
import { applyLanguage } from './ui';
import './style.css';

function App() {
  const { key, view } = usePlace();
  useEffect(() => {
    const others = flushOthers(storage, location.origin, key);
    const send = () => { if (!document.hidden) void others.send(); };
    send();
    addEventListener('online', send);
    document.addEventListener('visibilitychange', send);
    return () => {
      others.stop();
      removeEventListener('online', send);
      document.removeEventListener('visibilitychange', send);
    };
  }, [key]);

  const page = `${key} ${view.name}`;
  useLayoutEffect(() => {
    if (document.activeElement === document.body) document.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, [page]);

  return (
    <>
      {key ? <Group key={key} groupKey={key} view={view} /> : view.name === 'create' ? <Create /> : <Home />}
      <NoticeReader />
    </>
  );
}

if ('onbeforeinstallprompt' in window) {
  document.querySelector('link[rel=manifest]')!.setAttribute('href', '/manifest.chromium.webmanifest');
}
if (location.hostname !== 'localhost') void keepFresh().catch(() => undefined);

async function keepFresh() {
  if (!navigator.serviceWorker) return;
  let outdated = false;
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { outdated = true; });
  const registration = await navigator.serviceWorker.register('/sw.js');
  const activate = () => registration.waiting?.postMessage('activate');
  activate();
  registration.addEventListener('updatefound', () => registration.installing?.addEventListener('statechange', activate));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    const view = (history.state as View | null)?.name ?? 'main';
    const typing = [...document.querySelectorAll<HTMLInputElement>('input.input')].some((field) => field.value !== '');
    if (outdated && view === 'main' && !typing) location.reload();
    else void registration.update().catch(() => undefined);
  });
}

if (!isSecureContext && location.protocol === 'http:') location.replace(location.href.replace(/^http:/, 'https:'));
else {
  applyLanguage(pickLanguage(storage.language(), navigator.languages));
  showPresses();
  openOnly(storage.groups().map((g) => g.key));
  render(<App />, document.getElementById('app')!);
}
