# Deckel

Gruppenkasse per Link. Gruppe anlegen, Link teilen, eintragen, quitt sein. Ohne Konto.

*Split expenses with friends via a shared link. No accounts, self-hosted on Cloudflare's free plan. The app and its docs are in German.*

- **Ohne Konto:** Wer den Link hat, ist drin.
- **Live:** Einträge erscheinen sofort bei allen.
- **Offline:** Neue Ausgaben warten auf dem Gerät, bis wieder Netz da ist.
- **Eigene Daten:** Alles liegt in deinem Cloudflare-Konto. Der kostenlose Plan reicht für einen Freundeskreis.

Wie und warum es so gebaut ist, steht in [KONZEPT.md](KONZEPT.md), die Gestaltung in [DESIGN.md](DESIGN.md).

## Selbst hosten

Du brauchst nur ein kostenloses Cloudflare-Konto.

### Per Klick

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/xC0dex/deckel)

Cloudflare legt dir eine Kopie des Repositorys an und stellt sie online.

### Im Terminal

Mit Node.js ab 22.19:

```bash
git clone https://github.com/xC0dex/deckel.git
cd deckel
npm install
npx wrangler login
npm run deploy
```

Danach läuft die App unter `https://mein-deckel.<dein-name>.workers.dev`.

### Einstellungen

Alles steht oben in [wrangler.jsonc](wrangler.jsonc). Geheime Schlüssel gibt es keine.

| Was | Wo | Standard |
|---|---|---|
| Name in der Adresse | `name` | `mein-deckel` |
| Eigene Domain | `routes` und `workers_dev` | aus |
| Speicherort | `JURISDICTION` | `eu` |
| Schutz vor zu vielen Anfragen | `ratelimits` | 5 neue Gruppen je Minute und IP |

**Name, Domain und Speicherort vor dem ersten Teilen festlegen.** Mit neuem Namen oder Speicherort sind bestehende Gruppen nicht mehr erreichbar, und mit neuer Adresse verliert jedes Gerät seine Gruppenliste.

Wer die App betreibt, kann die Daten technisch lesen und ist für Datenschutz und gegebenenfalls Impressum selbst verantwortlich.

## Entwickeln

Alles läuft lokal, auch Datenbank und Live-Abgleich. Ein Cloudflare-Konto ist dafür nicht nötig.

```bash
npm install
npm run dev     # http://localhost:4180
npm test
npm run check   # Typen, Tests und Build, vor jedem Push
npm run types   # nach Änderungen an wrangler.jsonc
```

- **Zwei Geräte simulieren:** `http://localhost:4180` und `http://127.0.0.1:4180` haben getrennte Speicher.
- **Offline-Betrieb testen:** nur unter `http://127.0.0.1:4180`. Unter `localhost` ist der Offline-Speicher aus, weil er Änderungen verdecken würde.

## Aufbau

| Ordner | Aufgabe |
|---|---|
| `src/core` | Beträge, Aufteilung, Abrechnung. Läuft im Browser und auf dem Server. |
| `src/shared` | Typen, Grenzen und Prüfregeln für beide Seiten |
| `src/worker` | `index.ts` prüft den Zugang, `group.ts` ist die Gruppe mit ihrer Datenbank |
| `src/app` | Oberfläche. `session.ts` gleicht mit dem Server ab, `storage.ts` merkt sich den Stand auf dem Gerät, `words.ts` enthält die Sätze, `motion.ts` die Bewegungen |
| `test/worker` | Läuft in Cloudflares echter Laufzeit. `session.test.ts` prüft App und Server zusammen, auch bei Netzausfall |

## Lizenz

[MIT](LICENSE)
