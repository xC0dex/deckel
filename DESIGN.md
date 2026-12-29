# Deckel: Gestaltung

Stand 24.12.2026. Prototyp: [design/prototyp.html](design/prototyp.html), ohne Hash mit Übersicht, einzeln z. B. `prototyp.html?theme=dark#eintragen`. Symbol: [public/icons/icon.svg](public/icons/icon.svg).
Weichen Text und Prototyp ab, gilt beim Aussehen der Prototyp, beim Verhalten dieses Dokument.

## 1. Leitidee

**Alles auf einen Blick, ein Tipp je Entscheidung.** Beim Eintragen stehen Betrag, Zahler, Beteiligte und Ziffern gleichzeitig da. Nichts klappt auf, nichts verdrängt etwas anderes.

- **Farbe heißt Geld.** Grün kommt zu dir, Orange kostet dich, Grau ist quitt. Die Oberfläche selbst ist schwarz-weiß. (Einzige Ausnahme: Fehler stehen in Orange, immer mit Text.)
- **Form heißt Verhalten.** Pille = tut etwas. Unterstrichener Text = kleine Nebenaktion. Kasten mit Rand = hier schreibst du. Schiene = genau eine Person. Kachel mit Haken = jede Person für sich.
- **Genau ein schwarzer Hauptknopf je Seite** (im dunklen Modus weiß), immer unten beim Daumen.

## 2. Tipps im Vergleich

Gezählt ist jeder Tipp auf dem iPhone: auch Feld antippen, „Weiter“/„Fertig“ auf der Tastatur, Tastatur schließen, Aufklappen. Nicht gezählt sind Buchstaben und Ziffern.

| Ablauf | Fassung 1 | Jetzt | Neu | So geht es neu |
|---|---|---|---|---|
| Erste Gruppe anlegen und teilen | 5 | 4 | **4** | Feld, „Weiter“, „Fertig“ (legt an), Link teilen |
| Weitere Gruppe anlegen und teilen | 5 | 4 | **3** | Neue Gruppe, „Fertig“, Link teilen. Eigener Name ist vorausgefüllt |
| Beitreten, Name steht da | 1 | 1 | **1** | Name |
| Beitreten, neuer Name | 3 | 2 | **2** (1) | Feld, „Öffnen“ auf der Tastatur. 1 Tipp, wenn das Gerät den Namen kennt |
| Ausgabe für alle | 3 | 2 | **2** | Ausgabe eintragen, Eintragen |
| Ausgabe ohne eine Person | 4 | 4 | **3** | + Person |
| Anderer hat bezahlt | 4 | 4 | **3** | + Person |
| Beides zusammen | 5 | 6 | **4** | + 2 |
| Nur für zwei von sechs | 6 | 6 | **5** | „Alle“ aus, zwei Personen |
| Neue Person beim Eintragen | 5 | 5 | **4** | Neue Person, „Fertig“ |
| Ausgabe mit „Wofür?“ | 4 | 4 | **4** | Feld, „Fertig“ |
| Betrag ändern | 4 | 2 + bis zu 6 × Löschtaste | **2** | Zeile, Speichern. Erste Ziffer ersetzt den alten Betrag |
| Beteiligte ändern | 3 | 4 | **3** | Zeile, Person, Speichern |
| Ausgabe löschen | 2 | 2 | **2** | Zeile, Löschen |
| Eigene Schuld abhaken | 2 | 2 | **2** | Abrechnen, Abhaken |
| Gruppe wechseln | 2 | 2 | **2** | Zurück, Gruppe |
| Link teilen | 2 | 1 | **1** | Einladen |
| QR-Code zeigen | 1 | 2 | **1** | Gruppenname |
| Gruppe umbenennen | 3 | 3 | **3** | Gruppenname, Feld, „Fertig“ |
| Person umbenennen | 3 | 4 | **3** | Gruppenname, Name, „Fertig“ |
| Person ausblenden | 2 | 3 | **2** | Gruppenname, Ausblenden |
| „Ich bin jemand anderes“ | 3 | 4 | **3** | Gruppenname, Nicht du?, Name |

Geprüft und bewusst gelassen: Abhaken direkt auf der Gruppenseite wäre 1 Tipp. Dort steht aber täglich ein Zwischenstand, und ein versehentlicher Haken bucht Geld.

## 3. Werte

Alle Werte stehen als CSS-Variablen im Prototyp. Der erste `<style>`-Block ersetzt `src/app/style.css` vollständig, ohne `style`-Attribute.

| Variable | Hell | Dunkel | Wofür |
|---|---|---|---|
| `--ground` | `#ffffff` | `#000000` | Hintergrund |
| `--fill` | `#eff2f0` | `#1b211e` | ruhige Knöpfe, Schiene, gewählte Kachel, graue Karte |
| `--press` | `#e0e6e2` | `#2c3530` | gedrückt, Trennlinien, Rand abgewählter Kacheln |
| `--ink` | `#13201a` | `#ffffff` | Schrift, Hauptknopf (Schrift darauf `--ground`) |
| `--soft` | `#5a6760` | `#a3b0a9` | Nebentext |
| `--edge` | `#7d8983` | `#74817a` | Feldrand, leerer Kreis |
| `--get` / `--get-ink` | `#c9f0d8` / `#0b6b40` | `#0c4a2f` / `#6fdda3` | Fläche / Schrift: du bekommst |
| `--owe` / `--owe-ink` | `#ffdccb` / `#a8360b` | `#7a2f10` / `#ffa27c` | Fläche / Schrift: du zahlst |
| `--veil` | `#ffffffb3` | `#ffffff2b` | Knopf auf einer Farbfläche |

Kontrast berechnet: Text mindestens 5,1:1, Ränder und Kreise mindestens 3,2:1. Der helle Rand abgewählter Kacheln ist nur Zugabe, der Zustand steckt im Kreis.

**Schrift:** nur Systemschrift (`-apple-system, system-ui, "Segoe UI", Roboto`), keine Schriftdatei. Eigenständig wird sie durch Größe und enge Laufweite: große Zahlen und Titel 650 mit −0,03 bis −0,04 em, Zahlen in `tabular-nums`.

| Größe | Einsatz |
|---|---|
| 56 (lang: 36–52) | eigener Stand |
| 44–60 je nach Höhe (über 6 Zeichen: 28–40) | Betrag beim Eintragen |
| 38 / 32 | „Deckel“ / Seitenaussage, eigene Überweisung |
| 20–22 | Seitentitel, Überschriften, Beträge |
| 17 | Text, Knöpfe, Felder. 16 in Auswahl und Kopfzeilen beim Eintragen |
| 15 | Nebentext. 14 nur in Kacheln bis 350 px Breite |

**Maße:** Seitenrand 16. Abstände 4, 8, 14, 20, 30. Seite höchstens 520 breit.
**Radien:** Pille rund, Karte 24, Namensfläche 18, Schiene 13, Kachel und Feld 12.
**Höhen:** Hauptknopf 54, ruhiger Knopf 44, Feld 50 (beim Eintragen 44), Auswahl 44, Zifferntaste 46–56.
**Schatten, Verläufe, Bilder:** keine.

## 4. Seiten

Seiten, Wege und Zurück-Verhalten bleiben wie heute (`router.ts`). Texte wörtlich übernehmen. Nicht genannte Fehlertexte aus `explain()` bleiben.

### 4.1 Start

**Erster Besuch:** „Deckel“, „Ausgaben teilen, am Ende fair abrechnen. Ohne Konto.“, Felder „Wie heißt eure Gruppe?“ (z. B. Skiurlaub) und „Wie heißt du?“ (Dein Vorname). Unten „Gruppe anlegen“, darunter „Ich habe schon einen Link“.

**Mit Gruppen:** je Gruppe eine Karte in der Farbe des Stands. Links Name und „Du bekommst noch“ / „Du zahlst noch“ / „Alles bezahlt“, rechts der Betrag ohne Vorzeichen oder „quitt“. Fehlt der Stand: graue Karte nur mit Namen. Unten „Neue Gruppe“ und „Ich habe schon einen Link“.

- **Neue Gruppe:** gleiche Felder, erstes hat Fokus. „Wie heißt du?“ ist mit dem Namen aus der zuletzt gespeicherten Gruppe gefüllt (`storage.groups()` + Schnappschuss).
- Enter im ersten Feld: Ist das zweite gefüllt, legt es an, sonst springt es dorthin. `enterkeyhint` entsprechend `done` oder `next`.
- Fehlt etwas: Feld bekommt Fokus und orangen Rand, darunter „Name der Gruppe fehlt.“ / „Dein Name fehlt.“
- Link-Feld: „Link hier einfügen“, öffnet bei vollständigem Link von selbst, sonst „Dieser Link ist nicht vollständig.“
- Genau eine Gruppe: öffnet wie heute direkt.

### 4.2 Wer bist du?

Gruppenname im Kopf, „Wer bist du?“, alle sichtbaren Namen als große Flächen in zwei Spalten. Unten fest: „Nicht dabei?“, Feld „Dein Name“, „Mitmachen“.

- Kennt das Gerät den Namen aus einer anderen Gruppe und gibt es ihn hier nicht, ist das Feld schon gefüllt.
- Name vergeben: „Ben gibt es hier schon. Bist du das?“ und „Ja, bin ich“, sofort beim Tippen.

### 4.3 Gruppe

**Kopf:** Zurück, Gruppenname mit Namensliste („Du, Ben, Cem …“) als ein Knopf zur Gruppenseite, „Einladen“ (öffnet sofort das Teilen-Menü).

**Farbkarte:** „Du bekommst noch“ / „Du zahlst noch“ / „Du bist“, groß der Betrag oder „quitt“, darin „Abrechnen“.

**Liste** nach Tagen, neueste zuerst. Die ganze Zeile öffnet den Eintrag.

- Links fett die Notiz (sonst „Ausgabe“), darunter „Ben hat 47,50 € bezahlt“. In fremder Währung steht hier der bezahlte Betrag: „Ben hat 350,00 DKK bezahlt“. Nur wenn nicht alle dabei sind, geht es weiter: „, für alle außer Eva“, „, für dich und Ben“, „, für 3 Leute“ (`forWhom`, bei `alle` weglassen).
- Rechts nur **eine** Zahl: was es für mich heißt. `+72,00 €` grün, `−3,70 €` orange, „ohne dich“ grau, bei 0 nichts. Vorgelesen mit „Für dich“ davor.
- Überweisung: ein Satz ohne Zahl rechts, „Finn hat dir 20,00 € überwiesen“.

**Unten:** „Ausgabe eintragen“ über die ganze Breite.

| Zustand | Darstellung |
|---|---|
| Allein, leer | Graue Karte „Deine Gruppe steht. Schick den Link in euren Chat.“ mit QR-Code, darunter „Der Link ist auch dein eigener Zugang. Im Chat findest du ihn wieder.“ Unten „Link teilen“ (Hauptknopf) und „Ausgabe eintragen“ (ruhig). Kein „Einladen“ im Kopf, Unterzeile „Nur du“ |
| Leer, mehrere | Graue Karte „Noch nichts eingetragen“ / „Wer etwas für die Gruppe bezahlt, trägt es hier ein.“ |
| Offline | Unterzeile „Offline, letzter Stand“ |
| Wartet | Über der Liste, grau, nicht antippbar: Notiz, „Du hast 14,60 € bezahlt“, „Wartet auf Internet“ oder „Noch nicht gesendet, wird wiederholt“ |
| Abgelehnt | „Nicht gesendet. “ + Grund in Orange, „Noch einmal“, „Verwerfen“ |
| Gerade gespeichert | Zeile leuchtet kurz grau, Meldung mit „Rückgängig“ |
| Lädt | „Wird geladen …“ erst nach 300 ms |
| Erster Aufruf ohne Netz | „Keine Verbindung. Beim ersten Öffnen braucht die Gruppe Internet.“, „Noch einmal versuchen“ |
| Gelöscht | „Diese Gruppe wurde gelöscht. Bis 30. Januar lässt sie sich wiederherstellen.“, Hauptknopf „Wiederherstellen“, darunter „Aus meiner Liste entfernen“ |
| Unbekannt | „Diese Gruppe gibt es nicht. Lass dir den Link noch einmal schicken.“, „Aus meiner Liste entfernen“ nur, wenn sie dort steht |

### 4.4 Eintragen und Ändern

Von oben nach unten, alles gleichzeitig sichtbar:

1. **Kopfzeile:** Zurück und das Feld „Wofür? (optional)“ anstelle eines Seitentitels. Beim Ändern rechts „Löschen“. Der Titel „Eintragen“ / „Ändern“ bleibt als unsichtbares `h1`.
2. **Betrag** groß links, dahinter die Währung als Pille („€“, sonst das Kürzel, z. B. „DKK“), rechts „je 9,50 €“ (`eachText`). In fremder Währung darüber fett der Euro-Betrag: „= 46,82 €“. Der Prototyp zeigt die Pille noch nicht.
3. **„Wer hat bezahlt?“** Schiene mit allen Namen, genau einer schwarz gefüllt. Ein Tipp wechselt.
4. **„Für wen?“** Kacheln mit Haken, ein Tipp schaltet eine Person um. In der Überschriftenzeile rechts „Neue Person“ und der Haken „Alle“ (ab 3 Personen).
5. **Ziffern** `1–9 , 0 ⌫`, ohne Tastenrahmen.
6. **„Eintragen“** / „Speichern“.

**So bleiben Zahler und Beteiligte unverwechselbar:** Frage als Überschrift statt Stichwort. Schiene in einem Stück gegen einzelne Kacheln. Schwarze Füllung ohne Haken gegen Haken ohne schwarze Füllung. Zahler immer oben.

**Platz**

- Spalten: 3, bei 1, 2 oder 4 Personen 2 (`.two`). Lange Namen brechen mit Silbentrennung auf zwei Zeilen um.
- Freie Höhe geht zuerst an den Betrag, dann in den Raum über den Ziffern.
- Bis 645 px Höhe (iPhone SE mit Safari-Leisten) steht der Knopf rechts neben den Ziffern, wie die Eingabetaste am Ziffernblock. Nur so bleiben alle Flächen 44 px hoch.
- Ohne Scrollen passen 6 Personen ab 375 × 550 und 320 × 568, 8 Personen ab etwa 740 px Höhe. In fremder Währung braucht 375 px Breite wegen der Gebühr 13 px mehr Höhe. Darunter scrollt der Inhalt, Ziffern und Knopf bleiben stehen.

**Verhalten**

- Start: Betrag leer („0 €“ grau), Zahler Du, alle dabei. Kein Fokus auf dem Handy.
- **Währung:** Ein Tipp öffnet die Auswahl des Geräts, der Kurs steht dabei: „Dänische Kronen (1 € = 7,48)“. Die getippten Ziffern bleiben. Vorausgewählt ist, was dieses Gerät in der Gruppe zuletzt benutzt hat. Oben steht Euro, dann „In dieser Gruppe“ (schon benutzt, zuletzt benutzte zuerst), dann „Weitere“ nach Namen. Immer das Kürzel, nie „kr“ oder „$“, denn das heißt in mehreren Ländern Verschiedenes.
- **Währung ohne Nachkommastellen** (z. B. Yen): Die Kommataste ist blass und gesperrt, dafür gehen bis zu 9 Ziffern. Steht schon ein Komma da, bleibt es stehen und „Eintragen“ meldet „Betrag prüfen“.
- **Gebühr:** Nur in fremder Währung steht rechts in der Zeile „Wer hat bezahlt?“ das Feld „Gebühr 1,75 %“, denn sie hängt an der Karte des Zahlers. Der Euro-Betrag oben enthält sie. Vorausgefüllt aus der letzten Ausgabe derselben Person (die eigene auch aus anderen Gruppen). Ein Wechsel des Zahlers wechselt sie mit, bis man sie selbst eintippt. Ein Tipp markiert alles und öffnet die Zahlentastatur des Geräts. Leer heißt keine Gebühr.
- „Alle“: Sind alle dabei, wählt es alle ab, sonst alle aus.
- **Ändern:** Der Betrag ist grau hinterlegt (`.whole`). Die erste Ziffer ersetzt ihn ganz, die Löschtaste nimmt nur die letzte Stelle weg. Danach verschwindet die Hinterlegung. Mit echter Tastatur: beim Fokus alles markieren.
- **Neue Person:** Die Überschriftenzeile wird zu Feld „Name“ und „Hinzufügen“, mit Fokus im selben Tipp (`atOnce`). Enter genügt. Die Person ist danach dabei. Leeres Feld + Enter oder Zurück schließt es.
- Systemtastatur für „Wofür?“ und „Name“ legt sich auf dem iPhone einfach über die Ziffern. Der Zustand `typing` und die 200-ms-Verzögerung entfallen. Auf Android blendet eine CSS-Regel die Ziffern aus.
- „Fertig“ in „Wofür?“ schließt nur die Tastatur, es speichert nicht.
- **Fehlt etwas**, bleibt der Knopf aktiv. Der Tipp zeigt rechts neben dem Betrag in Orange „Betrag fehlt“, „Betrag prüfen“, „Niemand gewählt“, „Kein Kurs da, bitte Euro eintragen“ oder „Neue Person erst hinzufügen“ (`role="alert"`). Die nächste Eingabe räumt es weg.
- „Speichern“ ist erst nach einer Änderung aktiv.
- Danach zurück zur Gruppe: „47,50 € eingetragen“, „Geändert“, „Ausgabe gelöscht“, jeweils mit „Rückgängig“.
- Betragsfeld bleibt ein echtes `<input inputmode="none">`. Eine unsichtbare Kopie der Ziffern (`.digits i`) gibt ihm die Breite, das ersetzt `field-sizing`.

**Weitere Zustände:** Gleichzeitig geändert: Meldung liegt über den Ziffern, damit der neue Stand lesbar ist. Eintrag weg: „Diesen Eintrag gibt es nicht mehr.“ Gelöscht: „‚Raclette‘ wurde gelöscht.“ mit „Wiederherstellen“. Überweisung: „Finn hat dir 20,00 € überwiesen“, „Abgehakt: Gestern, 19:40“, „Zurücknehmen“.

### 4.5 Abrechnen

- **Oben meine Überweisungen** in einer Karte, grün oder orange wie mein Stand: „Du überweist Anna“, groß der Betrag, rechts „Abhaken“.
- Abgehakt: Der Knopf wird zu „✓ Erledigt“ ohne Fläche, die Zeile wird blasser. Sind alle meine Zeilen erledigt, wird die Karte grau. Noch ein Tipp auf „Erledigt“ nimmt es zurück. Zeilen wechseln nie den Platz.
- **„Die anderen“** als schlichte Liste mit demselben Knopf.
- „Wie kommt das zustande?“ (`<details>`): zuerst „Zusammen 326,40 € ausgegeben“, dann je Person `+221,78 €` / `−18,82 €` / „quitt“, darunter „326,40 € bezahlt, Anteil 84,62 €“.
- Unten „Abrechnung teilen“ als ruhiger Knopf, denn die wichtigste Aktion hier ist Abhaken.
- Nur der Knopf hakt ab, nicht die ganze Zeile. Er sagt mit einem Wort, was passiert.

| Zustand | Darstellung |
|---|---|
| Ich habe keine Zeile | „Du bist quitt“, darunter „Die anderen“ |
| Alles erledigt | „Alle sind quitt“, Zeilen bleiben zurücknehmbar, kein Knopf unten |
| Ausgabe wartet | „Eine Ausgabe wartet noch auf Internet. Abhaken geht erst danach.“ (Mehrzahl und „den Versand“ wie heute), Knöpfe gesperrt |

### 4.6 Gruppenseite

Titel „Gruppe“. Alles offen, nichts klappt auf.

1. Gruppenname als Feld
2. Graue Karte: links QR-Code, rechts „Link teilen“ und „Kopieren“ (Meldung „Link kopiert“)
3. „Wer den Link hat, kann alles sehen und ändern. Er ist auch dein eigener Zugang.“
4. „6 Leute“ (allein „Nur du“), „Zum Umbenennen den Namen antippen.“ Je Zeile der Name als randloses Feld, rechts „Ausblenden“, „Einblenden“ (Name grau) oder bei mir „Nicht du?“ (führt zu „Wer bist du?“)
5. Feld „Neue Person“ mit „Hinzufügen“, darunter „Ausgeblendete fehlen bei neuen Ausgaben. Was offen ist, bleibt offen.“
6. „Mehr“: „Verlauf“, „Als Datei sichern“, „Gruppe löschen“ (fragt nach wie heute)

**Umbenennen:** Sobald der Text vom gespeicherten abweicht, steht rechts „Speichern“ (bei Personen statt „Ausblenden“). Enter tut dasselbe. Leer oder unverändert verlassen stellt den alten Namen wieder her. `base` ist wie heute der Stand beim Fokus.

### 4.7 Verlauf

Nach Tagen, je Zeile ein Satz (`historyText`) und die Uhrzeit. „Wiederherstellen“ nur an der Löschung selbst. Lädt er länger als 300 ms: „Wird geladen …“. Ohne Netz: „Keine Verbindung. Dafür brauchst du Internet.“

### 4.8 Meldung

Schwarze Pille (dunkel: weiß), schwebt über der unteren Leiste und schiebt nichts weg. Beim Eintragen liegt sie über den Ziffern, dort räumt sie jede Eingabe weg. Dauer wie heute: 6 s, mit „Rückgängig“ 10 s.

### 4.9 Desktop

Ab 600 px mit Maus: gleiche Seite, 520 px breit, mittig. Keine Zifferntasten, Betrag hat Fokus, Enter speichert, Knopf steht direkt unter der Auswahl. Knöpfe reagieren auf Hover.

## 5. Bewegung

Nur als Antwort auf einen Tipp: Knopf gibt beim Drücken leicht nach (0,12 s), Schiene wechselt (0,15 s), Karte wird grau (0,25 s), Meldung erscheint (0,2 s), neue Zeile leuchtet (1,8 s). Kein Seitenwechsel-Effekt. Bei `prefers-reduced-motion` alles aus.

## 6. Barrierefreiheit

- Zahler: `role="radiogroup"` mit `radio`. Beteiligte und „Alle“: `aria-pressed`. Abhaken: `role="checkbox"` mit ganzem Satz als `aria-label`.
- Zustand nie nur über Farbe: Haken und Kreis, „Du bekommst“ / „Du zahlst“, `+` und `−`, Text an jedem Fehler.
- Alle Tippflächen mindestens 44 × 44 px. Sichtbarer Fokus: 3 px in `--ink`.
- Meldungen zusätzlich im festen unsichtbaren Bereich, Fokus nach Seitenwechsel auf `h1`, beides wie heute.

## 7. Umsetzung

| Datei | Was sich ändert |
|---|---|
| `style.css` | ersetzen |
| `entry.tsx` | `tool`, `typing`, `noteBlur` und Kacheln raus. Zahler und Beteiligte immer zeichnen. Fußleiste heißt `.pad` |
| `draft.ts` | `press`/`typed` um „ersetzt den ganzen Betrag“ ergänzen, mit Test |
| `group.tsx` | Farbkarte, neue Zeilentexte, „Abrechnen“ in die Karte |
| `settle.tsx` | meine Karte, Knopf statt ganzer Zeile |
| `info.tsx` | Felder direkt in der Zeile, `open`, `rename` und `qr` als Zustände raus |
| `home.tsx` | Karten, eigener Name vorausgefüllt (auch in `Who`) |
| `ui.tsx` | `Sum` ohne Striche. `NoticeBar` bleibt in der Leiste, liegt aber per CSS darüber |
| Symbole | `icon.svg` ersetzen, PNG in 180 und 512 neu erzeugen. `theme-color` bleibt Weiß und Schwarz |

## 8. Was entfällt

- Doppelstriche, gezogene Linien, DIN-Schrift, Kellner- und Bierdeckel-Motiv, Blau und Rot
- Kacheln „Bezahlt von“ / „Für“ und das wechselnde Bedienfeld
- Betrag auf dem Knopf („47,50 € eintragen“), er steht groß darüber
- Zweite Zahl je Listenzeile, der Gesamtbetrag steht im Satz
- „Abrechnen“ in der unteren Leiste, es steht beim Stand
- Aufklappen von Personen, „Umbenennen“, „QR-Code“ und das Feld mit dem Link (dafür „Kopieren“)
- Tipp auf die ganze Zeile beim Abhaken

## 9. Bei der Umsetzung geändert

Nach dem ersten Test auf einem echten iPhone (24.12.2026). Hier gilt dieser Abschnitt, nicht der Prototyp.

- **„Wofür?“ steht ganz unten neben „Eintragen“,** in Reichweite des Daumens. Bei offener Tastatur liegen beide direkt darüber, „Fertig“ ist nicht nötig. Mit „Wofür?“ sind es jetzt 3 Tipps statt 4. Oben steht wie überall ein Titel.
- **Der hohe Knopf neben den Ziffern entfällt.** Bis 632 px Höhe rückt stattdessen der Betrag neben den Zurück-Knopf. 6 Personen passen weiter ab 375 × 550 und 320 × 568.
- **Allein in der Gruppe** entfällt „Wer hat bezahlt?“. Dafür steht dort: „Noch bist du allein. Füge erst die anderen hinzu, sonst zahlst du alles selbst.“ Denn wer später beitritt, übernimmt alte Ausgaben nicht.
- „Du“ steht beim Eintragen immer vorn. „Neue Person“ schließt sich, wenn man das Feld leer verlässt.
- Ist mein eigener Name ausgeblendet, steht auf der Gruppenseite auch bei mir „Einblenden“.
- Desktop: Die Meldung beim Eintragen steht unter dem Knopf, nicht darauf.

### So fühlt sich ein Tipp an (`feel.ts`, ersetzt Abschnitt 5)

- **Jeder Tipp ist sofort zu sehen,** mindestens 120 ms lang: Der Knopf gibt nach und federt zurück. Safari zeigt `:active` auf dem iPhone nicht verlässlich, deshalb setzt die App `data-down` selbst. In Listen erst nach 70 ms, damit beim Wischen nichts blinkt.
- **Ziffern zählen beim Berühren,** nicht erst beim Loslassen, und springen einzeln in den Betrag. Fehlt etwas, schüttelt sich der Betrag.
- **Alles Weitere zur Bewegung** steht in Abschnitt 10.
- **Haptik:** Android über `navigator.vibrate`. Auf dem iPhone liegt Apples Schalter (`<input switch>`) unsichtbar über den Knöpfen, denn nur er gibt einen Tick. Apple kann das jederzeit abschalten, die Knöpfe funktionieren dann einfach ohne. Jeder Knopf braucht `position: relative`, sonst liegt der Schalter über der ganzen Seite und fängt fremde Tipps ab.
- Bei `prefers-reduced-motion` entfällt jede Bewegung. Seiten blenden nur kurz ein.

## 10. Bewegung (`motion.ts`)

Eine Bewegung beantwortet immer eine Frage: Wo kommt das her, wo geht es hin, was hat mein Tipp bewirkt? Was keine Frage beantwortet, bewegt sich nicht.

### Der Raum

| Weg | Bewegung | Bedeutung |
|---|---|---|
| Liste, Gruppe, Abrechnen | Die Farbkarte wandert mit, wächst oder schrumpft. Derselbe Betrag fliegt an seinen neuen Platz. | Es ist dieselbe Gruppe, nur näher. |
| Gruppe ansehen, Verlauf | kurz von rechts, zurück nach links | eine Ebene tiefer |
| Ausgabe eintragen, ändern | Blatt von unten, dahinter tritt die Gruppe zurück | Etwas tun, dann weglegen |
| Neue Gruppe | steigt nur leicht auf | Die Tastatur kommt schon von unten. |

- Was auf beiden Seiten gleich ist, bleibt stehen: Zurück-Pfeil und untere Leiste.
- Zurück führt genau an die Stelle, an der man vorher war.
- Bei Safaris Wischgeste bewegt die App nichts, sonst liefe alles doppelt.

### Nach dem Eintragen, in dieser Reihenfolge

1. Das Blatt gleitet nach unten.
2. Die Liste rückt auseinander, die neue Zeile erscheint in der Lücke.
3. Der Stand zählt zum neuen Wert. Dreht er ins Plus oder Minus, wechselt die Farbe genau bei null.
4. Die Meldung mit „Rückgängig“ erscheint.

### Zwei Kurven, beide aus einer Feder berechnet

- `--spring` schwingt einmal um 6 % über. Nur für das, was der Finger berührt: Knöpfe, Haken, Ziffern, Markierung.
- `--glide` schwingt nicht über. Für Flächen, Seiten und alles, was Platz macht.
- Kommen dauert 260 bis 460 ms, Gehen höchstens 130 ms. Ausnahme ist das Blatt mit 400 ms.

### Kleines

- Ziffern springen einzeln ein, das Eurozeichen gleitet mit. Gelöschte Ziffern verblassen. Wird der Betrag lang, schrumpft er weich.
- „Alle“ läuft als Welle durch die Haken. Einzelne Haken reagieren ohne Verzögerung.
- Kommt etwas hinzu oder fällt weg, gleitet der Rest an seinen Platz (`useGlide`), auch wenn es jemand anderes ausgelöst hat.

### Regeln

- **Nie warten:** Die neue Seite ist sofort da und bedienbar. Die alte bleibt nur als Abbild stehen. Ein neuer Wechsel bricht den laufenden ab.
- Bewegt werden Lage, Größe, Deckkraft, bei der Karte auch Zuschnitt und Farbe. Nie Höhe oder Abstand, das ruckelt.
- Am Rechner gibt es kein Blatt, dort blendet die Seite mit kurzem Weg um.
- Die View Transitions des Browsers sind bewusst nicht im Einsatz: Sie zeigen Bilder statt der echten Seite, schnelle Tipps gingen verloren, und die iPhone-Tastatur öffnete sich nicht mehr von selbst.

## 11. Version

Ganz unten auf der Startseite steht klein „Version 9“, sonst nirgends. Die Zahl ist die Anzahl der Commits. Ein „+“ dahinter heißt: enthält Änderungen ohne Commit.

## 12. Sprachen

Unter der Version stehen „Deutsch“ und „English“ als kleine Nebenaktionen, die gewählte Sprache ohne Unterstrich. Dieses Dokument nennt die deutschen Texte. Alle Texte stehen in `src/app/texts/`.
