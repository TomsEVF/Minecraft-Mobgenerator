# Neue Funktionen und wie du sie mit dem Sprachmodell benutzt

Diese Anleitung beschreibt die 16 Neuerungen vom 27. Dezember 2026: was sie tun, wo sie im Generator stehen, was du dem
Sprachmodell sagen kannst und wie der Aufruf dahinter aussieht. Wie du den MCP-Server einrichtest und verbindest, steht in
[MCP-SERVER.md](MCP-SERVER.md).

> **Zuerst neu starten:** Ein MCP-Server, der schon lief, kennt die neuen Felder nicht. Beende das Sprachmodell ganz und
> starte es neu. Arbeitest du live im Browser, lade auch die Seite des Generators neu.

- [So liest du die Beispiele](#so-liest-du-die-beispiele)
- [Übersicht](#übersicht)
- [Spielablauf](#spielablauf): Tod, Kits, Regeln, Leben, Tageszeit
- [Monster und Items](#monster-und-items): Bosse, Teams, Tränke, Schaden, Bücher
- [Orte](#orte): Ortsname, Spawnplätze
- [Prüfung und Panel](#prüfung-und-panel): eigenes NBT, kaputte Befehle, Knöpfe
- [Alles zusammen: ein Auftrag](#alles-zusammen-ein-auftrag)
- [Wenn etwas nicht geht](#wenn-etwas-nicht-geht)

## So liest du die Beispiele

Unter „**Sag zum Beispiel**“ steht ein Satz, der reicht. Das Sprachmodell sucht sich die Felder selbst zusammen. Der Block
darunter zeigt, was es an das Werkzeug `schreiben` schickt. Du brauchst ihn nur, wenn du nachsehen oder genau vorgeben willst.

Vier Regeln gelten für jeden Aufruf von `schreiben`:

- **Ganz oder gar nicht:** Ist ein Eintrag falsch, wird nichts geändert
- **Objekte werden ergänzt:** Nur genannte Felder ändern sich, der Rest bleibt
- **Listen werden ersetzt:** Wer `kits` schreibt, ersetzt alle Kits. Zum Hinzufügen gibt es `anhaengen`
- **Namen genügen:** Orte, Mobs und Loot-Tables lassen sich über ihren Namen ansprechen

Alle Felder und erlaubten Werte zeigt das Werkzeug `vorlage`, zum Beispiel mit `{ "art": "regel" }`. IDs von Mobs, Items,
Effekten, Tränken und Tönen findet `nachschlagen`.

Die Beispiele bauen aufeinander auf: Orte und Mobs aus einem Abschnitt kommen in späteren wieder vor. Die Koordinaten sind
ausgedacht.

## Übersicht

| Nr. | Neu | Im Generator | Art und Feld für `schreiben` |
| --- | --- | --- | --- |
| 1 | Tod nach Ursache | Runde → Ablauf, Kampf → Leben, Respawn & Sieg | `spiel`: `sieg.spielerTod`, `sieg.kampfSek` |
| 2 | Kit nur nach dem Respawn | Runde → Ablauf, Kit | `spiel`: `kits[].wann` |
| 3 | Neue Auslöser für Regeln | Runde → Regeln, Zeile „Wenn“ | `regel`: `wenn.art` |
| 4 | Kitwahl als Fenster | Runde → Ablauf, Lobby und Kit | `spiel`: `lobby.kitFenster`, `kits[].info` |
| 5 | Leben ändern | Runde → Regeln, Zeile „Dann“ | `regel`: `dann[].art` = `leben` |
| 6 | Tageszeit nur beim Start | Runde → Spielmodus und Spielregeln | `spiel`: `regeln.tageszeit` |
| 7 | Bosse mit Lebensleiste | Mob → Im Datapack | `mob`: `event.boss` |
| 8 | Teams für Mobs | Mob → Im Datapack | `mob`: `event.team` |
| 9 | Tränke in Kits und bei Händlern | Item anklicken | `potion` am Item |
| 10 | Gesamtschaden mit Waffe | Mob → Attribute | `mob`: `mob.schadenGesamt` |
| 11 | Bücher mit Text | Loot-Table → Item anklicken | `title`, `author`, `pages` am Eintrag |
| 12 | Ortsname beim Betreten | Runde → Spielmodus und Spielregeln, Anzeige. Gefahr: Ort auf der Karte | `karte`: `ortsname`, am Ort `gefahr` |
| 13 | Mehr Spawnplätze | Karte, Ort anklicken | am Ort `plaetzeZahl` |
| 14 | Eigenes NBT repariert | Mob → Eigenes NBT | `mob`: `mob.extra` |
| 15 | Kaputte Befehle werden erkannt | beim Export | Werkzeug `pruefen` |
| 16 | Bis zu 200 Knöpfe im Panel | Datapack exportieren | `datapack`: `panelOhne` |

## Spielablauf

### 1. Tod nach Ursache

Wer von einem Spieler getötet wird, kann sofort ausscheiden, während Monster und Unfälle nur ein Leben kosten.

Dazu gehört die **Kampf-Frist**: Trifft dich ein Spieler und du stirbst kurz darauf an einem Sturz oder Monster, zählt das
trotzdem als Tod durch ihn. So entkommt niemand durch einen Sprung in die Lava.

**Sag zum Beispiel:** „Jeder hat 3 Leben. Wer von einem Spieler getötet wird, ist sofort raus. Stirbt jemand bis zu 15
Sekunden nach einem Treffer, zählt das auch.“

```json
{ "aenderungen": [
  { "art": "spiel", "daten": { "sieg": { "an": true, "leben": 3, "spielerTod": "raus", "kampfSek": 15 } } }
] }
```

| Feld | Werte |
| --- | --- |
| `leben` | Leben je Spieler |
| `spielerTod` | `leben` = jeder Tod kostet ein Leben (wie bisher), `raus` = Tod durch Spieler scheidet aus |
| `kampfSek` | Sekunden nach dem letzten Treffer, `0` = keine Frist. Wirkt nur zusammen mit `raus` |

### 2. Kit nur nach dem Respawn

Ein Kit kann ein reines Notpaket sein. Es kommt erst nach einem Tod und nicht schon beim Start.

**Sag zum Beispiel:** „Lege ein Notpaket an, das es nur nach dem Respawn gibt: Holzschwert und 5 Brote.“

```json
{ "aenderungen": [
  { "art": "spiel", "anhaengen": { "kits": [
    { "wann": "respawn", "titel": { "de": "Notpaket", "en": "Emergency kit" },
      "items": ["wooden_sword", { "id": "bread", "count": 5 }] }
  ] } }
] }
```

`wann` kennt `start` (nur beim Start), `beides` und `respawn`. Das Notpaket braucht mehr als ein Leben, sonst steigt niemand
wieder ein, und die Prüfung warnt.

### 3. Neue Auslöser für Regeln

Eine Regel sagt: Wenn das passiert, dann das. Fünf Auslöser sind neu:

| `wenn.art` | Löst aus, wenn … | Weitere Felder in `wenn` |
| --- | --- | --- |
| `tod` | ein Spieler stirbt | `durch`: leer = egal, `spieler`, `monster` (auch Unfälle) |
| `kill` | ein Spieler einen anderen tötet | – |
| `benutzt` | ein Spieler ein Item benutzt | `item`, `itemName` (nur mit diesem Namen), `verbrauchen` |
| `mobtot` | ein bestimmter Mob tot ist | `mob` und `variante`, oder `vanilla` |
| `ende` | die Runde endet oder gestoppt wird | – |

Neu ist auch, wen eine Aktion trifft. `wer` kennt `alle`, `ort` (alle am Ort), `ausloeser` und `andere` (alle außer dem
Auslöser). Der Auslöser ist, wer gestorben ist, getötet oder das Item benutzt hat.

**Sag zum Beispiel:** „Wer das Ziegenhorn ‚Späherhorn‘ benutzt, lässt alle anderen 10 Sekunden leuchten. Danach ist das Horn
weg.“

```json
{ "aenderungen": [
  { "art": "regel", "daten": {
    "name": "Späherhorn",
    "wenn": { "art": "benutzt", "item": "goat_horn", "itemName": "Späherhorn", "verbrauchen": true },
    "dann": [{ "art": "effekt", "effekt": "glowing", "sekunden": 10, "wer": "andere" }],
    "wieOft": { "art": "immer", "abkuehlung": 30 }
  } }
] }
```

`wieOft` ist ohne Angabe `einmal`, die Regel löst dann nur einmal je Runde aus. Für alles, was öfter passieren soll, muss dort
`immer` stehen.

**Sag zum Beispiel:** „Wenn ein Spieler durch ein Monster stirbt, soll nur er die Nachricht ‚Pass besser auf!‘ sehen.“

```json
{ "aenderungen": [
  { "art": "regel", "daten": {
    "name": "Monstertod",
    "wenn": { "art": "tod", "durch": "monster" },
    "dann": [{ "art": "nachricht", "form": "chat", "wer": "ausloeser", "text": { "de": "Pass besser auf!", "en": "Be more careful!" } }],
    "wieOft": { "art": "immer" }
  } }
] }
```

`mobtot` zählt nur Mobs, die das Datapack selbst beschworen hat. Ein Beispiel steht bei den [Bossen](#7-bosse-mit-lebensleiste).

### 4. Kitwahl als Fenster

In der Lobby öffnet sich ein Fenster: je Kit ein Bild, der Name und eine Beschreibung. Darunter stehen die Knöpfe. Wer es
schließt, öffnet es über den Link im Chat wieder.

Das Fenster braucht Minecraft **1.21.6** oder neuer. In älteren Versionen steht die Auswahl im Chat.

**Sag zum Beispiel:** „Schalte die Lobby bei 0 / 100 / 0 ein. Zur Wahl stehen Krieger und Läufer, mit einer kurzen Beschreibung.“

```json
{ "aenderungen": [
  { "art": "spiel",
    "daten": { "lobby": { "an": true, "punkt": { "dim": "minecraft:overworld", "x": 0, "y": 100, "z": 0 }, "kitFenster": true } },
    "anhaengen": { "kits": [
      { "waehlbar": true, "titel": { "de": "Krieger", "en": "Warrior" },
        "info": { "de": "Stark im Nahkampf", "en": "Strong in close combat" },
        "items": ["iron_sword", "iron_chestplate"] },
      { "waehlbar": true, "titel": { "de": "Läufer", "en": "Runner" },
        "info": { "de": "Schnell, aber kaum geschützt", "en": "Fast, but barely protected" },
        "items": ["stone_sword", { "id": "potion", "potion": "swiftness" }] }
    ] } }
] }
```

Ohne Lobby gibt es keine Wahl. Dann bekommt jeder alle Kits.

### 5. Leben ändern

Eine Regel kann Leben setzen, geben oder nehmen, für alle oder nur für den Auslöser.

**Sag zum Beispiel:** „Ab Minute 60 hat jeder nur noch 1 Leben, mit einer Ansage.“

```json
{ "aenderungen": [
  { "art": "regel", "daten": {
    "name": "Letzte Chance",
    "wenn": { "art": "zeit", "zeit": 3600 },
    "dann": [
      { "art": "leben", "lebenArt": "setzen", "leben": 1, "wer": "alle" },
      { "art": "nachricht", "form": "titel", "text": { "de": "Nur noch 1 Leben!", "en": "Only 1 life left!" } }
    ]
  } }
] }
```

`lebenArt` ist `setzen`, `geben` oder `nehmen`. Alle Zeiten stehen in Sekunden.

### 6. Tageszeit nur beim Start

Die Runde beginnt zu einer festen Uhrzeit, danach läuft der Tag normal weiter.

**Sag zum Beispiel:** „Die Runde soll am Morgen beginnen, danach läuft der Tag weiter. Schalte die Ortungsleiste ab.“

```json
{ "aenderungen": [
  { "art": "spiel", "daten": { "regeln": { "tageszeit": "start", "zeit": 0, "werte": { "ortungsleiste": "aus" } } } }
] }
```

- `tageszeit`: leer = nichts ändern, `fest` = Uhrzeit setzen und anhalten, `start` = nur beim Start setzen
- `zeit`: 0 = Morgen, 6000 = Mittag, 12000 = Abend, 18000 = Mitternacht
- `werte`: Spielregeln von Minecraft mit `an`, `aus` oder leer (nicht anfassen). Die Ortungsleiste gibt es ab 1.21.6

## Monster und Items

### 7. Bosse mit Lebensleiste

Ein Mob mit Boss-Einstellung zeigt oben am Bildschirm sein Leben, für alle Spieler im Umkreis. **Schwellen** melden, wenn er
nur noch so viel Prozent hat. Darauf kann eine Regel reagieren.

**Sag zum Beispiel:** „Lege den Räuberhauptmann als Boss mit 80 Leben an, rote Leiste, sichtbar im Umkreis von 48 Blöcken. Bei
halbem Leben spawnen 4 Räuber im Burghof, und wenn er tot ist, sehen es alle.“

```json
{ "aenderungen": [
  { "art": "bereich", "daten": { "text": "Burghof", "x1": 0, "z1": 0, "x2": 30, "z2": 30, "yVon": 60, "yBis": 75 } },
  { "art": "mob", "daten": { "id": "raeuber", "typ": "pillager", "name": "Räuber" } },
  { "art": "mob", "daten": {
    "id": "hauptmann", "typ": "vindicator", "name": "Räuberhauptmann",
    "mob": { "health": 80, "equip": { "mainhand": "iron_axe" } },
    "event": { "boss": { "an": true, "farbe": "red", "radius": 48, "schwellen": [50] } }
  } },
  { "art": "regel", "daten": {
    "name": "Hauptmann ruft Hilfe", "ort": { "art": "zone", "zone": "Burghof" },
    "wenn": { "art": "ereignis", "ereignis": "mob_hauptmann_p50" },
    "dann": [{ "art": "mobs", "mob": "raeuber", "anzahl": 4 }]
  } },
  { "art": "regel", "daten": {
    "name": "Hauptmann besiegt",
    "wenn": { "art": "mobtot", "mob": "hauptmann" },
    "dann": [{ "art": "nachricht", "text": { "de": "Der Hauptmann ist gefallen!", "en": "The captain has fallen!" } }]
  } }
] }
```

- Das Ereignis heißt immer `mob_<ID des Mobs>_p<Prozent>`. Die vorhandenen zeigt `vorlage` mit `{ "art": "regel" }` unter `ereignisse`
- Leben mehrere Bosse derselben Vorlage, zeigt eine Leiste ihr Leben zusammen. Die Schwellen gelten für jeden einzeln
- Eine **Variante** kann mit `"boss": "ja"` oder `"nein"` von der Vorlage abweichen
- Die Leiste verschwindet, wenn die Runde gestoppt wird

### 8. Teams für Mobs

Mobs im selben Team greifen sich nicht an. So lassen Räuber ihre Gefangenen in Ruhe.

**Sag zum Beispiel:** „Räuber, Hauptmann und Gefangene sollen im Team ‚Burg‘ sein.“

```json
{ "aenderungen": [
  { "art": "mob", "daten": { "id": "gefangener", "typ": "villager", "name": "Gefangener", "event": { "team": "Burg" } } },
  { "art": "mob", "id": "raeuber", "daten": { "event": { "team": "Burg" } } },
  { "art": "mob", "id": "hauptmann", "daten": { "event": { "team": "Burg" } } }
] }
```

- Ein neuer Name legt das Team an
- Mit `#` und der ID eines Spieler-Teams gehört der Mob zu diesen Spielern, zum Beispiel `"#rot"`
- Auch Mobs, die schon in der Welt stehen, können in ein Team: „Stecke alle Dorfbewohner im Kerker ins Team Burg.“ Das Modell
  schreibt dafür `mob_in_welt` mit der UUID, `"art": "bleibt"` und `"team": "Burg"`

### 9. Tränke in Kits und bei Händlern

Tränke, Wurftränke, Verweiltränke und Trankpfeile haben überall ein Trank-Feld: in Kits, bei Händlern, in der Ausrüstung und
in Loot-Tables.

**Sag zum Beispiel:** „Lege einen Händler an, der für 3 Smaragde einen Wurftrank der Langsamkeit verkauft.“

```json
{ "aenderungen": [
  { "art": "mob", "daten": {
    "id": "haendler", "typ": "villager", "name": "Trankhändler",
    "mob": { "trades": [{ "buy": { "id": "emerald", "count": 3 }, "sell": { "id": "splash_potion", "potion": "slowness" } }] }
  } }
] }
```

`potion` nimmt die englische ID, etwa `swiftness` (Schnelligkeit), `slowness` (Langsamkeit), `healing` (Heilung),
`strength` (Stärke) oder `fire_resistance` (Feuerresistenz). `long_` davor hält länger, `strong_` wirkt stärker, soweit es das im
Spiel gibt: `long_swiftness`. Alle zeigt `nachschlagen` mit `{ "was": "traenke" }`.

### 10. Gesamtschaden mit Waffe

Bisher kam der Schaden der Waffe immer dazu. Jetzt kannst du den Schaden angeben, der am Ende herauskommt. Der Generator zieht
die Waffe ab.

**Sag zum Beispiel:** „Der Hauptmann soll 12 Schaden je Treffer machen, die Axt schon eingerechnet.“

```json
{ "aenderungen": [
  { "art": "mob", "id": "hauptmann", "daten": { "mob": { "schadenGesamt": true, "attrs": [{ "id": "attack_damage", "base": 12 }] } } }
] }
```

`attrs` ist eine Liste und wird ganz ersetzt. Hat der Mob schon andere Attribute, müssen sie mit hinein. Der Wert gilt bei
Schwierigkeit „Normal“, auf „Schwer“ trifft der Mob härter.

### 11. Bücher mit Text

Ein beschriebenes Buch in einer Loot-Table hat Titel, Autor und Seiten. So kommen Texte auf Lesepulte und in Truhen.

**Sag zum Beispiel:** „Schreibe eine Chronik mit zwei Seiten und lege sie auf das Lesepult im Burghof bei 10 / 64 / 10.“

```json
{ "aenderungen": [
  { "art": "loot_table", "daten": { "path": "event/chronik", "type": "lectern", "pools": [{ "entries": [
    { "kind": "item", "name": "written_book", "title": "Die Chronik", "author": "Der Abt",
      "pages": ["Es begann im Winter.", "Dann kam der Riss."] }
  ] }] } },
  { "art": "tag", "daten": { "name": "Chronik",
    "tut": [{ "art": "loot", "arten": ["lesepult"], "lootTable": { "mode": "library", "value": "event/chronik" } }] } }
] }
```

Danach klebt das Modell den Tag an das eine Lesepult.

Werkzeug `tag_zuordnen`:

```json
{ "tag": "Chronik", "dinge": ["l~minecraft:overworld|10|64|10|"] }
```

Den Schlüssel des Lesepults (`l~…`) liefert `dinge_suchen`. Der Welt-Export des Panels muss dafür geladen sein, denn Lesepulte
lassen sich nicht von Hand als Loot-Stelle anlegen. Soll dasselbe Buch auf alle Lesepulte eines Orts, reicht `"orte": ["Burghof"]`
am Tag.

## Orte

### 12. Ortsname beim Betreten

Wer einen Ort betritt, sieht kurz seinen Namen und wie gefährlich er ist, klein über der Schnellleiste. Das gilt automatisch für
alle Bereiche, Räume und Biome mit Namen. Liegt ein Ort in einem anderen, zählt der kleinere.

**Sag zum Beispiel:** „Zeige beim Betreten den Ortsnamen mit Totenköpfen. Der Burghof hat Gefahr 4.“

```json
{ "aenderungen": [
  { "art": "karte", "daten": { "ortsname": { "an": true, "form": "schaedel" } } },
  { "art": "bereich", "id": "Burghof", "daten": { "gefahr": 4 } }
] }
```

| Feld | Werte |
| --- | --- |
| `form` | `stufe` = Name und Stufe, `schaedel` = Name und Totenköpfe, `farbe` = nur der Name in Farbe |
| `gefahr` | 1 bis 5, leer = keine Angabe |
| `ohneName` | `true` = diesen Ort nicht anzeigen |

Spawn-Gebiete zeigen ihren Namen von sich aus nicht. Mit `"ohneName": false` am Gebiet schaltest du das ein.

### 13. Mehr Spawnplätze

Orte mit begrenzter Höhe haben feste Spawnplätze am Boden. Früher waren es höchstens 32, jetzt sind es je nach Größe 32 bis 256.
Von Hand gehen bis zu 500.

**Sag zum Beispiel:** „Gib dem Burghof 100 Spawnplätze.“

```json
{ "aenderungen": [
  { "art": "bereich", "id": "Burghof", "daten": { "plaetzeZahl": 100 } }
] }
```

Dafür muss der Welt-Export geladen sein. Orte von früher behalten ihre alten Plätze, bis du die Zahl änderst oder auf der Karte
„Neu wählen“ klickst.

## Prüfung und Panel

### 14. Eigenes NBT

Endet dein Text im Feld „Eigenes NBT“ mit einer Klammer, bleibt sie jetzt stehen. Umwege wie ein angehängtes
`,LeftHanded:0b` sind nicht mehr nötig.

```json
{ "aenderungen": [
  { "art": "mob", "id": "raeuber", "daten": { "mob": { "extra": "data:{geheim:{stufe:2}}" } } }
] }
```

### 15. Kaputte Befehle

Die Prüfung liest jetzt jeden eigenen Befehl nach den Regeln deiner Minecraft-Version. Ein Tippfehler ist ein **Fehler** und
sperrt den Export. Vorher fiel er erst im Spiel auf.

**Sag zum Beispiel:** „Prüfe das Projekt und erkläre mir jeden Fehler.“

Werkzeug `pruefen`:

```json
{}
```

Erkannt werden falsche Befehle, Selektoren, Blöcke, Items, Effekte, Biome, Partikel und Schadensarten. **Nicht erkannt** werden
falsche Block-Eigenschaften (`oak_door[facing=oben]`) und falsche Farben in Texten. Solche Befehle im Spiel ausprobieren.

### 16. Knöpfe im Server-Panel

Das Panel zeigt bis zu 200 Knöpfe in aufklappbaren Gruppen. Was du nicht brauchst, wählst du beim Export ab.

**Sag zum Beispiel:** „Nimm den Knopf ‚Loot leeren‘ aus dem Panel.“

```json
{ "aenderungen": [
  { "art": "datapack", "anhaengen": { "panelOhne": ["loot/leeren"] } }
] }
```

In `panelOhne` steht die Funktion ohne den Teil vor dem Doppelpunkt, aus `pvp_event:loot/leeren` wird `loot/leeren`. Die Funktionen aller
Knöpfe stehen in der Datei `panel.json`:

Werkzeug `datapack_lesen`:

```json
{ "pfad": "panel.json" }
```

Soll ein Knopf zurückkommen, schreibst du die Liste in `daten` neu, ohne ihn. Mehr als 20 Knöpfe und die Gruppen zeigt nur das
neue Panel. Ist auf deinem Server noch die alte Version, sind es weiter 20.

## Alles zusammen: ein Auftrag

Du kannst mehrere Funktionen in einem Auftrag nennen:

> Lies zuerst die Übersicht. Dann richte die Runde so ein: 3 Leben, ein Tod durch Spieler scheidet sofort aus, Kampf-Frist
> 15 Sekunden. Nach dem Respawn gibt es ein Notpaket mit Holzschwert und Brot. Ab Minute 60 hat jeder nur noch 1 Leben. Die Runde
> beginnt am Morgen, danach läuft der Tag weiter. Zeige beim Betreten die Ortsnamen mit Stufe. Zeig mir erst den Plan, bevor du
> etwas änderst, und prüfe am Ende das Projekt.

So geht das Sprachmodell dabei vor:

1. `uebersicht`: was gibt es schon?
2. `vorlage`: Felder der Arten lesen, die es ändern will
3. `schreiben`: Zusammengehöriges in einem Aufruf, erst Orte und Mobs, dann Regeln
4. `pruefen`: Fehler beheben
5. `projekt_speichern`: nur nötig, wenn es an einer Datei arbeitet statt live im Browser

Gefällt dir etwas nicht, reicht „Mach das rückgängig“.

## Wenn etwas nicht geht

| Problem | Lösung |
| --- | --- |
| „unbekannte_felder“ in der Antwort | Der MCP-Server ist noch der alte: Sprachmodell ganz beenden und neu starten. Sonst Schreibweise mit `vorlage` prüfen |
| Alle anderen Kits sind weg | Das Modell hat die Liste ersetzt statt `anhaengen` zu benutzen: „Mach das rückgängig und hänge das Kit an.“ |
| Eine Regel löst nur einmal aus | `wieOft` auf `immer` stellen |
| Kitwahl steht im Chat statt im Fenster | Version unter 1.21.6 oder `lobby.kitFenster` ist aus |
| Regel zum Boss passiert nicht | Heißt das Ereignis wie die ID des Mobs, und steht die Zahl in `schwellen`? |
| Ein Ort zeigt keinen Namen | Hat er einen Namen? Steht `ohneName` auf `true`? Ist `ortsname.an` eingeschaltet? |

**Noch nicht mit echten Spielern getestet:** Todesursache, Kill-Zählung, benutzte Items, Kit-Fenster und die Einblendung des
Ortsnamens. Die Befehle laden auf Servern mit 1.21.11, 26.1.2 und 26.3 ohne Fehler. Probiere diese Punkte vor dem Event einmal zu
zweit aus.
