# Der MCP-Server: den Generator mit einem Sprachmodell bedienen

Mit dem MCP-Server kann ein Sprachmodell wie Claude dein Projekt lesen und ändern. Du schreibst, was du haben willst
(„In der Wüste sollen Wüstenzombies spawnen“), und das Modell legt Orte, Tags, Loot-Tables, Mobs und Regeln an.

MCP ist die Schnittstelle, über die Sprachmodelle Werkzeuge benutzen. Der Server ist eine einzelne Datei,
`tools/mcp/server.mjs`. Er läuft auf deinem Rechner und wird vom Sprachmodell selbst gestartet und beendet.

- [Einrichten](#einrichten)
- [Zwei Arten zu arbeiten](#zwei-arten-zu-arbeiten)
- [So fragst du](#so-fragst-du)
- [Alle Werkzeuge](#alle-werkzeuge)
- [Die Brücke für Vorschläge](#die-brücke-für-vorschläge)
- [Sicherheit](#sicherheit)
- [Wenn etwas nicht geht](#wenn-etwas-nicht-geht)
- [Technik](#technik)

## Einrichten

Du brauchst **Node ab Version 22** (`node --version` zeigt deine Version) und den Ordner des Generators auf deinem Rechner.
Weitere Pakete sind nicht nötig. Ersetze `/Pfad/zum/Mobgenerator` überall durch deinen Ordner.

### Claude Code

Einmal im Terminal eingeben:

```bash
claude mcp add --scope user mobgenerator -- node "/Pfad/zum/Mobgenerator/tools/mcp/server.mjs"
```

Danach eine neue Sitzung starten. Ob es geklappt hat, zeigt:

```bash
claude mcp list
```

Wieder entfernen:

```bash
claude mcp remove --scope user mobgenerator
```

### Claude Desktop und andere Programme

In die MCP-Einstellungen des Programms eintragen. Bei Claude Desktop ist das die Datei `claude_desktop_config.json`
(Einstellungen → Entwickler → Konfiguration bearbeiten). Danach das Programm ganz beenden und neu starten.

```json
{
  "mcpServers": {
    "mobgenerator": {
      "command": "node",
      "args": ["/Pfad/zum/Mobgenerator/tools/mcp/server.mjs"]
    }
  }
}
```

Findet das Programm `node` nicht, hilft der ganze Pfad als `command`. `which node` zeigt ihn (Windows: `where node`).

## Zwei Arten zu arbeiten

| | Live | Datei |
| --- | --- | --- |
| Was wird bearbeitet? | das Projekt im offenen Generator | eine Projektdatei `*.datapack.json` |
| Browser nötig? | ja | nein |
| Änderungen sehen | sofort auf der Seite | erst, wenn du die Datei im Generator öffnest |
| Rückgängig | mit dem Knopf im Generator oder durch das Modell | durch das Modell |
| Speichern | wie immer im Browser | das Modell muss am Ende speichern |

### Live: im offenen Generator

1. Frag das Sprachmodell: „Verbinde dich mit meinem Generator.“ Es nennt dir einen **Code** und einen **Link**
2. Dann eins von beiden:
   - **Code**: im Generator oben links das Projektmenü öffnen → „Mit Sprachmodell verbinden …“ → Code eingeben
   - **Link**: im Browser öffnen. Der Server liefert den Generator selbst aus und verbindet ihn gleich
3. In der Kopfzeile steht jetzt „Sprachmodell“. Ein Klick darauf zeigt den Stand und trennt die Verbindung

Der Code bleibt gleich. Beim nächsten Mal verbindet sich die Seite von selbst, sobald das Sprachmodell läuft.

> **Achtung beim Link:** Der Browser speichert Projekte je Adresse getrennt. Unter `http://127.0.0.1:8790/` siehst du
> deshalb nicht das Projekt, das du auf der Internetseite oder aus der geöffneten Datei bearbeitet hast. Speichere es dort
> als Datei und öffne sie unter dem Link.

Sind mehrere Generatoren offen, nimmt das Modell den, der zuletzt im Vordergrund war, und bleibt dann dabei. Mit „Nimm den
anderen Tab“ lässt du es wechseln.

### Datei: ohne Browser

Nenne dem Modell den ganzen Pfad: „Öffne `/Users/ich/pvp.datapack.json` und …“. Die Datei bekommst du im Generator über das
Projektmenü. Das Modell kann auch ein leeres Projekt anfangen und einen Welt-Export des Panels hineinladen.

Änderungen stehen erst nach dem Speichern in der Datei. Das Projekt im Browser bleibt davon unberührt.

## So fragst du

Was seit Ende Dezember 2026 neu ist, steht mit Beispielen in [NEUE-FUNKTIONEN.md](NEUE-FUNKTIONEN.md).

Schreib in normalen Sätzen und nenne Orte so, wie sie im Generator heißen. Beispiele:

- „Gib mir einen Überblick: Was fehlt noch, bevor ich exportieren kann?“
- „In der Wüste sollen Wüstenzombies spawnen, höchstens acht je Spieler.“
- „Suche alle Truhen im Schloss unter Y 40 und gib ihnen den Tag Schatzkammer.“
- „Baue eine Loot-Table für eine Schmiede, mittlere Stärke, und fülle damit die Fässer im Dorf.“
- „Erkenne den Raum bei 120 / 64 / -35 und nenne ihn Wachstube.“
- „Lies die Geschichte und schlage Namen für die Räume vor. Ändere noch nichts.“
- „Prüfe das Projekt und schreibe das Datapack nach `/Users/ich/Downloads`.“

Willst du erst mitreden, sag das dazu: „Zeig mir den Plan, bevor du etwas änderst.“ Gefällt dir eine Änderung nicht, reicht
„Mach das rückgängig“.

## Alle Werkzeuge

Du musst sie nicht kennen, das Modell wählt selbst. Die Liste zeigt, was möglich ist.

### Projekt und Verbindung

| Werkzeug | Was es macht |
| --- | --- |
| `verbindung` | Stand und Code zeigen, zwischen Live und Datei wechseln, bei mehreren offenen Generatoren den Tab wählen |
| `projekt_oeffnen` | Projektdatei öffnen oder leeres Projekt anfangen (dann im Modus Datei) |
| `projekt_speichern` | Projekt samt Welt als Datei speichern, auch das aus dem Browser |
| `welt_laden` | Welt-Export des Panels (`welt_….zip`) laden: Gelände, Loot-Stellen, Mobs, Biome. Tags bleiben erhalten. Fehlen Rahmen, Rüstungsständer oder Fahrzeuge, meldet es sie als `fehlende_dinge`: Das Sprachmodell fragt dich, ob das gewollt ist |
| `datapack_exportieren` | fertiges Datapack als ZIP schreiben. Geht nur ohne Fehler |

### Ansehen

| Werkzeug | Was es macht |
| --- | --- |
| `uebersicht` | alles, was im Projekt steckt: Einstellungen, Orte, Tags, Loot-Tables, Mobs, Regeln, offene Punkte |
| `dinge_suchen` | Truhen, Fässer, Rahmen und Mobs der Welt suchen: nach Art, Ort, Tag, Höhe, Umkreis … |
| `lesen` | ein Objekt mit allen Feldern lesen |
| `stelle` | was an einer Stelle ist: Böden, Höhe, Biom, Orte und Dinge in der Nähe |
| `karte_bild` | die Karte als Bild, auch als Schnitt in einer Höhe |
| `pruefen` | dieselbe Prüfung wie vor dem Export |
| `vergleichen` | Kits, Loot, Drops und Wellen nach festen Regeln vergleichen: Punkte, Stufe 1–4, Auffälliges |
| `datapack_lesen` | die Dateien ansehen, die gerade herauskämen |
| `nachschlagen` | Mobs, Items, Biome, Effekte, Verzauberungen, Tränke, Strukturen und Töne der Version suchen |
| `vorlage` | alle Felder und erlaubten Werte einer Art |
| `zeigen` | dir im offenen Generator etwas zeigen (nur Live) |

### Ändern

| Werkzeug | Was es macht |
| --- | --- |
| `schreiben` | Objekte anlegen oder ändern, mehrere auf einmal. Ist eins falsch, wird gar nichts geändert |
| `loeschen` | Objekte löschen. Was noch gebraucht wird, nur mit ausdrücklicher Angabe |
| `tag_zuordnen` | einen Tag an Orte, einzelne Dinge oder alle Treffer einer Suche kleben oder entfernen |
| `raum_erkennen` | einen Innenraum aus dem Welt-Export erkennen, immer auf einer Etage |
| `minecraft_version` | die Minecraft-Version des Projekts ändern |
| `rueckgaengig` | den letzten Schritt zurücknehmen oder wiederholen, **auch deinen eigenen** |

Lesen und schreiben lassen sich: Tags, Bereiche, Räume, Biome, Notizen, Wege, Spawn-Gebiete, Loot-Tables, Mobs, Regeln,
Bausteine, Filter, neue Mobs auf der Karte, Loot-Stellen, Mobs der Welt, die Einstellungen von Runde, Datapack und Karte und die
Geschichte.

## Die Brücke für Vorschläge

Dieselbe Datei hat eine zweite Aufgabe. Die Seite „Geschichte“ und „Loot-Table vorschlagen lassen“ fragen selbst ein Modell,
und ein Browser darf keine Programme starten. Das übernimmt der Server.

Läuft er schon durch dein Sprachmodell, ist nichts zu tun. Sonst startest du ihn allein und lässt das Terminal offen:

```bash
node "/Pfad/zum/Mobgenerator/tools/mcp/server.mjs" --bruecke
```

Er zeigt einen Link mit dem Code. Beenden mit Strg + C. Mehr dazu in der
[README](../README.md#loot-tables-vorschlagen-lassen).

## Sicherheit

- **Nur dein Rechner:** Der Server ist nur unter `127.0.0.1` erreichbar, nicht aus dem Netzwerk
- **Nur mit Code:** Ohne den Code kommt niemand an dein Projekt. Er liegt in `~/.mobgenerator-mcp/schluessel`. Gib ihn und den
  Link nicht weiter. Für einen neuen Code alle Sprachmodelle beenden, die Datei löschen und neu starten
- **Dateien:** Vorhandene Dateien ersetzt der Server nur, wenn das Modell das ausdrücklich angibt. Ausnahme ist die
  Projektdatei, die es selbst geöffnet hat: Speichern ohne anderen Pfad schreibt dorthin. Mach vorher eine Kopie, wenn du
  den alten Stand behalten willst
- **Was der Anbieter sieht:** Alles, was das Modell liest, geht an dessen Anbieter, bei Claude also an Anthropic. Dazu gehören
  Namen und Lage deiner Orte, Loot, Kartenbilder und die Geschichte

## Wenn etwas nicht geht

| Problem | Lösung |
| --- | --- |
| Das Modell kennt den Generator nicht | Eingerichtet? `claude mcp list` prüfen, neue Sitzung starten, Pfad und Node-Version ansehen |
| „Wartet auf das Sprachmodell“ | Der Server läuft nur, solange das Sprachmodell offen ist. Danach verbindet sich die Seite von selbst |
| „Der Code stimmt nicht“ | Das Modell nach dem Code fragen und neu eingeben |
| Safari verbindet sich nicht | Safari sperrt den Weg von einer Internetseite zu deinem Rechner. Den Link vom Modell öffnen |
| „Im Generator ist gerade ein Fenster offen“ | Das Fenster schließen, dann noch einmal fragen |
| „Der Generator im Browser hat nicht geantwortet“ | Der Tab ist zu oder eingeschlafen. Nach vorn holen oder neu laden |
| „Port 8790 ist von einem anderen Programm belegt“ | Anderen Port nehmen, siehe unten |
| Export geht nicht | „Prüfe das Projekt“ sagen. Fehler sperren den Export, Warnungen nicht |
| Änderungen fehlen in der Datei | Im Modus Datei muss das Modell speichern: „Speichere das Projekt.“ |

**Anderer Port:** in der Einrichtung mitgeben und im Generator im Fenster „Mit Sprachmodell verbinden“ unter „Zum ersten Mal
einrichten“ dieselbe Zahl eintragen. War der Server schon eingerichtet, vorher entfernen.

```bash
claude mcp add --scope user mobgenerator -e MOBGENERATOR_PORT=8791 -- node "/Pfad/zum/Mobgenerator/tools/mcp/server.mjs"
```

## Technik

```
Sprachmodell  ⇄  server.mjs  ⇄  offener Generator im Browser   (Live)
                     └────────  Projektdatei                   (Datei)
```

- Mit dem Sprachmodell spricht der Server über stdin und stdout (JSON-RPC, eine Nachricht je Zeile), mit dem Browser über
  HTTP. Die Seite fragt nach dem nächsten Aufruf, führt ihn aus und schickt das Ergebnis zurück
- Die Werkzeuge stehen in `js/kern/api.js` und laufen im Browser und in Node gleich. Ohne Browser lädt
  `tools/mcp/kopflos.mjs` den Generator. Die Werkzeuge für Dateien und Verbindung stehen in `server.mjs`
- Laufen mehrere Sprachmodelle gleichzeitig, hat der erste Server den Port, und die anderen reichen ihre Aufrufe weiter. Endet
  er, übernimmt ein anderer
- Ein Aufruf im Browser darf höchstens 60 Sekunden dauern

| Umgebungsvariable | Standard | Wofür |
| --- | --- | --- |
| `MOBGENERATOR_PORT` | `8790` | Port für den Browser |
| `MOBGENERATOR_ORDNER` | `~/.mobgenerator-mcp` | Ordner mit dem Code |
| `MOBGENERATOR_CLI` | Claude Code, falls vorhanden | eigenes Programm für die Vorschläge |
