# Minecraft Tools – Datapack-Generator für PvP-Welten

Ein Baukasten für PvP-Runden auf Minecraft-Servern: die Welt als Karte laden, Truhen, Mobs und ganze Orte mit **Tags**
versehen und je Tag festlegen, was damit passiert. Heraus kommt ein fertiges **Datapack als ZIP**, das auf jedem Server
läuft – reines Vanilla, ohne Mods oder Plugins.

Die Oberfläche hat fünf Bereiche:

- **Karte** – *Wo ist was?* Orte zeichnen (auch ineinander und übereinander) oder ganze Biome nehmen, Loot-Stellen und Mobs auswählen, filtern
  und ihnen Tags geben, Regeln, Plattformen, Notizen und Wege setzen. Rechtsklick zeigt, was an der Stelle geht
- **Tags** – *Was passiert damit?* Je Tag: welcher Loot hineinkommt, was mit Mobs geschieht, welche Wellen und Regeln an
  jedem Ort mit diesem Tag gelten
- **Bibliothek** – die Einzelteile: **Loot-Tables** (Truhen, Regale, Töpfe, Mobs, Blöcke, Angeln …), **Mobs** (mit
  Varianten; auch als `/summon`, Spawn-Ei, Spawner oder `.mcfunction`), **Wellen**, **Bausteine** und **Kits**. **Vergleich** zeigt, ob alles zusammenpasst (siehe
  [Kits, Loot, Drops und Wellen vergleichen](#kits-loot-drops-und-wellen-vergleichen))
- **Runde** – Ablauf als Zeitstrahl von der Lobby bis zum Ende, Spielmodus und Spielregeln, eigene Regeln
- **Geschichte** – der Hintergrund der Welt und Entwürfe, die dazu passen (siehe
  [Geschichte und Entwürfe](#geschichte-und-entwürfe))

Oben links steht das **Projektmenü** (öffnen, speichern, Welt-Export laden, Einstellungen, helles/dunkles Design), oben
rechts **Datapack exportieren** mit Prüfung und Download. Die Suche (Strg/⌘ + K) findet alles.

Ein **Sprachmodell** kann den Generator bedienen, live im offenen Browser oder nur mit Projektdateien: siehe
[Mit einem Sprachmodell bedienen](#mit-einem-sprachmodell-bedienen-mcp).

Reines HTML/CSS/JavaScript, kein Build-Schritt und kein Server nötig: einfach `index.html` im Browser öffnen
(funktioniert auch per Doppelklick und auf GitHub Pages).

> 🎮 **Live**: [tomsevf.github.io/Minecraft-Mobgenerator](https://tomsevf.github.io/Minecraft-Mobgenerator/)

## Unterstützte Versionen

**Minecraft 1.21 bis 26.3** – jede Version einzeln wählbar, für Loot-Tables und Mobs. Der Datapack-Teil (Tags,
Runde, Bausteine) geht **ab 1.21.5**. Alles Erzeugte passt zur gewählten Version:

- Es erscheinen nur Items, Mobs, Biome, Strukturen, Verzauberungen, Tränke und Mob-Optionen, die es in dieser Version gibt.
- Loot-Tables werden im Format der Version geschrieben (Änderungen bei 1.21.4, 26.1, 26.2 und 26.3).
- Mob-Befehle nutzen die Schreibweise der Version, z. B. `equipment:{…}` ab 1.21.5 statt `ArmorItems`/`HandItems`.
- Datapack-Funktionen ebenso: Spielregeln heißen ab 1.21.11 anders (`spawn_mobs` statt `doMobSpawning`), `pvp` gibt es ab 1.21.9,
  Zeiten bei der Weltgrenze sind ab 1.21.11 Ticks. Diese Unterschiede stehen an einer Stelle in `js/datapack/datapack.js` (`DP_VERSION`).
- Die passende `pack.mcmeta` (inkl. `min_format`/`max_format` ab 1.21.9) kommt automatisch ins Datapack.

## So entsteht eine Runde

1. **Welt-Export** des Panels laden (oder die Loot-Stellen als CSV)
2. Auf der **Karte** Orte zeichnen, z. B. Burg, Keller, Dorf – und ihnen Tags geben
3. Auf der **Tag**-Seite sagen, was passiert: Loot-Table wählen, Mobs jede Runde neu, Wellen beim Betreten …
4. Was dazu fehlt, in der **Bibliothek** bauen (Loot-Tables, Mobs, Wellen, Bausteine)
5. Unter **Runde** Teams, Kit, Schutzzeit, Weltgrenze, Sieg und eigene Regeln einstellen
6. **Datapack exportieren**: prüfen und als ZIP herunterladen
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
  data/<ns>/tags/worldgen/biome/ort_<id>.json   je Biom-Ort seine Biome
  data/pvp_event/function/
    start / stop                           Runde starten / alles anhalten und aufräumen
    takt                                   Prüfschleife alle 10 Ticks – nur während einer Runde
    loot/befuellen, loot/leeren            alle Loot-Tags; loot/kategorie/<id> einzeln (auch zum Nachfüllen)
    mobs/<id>, mobs/<id>/<variante>        je Mob-Vorlage eine Funktion
    gebiete/<id>/starten, …/welle_<k>      Spawn-Gebiete und ihre Wellen (ausloesen = von Hand, nächste Welle)
    spawn/an, spawn/aus, spawn/<id>/…      Mob-Spawning an Orten und in Biomen (spawn/takt jede Sekunde)
    bausteine/<id>                         je Baustein
    raeume/spieler, raeume/b/<k>           in welchem Raum ist jeder Spieler (Entscheidungsbaum über alle Quader)
    regeln/<id>/ausloesen, …/dann          je Regel: prüft „Wie oft“ und „Nur wenn“, dann die Aktionen
    regeln/<id>/pruefen, …/m<k>            Prüfung im Takt (Orte, Schalter …), Mobs am Ort
    mobplan/welt                           Mob-Plan einmal auf die Welt anwenden (beim ersten Start nach einer Änderung von selbst)
    mobplan/runde, …/runde_jetzt, …/weg    Mob-Plan je Runde: Chunks laden, Mobs beschwören, beim Stoppen entfernen
    test/an, test/aus, test/regeln, …      nur mit „Test-Hilfen einbauen“: Protokoll, Regeln von Hand auslösen
    intern/…                               Rundenende, Aufräumen, Ereignisse
```

- **Zustand** im Scoreboard `<ns>` (Rundenzeit, Wellen, Mob-Zahlen) und `<ns>.s` (Spielerstatus) – ein Neustart mitten
  in der Runde ist kein Problem.
- **Event-Mobs** bekommen Tags (`<ns>`, `<ns>_mob`, `mob_<id>`, `gebiet_<id>`, `welle_<id>_<k>`, `regel_<id>`), damit das Datapack
  sie zählen und am Ende ohne Beute entfernen kann.
- **Chunks** von Spawn-Gebieten bleiben während der Runde per `forceload` geladen; Loot-Stellen in entfernten Chunks
  werden zum Befüllen kurz geladen und danach wieder freigegeben.
- **Mob-Plan**: Kopien und Ersatz tragen `<ns>` und `<ns>_plan` (nicht `<ns>_mob`, zählen also nicht zur Höchstzahl),
  Wunsch-Mobs „einmal“ `<ns>_welt` und `<ns>_w_<id>` – sie bleiben nach `stop`. Der Stand steht in `#mobplan.v`.
- **Räume** nur, wenn etwas sie braucht: Raumnummer je Spieler im Scoreboard `<ns>.raum` (0 = keiner), Spawnplätze im
  Storage `<ns>:raeume`.
- Alle Ansagen (Titel, Chat, Countdown) in der Sprache aus den Datapack-Einstellungen (Deutsch oder Englisch).

## Tags

Ein Tag klebt an Dingen (Loot-Stellen, gescannte Mobs) und an Orten. Auf seiner Seite stehen seine Wirkungen als Sätze:

- **Loot**: welche Loot-Table (alle oder nur bestimmte Arten), wann (Rundenstart, nach einer Zeit, beim Betreten des Orts,
  nur per Regel oder Knopf), wie Vanilla oder sofort, nachfüllen
- **Nur Deko**: nie befüllen, nicht als offen zählen (z. B. Regale als Wandschmuck)
- **Mobs**: bleiben, jede Runde neu, ersetzen, entfernen
- **Wellen** aus einer Vorlage der Bibliothek an jedem Ort mit dem Tag
- **Mob-Spawning**: welche Mobs dort laufend erscheinen und wie viele (siehe unten)
- **Regel**: „wenn … dann …“, an jedem Ort für sich

**Zuordnen**: von Hand (Auswahl, Rechtsklick, Tasten 1–9), über einen Ort (gilt für alles darin) oder von selbst über einen
gespeicherten Filter – auch für Dinge aus späteren Exporten. Passen mehrere, gilt: von Hand vor Ort, innerer Ort vor
äußerem, Ort vor automatisch, sonst der obere Tag in der Liste. Fürs Datapack werden Tags in Loot-Gruppen, Regeln,
Gebiete und den Mob-Plan übersetzt (`tagsUebersetzen` in `js/welt/tags.js`). Kategorien und ausgeblendete Arten aus älteren
Projekten werden beim Laden zu Tags.

## Orte und Filter

- **Orte** sind Bereiche (Rechteck oder Kreis), Räume, Spawn-Gebiete und Biome. Sie dürfen **ineinander** liegen (Kammer im
  Keller, Keller in der Burg) und mit einer **Höhe von … bis** auch **übereinander**. Unter dem Höhen-Regler gezeichnet
  bekommt ein Bereich gleich eine passende Höhe; in der Seitenansicht lassen sich Boden und Decke ziehen
- Höhenbegrenzte Bereiche haben eigene Spawnplätze aus dem Weltmodell, damit Mobs im Keller und nicht auf dem Dach erscheinen
- **Biome als Orte**: ein Biom, mehrere zusammen oder die ganze Dimension, auf Wunsch mit Höhe. Tags, Regeln, Wellen und
  Mob-Spawning wirken dann im ganzen Biom; an der Welt ändert sich nichts. Das Datapack erkennt Biome selbst
  (`execute if biome`). Eingefärbt sind sie auf der Karte nur, wenn der Welt-Export Biome enthält; Loot-Tags an einem
  Biom brauchen diese Daten ebenfalls
- **Filter** für Karte und Liste: Art, Mob-Art, Tag, Ort, Höhe, leer oder belegt beim Scan, neu oder verschwunden,
  Kartenausschnitt, Text. Mit Trefferzahlen je Merkmal; Treffer auswählen, taggen, ausblenden; Filter speichern
- **Fehlende Loot-Dinge**: Fehlen in einem neuen Welt-Export Rahmen, Rüstungsständer, Loren oder Boote, fragt der Generator,
  ob das gewollt ist. Gewollt: Die Loot-Stelle kommt aus dem Projekt. Nicht beabsichtigt: Das Datapack stellt das Ding beim
  Rundenstart mit derselben UUID wieder auf, falls es fehlt. Mit dem Haken „Loot-Dinge jede Runde wieder aufstellen“
  (Karte → Welt) gilt das für alle mit Loot-Tag, auch wenn sie erst nach dem Import kaputtgehen

## Mob-Spawning an Orten und in Biomen

Die Tag-Wirkung **Mob-Spawning** lässt an jedem Ort mit dem Tag laufend Mobs erscheinen, normale und eigene Vorlagen:

- **Welche**: Liste mit Häufigkeit und Gruppengröße; fertige Mischungen (Monster, Wüste, Schnee, Sumpf, Nether …)
- **Wie viele**: Höchstzahl je Spieler dort oder insgesamt, eine Gruppe alle X Sekunden
- **Bedingungen**: Tag/Nacht, nur im Dunkeln, Land oder Wasser, Mindest- und Höchstabstand zu Spielern
- **Wann**: nur in der Runde oder immer (auch ohne Runde; schaltbar mit `spawn/an` und `spawn/aus`)
- Der genauere Ort geht vor: Mob-Spawning im Bereich verdrängt das des Bioms darum herum, eine leere Liste hält ihn frei

Das Datapack beschwört die Mobs selbst; Minecrafts eigenes Spawnen lässt sich nur für die ganze Welt abschalten.
Mobs weit weg von allen Spielern verschwinden, beim Stoppen der Runde auch die der Runde.

## Wellen und Spawn-Gebiete

- **Spawn-Gebiete**: feste Spawnpunkte, Fläche (Rechteck/Kreis, zufällig auf der Oberfläche) oder **Raum** (auf den
  Spawnplätzen des Raums), Auslöse-Bereich mit Höhe; gestartet von **Regeln** („Dann: Wellen starten“) oder
  endlos im **Takt**; Wellen mit Verzögerung, Abstand, Ansage und
  „nächste Welle“; Belohnung (Loot eines Tags nachfüllen, gesperrte Truhe öffnen, Truhe setzen, Items); Grenzen
  (höchstens gleichzeitig, Mindestabstand, Zurücksetzen).
- **Mobs**: eigene Vorlagen (mit Varianten) und normale Minecraft-Mobs in derselben Welle; normale Mobs bekommen dieselben
  Event-Markierungen (kein Despawn, kein Aufheben von Items)
- **Vorlagen**: Burg-Verteidigung, Dorf-Raid, Hinterhalt in der Mine, Arena (endlos) – „Wann geht es los?“ wird eine Regel
- **Zeitleiste**: Wellen als Balken; ziehen verschiebt, rechter Rand ändert den Abstand, Klick wechselt „nächste Welle“
- **Wellen erzeugen**: aus Welle 1 eine Reihe mit mehr Mobs je Welle, stärkerer Variante ab Welle X und Boss am Schluss
- **Raid-Anzeige**: Bossbar mit Welle und verbleibenden Mobs für Spieler im Bereich

## Regeln

Alles, was in der Runde passiert, ist eine **Regel**: **Wo** · **Wenn** · **Nur wenn** · **Dann** · **Wie oft**.

- **Wo**: überall, Raum, Spawn-Gebiet, Bereich von der Karte (Rechteck/Kreis, auch mit Höhe), Biom oder um einen Punkt; optional nur zwischen zwei Höhen
- **Wenn**: Rundenstart, Zeitpunkt, alle X Sekunden, Ereignis (Welle besiegt, Gebiet fertig, Countdown fertig, Startpaket,
  andere Regel), jemand betritt / der Letzte verlässt den Ort, Ort X Sekunden leer, solange jemand da ist, Glocke,
  Knopf/Hebel/Druckplatte an einer Stelle, Spieler stirbt (egal woran, durch Spieler, durch Monster oder Unfall),
  Spieler tötet jemanden, Spieler benutzt ein Item (auch nur mit bestimmtem Namen, auf Wunsch verbraucht), bestimmter
  Mob ist tot, Runde endet oder wird gestoppt, nur per Knopf im Panel
- **Nur wenn**: mindestens X Spieler im Ort, Rundenzeit zwischen, andere Regel (noch nicht) ausgelöst, Zufall, Team im Ort
- **Dann** (mehrere, in Reihenfolge): Wellen eines Gebiets starten, Mobs am Ort, Loot befüllen/leeren, Baustein,
  Nachricht/Titel, Ton, Effekt, Leben ändern, Block setzen (Tor auf/zu), eigener Befehl, Runde beenden. Für alle, für
  die Spieler im Ort, für den Auslöser oder für alle außer ihm
- **Wie oft**: einmal je Runde oder jedes Mal, mit Abkühlzeit

Unter Runde → Regeln stehen sie gruppiert (Zeitleiste, Ereignisse und Knöpfe, an Orten), auf der Karte als ⚡ an ihrem
Ort mit Linien zu Schalter, Ziel-Gebiet und gesetztem Block. Werkzeug **Regel** (E) legt mit einem Klick eine an, „Regel hier“
an jedem Ort ebenso. Soll dasselbe an mehreren Orten gelten, gehört die Regel an einen Tag. Regeln „nur per Knopf“ erscheinen in `panel.json` als Knöpfe.
Ältere Projekte mit Ablauf (Zeitleiste) und Gebiets-Auslösern werden beim Laden in Regeln umgewandelt.

**Test-Hilfen** (Haken im Export-Fenster, sonst nicht im Datapack): `test/an` schaltet ein Protokoll im Chat ein
(nur für Spieler mit dem Tag `<ns>_debug`): welche Regel wann auslöst, an welchem „Nur wenn“ sie scheitert, welche
Ereignisse passieren – je mit Rundenzeit. `test/regeln` listet alle Regeln, ein Klick löst eine aus (`test/regel/<id>`,
ohne Wenn, Nur wenn und Wie oft; braucht Operator-Rechte). `test/aus` schaltet das Protokoll ab.

## Karte

Ein eigener Bereich zum grafischen Planen, mit Werkzeugen wie in einem Zeichenprogramm:

- **Auswählen**: Klick, Umschalt + Klick, Rechteck oder Lasso aufziehen; Gewähltes verschieben, Flächen über Griffe anpassen
- **Rechtsklick** auf Dinge, Orte, Häufchen oder ins Leere: Kontextmenü mit allem, was dort geht
- **Zeichnen**: Rechteck und Kreis als Bereich oder Spawn-Gebiet, Wege, Notizen, Entfernung messen
- **Punkte**: Loot-Stellen (bleiben beim CSV-Import erhalten), Spawnpunkte und Startplattformen setzen
- **Eigenschaften** der Auswahl rechts: Tags, was damit passiert und warum, ausblenden, Ecken, Team …; auch für viele auf einmal
- **Liste**: dieselben Dinge als sortierbare Tabelle, mit demselben Filter
- Ebenen ein/aus, Dimension, Rückgängig/Wiederholen (gilt für das ganze Projekt) und Tastenkürzel
- **Weltmodell** aus dem Welt-Export des Panels (Export → Welt für den Datapack-Generator): die Welt blockgenau, dazu
  alle Loot-Stellen und alle Mobs, in einer Datei – sie kommt mit in die Projektdatei, Mitspieler brauchen kein Panel.
  Der **Höhen-Regler** neben der Karte zeigt die Etagen, auf denen im sichtbaren Ausschnitt Räume, Gänge oder Höhlen
  liegen – Höhen mit nur Luft oder Stein fehlen, beim Zoomen und Verschieben passt er sich an. Klick, Mausrad und Bild
  auf/ab springen von Etage zu Etage, jede andere Höhe geht über das Zahlenfeld oder ▴ ▾. Die Karte zeigt dann einen
  Schnitt wie der Höhlenmodus von Kartenmods: je Säule den ersten Boden unter der Schnitthöhe, innen höherer Boden
  mit orangem und tieferer mit blauem Stich (Blockfarben und Gelände draußen bleiben), eine Kante an jeder Stufe, in
  Räumen und Gängen ihre Höhe als Zahl und eine Linie, wo ein Gang langführt (▲ ▼: geht über oder unter dieser Höhe
  weiter). Beides abschaltbar unter „Ansicht“;
  was zu tief liegt dunkel. Oben die Oberfläche mit Relief. Unter der Maus Boden-Y, Block und Gelände-Y; neue Punkte
  rasten auf den Boden ein (zwei Blöcke frei darüber); eine gewählte Loot-Stelle stellt den Regler auf ihre Höhe.
  Loot-Stellen und Bereiche wahlweise nur in dieser Höhe oder immer alle. Ohne Weltmodell ein Koordinatengitter
- **Häufchen**: dicht beieinander liegende Dinge werden zu einem Kreis mit Zahl. Einzeln haben sie eine Form je Art, nah
  das Bild des Blocks; Farbe = der Tag, der gilt
- **Räume** (Werkzeug Raum, U) aus dem Weltmodell: begehbare Stellen (Boden, zwei Blöcke frei) werden zu Räumen
  zusammengefasst, immer nur auf **einer Etage** (höchstens eine Stufe höher oder tiefer). Treppen und andere Stockwerke
  gehören nicht dazu; ältere Räume über mehrere Etagen trennt „Nach Etagen trennen“. Vier Arten:
  - *Füllen*: Klick in einen Raum oder eine Höhle in der Schnitthöhe – füllt bis zu Wänden und Türen; große Höhlen
    werden an Engstellen in Kammern geteilt, längere Gänge werden eigene Räume (abschaltbar)
  - *Bereich*: Rechteck aufziehen – findet alle Räume darin (zu kleine Ecken fallen weg, außer hinter einer Tür)
  - *Von Hand*: Rechteck mit Höhe, z. B. für Außenräume wie einen Hof
  - *Teilen*: Linie durch einen Raum ziehen
  Jeder Raum hat Name und Farbe, Quader für das Datapack und 32 bis 256 Spawnplätze
  (je nach Größe, auch von Hand einstellbar); mehrere gewählte Räume lassen
  sich zusammenfassen. Optional zeigt das Datapack den Raumnamen in der Actionbar; Regeln können einen Raum als Ort haben
- **Mobs** (Ebene Mobs, Werkzeug Mob, B): alle Entities aus dem Welt-Export (`entities.json`) – ohne Items, Geschosse
  und die eigenen Event-Mobs. Punkt in der Farbe der Entscheidung, nah mit Spawn-Ei, Blickrichtung und Namen.
  Ausblenden je Gruppe (Monster, neutral, Tiere, Dorf, Sonstiges), je Art oder einzeln. Je Mob eine Entscheidung
  (auch für viele gewählte Mobs auf einmal) – das ist der **Mob-Plan**:
  - *bleibt*: verschwindet nie (PersistenceRequired), optional zu jedem Rundenbeginn zurück an seinen Platz
  - *jede Runde neu*: das Original wird entfernt, zu jedem Rundenbeginn erscheint eine Kopie mit allen Daten aus dem Scan
  - *ersetzen*: Original weg, zu jedem Rundenbeginn eine Mob-Vorlage (oder ein normaler Mob) an seinem Platz
  - *entfernen*: einmal ohne Beute aus der Welt entfernen
  Mit dem Werkzeug setzt ein Klick einen **Wunsch-Mob** (auf den Boden mit genug Platz für den Mob), der zu jedem
  Rundenbeginn oder einmal dauerhaft erscheint. Nach einem neuen Scan bleiben Entscheidungen erhalten; Mobs, die nicht
  mehr in der Welt sind, stehen als „fehlt“ in der Liste. Nur Oberwelt
- **Prüfung** (Ebene Prüfung): Probleme als Marker am Ort und als Liste links, Klick springt hin. Rot blockiert den
  Export, gelb ist eine Warnung, blau eine Loot-Stelle, die nichts bekommt. Dieselben Prüfungen wie vor dem Export, dazu mit
  Weltmodell: Punkt in der Wand, zu wenig Kopfhöhe für den größten Mob, kein Boden, Lava, Raum ohne Spawnplätze, kein
  Schalter an der Stelle einer Regel. Grundlage ist der Stand des letzten Welt-Exports
- **Seitenansicht** (S): eine Linie ziehen – unter der Karte erscheint der senkrechte Schnitt durch die Welt, Räume und
  Höhlen übereinander, dazu Loot-Stellen, Mobs und Punkte nahe der Linie. Klick stellt den Höhen-Regler auf diese Höhe

Notizen und Wege bleiben im Projekt; ein Bereich kommt ins Datapack, sobald ein Tag oder eine Regel ihn benutzt.

## Runde und Export

- **Spiel-Einstellungen** (gelten für die ganze Runde, ab dem Start aktiv): Spielmodus und Teams (Namensschilder,
  Kollision, Präfix), Rundenmodus (Serie mit Punkten), Startausrüstung je Team, Spielregeln mit Schwierigkeit und Hunger,
  Leben/Respawn/Sieg mit Schutz nach dem Respawn, Schutzzeit (PvP später), Zeitlimit mit Sudden Death, Sieger nach
  Kills oder Unentschieden, Anzeige (Seitenleiste, Spielerliste, Restzeit-Bossbar), Belohnung für Kills mit Kopfgeld,
  Ortung (Leuchten oder Gegner-Kompass), verbotene Items, Umgang mit Spielern, die offline gehen (scheiden nach X
  Sekunden aus oder Platz bleibt frei). **Lobby**: solange keine Runde läuft, kommen alle an den Lobby-Punkt, wählen
  im Fenster (ab 1.21.6, sonst per Klick im Chat) ein Kit und melden sich bereit; sind alle bereit (mindestens X), startet die Runde nach einem
  Countdown. Alte Projekte, in denen das noch Bausteine waren, werden beim Laden umgestellt.
- **Tode nach Ursache**: Durch Spieler getötet kostet ein Leben oder heißt „sofort raus“, Monster und Unfälle kosten
  ein Leben. Mit der Kampf-Frist zählt auch ein Sturz kurz nach dem letzten Treffer als Kill des Angreifers
- **Kits**: zum Start, nach jedem Respawn oder nur nach dem Respawn (Notpaket). **Tageszeit**: läuft normal, steht fest
  oder beginnt bei jeder Runde neu und läuft dann weiter
- **Ortsnamen**: Beim Betreten eines Orts steht sein Name über der Schnellleiste, auf Wunsch mit Gefahr von 1 bis 5
  (als Stufe, als Totenköpfe oder nur als Farbe). Bei Orten ineinander gewinnt der kleinste
- **Startpaket** (ab 1.21.11): alle auf die vorgebauten Startplattformen (z. B. auf Y 200), Abenteuer-Modus, festhalten
  und Countdown; dann abspringen und mit einem **Gleiter** (Feder mit Gleit-Eigenschaft im Brust-Platz, Fluch der
  Bindung, kein Verschleiß) gleiten, so lange man es schafft. Während des Flugs Resistenz und PvP aus. Gelandet ist,
  wer auf dem Boden oder im Wasser ist: Der Gleiter verschwindet, kurz Landeschutz, dann das Kit. Sind alle gelandet
  (oder ist die Wartezeit um), kommt PvP nach X Sekunden. Wer den Flug abbricht, bekommt einen Fallschirm
  (langsames Fallen). `stop` stellt PvP wie vorher her.
- **Projekt**: neues Projekt, als Kopie mit eigenem Namespace speichern; Hinweis, wenn der Browser-Speicher voll ist.
- **Loot-Stellen**: CSV mit den Spalten `dimension, x, y, z, block, gruppe, plaetze, inhalt_jetzt, name, uuid, facing`
  (`;` oder `,`, mit oder ohne BOM). Die Spalte `gruppe` bestimmt, wie eine Stelle befüllt wird; fehlt sie, wird das
  aus dem Block abgeleitet. Erneuter Import gleicht über die Koordinaten ab (bei Item-Rahmen zusätzlich über die UUID).
  Was hineinkommt, sagen die Tags. Befüllt werden
  Truhen, Fässer, Shulker, Kupfertruhen, Regale, gemeißelte Bücherregale, Töpfe, Öfen (Zutat, Brennstoff, Ergebnis je
  Pool), Braustände (jedes Item in seinen Platz oder ein Pool je Platz), Lagerfeuer (Items springen nach der Garzeit
  heraus), Lesepulte (ein Buch), Plattenspieler (eine Schallplatte), verdächtiger Sand/Kies, Item-Rahmen,
  Rüstungsständer (ein Pool je Platz), Loren und Boote mit Truhe sowie Spender, Werfer, Trichter und Werkzeugbänke. Die Blickrichtung (`facing`) zeigt die Karte als Pfeil. Stellen, die nur Baumaterial sind (z. B.
  Deko-Regale), bekommen einen Tag „nur Deko“ (auch automatisch, z. B. alle Regale, die beim Scan leer waren) oder werden ausgeblendet.
  Sie werden nie befüllt und bleiben beim erneuten Import ausgeblendet.
- **Regeln**: siehe oben – gruppiert nach Zeitleiste, Ereignissen und Knöpfen, Orten; aufklappen zum Bearbeiten.
- **Prüfung vor dem Export**: fehlende Loot-Tables oder Mobs, Tags ohne Loot-Table oder ohne Ort, Gebiete ohne Spawnpunkte,
  Wellen ohne Mobs, unpassende Loot-Tables, natürliches Spawnen nicht aus … Fehler blockieren den Export, Hinweise nicht.
  Jeder Befehl im Datapack (auch eigene) wird mit der Befehlsliste der gewählten Minecraft-Version geprüft: Schreibweise,
  Selektoren, NBT, IDs von Items, Blöcken, Entities …

## Minecraft Server Panel

Der Generator arbeitet mit dem [Minecraft Server Panel](https://github.com/TomsEVF/minecraft-server-panel) zusammen,
braucht es aber nicht. Die Schnittstelle steht in [`docs/PANEL-SCHNITTSTELLE.md`](docs/PANEL-SCHNITTSTELLE.md):

- **CSV der Loot-Stellen**: aus dem Panel (Datapacks → Loot-Stellen als CSV) oder ohne Panel mit
  `python3 tools/lootscan.py /pfad/zur/welt --groesse 1000 > loot-stellen.csv` (nur Python 3.9+, keine Pakete;
  gleiche Logik wie im Panel – bei Änderungen beide anpassen).
- **ZIP hochladen**: im Panel unter Datapacks → Hochladen. Die ZIP heißt wie der Namespace (`pvp_event.zip`).
- **`panel.json`** in der ZIP: Knöpfe im Panel für Runde starten/stoppen, Loot befüllen/leeren, jeden Loot-Tag
  nachfüllen, jede Welle auslösen und den Mob-Plan anwenden, nach Gruppen sortiert (höchstens 200, einzeln abwählbar im
  Export-Fenster). Schlüssel deutsch, Texte in der Sprache der Ansagen.

## Mit einem Sprachmodell bedienen (MCP)

`tools/mcp/server.mjs` ist ein MCP-Server: Ein Sprachmodell wie Claude kann damit alles lesen und ändern, was im Projekt
steckt. Er braucht nur Node ab Version 22. Die ausführliche Anleitung steht in [`docs/MCP-SERVER.md`](docs/MCP-SERVER.md).
Einrichten für Claude Code:

```bash
claude mcp add --scope user mobgenerator -- node "/Pfad/zum/Mobgenerator/tools/mcp/server.mjs"
```

Andere Programme (z. B. Claude Desktop) bekommen denselben Aufruf in ihrer MCP-Einstellung:

```json
{ "mcpServers": { "mobgenerator": { "command": "node", "args": ["/Pfad/zum/Mobgenerator/tools/mcp/server.mjs"] } } }
```

- **Live**: im Generator Projektmenü → „Mit Sprachmodell verbinden …“ und den Code eingeben, den das Sprachmodell nennt.
  Änderungen erscheinen sofort und lassen sich rückgängig machen. Der Server liefert den Generator auch selbst aus
  (`http://127.0.0.1:8790/`), das hilft in Safari, das Verbindungen von einer Internetseite zum eigenen Rechner blockiert.
  Der Browser speichert Projekte je Adresse getrennt, das Projekt also als Datei mitnehmen
- **Mit Dateien**: Das Sprachmodell öffnet eine `*.datapack.json`, ändert sie und schreibt Projekt und Datapack-ZIP
- **Werkzeuge**: Übersicht, Dinge suchen, lesen, Vorlagen mit allen Feldern, schreiben (mehrere Änderungen auf einmal, ganz
  oder gar nicht), löschen, Tags zuordnen, Raum erkennen, Stelle und Karte ansehen (als Bild), prüfen, nachschlagen,
  rückgängig, Welt-Export laden, exportieren
- **Sicherheit**: Der Server lauscht nur auf `127.0.0.1`, jeder Zugriff braucht den Code (liegt in `~/.mobgenerator-mcp`),
  vorhandene Dateien überschreibt er nur auf ausdrücklichen Wunsch. Was das Sprachmodell liest, geht an dessen Anbieter
- Anderer Port: `MOBGENERATOR_PORT` in der MCP-Einrichtung und im Verbindungsfenster

Die Werkzeuge stehen in `js/kern/api.js` und laufen im Browser und in Node gleich.

## Geschichte und Entwürfe

Auf der Seite **Geschichte** steht, worum es in der Welt geht. Der Text ist das Konzept im Hintergrund: Er wird mit dem Projekt
gespeichert, steht aber nie im Datapack. Ein Sprachmodell macht daraus Entwürfe, in zwei Schritten:

1. **Ideen**: Name, ein Satz und der Ort auf der Karte. Ändern, abhaken, streichen oder eigene dazuschreiben
2. **Entwürfe**: Nur das Angehakte wird ausgearbeitet. Jeder Entwurf lässt sich ändern, neu ausarbeiten, verwerfen oder
   übernehmen. Übernehmen ist ein Schritt für „Rückgängig“; was ein Entwurf braucht (die Beute eines Mobs, die Mobs eines
   Ereignisses), kommt mit

| Entwurf | wird im Projekt |
| --- | --- |
| Orte und Räume | Name und Beschreibung eines vorhandenen Orts (die Beschreibung bleibt eine Notiz) |
| Mobs und Bosse | Mob in der Bibliothek mit Ausrüstung, Werten, Effekten und Beute |
| Loot und Gegenstände | Loot-Table, auf Wunsch mit einem Tag, der die Truhen am Ort damit füllt |
| Ereignisse und Ansagen | Regel; mit Wellen (oder ohne den nötigen Ort) ein Tag |

Was es in der gewählten Version nicht gibt, fällt weg und steht am Entwurf. Das Modell läuft lokal oder über ein Programm, die
Einrichtung ist dieselbe wie bei den [Loot-Vorschlägen](#loot-tables-vorschlagen-lassen). **Gesendet werden** die Geschichte
(höchstens 16.000 Zeichen) und eine Übersicht des Projekts: Namen, Lage und Inhalt der Orte (höchstens 140), Mobs, Loot-Tables,
Wellen, Regeln und Tags. „Ansehen“ zeigt den genauen Text.

## Kits, Loot, Drops und Wellen vergleichen

**Bibliothek → Vergleich** misst alles in Punkten, berechnet aus den Werten von Minecraft (Schaden, Rüstung, Heilung,
Verzauberungen). 10 Punkte mehr heißt etwa 1,3-mal so stark, 40 Punkte mehr etwa 2,7-mal. Daraus ergeben sich vier Stufen:

| Stufe | zu schaffen |
| --- | --- |
| 1 | mit dem Start-Kit |
| 2 | mit dem, was man in Stufe 1 dazu findet |
| 3 | mit Items der Stufe 2 |
| 4 | schwierig, mit gutem Spielen |

Steht die Stufe im Namen einer Loot-Table, eines Mobs, der Wellen oder des Tags („Stufe 3“, `stufe_3`, „Tier 3“), gilt sie als
gewollt; unter „Gedacht für“ lässt sie sich auch festlegen. Feste Regeln melden, was nicht passt:

- **Kits**: deutlich stärker oder schwächer als das mittlere
- **Loot**: Ausrüstung passt nicht zur Stufe, eine Loot-Table sticht heraus, zwischen zwei Stufen fehlt der Sprung
- **Drops**: starke Gegner lassen kaum etwas fallen oder schwache zu viel
- **Wellen**: zu schwer, falsche Stufe, Belohnung passt nicht

Unter **Maßstab** bekommen Items und Gegner eigene Punkte, und die Regeln lassen sich einstellen oder abschalten. Unter
**Sprachmodell** beurteilt ein Modell dasselbe in Worten und schlägt Änderungen vor (Anzahl, Gewicht, Leben, Wellengröße …). Neben
den Vorschlägen steht, was die festen Regeln danach melden würden; ins Projekt kommt nur, was man anhakt und übernimmt.
**Gesendet werden** Kits, Loot-Tables, Mobs und Wellen mit ihren Punkten, „Ansehen“ zeigt den genauen Text. Die Einrichtung ist
dieselbe wie bei den Loot-Vorschlägen.

Es sind Schätzungen: Können, Gelände, Glück und besondere Fähigkeiten zählen nicht mit. Im Datapack steht davon nichts.

## Loot-Tables vorschlagen lassen

Bibliothek → Loot-Tables → „Vorschlagen lassen …“: beschreiben, was darin sein soll („Schmiede, mittlere Stärke“), Vorschau
mit Chancen ansehen, übernehmen. Was es in der gewählten Version nicht gibt, fällt weg und steht unter der Vorschau.

- **Lokales Modell**: Ollama (Port 11434) oder ein Programm mit OpenAI-Schnittstelle wie LM Studio (Port 1234). Alles bleibt
  auf dem Rechner. Auf einer Internetseite oder aus einer geöffneten Datei lässt Ollama den Generator nicht direkt
  herein, dann hilft die Brücke
- **Programm (CLI)**: Claude Code, mit dem Zugang auf dem eigenen Rechner. Der Browser darf keine Programme starten, das
  macht die **Brücke**: `node "/Pfad/zum/Mobgenerator/tools/mcp/server.mjs" --bruecke` im Terminal starten, offen lassen und
  den angezeigten Code eintragen. Läuft der MCP-Server schon durch Claude Code, ist die Brücke da. Claude läuft dabei
  ohne Werkzeuge und ohne Verlauf
- **Anderes Programm**: `MOBGENERATOR_CLI` vor dem Start setzen, z. B. `MOBGENERATOR_CLI="llm -m mein-modell"`. Es bekommt die
  Frage auf stdin und muss mit JSON auf stdout antworten. Die Webseite kann den Befehl nicht ändern

Gesendet werden nur die Beschreibung, die Minecraft-Version und Listen erlaubter IDs, nichts aus dem Projekt. Gibt es eine
Geschichte, geht sie mit, solange „Passend zur Geschichte“ angehakt ist.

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
- Attribute, Effekte, Handelsangebote, Reiter/Reittier, eigenes NBT; Tränke und beschriebene Bücher als Item
- **Schaden mit Waffe**: Der Generator zeigt, was pro Treffer ankommt; auf Wunsch gibt man den Gesamtschaden an
- **Boss**: Lebensleiste für alle im Umkreis und Ereignisse bei X % Leben, auf die Regeln reagieren
- **Teams**: Mobs im selben Team greifen sich nicht an (Räuber und ihre Gefangenen), auch bei Mobs, die schon in der Welt stehen
- **Truhe mit Loot-Table** für Esel, Maultiere, Lamas und Händlerlamas: der Inhalt wird direkt nach dem Beschwören
  aus einer Loot-Table gewürfelt (als Befehlsfolge oder `.mcfunction`)
- Verzauberungen nur bei Items, die im Spiel verzauberbar sind (nicht bei Pferde-/Wolfsrüstung, Sattel, Teppich …)
- **Drops**: eigene Loot-Table aus dem Loot-Bereich verknüpfen, Drops eines anderen Mobs oder gar keine

## Loot-Tables

- **Mehrere Loot-Tables pro Projekt** in der Liste „Meine Loot-Tables“ – neu anlegen, wechseln, duplizieren, löschen;
  im Mob-Generator direkt als Drops oder Truheninhalt auswählbar
- Alle Items mit Bildern, deutschen bzw. englischen Namen und Suche (findet beide)
- Pools, Gewichte mit Live-Prozentanzeige, Mengen, „Nichts“-Einträge, Item-Tags, verschachtelte Loot-Tables
- Verzauberungen, Namen, Lore, Haltbarkeit, Tränke, Bücher mit Text (z. B. für Lesepulte), Seltenheit, Glanz, Custom Model Data
- 21 Umgebungsbedingungen (Wetter, Tageszeit, Biom, Struktur, Höhe, Werkzeug, Plünderung, Scoreboard …), umkehrbar, UND/ODER
- Testwurf mit Statistik, Vanilla-Vorlagen der gewählten Version, Import vorhandener Loot-Tables
- Eigene Typen für Regal und Braustand (wahlweise ein Pool je Platz), Bücherregal (freie Plätze mit Büchern auffüllen),
  Item-Rahmen, Deko-Topf, Ofen und Rüstungsständer (ein Pool je Platz), Lesepult, Plattenspieler und Lagerfeuer
  (mit Garzeit) – jeweils mit passender Ansicht, Prüfung (passt das hinein?) und `/loot`-Befehlen. Die Item-Auswahl
  zeigt zuerst, was an die Stelle passt (Bücher, Schallplatten, Rüstung für den Platz …), den Rest nur auf Wunsch
- **Gemeißelte Bücherregale** selbst mit bis zu 6 Büchern bestücken (verzaubert, beschrieben mit Titel/Autor/Seiten …)
  und als Block setzen oder als fertig gefülltes Item geben – es sind nur Bücher wählbar, genau wie im Spiel

## Sprache: Deutsch / English

In den Einstellungen (Menü oben links) lässt sich die Oberfläche zwischen **Deutsch** und **English** umschalten. Die Wahl wird im Browser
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
und kurze Erklärtexte, die sich in den Einstellungen unter „Erklärtexte“ ausblenden lassen.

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
Tod/Respawn, Sieg, Kill-Belohnung, Kompass) wird beim Laden auf Fehler geprüft, aber nicht durchgespielt. Beim
Startpaket werden die Phasen ohne Spieler durchlaufen (Countdown → Absprung → alle gelandet → PvP an) und geprüft,
dass PvP vorher aus, danach an und nach `stop` wie vorher ist; Fliegen und Landen selbst brauchen echte Spieler.
Regeln ohne Spieler: Rundenstart und frühe Zeitpunkte, Knopf (einmal / jedes Mal), Reaktion auf eine
andere Regel, Schalter (Hebel umlegen → Block gesetzt) und Mobs am Ort. Test-Hilfen: jede Regel von Hand auslösen,
Rundenzeit, und dass ohne laufende Runde nichts passiert.
Mob-Plan: Die gescannten Mobs werden mit ihren UUIDs beschworen, dann `mobplan/welt` (Originale entfernt, „bleibt“
ohne Despawn, Wunsch-Mob „einmal“ genau einmal – auch beim zweiten Anwenden), Rundenstart (Kopien, Ersatz und
Wunsch-Mobs am Platz und in Blickrichtung, „zurück an den Platz“) und `stop` (Kopien weg, Einmal-Mobs bleiben).
Räume: An der Mitte jedes Quaders (und drei Blöcke darüber) wird geprüft, ob das Datapack den richtigen Raum erkennt.
Der Testserver läuft mit `pause-when-empty-seconds=0`, sonst hält er ohne Spieler nach 60 s an.

### Schnelle Tests ohne Server

Für jede Änderung gibt es Tests, die ohne Minecraft-Server und ohne Browser in wenigen Sekunden laufen (Node 22+,
keine Pakete nötig):

```bash
npm test          # oder: node --test "tests/*.test.mjs"
```

Sie laden alle Skripte aus `index.html` in Node (`tests/app.mjs`) und prüfen:

- **Datapack**: ein Beispielprojekt, das fast alles benutzt (`tests/beispielprojekt.mjs`: alle Ereignis-Vorlagen,
  alle Bausteine, Teams, Lobby mit Kits, Kopfgeld …), für jede Version ab 1.21.5 und beide Sprachen: keine Meldungen
  in der Prüfung, gültiges JSON, `pack.mcmeta` passend zur Version, **jede aufgerufene Funktion existiert**, keine
  Werte wie `undefined` oder `NaN` in Befehlen; dazu Versionsunterschiede (Spielregeln, Weltgrenze) und dass die
  Prüfung ungültige Projekte blockiert
- **Loot-Tables**: alle Formate (1.21 bis 26.3) mit jeder Bedingung, `modifier` gegenüber `functions`, `clock`
- **CSV**: Trennzeichen, BOM, Anführungszeichen, Abgleich beim erneuten Import (Tags, ausgeblendet, UUID)
- **Tags und Orte**: Orte ineinander und übereinander, Vorrang, Filter, Datapack aus Tags, Umstellung älterer Projekte
- **Biome und Mob-Spawning**: Biom-Daten lesen, Vorrang innerer Orte, erzeugte Funktionen, Prüfungen
- **Sprachmodell**: jedes Werkzeug, Rücknahme bei Fehlern, MCP-Protokoll, Brücke zum Browser und ihre Absicherung
- **Projekt**: Projektdatei speichern und öffnen, Browser-Speicher, kaputte oder lückenhafte Dateien, alte Formate
- **Grundlagen**: alle Skripte laden (Deutsch und Englisch), jede Datei unter `js/` steht in `index.html`,
  keine fehlenden oder unbenutzten Übersetzungen

Auf GitHub laufen sie bei jedem Push automatisch (`.github/workflows/tests.yml`), zusammen mit einer Syntaxprüfung
aller Skripte und der Python-Werkzeuge.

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
css/style.css              Grundgerüst und Editoren
css/oberflaeche.css        Design der Oberfläche (Farben, Kopfzeile, Karte, Menüs, Tags, Bibliothek, Runde)
js/
  main.js                  startet alle Bereiche
  kern/                    i18n.js (Sprache umschalten), projekt.js (Projektmodell, Format 2, Laden/Speichern,
                           alte Dateien umwandeln), csv.js (CSV lesen und abgleichen), zip.js (ZIP ohne Bibliothek),
                           einstellungen.js (Einstellungsfenster, Farbschema, kompakte Ansicht),
                           verlauf.js (Rückgängig/Wiederholen für das ganze Projekt), api.js (Werkzeuge für Sprachmodelle)
  oberflaeche/             rahmen.js (Kopfzeile, Projektmenü, Suche, Hinweise), menue.js (Kontextmenüs), filter.js,
                           tagseite.js (Bereich Tags), bibliothek.js, runde.js (Zeitstrahl, Seiten der Runde),
                           verbindung.js (Leitung zum Sprachmodell), geschichte.js (Seite Geschichte),
                           vergleich.js (Bibliothek → Vergleich)
  daten/                   mcdata.js, mobdata.js, befehle.js (Befehlslisten je Version) – Minecraft-Daten (erzeugt, nicht von Hand bearbeiten)
  sprache/                 en.js, en-datapack.js – englische Texte
  hilfe/                   hilfe.js, hilfe-datapack.js – Erklärtexte, „?“-Popover, Anleitung
  loot/                    loot.js (Bereich Loot-Tables und gemeinsame Bausteine: Item-Auswahl, Bilder, Versionen),
                           export.js (Loot-Table → JSON, alle Formate), buecherregal.js (Bücherregal-Baukasten),
                           vorschlag.js (Loot-Table vom Sprachmodell vorschlagen lassen, Anfragen an das Modell)
  geschichte/              geschichte.js (Geschichte, Ideen und Entwürfe: fragen, prüfen, übernehmen)
  vergleich/               werte.js (Punkte für Items, Ausrüstung, Loot und Mobs), vergleich.js (Stufen und feste Regeln),
                           ki.js (Beurteilung durch ein Sprachmodell: fragen, prüfen, übernehmen)
  mobs/                    mob.js (Bereich Mobs), vorlagen.js (Mob-Vorlagen, Varianten, Mob-Funktionen)
  bausteine/               bausteine.js – Bereich Bausteine
  ereignisse/              ereignisse.js (Bereich: Gebiete, Wellen, Zeitleiste), werkzeuge.js (Vorlagen, Wellen-Generator)
  karte/                   karte.js (Planer: Werkzeuge, Ebenen, Auswahl, Eigenschaften), hoehen.js
                           (Höhen-Regler, Höhenfarben, Gänge), dinge.js (Loot-Stellen und
                           Mobs zeichnen, Häufchen, Liste), orte.js (Orte-Baum, Bereiche, Höhe),
                           biome.js (Biome wählen und zeichnen, Mob-Mischungen), raeume.js (Werkzeug Raum),
                           regeln.js (⚡ auf der Karte, Werkzeug Regel), mobs.js (Ebene Mobs, Werkzeug Mob, Mob-Plan),
                           pruefung.js (Warnungen als Marker und Liste), schnitt.js (Werkzeug Seitenansicht)
  welt/                    tags.js (Tags, Orte, Vorrang, Filter, Übersetzung fürs Datapack), modell.js (Weltmodell aus dem Welt-Export: lesen, Höhenschnitt, Boden suchen, Projektdatei),
                           biome.js (Biome als Orte, Biom-Daten des Welt-Exports),
                           raeume.js (begehbare Zellen, Räume füllen/teilen, Quader und Spawnplätze),
                           hoehen.js (Etagen mit Räumen, Gängen und Höhlen, Farbe nach Höhe),
                           mobs.js (Mob-Scan, Gruppen, Mob-Plan: Entscheidungen, Wunsch-Mobs, SNBT-Kopie),
                           pruefung.js (Prüfungen mit Ort), schnitt.js (senkrechter Schnitt)
  zusammenbau/             zusammenbau.js (Export-Fenster, Prüfung), spiel.js (Kästen der Runde), loot.js (CSV-Import), fehlend.js (Rückfrage zu fehlenden Loot-Dingen), regeln.js (Regel-Liste und -Editor)
  datapack/                datapack.js (Laufzeit-Kern start/takt/stop, Versionsunterschiede, panel.json),
                           loot.js, gebiete.js, spawns.js (Mob-Spawning), raeume.js, regeln.js, mobplan.js, bausteine.js, spiel.js,
                           tode.js (Tode, Kills, benutzte Items), boss.js (Lebensleiste, Teams für Mobs), ortsname.js, befehle.js (Prüfung aller Befehle), test.js (Test-Hilfen) – Datenmodell und Funktionen je Teil
tools/
  lootscan.py              Loot-Stellen einer Welt als CSV (ohne Panel)
  test_datapack.py         Datapacks auf echten Servern prüfen
  mcp/                     server.mjs (MCP-Server für Sprachmodelle, Brücke für Loot-Vorschläge), kopflos.mjs (App ohne Browser laden, auch für die Tests)
  daten/                   gen_data.py (Minecraft-Daten erzeugen), gen_befehle.py (Befehlslisten) mit mcdoc-Parser, Render-Ebenen und Attribut-Abfrage
  sprache/                 i18n_missing.mjs, i18n_merge.py, i18n_prune.py – englische Texte finden, eintragen, aufräumen
tests/                     schnelle Tests ohne Server (npm test): app.mjs (App in Node, Auswertung),
                           beispielprojekt.mjs, *.test.mjs
docs/
  MCP-SERVER.md            Anleitung für den MCP-Server: einrichten, benutzen, alle Werkzeuge
  NEUE-FUNKTIONEN.md       die 16 Neuerungen vom 27.12.2026 und ihre Aufrufe über den MCP-Server
  PANEL-SCHNITTSTELLE.md   CSV, ZIP und panel.json im Zusammenspiel mit dem Server-Panel
```

Rahmen und Seiten liegen in `oberflaeche/`, die Editoren in ihrem Ordner (`loot/`, `mobs/`, `bausteine/`, `ereignisse/`, `karte/`, `zusammenbau/`), was daraus
im Datapack entsteht in `datapack/`. Die Skripte werden in `index.html` in fester Reihenfolge geladen.

Bilder: gerenderte Icons von [mc.nerothe.com](https://mc.nerothe.com), sonst die offiziellen Texturen aus misode/mcmeta.

## Lizenz

MIT
