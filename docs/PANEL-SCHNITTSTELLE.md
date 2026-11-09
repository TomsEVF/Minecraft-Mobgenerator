# Schnittstelle zum Minecraft Server Panel

Was der Datapack-Generator liefern und lesen muss, damit er mit dem
[Minecraft Server Panel](https://github.com/TomsEVF/minecraft-server-panel) zusammenspielt.
Stand: 8. November 2026 (Panel-Reiter **Export**). Maßgeblich ist der Code im Panel:
`app/lootscan.py` (CSV), `app/worldmap.py` (Kartenbild) und `app/datapacks.py` (ZIP und `panel.json`).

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

## 2. Karte mit Ebenen (Panel → Generator)

Reiter **Export → Karte mit Ebenen**. Ergebnis ist eine ZIP
`karte_<welt>_<dimension>_<JJJJ-MM-TT_hhmmss>.zip` mit einem PNG pro Ebene (8 Bit RGB, Norden
oben, 1/2/4/8 Pixel pro Block). Alle Bilder einer ZIP sind gleich groß und deckungsgleich.

| Datei | Inhalt |
| --- | --- |
| `hoehe.png` | Geländehöhe je Block (Höhenkarte) |
| `00_oberflaeche.png` | Oberfläche, RGB (fehlt, wenn nicht gewählt – z. B. im Nether) |
| `NN_y<oben>_bis_y<unten>.png` | je Schicht ein Bild, RGBA, von oben nach unten nummeriert, z. B. `01_y127_bis_y96.png` |
| `NN_y<oben>_bis_y<unten>_boden.png` | je Schicht das Boden-Y je Block (Höhenkarte) |
| `karte.json` | Bereich, Maßstab, Liste der Ebenen, Kodierung der Höhenkarten |

`karte.json`:

```json
{"dimension": "minecraft:overworld", "x1": -500, "z1": -500, "x2": 500, "z2": 500,
 "pixel_pro_block": 4, "norden": "oben",
 "ebenen": [
   {"datei": "00_oberflaeche.png", "name": "Oberfläche", "ebene": "oberflaeche"},
   {"datei": "01_y127_bis_y96.png", "name": "Y 127 bis 96", "ebene": "schicht", "y_oben": 127, "y_unten": 96,
    "transparent": true, "boden": "01_y127_bis_y96_boden.png"}
 ],
 "hoehe": "hoehe.png",
 "hoehen_kodierung": {"pixel_pro_block": 1, "y": "R * 256 + G - 2048",
   "blau": {"255": "Wert gültig", "0": "nicht erkundet", "64": "Schicht: massiver Fels bis zur Unterkante",
            "128": "Schicht: Luft ohne Boden (Höhle, Schlucht)", "192": "Schicht: über dem Gelände (im Schichtbild durchsichtig)"}},
 "chunks": 4096, "fehlend": 0, "fehler": 0, "erstellt": 1762700000.0}
```

Eine Schicht zeigt den Boden offener Räume zwischen `y_oben` und `y_unten` (einschließlich):
Höhlen, Keller, Dungeons, Räume in Gebäuden. Massiver Fels ist dunkelgrau (58, 54, 52), kein
Boden in der Schicht fast schwarz (14, 14, 20), nicht erkundete Chunks (24, 24, 28).

**Höhenkarten** (`hoehe.png` und `NN_…_boden.png`): verlustfreie PNGs (8 Bit RGB), immer
1 Pixel pro Block, gleicher Bereich wie die Bilder, eigener `minecraft-bounds`-Block mit
`"pixel_pro_block": 1`. Browser lesen PNGs nur mit 8 Bit pro Kanal, deshalb ist die Höhe auf
zwei Kanäle verteilt:

- **Y = R · 256 + G − 2048**
- **Blau** sagt, was dort ist: `255` Wert gültig · `0` nicht erkundet · nur in Boden-Karten:
  `64` massiver Fels bis zur Unterkante · `128` Luft ohne Boden (Höhle, Schlucht unter dem
  Gelände) · `192` über dem Gelände (im Schichtbild durchsichtig). Rot/Grün sind nur bei Blau
  `255` gültig, sonst 0.

`hoehe.png` ist die Geländehöhe: Y des obersten Blocks ohne Laub (Höhenkarte
`MOTION_BLOCKING_NO_LEAVES` aus dem Chunk; fehlt sie, aus den Blöcken berechnet). Eine
`_boden.png` gibt je Pixel das Y des Bodens, den die Schicht zeigt.

**Durchsichtig:** Schichtbilder sind RGBA. Liegt die Unterkante einer Schicht über der
Geländehöhe und gibt es in der Schicht keinen Boden, ist das Pixel durchsichtig (Alpha 0);
ein Boden über dem Gelände (z. B. Laubdach, Baumhaus aus Laub) bleibt sichtbar. Unter dem
Gelände bleibt alles deckend: Fels grau, Höhlenboden farbig, Höhlenluft ohne Boden dunkel –
eine Höhle wird also nie mit „Himmel“ verwechselt. Gitter, Grenze und Loot-Marker sind immer
deckend. In `karte.json` steht bei solchen Schichten `"transparent": true`; fehlt das (alte
Exporte), sind die Schichtbilder RGB.

**Für den Generator:** Ist eine Schicht `"transparent": true`, entfällt das Raten über Farben –
Alpha 0 heißt „über dem Gelände“. Ohne die Kennzeichnung (alte Exporte) das bisherige
Verfahren. Beim Import müssen erhalten bleiben: die Transparenz der Schichtbilder (also nicht
nach JPEG/WebP ohne Alpha wandeln) und die Höhenkarten unverändert (PNG, nicht verkleinern,
nicht glätten – sonst stimmen die Werte nicht mehr). Höhe an Blockposition (x, z):
Pixel `(x - x1, z - z1)` der Höhenkarte, unabhängig vom `pixel_pro_block` der Bilder.
Anwendungen: Y-Höhe beim Überfahren anzeigen (Gelände, in einer Schicht deren Boden), neue
Spawnpunkte/Loot-Stellen auf Bodenhöhe setzen (Gelände-Y + 1 bzw. Boden-Y + 1), zu einer
Loot-Stelle die Schicht mit `y_unten ≤ y ≤ y_oben` vorwählen.

**Koordinaten in jedem Bild:** iTXt-Block mit dem Schlüssel `minecraft-bounds`, Inhalt JSON:

```json
{"dimension": "minecraft:overworld", "x1": -500, "z1": -500, "x2": 500, "z2": 500,
 "pixel_pro_block": 4, "norden": "oben", "ebene": "oberflaeche"}
```

Bei Schichten `"ebene": "schicht", "y_oben": 127, "y_unten": 96`. Ein Bild lässt sich also
auch einzeln (aus der ZIP genommen) richtig platzieren.
`x1`/`z1` = linke obere Bildecke, `x2`/`z2` = rechte untere (Blockkanten, ausschließlich).
Pixel (px, py) zeigt den Block `x = x1 + floor(px / pixel_pro_block)`,
`z = z1 + floor(py / pixel_pro_block)`.

**Empfehlung für den Generator:** die ZIP annehmen, `karte.json` lesen und die Ebenen als umschaltbare Hintergründe anbieten (Spawn-Bereich in Höhe Y → passende Schicht vorwählen). Beim Hochladen eines einzelnen PNG die Chunks durchgehen (8 Byte
Signatur, dann Länge/Typ/Daten/CRC); bei `iTXt` mit Schlüssel `minecraft-bounds` die beiden
Ecken direkt übernehmen und das Einpassen über zwei Punkte überspringen. Aufbau eines
iTXt-Blocks: `Schlüssel \0 Komprimiert(1 Byte) Methode(1 Byte) Sprache \0 Übersetzt \0 Text`
– das Panel schreibt unkomprimiert, Sprache und Übersetzung leer.

**So macht es der Generator:** Karte laden nimmt die ZIP – oder alle Dateien des entpackten
Ordners auf einmal, auch einzelne PNGs – und liest die Koordinaten aus `minecraft-bounds`, sonst
aus `karte.json`. Je Dimension gibt es einen Export; neben der Karte steht ein langer
Höhen-Regler (oben Oberfläche, darunter die Schichten). Die Bilder werden auf höchstens 4096
Pixel Kantenlänge und etwa 2 MB je Ebene verkleinert (WebP mit Alpha, sonst PNG) und in die
Projektdatei eingebettet; die Höhenkarten bleiben unverändert.
In einer Schicht liegt darunter die Oberfläche: Wo die Schicht durchsichtig ist (über dem
Gelände), sieht man sie. Aus den Höhenkarten entsteht je Schicht eine Abdunkelung: Boden unter
dem Gelände (Boden-Y kleiner als Gelände-Y, also etwas darüber), Fels und Höhlenluft werden
dunkel, alles unter freiem Himmel bleibt hell. Wo die Schicht nur Höhlenluft hat (Blau `128`),
schaut die Karte je Block nach unten durch und zeigt die nächste tiefere Schicht mit Boden oder
Fels. Alte Exporte ohne `transparent`: Pixel „kein
Boden“ (14, 14, 20) werden durchsichtig, die Oberfläche darunter leicht abgedunkelt.
Aus den Höhenkarten zeigt die Karte beim Überfahren Gelände-Y und Boden-Y, setzt neue Punkte auf
Boden-Y + 1 (in der Schicht deren Boden, bei Höhlenluft der nächste tiefere; sonst Gelände-Y + 1)
und stellt beim Auswählen einer Loot-Stelle den Regler auf die Schicht mit `y_unten ≤ y ≤ y_oben`.
Wahlweise zeigt die Karte Loot-Stellen und Bereiche nur in der gewählten Schicht. Ein Bild ohne
`minecraft-bounds` wird wie bisher über zwei Punkte eingepasst.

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
    {"name": "Runde starten", "funktion": "pvp_event:start",
     "beschreibung": "Befüllt alle Loot-Stellen und startet den Ablauf",
     "bestaetigen": "Neue Runde starten? Laufende Runde wird beendet."},
    {"name": "Runde stoppen", "funktion": "pvp_event:stop",
     "bestaetigen": "Runde stoppen und alle Event-Mobs entfernen?", "gefaehrlich": true},
    {"name": "Loot befüllen", "funktion": "pvp_event:loot/befuellen"},
    {"name": "Loot leeren", "funktion": "pvp_event:loot/leeren",
     "bestaetigen": "Alle Loot-Stellen leeren?", "gefaehrlich": true},
    {"name": "Burg nachfüllen", "funktion": "pvp_event:loot/kategorie/burg"},
    {"name": "Burg: Welle auslösen", "funktion": "pvp_event:gebiete/burg/ausloesen"}
  ]
}
```

| Schlüssel | Pflicht | Bedeutung | Grenze |
| --- | --- | --- | --- |
| `aktionen` | ja | Liste der Knöpfe in Anzeigereihenfolge | höchstens 20, der Rest wird ignoriert |
| `name` | ja | Beschriftung | 60 Zeichen |
| `funktion` | ja | `namespace:pfad` **ohne** `.mcfunction`; muss als Datei im Datapack liegen | sonst wird der Eintrag ignoriert und das Panel zeigt eine Warnung |
| `beschreibung` | nein | grauer Text neben dem Knopf | 200 Zeichen |
| `bestaetigen` | nein | Rückfrage vor dem Ausführen; ohne sie läuft die Funktion sofort | 200 Zeichen |
| `gefaehrlich` | nein | `true` färbt den Knopf rot | |

Englische Schlüssel (`actions`, `function`, `description`, `confirm`, `dangerous`) werden
ebenfalls gelesen. Die englische Oberfläche des Generators kann also beide schreiben; das
Panel zeigt die Texte so, wie sie in der Datei stehen. Ohne `panel.json` listet das Panel
alle Funktionen des Datapacks zum Ausführen auf.

**Empfohlener Inhalt** (in dieser Reihenfolge): Runde starten, Runde stoppen, Loot befüllen,
Loot leeren, je Kategorie „nachfüllen“, je Gebiet „Welle auslösen“. Interne Funktionen
(`intern/…`, `takt`) gehören nicht hinein.

**So macht es der Generator:** genau diese Knöpfe in dieser Reihenfolge, Schlüssel immer
deutsch, Texte in der Sprache, die in den Datapack-Einstellungen für die Ansagen gewählt ist.
Gibt es mehr als 20 Knöpfe, zeigt die Prüfung vor dem Export eine Warnung.
