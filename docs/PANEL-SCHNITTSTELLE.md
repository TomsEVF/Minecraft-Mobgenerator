# Schnittstelle zum Minecraft Server Panel

Was der Datapack-Generator liefern und lesen muss, damit er mit dem
[Minecraft Server Panel](https://github.com/TomsEVF/minecraft-server-panel) zusammenspielt.
Stand: 3. Dezember 2026 (Panel-Reiter **Export**). Maßgeblich ist der Code im Panel:
`app/lootscan.py` (CSV), `app/weltmodell.py` (Welt-Export) und `app/datapacks.py` (ZIP und `panel.json`).

Ohne Panel funktioniert alles genauso: Die CSV kommt dann aus `tools/lootscan.py`, die
Funktionen ruft man per `/function` auf.

---

## 1. CSV der Loot-Stellen (Panel → Generator)

Das Panel (Reiter **Export → Loot-Stellen als CSV**) und `tools/lootscan.py` schreiben
dieselbe Datei.

**Format**

- UTF-8 **mit BOM** (Zeichen `U+FEFF` am Anfang), damit Excel und Numbers Umlaute richtig zeigen
- Trennzeichen `;`, Zeilenende `\n`, Kopfzeile immer vorhanden
- Felder mit `;` oder `"` werden nach CSV-Regeln in `"` gesetzt (nur bei `name` denkbar)

```
dimension;x;y;z;block;gruppe;plaetze;inhalt_jetzt;name;uuid;facing
minecraft:overworld;3;64;5;minecraft:chest;behaelter;27;2;Schatz;;north
minecraft:overworld;4;70;6;minecraft:shelf;regal;3;1;;;east
minecraft:overworld;5;64;8;minecraft:chiseled_bookshelf;buecherregal;6;0;;;west
minecraft:overworld;9;64;2;minecraft:campfire;lagerfeuer;4;0;;;south
minecraft:overworld;10;64;2;minecraft:armor_stand;ruestungsstaender;6;2;;00000005-0000-0006-0000-000700000008;west
minecraft:overworld;1;65;1;minecraft:item_frame;rahmen;1;1;;00000001-0000-0002-0000-000300000004;south
```

**Neu seit dem ersten Stand:** Spalte `facing` (immer die letzte), Gruppen `lagerfeuer`,
`lesepult`, `plattenspieler`, `ruestungsstaender`, `fahrzeug`. Spalten über den Namen in der
Kopfzeile lesen, nicht über die Position.

| Spalte | Inhalt |
| --- | --- |
| `dimension` | `minecraft:overworld`, `minecraft:the_nether`, `minecraft:the_end` (eigene Dimensionen als `namespace:pfad`) |
| `x`, `y`, `z` | Blockkoordinaten, ganze Zahlen. Bei Item-Rahmen der Block, in dem der Rahmen hängt |
| `block` | ID des **Blockobjekts** bzw. der Entity, nicht unbedingt des Blocks (siehe unten) |
| `gruppe` | Art der Befüllung, siehe Tabelle |
| `plaetze` | Anzahl der Plätze (`0` bei Archäologie) |
| `inhalt_jetzt` | belegte Plätze beim Durchsuchen (Rahmen, Topf, Archäologie: 0 oder 1) |
| `name` | eigener Name als einfacher Text (z. B. vom Amboss), sonst leer |
| `uuid` | nur bei Entities (`rahmen`, `ruestungsstaender`, `fahrzeug`): UUID mit Bindestrichen, sonst leer |
| `facing` | Blickrichtung, siehe unten; leer, wenn der Block keine hat |

**Werte von `gruppe`**

| `gruppe` | `block`-Werte | `plaetze` | Im Export standardmäßig |
| --- | --- | --- | --- |
| `behaelter` | `chest`, `trapped_chest`, `barrel`, alle `*_shulker_box` und `shulker_box`, alle `*copper_chest` (auch `waxed_…`) | 27 | ja |
| `regal` | `shelf` (das Blockobjekt aller Holz-Regale heißt so; die Holzart steht nicht in der CSV) | 3 | ja |
| `buecherregal` | `chiseled_bookshelf` | 6 | ja |
| `topf` | `decorated_pot` | 1 | ja |
| `ofen` | `furnace`, `blast_furnace`, `smoker` | 3 | ja |
| `braustand` | `brewing_stand` | 5 | ja |
| `lagerfeuer` | `campfire`, `soul_campfire` | 4 | ja |
| `lesepult` | `lectern` (nimmt nur Bücher) | 1 | ja |
| `plattenspieler` | `jukebox` (nimmt nur Schallplatten) | 1 | ja |
| `archaeologie` | `brushable_block` (seltsamer Sand **und** Kies – das Blockobjekt unterscheidet sie nicht) | 0 | ja |
| `rahmen` | `item_frame`, `glow_item_frame` (Entities, mit `uuid`) | 1 | ja |
| `ruestungsstaender` | `armor_stand` (Entity, mit `uuid`; Plätze: Kopf, Brust, Beine, Füße, Haupt- und Zweithand) | 6 | ja |
| `fahrzeug` | `chest_minecart` (27), `hopper_minecart` (5), alle `*_chest_boat` und `bamboo_chest_raft` (27) – Entities, mit `uuid` | je Fahrzeug | ja |
| `redstone` | `dispenser` (9), `dropper` (9), `hopper` (5), `crafter` (9) | je Block | **nein** (abwählbar, damit Redstone-Bauten nicht geleert werden) |

Alle `block`-Werte mit `minecraft:` davor. Endertruhen (gehören den Spielern) und Schilder
stehen nie in der CSV.

**Werte von `facing`**

| Woher | Werte | Gilt für |
| --- | --- | --- |
| Blockzustand `facing` | `north`, `south`, `east`, `west`, bei manchen auch `up`, `down` | Truhen, Kupfertruhen, Fass, Shulkerkiste, Regal, gemeißeltes Bücherregal, Deko-Topf, Öfen, Lagerfeuer, Lesepult, Spender, Werfer, Trichter |
| Blockzustand `orientation` | zwei Teile, z. B. `up_east` = zeigt nach oben, Oberseite nach Osten | Werkzeugbank (`crafter`) |
| Entity `Facing` | die Richtung, in die das Bild zeigt (weg von der Wand) | Item-Rahmen |
| Entity `Rotation` (gerundet) | `north`, `south`, `east`, `west` | Rüstungsständer |
| leer | – | Braustand, Plattenspieler, seltsamer Sand/Kies, Loren, Boote |

Beim gemeißelten Bücherregal sind die 6 Plätze von der Vorderseite (`facing`) aus gezählt:
oben links bis unten rechts.

Ab Minecraft 26.x steht ein Block im Standardzustand nur als Name in der Palette des Chunks –
`facing` ist dann der Standardwert des Blocks (meist `north`, Shulkerkiste `up`, Trichter `down`).

**Was das Panel filtert**

- In der Oberwelt nur Stellen innerhalb der Weltgrenze (beim Durchsuchen gelesen).
- Nether und End nur, wenn angehakt; dort ohne Bereichsgrenze.
- Welche Gruppen in die Datei kommen, wählt man beim Export.

**Empfehlung für den Generator**

- BOM entfernen, `;` und `,` als Trennzeichen akzeptieren (Excel speichert je nach Land anders).
- Die Art der Befüllung aus `gruppe` nehmen; fehlt die Spalte oder ist der Wert unbekannt,
  wie bisher aus `block` ableiten und einen Hinweis zeigen.
- Abgleich bei erneutem Import über `dimension` + `x` + `y` + `z`; bei `rahmen` zusätzlich
  über `uuid`, weil an einem Block mehrere Rahmen hängen können.
- `uuid` direkt als Ziel verwenden: `loot replace entity 00000001-0000-0002-0000-000300000004 contents loot …`
  (Rahmen) bzw. `armor.head`, `weapon.mainhand` … (Rüstungsständer) und `container.0` … (Loren, Boote).
- Loren und Boote können sich bewegen: Ihre Koordinaten gelten zum Zeitpunkt der Suche, die
  `uuid` bleibt.

**So macht es der Generator:** Art aus `gruppe`, sonst aus `block` (mit Hinweis). `facing`
erscheint auf der Karte als Pfeil; Lesepulte brauchen es zum Befüllen (der Blockzustand
`has_book` muss mit), fehlt es, prüft das Datapack alle vier Richtungen. Alle Gruppen werden
befüllt: `plattenspieler` mit einer Schallplatte (sie spielt sofort), `fahrzeug` über die UUID mit
dem Entity-Typ aus `block` (Trichterlore mit 5 Plätzen). Deko-Töpfe füllt das Datapack über einen
unsichtbaren Helfer und `data modify` – ein per `/loot replace` gesetztes Topf-Item speichert
Minecraft nicht, nach dem Entladen des Chunks wäre es weg (auf 1.21.5 und 26.3 geprüft).

---

## 2. Welt-Export (Panel → Generator)

Reiter **Export → Welt für den Datapack-Generator** (Panel: `app/weltmodell.py`, auch auf der
Kommandozeile: `python3 -m app.weltmodell WELT ZIEL.zip [--bereich X1 Z1 X2 Z2] [--y VON BIS]`).
Ergebnis ist eine ZIP `welt_<welt>_<JJJJ-MM-TT_hhmmss>.zip`, nur Oberwelt. Für 1000 × 1000 Blöcke
etwa 10–30 Sekunden und 2–10 MB.

| Datei | Inhalt |
| --- | --- |
| `modell.json` | `app`, `format` (1), `art: "weltmodell"`, `welt`, `dimension`, Bereich `x1 z1 x2 z2` (x2/z2 ausschließlich), `y_min`, `y_max`, `kachel` (128), `kacheln` (Liste `"<tx>_<tz>"`), `klassen`, `chunks`, `fehlend`, `fehler`, `loot`, `entities`, `weltgrenze` (`{size, x, z}` oder null), `erstellt` (Unix-Zeit) |
| `palette.json` | Blockzustände: `{ id, klasse, farbe: [r, g, b], zustand? }`. Eintrag 0 ist Luft |
| `kacheln/<tx>_<tz>.bin` | 128 × 128 Säulen ab Block `tx·128`, `tz·128`, Zeile für Zeile (z, dann x) |
| `loot.csv` | wie Abschnitt 1 |
| `entities.json` | alle Entities der Oberwelt im Bereich |
| `biome.json` | *optional:* `{ zelle: 4, palette: ["minecraft:plains", …] }` |
| `biome/<tx>_<tz>.bin` | *optional:* Biome je Kachel, siehe unten |

**Säule:** uint16 Anzahl Läufe, dann je Lauf uint16 Länge und uint16 Palette-Index, von `y_min`
aufwärts, little-endian. Die Längen ergeben zusammen `y_max − y_min`. Anzahl 0 = keine Daten
(Chunk fehlt oder liegt außerhalb des Bereichs).

**Biome (optional, ältere Exporte enthalten sie nicht):** Minecraft speichert Biome in Zellen von 4 × 4 × 4 Blöcken. Je
Kachel aus `modell.json` gibt es eine Datei `biome/<tx>_<tz>.bin` mit 32 × 32 Säulen (128 / `zelle`), Zeile für Zeile (z, dann x),
im selben Format wie oben: uint16 Anzahl Läufe, dann je Lauf uint16 Länge und uint16 Palette-Index, little-endian. Die
Längen zählen Zellen, nicht Blöcke, aufwärts ab `y_min` (durch 4 teilbar), zusammen `(y_max − y_min) / 4`, aufgerundet. Der Index zeigt in
`palette` von `biome.json`; Anzahl 0 = keine Daten. `format` bleibt 1. Fehlen die Dateien, geht alles andere wie bisher: Das
Datapack erkennt Biome im Spiel selbst, nur auf der Karte sind sie nicht zu sehen und Loot-Tags an Biomen treffen nichts.

**Klassen:** `luft`, `fest`, `fluessig`, `laub`, `glas`, `deko` (Gras, Blumen, Fackeln, Schilder –
man geht hindurch), `halb` (Stufen, Treppen, Truhen, Betten, Teppich), `hoch` (Zäune, Mauern),
`tuer` (Türen, Falltüren, Zauntore), `leiter` (Leitern, Ranken, Gerüst). Läufe der Klassen `luft`,
`fest`, `fluessig`, `laub` und `glas` fassen verschiedene Blöcke zusammen und nennen den
obersten (seine Farbe gilt für den Boden). Bei den übrigen Klassen bleibt jeder Zustand
(`facing`, `half`, `open`, `type`, `hinge`, `part`, `axis`, `shape`, `attachment`, `hanging`, `layers`)
erhalten – z. B. für Türen als Raumgrenzen.

**Entity:** `{ uuid, typ, x, y, z, yaw, pitch, name, tags, persistent, ausruestung, leben?, reiter?, snbt }`.
`snbt` sind die vollständigen Daten ohne UUID, Position, Bewegung und Laufzeitwerte (Brain, Fallhöhe …),
direkt für `summon <typ> <x> <y> <z> <snbt>`.
Der Generator nutzt die Entities für den **Mob-Plan** (`js/welt/mobs.js`): Entscheidungen hängen an der `uuid`
(die Befehle im Datapack sprechen das Original über die UUID an), „jede Runde neu“ beschwört eine Kopie aus `snbt`.
Fehlt eine `uuid` oder die Position, erscheint die Entity nicht in der Liste. Entities mit dem Tag `<ns>` oder
`<ns>_…` (eigene Event-Mobs), Items, Geschosse und Spieler blendet der Generator aus.

**So macht es der Generator** (`js/welt/modell.js`): Die ZIP wird in IndexedDB und – Base64 – in der
Projektdatei (`welt.modellZip`) abgelegt; im Browser-Speicher steht nur eine Kurzinfo (`welt.modell`).
`loot.csv` wird wie eine CSV abgeglichen (Tags bleiben). Die Karte zeichnet je Höhe einen
**Schnitt**: Von der Schnitthöhe abwärts zeigt sie je Säule den ersten Boden (Block, auf dem man
stehen kann, mit freiem Block darüber); überdacht (Höhlen, Räume) etwas dunkler, tiefer als die
eingestellte Tiefe dunkel. „Oberfläche“ zeigt das Gelände von oben mit Relief. Neue Punkte rasten
auf den Boden unter der Schnitthöhe ein (zwei Blöcke frei darüber).

---

## 3. Datapack-ZIP (Generator → Panel)

Das Panel (Reiter **Datapacks → Hochladen**) prüft jede ZIP, bevor es sie installiert.

| Regel | Grenze |
| --- | --- |
| `pack.mcmeta` ganz oben in der ZIP | liegt alles in **einem** Unterordner, packt das Panel flach um |
| Dateigröße | höchstens 20 MB, entpackt höchstens 100 MB |
| Anzahl Dateien | höchstens 5000 |
| Pfade | keine absoluten Pfade, kein `..`, keine `\` |
| Inhalt | mindestens ein Ordner unter `data/` |
| Format | `min_format`/`max_format` (ab 1.21.9) oder `pack_format` (+ `supported_formats`) |

**Format-Prüfung:** Das Panel liest die Version des Servers und vergleicht sie mit dieser
Tabelle (aus `js/daten/mcdata.js` übernommen):

| Version | Format |
| --- | --- |
| 1.21.5 | 71 |
| 1.21.6 | 80 |
| 1.21.7, 1.21.8 | 81 |
| 1.21.9, 1.21.10 | 88 |
| 1.21.11 | 94.1 |
| 26.1 – 26.1.2 | 101.1 |
| 26.2 | 107.1 |
| 26.3 | 121 |

Passt das Format nicht, installiert das Panel nur, wenn „Trotzdem installieren“ angehakt ist.
Kommt eine neue Version dazu, muss die Tabelle in `app/datapacks.py` (`PACK_FORMATS`)
nachgezogen werden.

**Dateiname:** Das Panel macht aus dem Upload-Namen einen sicheren Namen (nur `A–Z a–z 0–9 _ . + -`,
Rest wird `_`) und speichert unter `<welt>/datapacks/<name>.zip`. Minecraft kennt das Pack dann
als `file/<name>.zip`. Eine ZIP mit gleichem Namen ersetzt die alte. Vorschlag: der Generator
nennt die ZIP nach dem Namespace, z. B. `pvp_event.zip`.

**Nach dem Installieren:** `reload`, danach `datapack enable "file/<name>.zip"`, falls
Minecraft das Pack nur als verfügbar meldet. Fehler und Warnungen aus dem Server-Log, die
Loot-Tables, Funktionen oder Datapacks betreffen, zeigt das Panel oben auf der Seite an.

---

## 4. `panel.json` (Knöpfe im Panel)

Liegt ganz oben in der ZIP, neben `pack.mcmeta`. Minecraft ignoriert sie.

```json
{
  "aktionen": [
    {"name": "Runde starten", "funktion": "pvp_event:start", "gruppe": "Runde",
     "beschreibung": "Startet die Runde und ihre Regeln",
     "bestaetigen": "Neue Runde starten? Laufende Runde wird beendet."},
    {"name": "Runde stoppen", "funktion": "pvp_event:stop",
     "bestaetigen": "Runde stoppen und alle Event-Mobs entfernen?", "gefaehrlich": true},
    {"name": "Loot befüllen", "funktion": "pvp_event:loot/befuellen"},
    {"name": "Loot leeren", "funktion": "pvp_event:loot/leeren",
     "bestaetigen": "Alle Loot-Stellen leeren?", "gefaehrlich": true},
    {"name": "Burg nachfüllen", "funktion": "pvp_event:loot/kategorie/burg"},
    {"name": "Burg: Welle auslösen", "funktion": "pvp_event:gebiete/burg/ausloesen"},
    {"name": "Alarm", "funktion": "pvp_event:regeln/r12/ausloesen", "beschreibung": "per Knopf im Panel → Titel „Alarm!“, Ton …"},
    {"name": "Mob-Plan anwenden", "funktion": "pvp_event:mobplan/welt", "beschreibung": "Mobs der Welt einmal ändern …"}
  ]
}
```

| Schlüssel | Pflicht | Bedeutung | Grenze |
| --- | --- | --- | --- |
| `aktionen` | ja | Liste der Knöpfe in Anzeigereihenfolge | höchstens 200, der Rest wird ignoriert (Panels vor Dezember 2026: 20) |
| `name` | ja | Beschriftung | 60 Zeichen |
| `funktion` | ja | `namespace:pfad` **ohne** `.mcfunction`; muss als Datei im Datapack liegen | sonst wird der Eintrag ignoriert und das Panel zeigt eine Warnung |
| `beschreibung` | nein | grauer Text neben dem Knopf | 200 Zeichen |
| `bestaetigen` | nein | Rückfrage vor dem Ausführen; ohne sie läuft die Funktion sofort | 200 Zeichen |
| `gruppe` | nein | Überschrift, unter der das Panel den Knopf einsortiert; ab 13 Knöpfen sind alle Gruppen außer der ersten zugeklappt | 40 Zeichen |
| `gefaehrlich` | nein | `true` färbt den Knopf rot | |

Englische Schlüssel (`actions`, `function`, `description`, `confirm`, `group`, `dangerous`) werden
ebenfalls gelesen. Die englische Oberfläche des Generators kann also beide schreiben; das
Panel zeigt die Texte so, wie sie in der Datei stehen. Ohne `panel.json` listet das Panel
alle Funktionen des Datapacks zum Ausführen auf.

**Empfohlener Inhalt** (in dieser Reihenfolge): Runde starten, Runde stoppen, Loot befüllen,
Loot leeren, je Loot-Tag „nachfüllen“, je Gebiet „Welle auslösen“. Interne Funktionen
(`intern/…`, `takt`) gehören nicht hinein.

**So macht es der Generator:** genau diese Knöpfe in dieser Reihenfolge, Schlüssel immer
deutsch, Texte in der Sprache, die in den Datapack-Einstellungen für die Ansagen gewählt ist.
Die Gruppen heißen Runde, Loot, Mobs, Regeln, Gebiete und Test. Beim Export lässt sich jeder Knopf
abwählen („Knöpfe im Server-Panel“); im Projekt stehen die abgewählten in `datapack.panelOhne`. Gibt es
mehr als 200 Knöpfe, zeigt die Prüfung eine Warnung. Sind die Test-Hilfen eingeschaltet, kommen am
Ende Test-Knöpfe dazu (`test/an`, `test/aus`, `test/regel/<id>`). Ein älteres Panel kennt `gruppe`
nicht und zeigt nur die ersten 20 Knöpfe – deshalb steht das Wichtigste vorn.
