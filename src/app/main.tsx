import { render } from 'preact';
import { useEffect, useLayoutEffect } from 'preact/hooks';
import { showPresses } from './feel';
import { Group } from './group';
import { Create, Home } from './home';
import { NoticeReader } from './notice';
import { openOnly, usePlace, type View } from './router';
import { flushOthers } from './session';
import { storage } from './storage';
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

  // Nach einem Seitenwechsel wäre der Fokus sonst weg. Screenreader beginnen so bei der Überschrift.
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

// Chrome installiert Apps nur mit start_url. Auf dem iPhone fehlt sie absichtlich:
// Dort soll das Symbol die Gruppe öffnen, aus der es angelegt wurde.
if ('onbeforeinstallprompt' in window) {
  document.querySelector('link[rel=manifest]')!.setAttribute('href', '/manifest.chromium.webmanifest');
}
// Beim Entwickeln würde der Offline-Speicher Änderungen verdecken. Lokal gibt es ihn nur unter 127.0.0.1.
if (location.hostname !== 'localhost') void keepFresh().catch(() => undefined);

async function keepFresh() {
  if (!navigator.serviceWorker) return;
  let outdated = false;
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { outdated = true; });
  const registration = await navigator.serviceWorker.register('/sw.js');
  // Die Seite hat hier schon alles geladen, was sie braucht. Die neue Version kommt beim nächsten Öffnen.
  const activate = () => registration.waiting?.postMessage('activate');
  activate();
  registration.addEventListener('updatefound', () => registration.installing?.addEventListener('statechange', activate));
  // Auf dem Home-Bildschirm lebt die App tagelang. Dort zählt das Zurückkehren als Öffnen, außer mitten in einer Eingabe.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    const view = (history.state as View | null)?.name ?? 'main';
    // Auch auf der Hauptseite gibt es Felder: neue Gruppe, Link einfügen, „Wer bist du?“.
    const typing = [...document.querySelectorAll<HTMLInputElement>('input.input')].some((field) => field.value !== '');
    if (outdated && view === 'main' && !typing) location.reload();
    else void registration.update().catch(() => undefined);
  });
}

// Über http ginge der Schlüssel mit der ersten Anfrage im Klartext durchs Netz. Lokal gilt http als sicher.
if (!isSecureContext && location.protocol === 'http:') location.replace(location.href.replace(/^http:/, 'https:'));
else {
  showPresses();
  openOnly(storage.groups().map((g) => g.key));
  render(<App />, document.getElementById('app')!);
}
