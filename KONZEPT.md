# Konzept: Gruppenkasse per Link

Arbeitstitel **Deckel**. Stand: 26.12.2026, nach unabhängigem Review. Vorbild ist eine ältere App ohne Cloud, „Deckel drauf“ (unten `quitt`).

## 1. Kurzfassung

- **Idee:** Gruppe anlegen, Link teilen, fertig. Wer den Link hat, ist drin und kann alles eintragen.
- **Keine Konten:** Der Link ist der Schlüssel. „Wer bist du?“ ist nur ein Name, kein Login.
- **Technik:** Eine Web-App und ein Cloudflare Worker. Jede Gruppe bekommt ihre eigene kleine Datenbank (Durable Object mit SQLite).
- **Live:** Trägt Anna etwas ein, sehen es alle anderen sofort.
- **Kosten:** 0 € im Free-Plan. Für den Freundeskreis reicht er weit.

## 2. So fühlt es sich an

**Anlegen:** Seite öffnen → Gruppenname und eigener Name → „Link teilen“ → ab in den WhatsApp-Chat.

**Beitreten:** Link antippen → „Silvester 2026. Wer bist du?“ → eigenen Namen antippen oder neuen eintippen → drin.

**Eintragen:** Betrag, wer hat bezahlt (vorausgewählt: ich), für wen (vorausgewählt: alle), optional wofür.

**Abrechnen:** Liste „Ben überweist Anna 23,50 €“ mit möglichst wenigen Überweisungen. Bezahlt? Abhaken.

### Bildschirme

Gestaltung, Texte und alle Zustände stehen in [DESIGN.md](DESIGN.md).

| Bildschirm | Inhalt |
|---|---|
| Start | Erster Besuch: direkt das Formular für eine neue Gruppe. Sonst: meine Gruppen mit meinem Stand. Bei nur einer Gruppe öffnet sie sofort. |
| Beitreten | „Wer bist du?“ |
| Gruppe | Mein Stand, Ausgaben mit Wirkung auf mich, „Abrechnen“ und „Eintragen“ |
| Eintragen | Betrag, Zahler, Beteiligte, Ziffern und „Wofür?“ gleichzeitig, alles in Daumennähe. Jede Person ist ein Tipp. Auch zum Ändern und Löschen. |
| Abrechnen | Meine Überweisungen zuerst, Abhaken, Stand je Person, als Text teilen |
| Gruppenseite | Name, Link und QR-Code, Personen, Verlauf, Export, Gruppe löschen |

## 3. Umfang

**Version 1**

- Beliebig viele Gruppen, Beitritt per Link oder QR-Code
- Personen auch ohne eigenes Gerät (Anna kann für Oma eintragen)
- Gleichmäßig teilen unter allen Ausgewählten
- Ausgaben in allen 29 Währungen, für die die EZB Kurse veröffentlicht, auf Wunsch mit Gebühr der Bank, abgerechnet wird in Euro
- Minimale Zahl an Überweisungen, Abhaken
- Live-Abgleich, Verlauf („Anna hat Pizza geändert“), Rückgängig
- Offline lesen und neue Ausgaben eintragen
- Export als Datei, Abrechnung als Text teilen
- Installierbar auf dem Home-Bildschirm
- Deutsch und Englisch

**Bewusst nicht in Version 1:** ungleiche Anteile, Abrechnen in anderer Währung als Euro, Fotos von Belegen, Push-Nachrichten, Teilzahlungen, App Store, Übernahme alter Daten aus `quitt`.

**Anders als in der alten App:** Die Ebene „Anlass“ entfällt. Eine Gruppe ist der Anlass, läuft durchgehend und muss nicht „beendet“ werden. Skiurlaub und Silvester sind einfach zwei Gruppen.

## 4. Architektur

```text
Handy / Browser (Web-App, letzter Stand lokal gespeichert)
   │
   │  HTTPS: Änderungen senden       WebSocket: Änderungen empfangen
   ▼
Cloudflare Worker
   ├─ statische Dateien der App (kostenlos, zählen nicht als Anfrage)
   └─ /api/*  prüft Format und Rate-Limit, leitet an die Gruppe weiter
         │
         ▼
Durable Object „Group“, eines je Gruppe, Speicherort EU
   ├─ SQLite: Personen, Einträge, Verlauf
   ├─ WebSocket-Verbindungen der gerade offenen Geräte
   └─ Wecker: löscht verwaiste Gruppen
```

| Thema | Wahl | Warum |
|---|---|---|
| Datenbank | Durable Object je Gruppe | Alle Änderungen einer Gruppe laufen nacheinander durch eine Stelle. Das löst Gleichzeitigkeit, Live-Abgleich und Löschen auf einmal. |
| Nicht D1 | verworfen | Gut für Abfragen über alle Gruppen. Die gibt es hier nicht. Live-Abgleich bräuchte trotzdem ein Durable Object. |
| Nicht KV | verworfen | Änderungen kommen verzögert an, das passt nicht zu Geld. |
| Hosting | Worker mit statischen Dateien | App und API unter einer Adresse, ein Deployment, kein CORS. |
| Oberfläche | TypeScript, Vite, Preact | Live-Änderungen dürfen eine laufende Eingabe nicht stören, das ist von Hand fehleranfällig. |
| API | ohne Framework | Acht Routen brauchen keines. |
| Rechenlogik | gemeinsames Modul | Browser und Server rechnen mit demselben Code. |

## 5. Link, Zugang und Vertrauen

Link: `https://<domain>/g#<schlüssel>`

- Der Schlüssel hat 22 zufällige Buchstaben und Ziffern (rund 131 Bit). Erraten ist ausgeschlossen.
- Alles hinter `#` schickt der Browser nicht an den Server, auch nicht an Link-Vorschauen.
- Die App sendet ihn als `Authorization`-Header. Der Worker bildet daraus einen SHA-256-Hash, und der ist der Name des Durable Objects. **Der Server speichert den Schlüssel nirgends.**
- Den Schlüssel erzeugt das Gerät beim Anlegen. Bricht das Netz ab, wiederholt es die Anfrage ohne doppelte Gruppe.
- Beim WebSocket bietet die App die Protokolle `deckel.v1` und den Schlüssel an, weil Browser dort keine eigenen Header erlauben. Der Server antwortet nur mit `deckel.v1`.
- Cloudflare würde diesen WebSocket-Header mitschreiben. Automatische Anfrage-Logs sind deshalb aus (`invocation_logs: false`).

**Regeln**

- Jeder mit Link darf alles: eintragen, ändern, löschen. Es gibt keinen Admin.
- Der Name ist eine Selbstauskunft. Der Verlauf hilft bei Versehen, er beweist nichts.
- Schutz gegen Versehen: Gelöschte Einträge und Gruppen lassen sich wiederherstellen, Gruppen 30 Tage lang.
- Einzelne Personen aussperren geht nicht. Ist der Link in falschen Händen, legt man eine neue Gruppe an.
- Link verloren: von jemandem aus der Gruppe neu schicken lassen. Haben ihn alle verloren, ist die Gruppe unerreichbar.

## 6. Datenmodell (je Gruppe)

| Tabelle | Felder |
|---|---|
| `group_info` (eine Zeile) | `schema_version`, `name`, `rev`, `plan_rev`, `created_at`, `last_seen_at`, `deleted_at` |
| `members` | `id`, `name`, `position`, `hidden`, `rev` |
| `entries` | `id`, `type` (`expense` / `payment`), `payer_id`, `participants` (JSON-Liste), `amount_cents`, `note`, `at`, `plan_rev` (nur Zahlung), `deleted`, `rev`, `original` (JSON, nur bei fremder Währung) |
| `history` | `rev`, `at`, `actor_id`, `action`, `target_id`. Die neuesten 500. |

- `rev` steigt mit jeder Änderung der Gruppe um 1. Jede Zeile merkt sich, bei welchem `rev` sie zuletzt geändert wurde.
- Löschen ist nur eine Markierung. So erfahren alle Geräte davon, und es lässt sich zurücknehmen.
- Personen werden nie gelöscht, nur ausgeblendet. Sie fehlen dann in der Auswahl, bleiben mit offenem Saldo aber in der Abrechnung.
- Der Typ eines Eintrags ändert sich nie. Eine Zahlung hat genau einen Empfänger, und der ist nicht der Zahler.
- `at` kommt vom Gerät, damit offline Eingetragenes das richtige Datum hat.
- Ein eindeutiger Index erlaubt je Plan nur eine gültige Zahlung vom selben Zahler an denselben Empfänger.

**Grenzen:** 50 Personen, 5.000 Einträge (gelöschte zählen mit), 999.999,99 je Eintrag (in Währungen ohne Nachkommastellen 999.999.999, der Euro-Betrag bleibt begrenzt), Notiz 80 Zeichen, Gruppenname 60, Name 30, 16 KB je Anfrage, 200 gleichzeitige Live-Verbindungen.

**Auf dem Gerät:** Liste meiner Gruppen (Schlüssel, Name, wer ich bin), letzter Stand jeder Gruppe, Warteschlange.

**Schema:** Tabellen entstehen erst beim Anlegen einer Gruppe. Bestehende Gruppen aktualisieren sich beim nächsten Öffnen selbst (`MIGRATIONS` in `group.ts`).

## 7. API

Alle Anfragen tragen den Schlüssel im Header. Pfade beginnen mit `/api/v1`. Passt die API nicht mehr zu alten Apps, kommt `v2` daneben.

| Route | Zweck |
|---|---|
| `POST /group` | Gruppe samt erster Personen anlegen |
| `GET /group?since=<rev>` | Alles, was sich seit `rev` geändert hat |
| `GET /live?since=<rev>` | WebSocket: erst der Rückstand, dann live |
| `PATCH /group` | Umbenennen, löschen, wiederherstellen |
| `PUT /members/:id` | Person anlegen, umbenennen, ausblenden |
| `PUT /entries/:id` | Eintrag anlegen, ändern, löschen, wiederherstellen |
| `GET /history` | Verlauf |
| `GET /rates` | Tageskurse, für alle Gruppen gleich |

**Eine Form für alles:** Jede Antwort und jede Live-Nachricht ist `{ since, rev, group, members[], entries[] }` und enthält auch Gelöschtes. Sie umfasst immer **alle** Änderungen nach `since`. Auch Schreibanfragen schicken ihr `since` mit, so entsteht nie eine Lücke.

**Änderungen** nennen im Body `actor` (wer) und `base` (der `rev` der Zeile, auf dem die Änderung beruht, bei Neuem `0`). Beim Gruppennamen gilt einfach die letzte Änderung.

| Fehler | Bedeutung |
|---|---|
| `400 invalid` | Eingabe ungültig |
| `404 not_found` | Gruppe unbekannt |
| `409 stale` | Zeile inzwischen geändert |
| `409 plan_changed` | Abrechnung inzwischen geändert |
| `409 already_paid` | Dieselbe Überweisung ist schon abgehakt |
| `409 name_taken` | Name schon vergeben |
| `409 limit` | Grenze der Gruppe erreicht |
| `410 deleted` | Gruppe gelöscht, aber wiederherstellbar |
| `429 rate_limited` | Zu viele Anfragen |

## 8. Die kniffligen Fälle

### Abrechnung

Der Plan ist die Liste „wer überweist wem“. `plan_rev` sagt, auf welchem Stand er beruht.

1. Der Plan rechnet mit allen gültigen Einträgen, außer Zahlungen mit dem aktuellen `plan_rev`. Diese erscheinen als Haken an ihrer Zeile.
2. `plan_rev` wird neu gesetzt, sobald sich die mitgerechneten Einträge ändern: Ausgabe anlegen, ändern, löschen, wiederherstellen (nur die Notiz ändern zählt nicht). Ebenso beim Löschen oder Wiederherstellen einer Zahlung aus einem älteren Plan.
3. Beim Abhaken rechnet der Server den Plan selbst nach. Gibt es die Zeile mit genau diesem Betrag nicht, kommt `409 plan_changed`.

Daraus folgt:

- **Abhaken ändert keine andere Zeile.**
- **Zwei haken dieselbe Zeile ab:** gebucht wird einmal, beide bekommen denselben Eintrag zurück.
- **Haken setzen, zurücknehmen, wieder setzen** geht, jeder Haken hat eine eigene ID.
- **Noch nicht gesendete Ausgaben** zählen nicht zum Plan. Solange welche warten, ist Abhaken gesperrt.

### Gleichzeitig ändern und wiederholt senden

| Fall | Verhalten |
|---|---|
| Zwei tragen gleichzeitig ein | Beide Einträge bleiben |
| Zwei ändern dieselbe Ausgabe | Der Zweite bekommt `409 stale` und sieht den neuen Stand |
| Neuer Eintrag kommt doppelt an | `200` mit aktuellem Stand, nichts wird geschrieben |
| Änderung kommt doppelt an | Inhalt schon gleich: `200`, sonst `409 stale` |
| Gleicher Name doppelt | `409 name_taken`, die App fragt: „Bist du das?“ |
| Unbekannter Schlüssel | `404`, es wird nichts angelegt |

### Abgleich

- Der Stand eines Geräts rückt nur durch eine Nachricht vor, die lückenlos anschließt (`since` ≤ eigener Stand). Bei einer Lücke holt die App den Rückstand.
- Ist `since` größer als der Stand des Servers, schickt er alles neu.
- Nach einem Abbruch verbindet sich die App neu, mit wachsender Wartezeit plus Zufall. Beim Zurückkehren in die App sofort.
- Alle 30 Sekunden ein Ping. Kommt keine Antwort, gilt die Verbindung als tot.
- Scheitert die Verbindung, fragt die App einmal `GET /group`, um den Grund zu erfahren.

### Offline

- Neue Ausgaben warten auf dem Gerät, sichtbar als „Wartet auf Internet“. Gesendet wird, sobald die App offen ist und Netz hat.
- Das gilt für alle Gruppen auf dem Gerät, nicht nur für die gerade offene.
- Nach Fehlern werden die Pausen länger. Bei „zu viele Anfragen“ wartet die App gut eine Minute.
- Lehnt der Server eine ab, bleibt sie mit Grund sichtbar und lässt sich verwerfen. Die übrigen laufen weiter.
- Ändern, Löschen und Abhaken brauchen Netz.
- Eine angefangene neue Ausgabe übersteht das Neuladen der Seite, aber nicht das Verlassen.
- Eine neue App-Version lädt im Hintergrund und gilt ab dem nächsten Öffnen oder Zurückkehren, nie mitten in einer Eingabe.

### Rückgängig

„Rückgängig“ direkt nach einer Aktion sendet die umgekehrte Änderung als ganz normale Änderung. Ist eine neue Ausgabe noch unterwegs, wird sie zu Ende gesendet und dann gelöscht. Das klappt auch nach einem Neustart der App. Hat inzwischen jemand anderes die Zeile geändert, kommt `409 stale`. Gelöschte Einträge lassen sich auch später im Verlauf wiederherstellen.

### Fremde Währungen

- **Gerechnet wird nur in Euro.** `amount_cents` ist immer der Euro-Betrag. Aufteilung und Abrechnung wissen nichts von Währungen.
- `original` merkt sich Währung, bezahlten Betrag, Kurs und Gebühr. Der Server rechnet nach und lehnt ab, was nicht zusammenpasst.
- **Der Kurs bleibt am Eintrag.** Neue Kurse ändern nie alte Ausgaben. Auch wer später den Betrag korrigiert, rechnet mit dem Kurs von damals.
- **Quelle:** Referenzkurse der EZB, ohne Anmeldung. Visa und Mastercard verlangen für ihre Schnittstellen Zugangsdaten und eine Freischaltung, das passt nicht zum Selbsthosten.
- **Abruf:** Das Gerät fragt höchstens einmal am Tag, und erst beim Öffnen von „Eintragen“. Der Worker holt die Kurse bei der EZB. Dorthin gehen keine Daten der Gruppe.
- Am Wochenende und an Feiertagen gilt der letzte Kurs, ohne Netz der zuletzt geladene. Gibt es noch gar keinen, geht nur Euro.
- **Gebühr der Bank:** `original.fee` in Hundertstel Prozent, 1,75 % sind also `175`, höchstens 99,99 %. Ohne Gebühr fehlt das Feld. Erst wird der Betrag in Euro gerundet, dann die Gebühr darauf. Beides zusammen ist `amount_cents`, die Gebühr tragen also alle Beteiligten mit.
- **Die Gebühr gehört zur Karte, also zum Zahler.** Vorausgefüllt ist die aus der letzten Fremdwährungsausgabe derselben Person in dieser Gruppe, auch wenn jemand anderes sie eingetragen hat. Gibt es dort noch keine, gilt für mich die letzte aus meinen anderen Gruppen auf diesem Gerät. Beim Ändern bleibt die gespeicherte stehen.
- Die Bank rechnet oft mit einem etwas anderen Kurs. Wer es genau will, trägt den abgebuchten Euro-Betrag ein.
- **Ohne Nachkommastellen:** Yen, Won, Rupiah, Forint und isländische Kronen (`WHOLE` in `currency.ts`) gibt es nur als ganze Beträge. Auch hier steht `amount` in Hundertsteln, 1.500 Yen sind also `150000`. So rechnet alles gleich.
- **Neue Währung im Angebot:** Das Gerät merkt sich, für welche Kürzel es Kurse geladen hat. Ändert sich die Liste, fragt es am selben Tag noch einmal.
- **Weitere Währung:** ein Kürzel in `src/shared/currency.ts` und der Name in beiden Dateien unter `src/app/texts/`. Voraussetzung: Die EZB führt sie.

### Rechenregeln

- Nur ganze Cent, nie Kommazahlen.
- Restcents trägt, wer bezahlt hat, wenn die Person mit dabei ist. Sonst die Ersten in der Reihenfolge der Gruppe.
- Bis 16 Personen mit offenem Saldo ist die Zahl der Überweisungen minimal. Darüber sind es höchstens n − 1.

### Sprachen

- Es gilt die erste Sprache des Geräts, die Deutsch oder Englisch ist, sonst Englisch. Auf der Startseite lässt sie sich umschalten, das Gerät merkt sich die Wahl.
- Kein Framework: `src/app/texts/de.ts` gibt die Form vor, `en.ts` muss ihr entsprechen. Fehlt ein Text, scheitert die Typprüfung. Sätze sind Funktionen, weil sich die Grammatik unterscheidet.
- Beträge und Daten folgen der Sprache: `1.234,50 €` oder `€1,234.50`.

## 9. Home-Bildschirm

**iPhone:** Safari und die App auf dem Home-Bildschirm haben getrennte Speicher. Die Daten liegen auf dem Server, es braucht also nur den Link.

- Das Manifest bekommt keine `start_url`. Das Symbol soll dann genau die Gruppe öffnen, aus der es angelegt wurde.
- **Geprüft im Simulator mit iOS 26.5:** iOS behält den Teil hinter `#`, das Symbol öffnet die richtige Gruppe. Auf einem echten iPhone steht der Test noch aus.
- **Immer möglich:** „Ich habe schon einen Link“ auf dem Startbildschirm. Links aus WhatsApp öffnen sich auf iOS in Safari, nicht in der App.
- Safari löscht lokale Daten nach 7 Tagen Safari-Nutzung ohne Besuch der Seite. Dann Link erneut antippen und Namen wählen. Apps auf dem Home-Bildschirm sind ausgenommen. Nach dem Anlegen zeigt die leere Gruppe deshalb groß „Link teilen“.

**Android:** Chrome verlangt eine `start_url`. Dort setzt die App ein zweites Manifest ein, das mit der Gruppenliste startet.

## 10. Sicherheit und Datenschutz

- **EU:** Die Gruppen liegen und laufen in der EU (`jurisdiction("eu")`). Das lässt sich später nicht umstellen, darum von Anfang an. Der Worker davor kann weltweit laufen. Lokal ist die Bindung aus, weil die lokale Umgebung sie nicht kennt.
- **Nicht Ende-zu-Ende verschlüsselt:** Wer die App betreibt, könnte die Inhalte technisch lesen.
- **Kein Tracking,** keine Cookies, keine fremden Skripte. Strenge Content-Security-Policy, `no-referrer`, `noindex`, API-Antworten mit `no-store`.
- **Logs** enthalten weder Schlüssel noch Namen, Beträge oder Notizen.
- **Missbrauch:** je Minute höchstens 5 neue Gruppen je IP, 300 Anfragen je IP und 120 Änderungen je Gruppe. Die Limits sind laut Cloudflare nur ungefähr.
- **Live-Verbindung:** Sie nimmt nur das Lebenszeichen an. Wer etwas anderes schickt, wird getrennt, denn die Limits oben zählen nur Anfragen, keine Nachrichten.
- **Nur HTTPS:** Über `http` geöffnet, wechselt die App vor der ersten Anfrage zu `https`. So geht der Schlüssel nie im Klartext durchs Netz.
- **Löschen:** Eine gelöschte Gruppe verschwindet nach 30 Tagen aus der App, eine ungenutzte nach 12 Monaten. In Cloudflares Sicherungsverlauf können Reste bis zu 30 weitere Tage liegen.
- **Zurücksetzen auf einen früheren Stand** kann Cloudflare technisch, die App baut das in Version 1 nicht ein.

**Restrisiko:** Im Free-Plan kann jemand mit Absicht das Tageslimit aufbrauchen. Dann ist die App bis 00:00 UTC gestört, aber es entstehen keine Kosten und keine Daten gehen verloren. Abhilfe ist der Bezahlplan. Die kostenlose Firewall hilft nur wenig.

## 11. Kosten

| Free-Plan, je Tag | Limit | Bedeutung hier |
|---|---|---|
| Worker-Anfragen | 100.000 | Öffnen = 1, Eintragen = 1 |
| Durable-Object-Anfragen | 100.000 | wie oben |
| Geschriebene Zeilen | 100.000 | grob 5 je Eintrag, also rund 20.000 Einträge |
| Gelesene Zeilen | 5 Mio. | meist werden nur Änderungen geladen |
| Aktive Laufzeit | 13.000 GB-s | rund 28 Stunden, ruhige Verbindungen zählen nicht |
| Speicher gesamt | 5 GB | Text, für sehr viele Gruppen genug |

Eine eigene Domain kostet extra, ist aber optional.

## 12. Projektaufbau

```text
deckel
├─ src/core/      Aufteilung und Abrechnung (ohne DOM, ohne Cloudflare)
├─ src/shared/    Typen und Prüfregeln für App und Server
├─ src/worker/    index.ts (Routen), group.ts (Durable Object)
├─ src/app/       Oberfläche, Abgleich, lokaler Speicher, Service Worker
│  └─ texts/      alle Texte auf Deutsch und Englisch
├─ public/        Icons, Manifeste, _headers
├─ test/          core, worker
└─ wrangler.jsonc
```

**Umgebungen:** oben in `wrangler.jsonc` steht die Fassung zum Selbsthosten. Dazu kommen `local` sowie `staging` und `production` für das Original, jeweils mit eigenen Daten.

**Tests:** Der Abgleich läuft gegen den echten Server-Code, mit simulierten Netzausfällen, verlorenen Antworten und vollem Speicher.

**Lokal:** Alles läuft ohne Cloudflare-Konto auf dem Mac, auch Datenbank und Live-Abgleich.

**Deployment:** Jeder Push auf `main` prüft und veröffentlicht das Original über GitHub Actions (`.github/workflows/production.yml`). Pull Requests werden nur geprüft. Renovate (`renovate.json`) aktualisiert wöchentlich die Pakete: Minor- und Patch-Updates gehen nach grüner Prüfung ohne Zutun auf `main` und damit online, Major-Updates warten als Pull Request. Von Hand geht es mit `npm run production`, die Testfassung mit `npm run staging`, die Fassung zum Selbsthosten mit `npm run deploy`. Die Zahl der Commits ist die Version auf der Startseite und steht bei Cloudflare als Tag am Deployment, der Commit als Nachricht. Von Hand erst committen, dann veröffentlichen.

## Quellen

- Durable Objects: [Preise](https://developers.cloudflare.com/durable-objects/platform/pricing/) · [Limits](https://developers.cloudflare.com/durable-objects/platform/limits/) · [EU-Speicherort](https://developers.cloudflare.com/durable-objects/reference/data-location/) · [SQLite](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) · [WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) · [Wecker](https://developers.cloudflare.com/durable-objects/api/alarms/)
- Worker: [Limits](https://developers.cloudflare.com/workers/platform/limits/) · [Statische Dateien](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [Rate-Limits](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) · [Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) · [Deployment aus GitHub](https://developers.cloudflare.com/workers/ci-cd/builds/) · [Connector](https://developers.cloudflare.com/agents/model-context-protocol/mcp-servers-for-cloudflare/)
- Browser: [Speicherregeln in Safari](https://webkit.org/tracking-prevention/) · [Installierbarkeit in Chrome](https://web.dev/articles/install-criteria)
