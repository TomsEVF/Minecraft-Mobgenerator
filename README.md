# Minecraft Tools – Datapack-Generator für PvP-Welten

Ein Baukasten für PvP-Runden auf Minecraft-Servern: Loot-Tables, Mobs und Spielbausteine einzeln bauen und im
Zusammenbau zu einer Runde verbinden. Heraus kommt ein fertiges **Datapack als ZIP**, das auf jedem Server läuft –
reines Vanilla, ohne Mods oder Plugins.

- **Loot-Tables**: eigene Beute für Truhen, Regale, Töpfe, Mobs, Blöcke, Angeln … grafisch bauen
- **Mobs**: eigene Mobs als Vorlagen (mit Varianten wie „stark“ oder „Boss“) – auch als `/summon`, Spawn-Ei, Spawner oder `.mcfunction`
- **Bausteine**: was zu einem Zeitpunkt passiert – Startplattformen, Countdown, Weltgrenze, Nachrichten, Effekte
- **Ereignisse**: Mob-Spawns und Raids – Vorlagen (Burg-Verteidigung, Dorf-Raid, Hinterhalt, Arena), Wellen aus eigenen und
  normalen Mobs, Zeitleiste, Wellen-Generator für steigende Schwierigkeit, Raid-Bossbar, Auslöser „Glocke läuten“
- **Karte**: Planungswerkzeug – Gebiete zeichnen, Loot-Stellen auf der Karte setzen und zuordnen, Plattformen, Notizen, Zonen und Wege
- **Zusammenbau**: Loot-Stellen mit Kategorien und der Ablauf der Runde – und der Download des Datapacks
- **Einstellungen** (⚙ oben rechts): Projekt speichern und laden, Importe (CSV der Loot-Stellen, Kartenbild, Mob-Vorlage),
  Minecraft-Version, Sprache, Erklärtexte, Farbschema (dunkel, hell, wie das System) und kompakte Ansicht

Reines HTML/CSS/JavaScript, kein Build-Schritt und kein Server nötig: einfach `index.html` im Browser öffnen
(funktioniert auch per Doppelklick und auf GitHub Pages).

> 🎮 **Live**: [tomsevf.github.io/Minecraft-Mobgenerator](https://tomsevf.github.io/Minecraft-Mobgenerator/)

## Unterstützte Versionen

**Minecraft 1.21 bis 26.3** – jede Version einzeln wählbar, für Loot-Tables und Mobs. Der Datapack-Teil (Bausteine,
Zusammenbau) geht **ab 1.21.5**. Alles Erzeugte passt zur gewählten Version:

- Es erscheinen nur Items, Mobs, Biome, Strukturen, Verzauberungen, Tränke und Mob-Optionen, die es in dieser Version gibt.
- Loot-Tables werden im Format der Version geschrieben (Änderungen bei 1.21.4, 26.1, 26.2 und 26.3).
- Mob-Befehle nutzen die Schreibweise der Version, z. B. `equipment:{…}` ab 1.21.5 statt `ArmorItems`/`HandItems`.
- Datapack-Funktionen ebenso: Spielregeln heißen ab 1.21.11 anders (`spawn_mobs` statt `doMobSpawning`), `pvp` gibt es ab 1.21.9,
  Zeiten bei der Weltgrenze sind ab 1.21.11 Ticks. Diese Unterschiede stehen an einer Stelle in `js/datapack/datapack.js` (`DP_VERSION`).
- Die passende `pack.mcmeta` (inkl. `min_format`/`max_format` ab 1.21.9) kommt automatisch ins Datapack.

## So entsteht eine Runde

1. **Loot-Tables** bauen (z. B. „Burg“, „Mine“, „Bücher fürs Regal“)
2. **Mobs** als Vorlagen bauen (z. B. „Burgwache“ mit Variante „Boss“)
3. **Bausteine** anlegen (Startplattformen, Countdown, Weltgrenze, Nachrichten …)
4. Unter **Ereignisse** Spawn-Gebiete mit Wellen anlegen (z. B. aus der Vorlage „Dorf-Raid“)
5. Auf der **Karte** Gebiete zeichnen, Loot-Stellen zuordnen, Startplattformen setzen
6. Im **Zusammenbau**
   - die **Spiel-Einstellungen** festlegen (Teams, Kit, Regeln, Leben und Sieg, Zeitlimit …),
   - Loot-Stellen als CSV importieren und Kategorien zuordnen,
   - Bausteine und Aktionen auf die Zeitleiste ziehen,
   - rechts das Datapack prüfen und als ZIP herunterladen
7. ZIP unentpackt in `world/datapacks/` legen (oder im Minecraft Server Panel hochladen), `/reload`, dann `/function <namespace>:start`

Alles steckt in **einer Projektdatei** (`<namespace>.datapack.json`). Alte `*.lootproject.json` und gespeicherte
Mobs (`*.mob.json`) lassen sich weiter öffnen und werden beim Speichern umgewandelt.

## Was im Datapack entsteht

```text
pvp_event.zip
  pack.mcmeta
  panel.json                               Knöpfe für das Minecraft Server Panel (Minecraft ignoriert sie)
  data/minecraft/tags/function/load.json   Scoreboards anlegen, laufende Runde nach Neustart fortsetzen
  data/<ns>/loot_table/…                   alle Loot-Tables des Projekts
  data/pvp_event/function/
    start / stop                           Runde starten / alles anhalten und aufräumen
    takt                                   Prüfschleife alle 10 Ticks – nur während einer Runde
    loot/befuellen, loot/leeren            alle Kategorien; loot/kategorie/<id> einzeln (auch zum Nachfüllen)
    mobs/<id>, mobs/<id>/<variante>        je Mob-Vorlage eine Funktion
    gebiete/<id>/ausloesen, …/welle_<k>    Spawn-Gebiete und ihre Wellen
    bausteine/<id>                         je Baustein
    ablauf/t_0600, ablauf/e_<ereignis>     Schritte der Zeitleiste
    intern/…                               Rundenende, Aufräumen, Ereignisse
```

- **Zustand** im Scoreboard `<ns>` (Rundenzeit, Wellen, Mob-Zahlen) und `<ns>.s` (Spielerstatus) – ein Neustart mitten
  in der Runde ist kein Problem.
- **Event-Mobs** bekommen Tags (`<ns>`, `<ns>_mob`, `mob_<id>`, `gebiet_<id>`, `welle_<id>_<k>`), damit das Datapack
  sie zählen und am Ende ohne Beute entfernen kann.
- **Chunks** von Spawn-Gebieten bleiben während der Runde per `forceload` geladen; Loot-Stellen in entfernten Chunks
  werden zum Befüllen kurz geladen und danach wieder freigegeben.
- Alle Ansagen (Titel, Chat, Countdown) in der Sprache aus den Datapack-Einstellungen (Deutsch oder Englisch).

## Ereignisse

- **Spawn-Gebiete**: feste Spawnpunkte oder Fläche (Rechteck/Kreis, zufällig auf der Oberfläche), Auslöse-Bereich mit
  Höhe; Auslöser betreten, Nähe, Zeitpunkt, Ereignis, Takt, Glocke oder Knopf; Wellen mit Verzögerung, Abstand, Ansage und
  „nächste Welle“; Belohnung (Kategorie nachfüllen, gesperrte Truhe öffnen, Truhe setzen, Items); Grenzen
  (höchstens gleichzeitig, Mindestabstand, Zurücksetzen).
- **Mobs**: eigene Vorlagen (mit Varianten) und normale Minecraft-Mobs in derselben Welle; normale Mobs bekommen dieselben
  Event-Markierungen (kein Despawn, kein Aufheben von Items)
- **Vorlagen**: Burg-Verteidigung, Dorf-Raid, Hinterhalt in der Mine, Arena (endlos) – Auslöser frei wählbar
- **Zeitleiste**: Wellen als Balken; ziehen verschiebt, rechter Rand ändert den Abstand, Klick wechselt „nächste Welle“
- **Wellen erzeugen**: aus Welle 1 eine Reihe mit mehr Mobs je Welle, stärkerer Variante ab Welle X und Boss am Schluss
- **Raid-Anzeige**: Bossbar mit Welle und verbleibenden Mobs für Spieler im Bereich; Auslöser **Glocke läuten**

## Karte

Ein eigener Bereich zum grafischen Planen, mit Werkzeugen wie in einem Zeichenprogramm:

- **Auswählen**: Klick, Umschalt + Klick, Rechteck oder Lasso aufziehen; Gewähltes verschieben, Flächen über Griffe anpassen
- **Zeichnen**: Rechteck und Kreis als Spawn-Gebiet oder Planungszone, Wege, Notizen, Entfernung messen
- **Punkte**: Loot-Stellen (bleiben beim CSV-Import erhalten), Spawnpunkte und Startplattformen setzen
- **Eigenschaften** der Auswahl rechts: Kategorie zuordnen, ausblenden, Ecken, Team …; mehrere Loot-Stellen auf einmal
- Ebenen ein/aus, Dimension, Legende der Kategorien, Rückgängig/Wiederholen und Tastenkürzel
- Andere Kartenbilder (z. B. aus Xaero's World Map) über zwei Punkte einpassen; ohne Bild ein Koordinatengitter
- **Karten-Export des Panels** (ZIP mit Oberfläche und Schichten): Bilder liegen dank ihrer Koordinaten sofort richtig;
  ein **langer Höhen-Regler** neben der Karte geht Schicht für Schicht nach unten, Loot-Stellen und Bereiche wahlweise nur
  in dieser Höhe oder immer alle. Mit den Höhenkarten des Exports ist in jeder Schicht hell, was unter freiem Himmel
  liegt, und dunkel, was unter Blöcken liegt (Räume in Häusern, Höhlen, Fels); Y unter der Maus, neue Punkte
  automatisch auf Bodenhöhe, eine gewählte Loot-Stelle stellt den Regler auf ihre Schicht
- **Loot-Stellen nach Art**: weit herausgezoomt eine Form je Art, nah das Bild des Blocks; Farbe = Kategorie,
  Legende der Arten in der Seitenleiste
- **Auswahl nach Regel**: z. B. alle Regale, die beim Scan leer waren, nur in einer Höhe oder im sichtbaren Ausschnitt

Notizen, Zonen und Wege werden im Projekt gespeichert, kommen aber nicht ins Datapack.

## Zusammenbau

- **Spiel-Einstellungen** (gelten für die ganze Runde, ab dem Start aktiv): Spielmodus und Teams (Namensschilder,
  Kollision, Präfix), Rundenmodus (Serie mit Punkten), Startausrüstung je Team, Spielregeln mit Schwierigkeit und Hunger,
  Leben/Respawn/Sieg mit Schutz nach dem Respawn, Schutzzeit (PvP später), Zeitlimit mit Sudden Death, Sieger nach
  Kills oder Unentschieden, Anzeige (Seitenleiste, Spielerliste, Restzeit-Bossbar), Belohnung für Kills mit Kopfgeld,
  Ortung (Leuchten oder Gegner-Kompass), verbotene Items, Umgang mit Spielern, die offline gehen (scheiden nach X
  Sekunden aus oder Platz bleibt frei). **Lobby**: solange keine Runde läuft, kommen alle an den Lobby-Punkt, wählen
  per Klick im Chat ein Kit und melden sich bereit; sind alle bereit (mindestens X), startet die Runde nach einem
  Countdown. Alte Projekte, in denen das noch Bausteine waren, werden beim Laden umgestellt.
- **Projekt**: neues Projekt, als Kopie mit eigenem Namespace speichern; Hinweis, wenn der Browser-Speicher voll ist.
- **Loot-Stellen**: CSV mit den Spalten `dimension, x, y, z, block, gruppe, plaetze, inhalt_jetzt, name, uuid, facing`
  (`;` oder `,`, mit oder ohne BOM). Die Spalte `gruppe` bestimmt, wie eine Stelle befüllt wird; fehlt sie, wird das
  aus dem Block abgeleitet. Erneuter Import gleicht über die Koordinaten ab (bei Item-Rahmen zusätzlich über die UUID).
  Kategorien mit Loot-Table, Befüllung wie Vanilla (beim Öffnen) oder sofort, Nachfüllen nach Zeit. Befüllt werden
  Truhen, Fässer, Shulker, Kupfertruhen, Regale, gemeißelte Bücherregale, Töpfe, Öfen (Zutat, Brennstoff, Ergebnis je
  Pool), Braustände (jedes Item in seinen Platz oder ein Pool je Platz), Lagerfeuer (Items springen nach der Garzeit
  heraus), Lesepulte (ein Buch), Plattenspieler (eine Schallplatte), verdächtiger Sand/Kies, Item-Rahmen,
  Rüstungsständer (ein Pool je Platz), Loren und Boote mit Truhe sowie Spender, Werfer, Trichter und Werkzeugbänke. Die Blickrichtung (`facing`) zeigt die Karte als Pfeil. Stellen, die nur Baumaterial sind (z. B.
  Deko-Regale), lassen sich ausblenden – einzeln, per Auswahl, als ganze Art oder alle, die beim Scan leer waren. Sie werden
  nie befüllt und bleiben beim erneuten Import ausgeblendet.
- **Ablauf**: Zeitleiste mit Drag & Drop – Einträge zu Zeitpunkten oder Ereignissen (Welle besiegt, Countdown fertig, Runde gewonnen).
- **Prüfung vor dem Export**: fehlende Loot-Tables oder Mobs, Kategorien ohne Loot-Table, Gebiete ohne Spawnpunkte,
  Wellen ohne Mobs, unpassende Loot-Tables, natürliches Spawnen nicht aus … Fehler blockieren den Export, Hinweise nicht.

## Minecraft Server Panel

Der Generator arbeitet mit dem [Minecraft Server Panel](https://github.com/TomsEVF/minecraft-server-panel) zusammen,
braucht es aber nicht. Die Schnittstelle steht in [`docs/PANEL-SCHNITTSTELLE.md`](docs/PANEL-SCHNITTSTELLE.md):

- **CSV der Loot-Stellen**: aus dem Panel (Datapacks → Loot-Stellen als CSV) oder ohne Panel mit
  `python3 tools/lootscan.py /pfad/zur/welt --groesse 1000 > loot-stellen.csv` (nur Python 3.9+, keine Pakete;
  gleiche Logik wie im Panel – bei Änderungen beide anpassen).
- **ZIP hochladen**: im Panel unter Datapacks → Hochladen. Die ZIP heißt wie der Namespace (`pvp_event.zip`).
- **`panel.json`** in der ZIP: Knöpfe im Panel für Runde starten/stoppen, Loot befüllen/leeren, jede Kategorie
  nachfüllen und jede Welle auslösen (höchstens 20). Schlüssel deutsch, Texte in der Sprache der Ansagen.

## Mobs

- **92 Mobs** mit Spawn-Ei-Bildern, gefiltert nach Version und Kategorie
- **Alle Optionen jedes Mobs** kommen aus den offiziellen NBT-Schemas ([SpyglassMC/vanilla-mcdoc](https://github.com/SpyglassMC/vanilla-mcdoc)) –
  z. B. Beruf und Stufe beim Dorfbewohner, Varianten und Stimmen bei Katze/Wolf/Schwein, Gene beim Panda, Muster beim Tropenfisch,
  Explosionsradius beim Creeper, Körperhaltung beim Rüstungsständer
- Name (Farbe, fett), Leben, Baby, Größe, Blickrichtung, KI, Unverwundbarkeit, Despawn, Tags …
- **Ausrüstung mit Item-Bildern – nur so, wie das Spiel sie zeigt**: Welche Plätze ein Mob hat, ist aus dem Minecraft-Client
  ausgelesen (Render-Ebenen). Zombies bekommen Rüstung und Waffen, Füchse ein Item ins Maul, Wölfe nur Wolfsrüstung,
  Pferde Pferderüstung und Sattel, Lachse gar nichts. Die Item-Auswahl ist je Platz passend gefiltert.
  Jedes Teil mit Verzauberungen, Namen, Beschreibung, Farbe, Rüstungsbesatz, Haltbarkeit und Drop-Chance
- **Attribute nur, wenn der Mob sie hat** – samt Standardwert (auf echten Servern abgefragt)
- Attribute, Effekte, Handelsangebote, Reiter/Reittier, eigenes NBT
- **Truhe mit Loot-Table** für Esel, Maultiere, Lamas und Händlerlamas: der Inhalt wird direkt nach dem Beschwören
  aus einer Loot-Table gewürfelt (als Befehlsfolge oder `.mcfunction`)
- Verzauberungen nur bei Items, die im Spiel verzauberbar sind (nicht bei Pferde-/Wolfsrüstung, Sattel, Teppich …)
- **Drops**: eigene Loot-Table aus dem Loot-Bereich verknüpfen, Drops eines anderen Mobs oder gar keine

## Loot-Tables

- **Mehrere Loot-Tables pro Projekt** in der Liste „Meine Loot-Tables“ – neu anlegen, wechseln, duplizieren, löschen;
  im Mob-Generator direkt als Drops oder Truheninhalt auswählbar
- Alle Items mit Bildern, deutschen bzw. englischen Namen und Suche (findet beide)
- Pools, Gewichte mit Live-Prozentanzeige, Mengen, „Nichts“-Einträge, Item-Tags, verschachtelte Loot-Tables
- Verzauberungen, Namen, Lore, Haltbarkeit, Tränke, Seltenheit, Glanz, Custom Model Data
- 21 Umgebungsbedingungen (Wetter, Tageszeit, Biom, Struktur, Höhe, Werkzeug, Plünderung, Scoreboard …), umkehrbar, UND/ODER
- Testwurf mit Statistik, Vanilla-Vorlagen der gewählten Version, Import vorhandener Loot-Tables
- Eigene Typen für Regal und Braustand (wahlweise ein Pool je Platz), Bücherregal (freie Plätze mit Büchern auffüllen),
  Item-Rahmen, Deko-Topf, Ofen und Rüstungsständer (ein Pool je Platz), Lesepult, Plattenspieler und Lagerfeuer
  (mit Garzeit) – jeweils mit passender Ansicht, Prüfung (passt das hinein?) und `/loot`-Befehlen. Die Item-Auswahl
  zeigt zuerst, was an die Stelle passt (Bücher, Schallplatten, Rüstung für den Platz …), den Rest nur auf Wunsch
- **Gemeißelte Bücherregale** selbst mit bis zu 6 Büchern bestücken (verzaubert, beschrieben mit Titel/Autor/Seiten …)
  und als Block setzen oder als fertig gefülltes Item geben – es sind nur Bücher wählbar, genau wie im Spiel

## Sprache: Deutsch / English

In den Einstellungen (⚙ oben rechts) lässt sich die Oberfläche zwischen **Deutsch** und **English** umschalten. Die Wahl wird im Browser
gespeichert; beim ersten Start richtet sie sich nach der Browsersprache. Übersetzt werden alle Texte, Erklärungen und die
Anleitung – Minecraft-Namen (Items, Mobs, Verzauberungen, Biome …) kommen aus den offiziellen Sprachdateien des Spiels.
Die erzeugten Befehle und JSON-Dateien sind in beiden Sprachen identisch. Was Spieler im Spiel lesen (Ansagen,
Countdown, Siegermeldung), schreibt das Datapack in der Sprache aus den **Datapack-Einstellungen** – unabhängig von der
Sprache der Oberfläche.

Die englischen Texte stehen in `js/sprache/en.js` und `js/sprache/en-datapack.js` (deutscher Text → englische Übersetzung);
fehlt eine Übersetzung, bleibt der deutsche Text stehen. `node tools/sprache/i18n_missing.mjs` listet fehlende Texte,
`python3 tools/sprache/i18n_merge.py datei.json` trägt neue ein. Mit `--unbenutzt` listet das erste Skript
Übersetzungen, deren deutscher Text es nicht mehr gibt; `python3 tools/sprache/i18n_prune.py liste.json` entfernt sie.

## Erklärungen

Eine Schritt-für-Schritt-Anleitung (öffnet sich beim ersten Start), „?“-Knöpfe mit Beispielen an jeder Einstellung
und kurze Erklärtexte, die sich in den Einstellungen (⚙) unter „Erklärtexte“ ausblenden lassen.

## Getestet mit echten Servern

Die erzeugten Befehle, Loot-Tables und Datapacks werden automatisiert auf echten Minecraft-Servern geprüft
(1.21.1 bis 26.3, Datapacks auf 1.21.5, 1.21.11, 26.1.2 und 26.3):

```bash
python3 tools/test_datapack.py pvp_event.zip pvp_event.datapack.json --version 26.3 --java25 /pfad/zu/java
```

Das Skript lädt die offizielle `server.jar`, startet einen Server mit flacher Welt und prüft per RCON: Datapack aktiv
und ohne Ladefehler, `panel.json` gültig, alle Loot-Tables würfelbar, jede Mob-Funktion, Loot-Stellen befüllen und leeren (auch in
entfernten Chunks), Spielregeln und Weltgrenze vor/nach der Runde, Countdown, Spawn-Gebiete mit allen Wellen und
Belohnungen, und dass nach `stop` nichts übrig bleibt (keine Event-Mobs, keine Drops, keine geladenen Chunks).
Dazu die Spiel-Einstellungen: Spielregeln und Schwierigkeit, Teams, Schutzzeit (PvP aus), Restzeit-Bossbar und
Anzeige, und dass nach `stop` alles wie vorher ist. Was echte Spieler braucht (Team-Zuteilung, Kit, Plattformen,
Tod/Respawn, Sieg, Kill-Belohnung, Kompass) wird beim Laden auf Fehler geprüft, aber nicht durchgespielt.

## Daten aktualisieren (neue Minecraft-Version)

Alle Minecraft-Daten stecken in `js/daten/mcdata.js` und `js/daten/mobdata.js`. Sie werden erzeugt mit:

```bash
python3 tools/daten/gen_data.py
```

Für eine neue Version diese in der Liste `VERSIONS` oben in `tools/daten/gen_data.py` ergänzen. Kommt eine Version mit
neuem Datapack-Format dazu, auch die Tabelle `PACK_FORMATS` im Server-Panel nachziehen. Das Skript lädt die Daten von
[misode/mcmeta](https://github.com/misode/mcmeta), die NBT-Schemas von SpyglassMC und die deutsche Sprachdatei von Mojang
(Zwischenspeicher im System-Temp-Ordner) und braucht nur Python 3 und `curl`.
## Ordner und Dateien

```text
index.html                 Seitenstruktur mit allen Bereichen
css/style.css              Design
js/
  main.js                  startet alle Bereiche
  kern/                    i18n.js (Sprache umschalten), projekt.js (Projektmodell, Format 2, Laden/Speichern,
                           alte Dateien umwandeln), csv.js (CSV lesen und abgleichen), zip.js (ZIP ohne Bibliothek),
                           einstellungen.js (Einstellungsfenster, Farbschema, kompakte Ansicht)
  daten/                   mcdata.js, mobdata.js – Minecraft-Daten (erzeugt, nicht von Hand bearbeiten)
  sprache/                 en.js, en-datapack.js – englische Texte
  hilfe/                   hilfe.js, hilfe-datapack.js – Erklärtexte, „?“-Popover, Anleitung
  loot/                    loot.js (Bereich Loot-Tables und gemeinsame Bausteine: Item-Auswahl, Bilder, Versionen),
                           export.js (Loot-Table → JSON, alle Formate), buecherregal.js (Bücherregal-Baukasten)
  mobs/                    mob.js (Bereich Mobs), vorlagen.js (Mob-Vorlagen, Varianten, Mob-Funktionen)
  bausteine/               bausteine.js – Bereich Bausteine
  ereignisse/              ereignisse.js (Bereich: Gebiete, Wellen, Zeitleiste), werkzeuge.js (Vorlagen, Wellen-Generator)
  karte/                   karte.js (Planer: Werkzeuge, Ebenen, Auswahl, Eigenschaften), bild.js (Kartenbild, Einpassen),
                           Karten-Export des Panels mit Schichten
  zusammenbau/             zusammenbau.js (Bereich, Prüfung, Export), spiel.js, loot.js, ablauf.js
  datapack/                datapack.js (Laufzeit-Kern start/takt/stop, Versionsunterschiede, panel.json),
                           loot.js, gebiete.js, bausteine.js, ablauf.js, spiel.js – Datenmodell und Funktionen je Teil
tools/
  lootscan.py              Loot-Stellen einer Welt als CSV (ohne Panel)
  test_datapack.py         Datapacks auf echten Servern prüfen
  daten/                   gen_data.py (Minecraft-Daten erzeugen) mit mcdoc-Parser, Render-Ebenen und Attribut-Abfrage
  sprache/                 i18n_missing.mjs, i18n_merge.py, i18n_prune.py – englische Texte finden, eintragen, aufräumen
docs/
  PANEL-SCHNITTSTELLE.md   CSV, ZIP und panel.json im Zusammenspiel mit dem Server-Panel
```

Die Oberfläche eines Bereichs liegt in seinem Ordner (`loot/`, `mobs/`, `bausteine/`, `ereignisse/`, `karte/`, `zusammenbau/`), was daraus
im Datapack entsteht in `datapack/`. Die Skripte werden in `index.html` in fester Reihenfolge geladen.

Bilder: gerenderte Icons von [mc.nerothe.com](https://mc.nerothe.com), sonst die offiziellen Texturen aus misode/mcmeta.

## Lizenz

MIT
