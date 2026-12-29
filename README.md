# Deckel

Gruppenkasse per Link. Gruppe anlegen, Link teilen, Ausgaben eintragen, am Ende fair abrechnen.

- **Ohne Konto:** Wer den Link hat, ist drin.
- **Live:** Einträge erscheinen sofort bei allen.
- **Offline:** Neue Ausgaben warten auf dem Gerät, bis wieder Netz da ist.
- **Wenige Überweisungen:** Die App rechnet aus, wer wem wie viel zahlt.
- **Fremde Währungen:** 29 Währungen von US-Dollar bis Yen zum Tageskurs der EZB, auf Wunsch mit Gebühr der Bank, abgerechnet in Euro.
- **Deutsch und Englisch:** je nach Gerät, umschaltbar auf der Startseite.

## Deployment

Du brauchst Node.js ab 22.19 und ein kostenloses Cloudflare-Konto.

```bash
git clone https://github.com/xC0dex/deckel.git
cd deckel
npm install
npx wrangler login
npm run deploy
```

Danach läuft die App unter `https://mein-deckel.<dein-name>.workers.dev`.

Name (`name`) und Speicherort (`JURISDICTION`, Standard EU) stehen oben in [wrangler.jsonc](wrangler.jsonc). Für eine eigene Domain ergänzt du dort auf oberster Ebene:

```json
"routes": [{ "pattern": "deckel.example.com", "custom_domain": true }],
"workers_dev": false,
```

Lege das alles vor dem ersten Teilen fest: Nach einem Wechsel sind bestehende Gruppen oder Gruppenlisten nicht mehr da.

## Entwicklung

```bash
npm install
npm run dev
npm run check
```

`npm run dev` startet alles lokal unter `http://localhost:4180`, `npm run check` prüft Typen, Tests und Build.

Hintergründe: [Konzept](KONZEPT.md) · [Gestaltung](DESIGN.md) · [MIT-Lizenz](LICENSE)
