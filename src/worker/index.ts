/** Eingang: prüft Schlüssel, Größe und Limits und reicht an das Durable Object der Gruppe weiter. */
import { isKey } from '../shared/key';
import { API, LIMITS, PROTOCOL } from '../shared/limits';
import { fetchRates } from './rates';
import { fail } from './respond';

export { Group } from './group';

export default {
  async fetch(request, env): Promise<Response> {
    try {
      return secure(await handle(request, env));
    } catch (error) {
      // Nur der Fehler selbst. Schlüssel und Inhalte gehören nicht ins Log.
      console.error('Unerwarteter Fehler', error instanceof Error ? error.message : 'unbekannt');
      return secure(fail(500, 'internal'));
    }
  },
} satisfies ExportedHandler<Env>;

async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(`${API}/`)) return fail(404, 'not_found');
  if (!['GET', 'POST', 'PUT', 'PATCH'].includes(request.method)) return fail(405, 'invalid');

  const ip = clientNetwork(request.headers.get('CF-Connecting-IP') ?? 'local');
  if (!(await env.LIMIT_IP.limit({ key: ip })).success) return fail(429, 'rate_limited');

  const live = request.headers.get('Upgrade')?.toLowerCase() === 'websocket';
  // Browser senden bei WebSockets immer Origin. Fremde Seiten haben hier nichts verloren.
  const origin = request.headers.get('Origin');
  if (live && origin !== null && origin !== url.origin) return fail(401, 'unauthorized');

  const key = live ? keyFromProtocol(request) : keyFromHeader(request);
  if (key === null) return fail(401, 'unauthorized');
  const path = url.pathname.slice(API.length);
  // Für alle Gruppen gleich, also ohne Umweg über eine.
  if (path === '/rates' && request.method === 'GET') return Response.json(await fetchRates());

  const name = await sha256(key);
  let body: string | null = null;
  if (request.method !== 'GET') {
    if (path === '/group' && request.method === 'POST' && !(await env.LIMIT_CREATE.limit({ key: ip })).success) {
      return fail(429, 'rate_limited');
    }
    if (!(await env.LIMIT_GROUP.limit({ key: name })).success) return fail(429, 'rate_limited');
    body = await readBody(request);
    if (body === null) return fail(413, 'too_large');
  }

  const groups = env.JURISDICTION ? env.GROUPS.jurisdiction(env.JURISDICTION as DurableObjectJurisdiction) : env.GROUPS;
  // Der Schlüssel wird hier entfernt. Die Gruppe selbst bekommt ihn nie zu sehen.
  const headers = new Headers(live ? { Upgrade: 'websocket' } : {});
  return groups.get(groups.idFromName(name)).fetch(new Request(`https://group${path}${url.search}`, {
    method: request.method, headers, body,
  }));
}

function keyFromHeader(request: Request): string | null {
  const key = /^Bearer (\S+)$/.exec(request.headers.get('Authorization') ?? '')?.[1];
  return isKey(key) ? key : null;
}

function keyFromProtocol(request: Request): string | null {
  const [protocol, key] = (request.headers.get('Sec-WebSocket-Protocol') ?? '').split(',').map((p) => p.trim());
  return protocol === PROTOCOL && isKey(key) ? key : null;
}

/** IPv6-Anschlüsse haben sehr viele Adressen. Dort zählt der ganze Anschluss (/64). */
export function clientNetwork(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? [] : Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0');
  return [...left, ...zeros, ...right].slice(0, 4).join(':');
}

async function sha256(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Liest höchstens das erlaubte Maß, egal was Content-Length behauptet. Zu groß -> null. */
async function readBody(request: Request): Promise<string | null> {
  if (!request.body) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > LIMITS.bodyBytes) return null;
    chunks.push(chunk);
  }
  return new TextDecoder().decode(await new Blob(chunks as BlobPart[]).arrayBuffer());
}

function secure(response: Response): Response {
  if (response.status === 101) return response;
  const result = new Response(response.body, response);
  result.headers.set('Cache-Control', 'no-store');
  result.headers.set('X-Content-Type-Options', 'nosniff');
  result.headers.set('Referrer-Policy', 'no-referrer');
  result.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  return result;
}
