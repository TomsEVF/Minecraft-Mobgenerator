'use strict';

/* Erklärtexte („?“-Knöpfe) für Datapack, Bausteine und Zusammenbau – Format wie in hilfe/hilfe.js */
const HELP_DP = {
    settings: tr`Ein **Datapack** ist ein Ordner bzw. eine ZIP-Datei im Welt-Ordner deines Servers (world/datapacks/). Es kann Loot-Tables, Funktionen (Befehlslisten) und mehr enthalten – ganz ohne Mods oder Plugins.

• **Name**: nur für dich, z. B. „PvP-Event“.
• **Namespace**: der Ordnername im Datapack. Alle Funktionen heißen danach, z. B. /function pvp_event:start.
• **Sprache der Ansagen**: in dieser Sprache schreibt das Datapack alles, was Spieler im Spiel lesen.`,

    sprache: tr`Titel, Chat-Nachrichten, Countdown und Siegeransage werden beim Export in **einer** Sprache ins Datapack geschrieben. Für jede Nachricht kannst du einen deutschen und einen englischen Text eingeben; fehlt der englische, wird der deutsche benutzt.

Willst du beide Sprachen anbieten, exportiere das Datapack zweimal und lege das passende auf den Server.`,

    export: tr`Rechts siehst du, was im Datapack landet, und ob alles zusammenpasst.

• **Rote Einträge** sind Fehler – dann wird kein Datapack erzeugt, weil es im Spiel nicht laden oder nicht funktionieren würde.
• **Gelbe Einträge** sind Hinweise – das Datapack funktioniert, aber vielleicht nicht so, wie du denkst.

Die ZIP-Datei legst du unentpackt in world/datapacks/ und führst /reload aus.`,

    mobLibrary: tr`Jeder Mob, den du hier baust, ist eine **Vorlage** im Projekt. Im Datapack wird jede Vorlage eine Funktion, die Spawn-Gebiete und Wellen aufrufen.

• **+ Neuer Mob** legt eine weitere Vorlage an – die anderen bleiben erhalten.
• **⧉** dupliziert eine Vorlage, z. B. um daraus eine ähnliche zu bauen.
• **🗑** löscht sie. Wird sie noch in einer Welle benutzt, fragt der Generator nach.

Spawn-Ei, Spawner und /summon gibt es weiterhin rechts – auch für Vorlagen, die im Datapack benutzt werden.`,

    mobName: tr`Der Name der Vorlage ist nur für dich (z. B. „Burgwache“). Den Namen über dem Kopf des Mobs stellst du unter „Name & Aussehen“ ein.

Der **Funktionsname** ist der Name der Funktion im Datapack. Ändern ist jederzeit möglich – Wellen, die den Mob benutzen, werden mitgezogen.`,

    mobDatapack: tr`So wird der Mob im Datapack beschworen. Jeder Event-Mob bekommt automatisch Tags, mit denen das Datapack ihn zählen und aufräumen kann:

• **Namespace** (z. B. pvp_event): alles, was zum Event gehört
• **Namespace_mob**: alle Event-Mobs (für die Grenze „insgesamt pro Runde“)
• **mob_<Funktionsname>**: genau diese Vorlage
• dazu Gebiet und Welle, wenn eine Welle ihn beschwört

Beim Rundenende entfernt das Datapack alles mit dem Event-Tag.`,

    persistent: tr`Normale Monster verschwinden, wenn kein Spieler in der Nähe ist. Für Event-Mobs ist das meist unerwünscht – ein Gebiet würde sich sonst von selbst leeren. Voreinstellung: an.`,

    noPickup: tr`Manche Mobs (Zombies, Skelette …) heben Items vom Boden auf – in einer PvP-Runde z. B. die Beute besiegter Spieler. Mit diesem Haken tun sie das nicht. Voreinstellung: an.`,

    variants: tr`Eine **Variante** ist derselbe Mob in einer anderen Stärke, ohne dass du ihn kopieren musst – z. B. „Stark“ mit mehr Leben oder „Boss“ mit Netheritrüstung, größerer Gestalt und besseren Drops.

Leere Felder bedeuten „wie der normale Mob“. Änderst du später den normalen Mob, ändern sich die Varianten mit.

Jede Variante wird eine eigene Funktion (mobs/<mob>/<variante>). In einer Welle wählst du, welche Variante erscheint.`,

    gebiete: tr`Ein **Spawn-Gebiet** ist ein Ort, an dem Mobs erscheinen – z. B. eine Burg, eine Höhle oder eine Wiese. Jedes Gebiet beantwortet vier Fragen:

• **Wo** erscheinen die Mobs? Feste Punkte oder eine Fläche
• **Wann** geht es los? Wenn ein Spieler kommt, zu einer bestimmten Zeit, nach einer anderen Welle …
• **Welche und wie viele?** Eine oder mehrere Wellen – eigene Mobs aus dem Bereich Mobs und normale Minecraft-Mobs gemischt
• **Wann ist Schluss?** Grenzen, damit der Server nicht überläuft

Mit **✨ Aus Vorlage** fängst du mit einem fertigen Ereignis an: Burg-Verteidigung, Dorf-Raid, Hinterhalt in der Mine oder eine endlose Arena. Danach passt du alles an.

Während der Runde hält das Datapack die Chunks der Gebiete geladen, damit Mobs gezählt und am Ende sicher entfernt werden.`,

    maxMobs: tr`Wie viele Event-Mobs es in der ganzen Runde höchstens gleichzeitig geben darf – über alle Gebiete zusammen. Ist die Grenze erreicht, warten die Wellen, bis wieder Platz ist.`,

    wo: tr`• **Feste Spawnpunkte**: für Dungeons, Höhlen und Burgräume – überall, wo es auf den genauen Block ankommt. Ein Mob erscheint zufällig an einem der Punkte. Die Y-Koordinate ist der Block, auf dem der Mob steht (eins über dem Boden).
• **Fläche**: für offenes Gelände, Wälder und Wiesen. Ein Mob erscheint an einer zufälligen Stelle auf der Oberfläche (nicht im Wasser).

Koordinaten siehst du im Spiel mit F3. Mehrere Punkte kannst du auf einmal einfügen, je Zeile „x y z“.`,

    bereich: tr`Der **Auslöse-Bereich** ist das Gebiet selbst plus ein Rand. Ist ein Spieler darin, gilt er als „im Gebiet“ – für den Auslöser „betreten“, den Takt, die Ansage und das Zurücksetzen.

Mit **Höhe von … bis** begrenzt du den Bereich nach oben und unten, damit z. B. ein Dungeon unter der Erde nicht durch Spieler darüber ausgelöst wird.`,

    wann: tr`• **Spieler betritt den Bereich**: z. B. sobald jemand das Burgtor durchschreitet
• **Spieler in der Nähe eines Punktes**: z. B. näher als 16 Blöcke am Höhleneingang
• **Zeitpunkt**: z. B. 5 Minuten nach Rundenstart
• **Ereignis**: nachdem eine bestimmte Welle eines anderen Gebiets besiegt ist
• **Dauernd im Takt**: alle X Sekunden die nächste Welle, solange ein Spieler im Bereich ist
• **Glocke läuten**: sobald ein Spieler im Bereich eine Glocke läutet – z. B. die Dorfglocke für einen Raid
• **Nur per Knopf**: im Server-Panel oder per /function

Von Hand auslösen kannst du jedes Gebiet: /function <namespace>:gebiete/<id>/ausloesen. Läuft es schon, startet das die nächste Welle.

**Einmal pro Runde** oder **wiederholbar**: Nach der letzten Welle wartet das Gebiet die Abkühlzeit ab und kann dann erneut ausgelöst werden.`,

    wellen: tr`Eine **Welle** ist eine Gruppe von Mobs, z. B. 4 Skelette und 2 Zombies. **+ Eigener Mob** nimmt eine Vorlage aus dem Bereich Mobs (mit Varianten wie „stark“), **+ Normaler Mob** einen Minecraft-Mob ohne eigene Einstellungen. Beide lassen sich mischen.

• **Verzögerung**: wie lange es nach dem Start der Welle dauert, bis der erste Mob erscheint
• **Abstand**: alle X Sekunden ein Mob statt alle auf einmal
• **Nächste Welle**: wenn alle tot sind, wenn nur noch X übrig sind oder nach einer Zeit
• **Ansage**: Titel und Ton beim Start, z. B. „Die Burgwache erwacht!“

Eine Welle gilt als **besiegt**, wenn alle ihre Mobs erschienen und tot sind. Darauf können andere Gebiete und der Ablauf reagieren.

**Zeitleiste**: Jede Welle ist ein Balken. Die gepunktete Linie davor ist die Verzögerung, der Balken die Zeit, in der ihre Mobs erscheinen. Zieh einen Balken, um die Welle zu verschieben, oder seinen rechten Rand, um den Abstand zwischen den Mobs zu ändern. Ein Klick auf ⏸/⏱ wechselt, wann die nächste Welle kommt. Gestreift = „wartet, bis gekämpft ist“ – wie lange das dauert, hängt von den Spielern ab.`,

    generator: tr`**Wellen erzeugen** macht aus Welle 1 eine ganze Reihe, die immer schwerer wird:

• **Mehr Mobs je Welle**: z. B. +25 % – aus 4 werden 5, 6, 8 …
• **Stärkere Variante ab Welle X**: eigene Mobs mit Varianten (z. B. „stark“) wechseln ab dieser Welle
• **Boss in der letzten Welle**: ein zusätzlicher Mob, eigener oder normaler
• **Zwischen den Wellen**: wann die nächste kommt, und auf Wunsch eine Ansage „Welle X“

Die Vorschau zeigt alle Wellen. Danach sind es ganz normale Wellen, die du einzeln ändern kannst. Erneut erzeugen ersetzt alle Wellen ab Welle 2.`,

    anzeige: tr`Die **Raid-Anzeige** ist eine Bossbar oben am Bildschirm, wie beim echten Raid: Sie zeigt den Namen, die laufende Welle („Welle 2/5“) und wie viele Mobs dieser Welle noch übrig sind (noch nicht erschienene mitgezählt).

Sehen können sie nur Spieler im Auslöse-Bereich, und nur, solange Wellen laufen. Farbe und Aussehen (durchgehend oder in Abschnitten) stellst du hier ein.`,

    belohnung: tr`Was passiert, wenn die letzte Welle besiegt ist:

• **Loot-Kategorie nachfüllen**: alle Truhen einer Kategorie werden neu befüllt
• **Gesperrte Truhe entsperren**: eine Truhe in der Welt ist während der Runde verschlossen und wird jetzt geöffnet und befüllt
• **Neue Truhe setzen**: an der Stelle erscheint eine Truhe mit Beute (beim Rundenende wird sie wieder entfernt)
• **Items fallen lassen**: die Beute fällt an der Stelle auf den Boden`,

    grenzen: tr`Damit der Server nicht überläuft und PvP im Vordergrund bleibt:

• **Höchstens gleichzeitig**: mehr Mobs dieses Gebiets gibt es nie auf einmal; die Welle wartet, bis wieder Platz ist
• **Mindestabstand**: kein Mob erscheint näher als so viele Blöcke an einem Spieler
• **Zurücksetzen**: sind alle Spieler länger als die angegebene Zeit weg, verschwinden die Mobs und die Wellen beginnen von vorn

Beim Rundenende werden alle Event-Mobs entfernt – ohne Beute fallen zu lassen.`,

    bausteine: tr`**Bausteine** sind Dinge, die zu einem bestimmten Zeitpunkt der Runde passieren. Jeder wird einzeln gebaut und im Zusammenbau auf die Zeitleiste (den Ablauf) gezogen – erst dann wirkt er.

Beispiel: beim Start Startplattformen und Countdown, nach dem Countdown die Weltgrenze, nach 5 Minuten eine Nachricht.

Was für die ganze Runde gilt – Teams, Kit, Spielregeln, Leben und Sieg, Zeitlimit … –, steht im Zusammenbau unter **Spiel-Einstellungen**.`,

    spiel: tr`Die **Spiel-Einstellungen** gelten für die ganze Runde und sind ab dem Start aktiv – du musst sie nicht in den Ablauf ziehen. Beim Start in dieser Reihenfolge: Spielregeln (Spieler zurücksetzen) → Teams → Serie → Kits → Siegprüfung; danach der Ablauf (z. B. Startplattformen und Countdown).

Jeder Kasten ist ein Thema. Die grüne Marke zeigt, was eingeschaltet ist.`,

    hunger: tr`Ohne **Hunger** bleiben alle Spieler während der Runde satt (dauerhafte Sättigung). So geht es nur ums Kämpfen, nicht ums Essen.`,

    schutzzeit: tr`In der **Schutzzeit** können sich Spieler am Anfang nicht gegenseitig schaden – Zeit zum Ausrüsten und Verteilen. Danach erscheint „PvP an!“.

Ab Minecraft 1.21.9 nutzt das Datapack die Spielregel „pvp“ (Mobs können weiter Schaden machen). In älteren Versionen gibt es die Regel nicht; dort schützt stattdessen Widerstand V vor jedem Schaden.`,

    zeitlimit: tr`Die Runde endet spätestens nach dieser Zeit (gezählt ab Rundenstart):

• **Sudden Death**: alle leuchten, auf Wunsch schrumpft die Grenze und niemand heilt sich mehr – bis die Siegbedingung greift
• **Sieger nach Kills**: wer die meisten Kills hat, gewinnt (bei Teams zählen alle Kills des Teams)
• **Unentschieden**: die Runde endet ohne Sieger

Gewinnt vorher jemand, ist das Zeitlimit hinfällig. Die Restzeit kann als Bossbar oben am Bildschirm stehen.`,

    anzeigeSpiel: tr`Was rechts am Bildschirm (Seitenleiste) und in der Spielerliste (Tab-Taste) steht:

• **Kills**, **Tode**: in dieser Runde
• **Leben**: mit der Siegbedingung
• **Punkte**: bei einer Serie
• **Übrige Spieler je Team**: wie viele aus jedem Team noch im Spiel sind

Nach der Runde wird die Anzeige wieder geleert.`,

    killBelohnung: tr`Wer einen anderen Spieler tötet, bekommt sofort eine Belohnung: Heilung, Items und Effekte – z. B. ein Goldapfel oder ein paar Pfeile.

**Kopfgeld**: Der Spieler mit den meisten Kills (ab einer Mindestzahl) wird gesucht und leuchtet auf Wunsch. Wer ihn erwischt, bekommt zusätzlich das Kopfgeld. Das Datapack erkennt Kills über Fortschritte (Advancements), die sofort wieder zurückgesetzt werden.`,

    ortung: tr`Damit sich niemand ewig versteckt:

• **Alle leuchten kurz**: ab einer Minute in der Runde alle X Sekunden für ein paar Sekunden – jeder sieht jeden durch Wände
• **Kompass**: jeder bekommt einen Kompass in Schnellleisten-Platz 9, der immer auf den nächsten Gegner zeigt (bei Teams nur auf andere Teams)`,

    verboten: tr`Items, die es in der Runde nicht geben soll – z. B. Enderperlen, Totems oder Elytren. Das Datapack nimmt sie Spielern regelmäßig ab und löscht liegen gelassene. In Truhen bleiben sie liegen: Nimm sie dafür aus deinen Loot-Tables heraus.`,

    b_modus: tr`**Jeder gegen jeden** oder **Teams**. Bei Teams legst du Namen, Farben, die höchste Teamgröße und Freundbeschuss fest.

• **Zufällig**: alle Spieler werden beim Start gleichmäßig verteilt.
• **Per Befehl**: du teilst vor dem Start selbst zu (/team join …); wer kein Team hat, wird zufällig verteilt.`,

    b_runde: tr`**Einzelne Runde**: du startest sie von Hand, sie endet mit dem Sieg.

**Serie**: mehrere Runden am Stück. Nach jeder Runde wird alles zurückgesetzt, nach der Pause beginnt die nächste. Punkte gibt es für Rundensiege, Kills und fürs Überleben (je Gegner, der vor dir ausscheidet); am Ende wird der Gesamtsieger angesagt.`,

    b_kit: tr`Die **Startausrüstung**: Items mit Verzauberungen, Rüstung und Effekte. Klick ein Item an, um Verzauberungen, Namen und mehr einzustellen. Mit „Für“ gibst du das Kit nur einem Team – für jedes Team ein eigenes Kit, mit „+ Kit“ oder ⧉.`,

    b_plattformen: tr`Startplattformen sind Positionen, auf die die Spieler beim Aufruf teleportiert werden – jeder auf eine eigene.

• **Zufällig**: welche Plattformen benutzt werden, ist jede Runde anders.
• **Der Reihe nach**: zuerst Plattform 1, dann 2 …

Bei Teams kannst du Plattformen einem Team zuordnen.`,

    b_countdown: tr`Zählt die Sekunden als großen Titel oder in der Actionbar herunter, auf Wunsch mit Ton. Mit „festhalten“ können sich Spieler bis zum Ende nicht bewegen. Ist der Countdown fertig, kann der Ablauf darauf reagieren.`,

    b_weltgrenze: tr`Die **Weltgrenze** zwingt die Spieler in die Mitte. Erst wird sie auf die Startgröße gesetzt, dann schrumpft sie in **Phasen**: warten, dann in einer bestimmten Zeit auf eine neue Größe.

Im Ablauf wählst du, ob du nur die Startgröße setzt, eine einzelne Phase startest oder alle Phasen nacheinander laufen lässt.`,

    b_nachricht: tr`Eine Nachricht an alle (oder ein Team): als großer Titel mit Untertitel, im Chat oder in der Actionbar, mit Farbe und Ton. Gib den Text auf Deutsch und Englisch ein – ins Datapack kommt die Sprache aus den Datapack-Einstellungen.`,

    b_regeln: tr`Spielregeln, die beim Rundenstart gesetzt werden – z. B. natürliches Mob-Spawnen aus (wichtig bei Spawn-Gebieten), feste Tageszeit, kein Feuer, Spielmodus Abenteuer. „unverändert“ lässt die Regel, wie sie ist.

Mit „Nach der Runde die Regeln wie vorher“ merkt sich das Datapack die alten Werte und stellt sie am Ende wieder her.`,

    b_effekte: tr`Ein Effekt für alle Spieler (z. B. Tempo zum Start) oder nur für Spieler in einem Spawn-Gebiet (z. B. Langsamkeit im Sumpf), für eine bestimmte Zeit oder bis zum Rundenende.`,

    b_sieg: tr`Wann ist die Runde gewonnen? Wenn nur noch **ein Spieler** bzw. **ein Team** übrig ist.

• **Leben**: wie oft man sterben darf, bevor man ausscheidet. Ausgeschiedene schauen zu.
• **Respawn**: wo man mit Leben übrig wieder erscheint.
• **Wer zu spät kommt**: schaut zu oder steigt mit Team, Plattform und Kit ein.

Die Prüfung läuft ab Rundenstart. Mit „Schutz nach dem Respawn“ sind Wiederbelebte ein paar Sekunden unverwundbar.`,

    kitRespawn: tr`Spieler mit Leben übrig bekommen dieses Kit nach jedem Respawn erneut (bei „Inventar leeren“ wird vorher geleert). Wirkt zusammen mit der Siegbedingung.`,

    festhalten: tr`Während des Countdowns können sich die Spieler nicht bewegen und nicht springen. Am Ende (oder wenn die Runde gestoppt wird) wird das wieder aufgehoben.`,

    phasen: tr`Jede Phase: erst **warten**, dann in der angegebenen Zeit auf die neue **Größe** schrumpfen. Die Größe ist die Kantenlänge in Blöcken (100 = 50 Blöcke in jede Richtung von der Mitte).`,

    blockOutput: tr`So sieht der Baustein im Datapack aus. Der Ablauf ruft die erste Funktion auf; manche Bausteine haben Hilfsfunktionen (z. B. ein Spieler bekommt das Kit, eine Sekunde Countdown).`,

    ablauf: tr`Der **Ablauf** ist die Zeitleiste der Runde: was beim Start passiert, was nach 5 Minuten passiert und worauf reagiert wird (z. B. „Welle 3 besiegt“).

• Zieh einen Baustein oder eine Aktion aus der Liste links auf einen Zeitpunkt – oder klick ihn an.
• Einträge kannst du auf einen anderen Zeitpunkt ziehen; mit ⚡ hängst du sie an ein Ereignis.
• Zum selben Zeitpunkt läuft alles in der angezeigten Reihenfolge (↑ zum Umsortieren).

Fest eingebaut: **Runde beenden** (beendet die Runde, bei einer Serie folgt die nächste), **Loot befüllen**, **Loot leeren** und **Gebiet auslösen**.`,

    lootStellen: tr`**Loot-Stellen** sind die Truhen, Fässer, Regale, Töpfe, Öfen, Braustände, Lagerfeuer, Lesepulte, Plattenspieler, verdächtigen Sand-/Kiesblöcke, Item-Rahmen, Rüstungsständer, Loren und Boote mit Truhe deiner Welt, die zum Rundenstart Beute bekommen sollen.

1. Positionen als CSV importieren (aus dem Server-Panel oder mit tools/lootscan.py)
2. **Kategorien** anlegen, z. B. Burg, Mine, Mitte – jede mit einer Loot-Table
3. Stellen den Kategorien zuordnen (einzeln, per Mehrfachauswahl oder eine ganze Art)
4. Im Ablauf „Loot befüllen“ an den Rundenstart setzen

Stellen ohne Kategorie bleiben unberührt.`,

    csv: tr`Die CSV-Datei hat eine Kopfzeile mit den Spalten **dimension, x, y, z, block, gruppe, plaetze, inhalt_jetzt, name, uuid, facing** (Trennzeichen ; oder ,). Nötig sind nur x, y und z.

Du bekommst sie aus dem **Minecraft Server Panel** (Datapacks → Loot-Stellen als CSV) oder ohne Panel mit dem Skript aus dem Ordner tools/ des Generators:
python3 lootscan.py /pfad/zur/welt --groesse 1000 > loot-stellen.csv

Die Spalte **gruppe** sagt, wie eine Stelle befüllt wird (behaelter, regal, buecherregal, topf, ofen, braustand, lagerfeuer, lesepult, plattenspieler, archaeologie, rahmen, ruestungsstaender, fahrzeug, redstone). Fehlt sie, leitet der Generator das aus dem Block ab und zeigt einen Hinweis.

Die Spalte **facing** sagt, in welche Richtung ein Block oder Rüstungsständer schaut – die Karte zeigt sie als kleinen Pfeil, Lesepulte brauchen sie zum Befüllen. Ältere Dateien ohne diese Spalte gehen weiter.

Importierst du nach Umbauten erneut, gleicht der Generator über die Koordinaten ab: Bekannte Stellen behalten ihre Kategorie, neue werden als „neu“ und fehlende als „verschwunden“ markiert.`,

    kategorien: tr`Eine **Kategorie** fasst Loot-Stellen zusammen, die dieselbe Beute bekommen – z. B. alle Truhen in der Burg. Jede Stelle gehört zu höchstens einer Kategorie.

• **Loot-Table**: aus deiner Liste oder eine eigene ID (z. B. eine Vanilla-Table)
• **Behälter**: wie Vanilla (die Beute wird beim ersten Öffnen zufällig verteilt) oder sofort befüllen (Items liegen ab dem ersten Platz)
• **Nachfüllen**: z. B. die Mitte nach 10 Minuten erneut befüllen

Jede Kategorie ist eine eigene Funktion – zum Nachfüllen per Knopf oder als Belohnung eines Spawn-Gebiets.`,

    befuellung: tr`• **Wie Vanilla**: Die Truhe bekommt die Loot-Table und würfelt ihre Beute beim ersten Öffnen – zufällig über alle Plätze verteilt, wie bei Dungeon-Truhen.
• **Sofort befüllen**: Die Beute liegt sofort in der Truhe, lückenlos ab dem ersten Platz. So kannst du den Inhalt direkt prüfen.

Regale, Töpfe, Öfen, Braustände, Lagerfeuer, Lesepulte, Plattenspieler, Item-Rahmen und Rüstungsständer werden immer sofort befüllt. Spender, Werfer, Trichter und Werkzeugbänke (Art „Redstone“) sowie Loren und Boote mit Truhe (Truhenlore, Trichterlore, Truhenboot, Bambusfloß mit Truhe) verhalten sich wie Behälter.

• **Lesepult**: ein Buch (beschrieben oder Buch und Feder) – nimm dafür eine Loot-Table vom Typ „Lesepult“
• **Rüstungsständer**: mit einer Loot-Table vom Typ „Rüstungsständer“ füllt jeder Pool seinen Platz (Kopf, Brust, Beine, Füße, Hände), sonst kommt das erste Item auf den Kopf
• **Plattenspieler**: eine Schallplatte (Loot-Table vom Typ „Plattenspieler“) – sie spielt, sobald sie drin liegt
• **Regal** und **Braustand**: Mit „Jeder Pool füllt einen Platz“ an der Loot-Table würfelt jeder Pool für links, Mitte, rechts bzw. Flaschen, Zutat, Lohenstaub
• **Bücherregal**: Auf Wunsch füllt das Datapack freie Plätze mit normalen Büchern auf (Option an der Loot-Table)

• **Ofen**: Mit einer Loot-Table vom Typ „Ofen“ füllt jeder Pool seinen Platz (Zutat, Brennstoff, Ergebnis), sonst kommt nur das erste Item in den Ergebnis-Platz.
• **Lagerfeuer**: Bis zu 4 Items liegen auf dem Feuer. Brennt es, springen sie nach der Garzeit der Loot-Table heraus (rohes Essen gebraten); ist es aus, bleiben sie liegen.`,

    lobby: tr`Die **Lobby** ist offen, solange keine Runde läuft – nach dem Laden des Datapacks und nach dem Ende einer Runde (bei einer Serie erst nach der letzten).

• Jeder Spieler kommt an den **Lobby-Punkt**, im Abenteuermodus, ohne Schaden und ohne Hunger.
• Im Chat klickt er auf **[Bereit]** (nochmal klicken = nicht mehr bereit) und wählt, falls es wählbare Kits gibt, sein **Kit**. Das geht über /trigger – Spieler brauchen dafür keine Rechte.
• Sind **alle** in der Lobby bereit und mindestens so viele da wie eingestellt, läuft der **Countdown**. Meldet sich jemand ab oder kommt ein neuer Spieler dazu, bricht er ab.
• Danach startet die Runde wie mit dem Knopf „Runde starten“. Der Knopf funktioniert weiterhin und schließt die Lobby ebenso.

Wählbare Kits: Bei „Startausrüstung“ den Haken „in der Lobby wählbar“ setzen und einen Namen geben (z. B. Krieger, Bogenschütze). Jeder bekommt nur das gewählte – ohne Wahl das erste – auch nach dem Respawn. Kits ohne den Haken bekommen alle wie bisher.`,

    offline: tr`Was passiert, wenn jemand während der Runde das Spiel verlässt?

• **scheidet aus nach … Sekunden**: Bis dahin zählt der Spieler noch als im Spiel – bei einem kurzen Verbindungsabbruch kommt er einfach zurück. Ist er länger weg, scheidet er aus; die Siegprüfung zählt ihn nicht mehr. Kommt er danach wieder, schaut er zu.
• **Platz bleibt frei**: Der Spieler zählt weiter, bis er zurückkommt. Die Runde wartet so lange – bei 1 gegen 1 gewinnt also niemand, nur weil einer rausgeht. Beenden lässt sie sich dann über das Zeitlimit oder „Runde stoppen“.

Ohne diese Regel würde bei 1 gegen 1 der Verbliebene sofort gewinnen, sobald der andere rausgeht.`,

    hoehe: tr`Der **Höhen-Regler** neben der Karte schneidet die Welt in Schichten – oben die Oberfläche, darunter die Schichten aus dem Karten-Export des Panels (ohne Export Stufen zu je 32 Blöcken). Klicken, ziehen, Mausrad oder Bild auf/ab.

In einer Schicht ist alles **hell**, was unter freiem Himmel liegt – Wiesen, Wege, Plätze; wo die Schicht über dem Gelände liegt, scheint die Oberfläche durch. **Dunkel** ist alles unter Blöcken: Räume in Häusern, Höhlen, Keller und massiver Fels. Wo die Schicht unter Blöcken nur Luft hat (Höhle, Schlucht, unter einem Dach), siehst du den Boden der tieferen Schichten. Dafür braucht es die Höhenkarten aus dem Karten-Export; bei älteren Exporten ohne sie ist nur die durchscheinende Oberfläche etwas dunkler.

Mit Höhenkarten zeigt die Zeile unter der Karte beim Überfahren auch die Höhe (Gelände-Y, in einer Schicht das Boden-Y). Wählst du eine einzelne Loot-Stelle aus, springt der Regler auf ihre Schicht.

• **nur in dieser Höhe** (⇕): Loot-Stellen, Spawnpunkte und Startplattformen erscheinen nur, wenn ihr Y in der Schicht liegt; Spawn-Gebiete, wenn ihr Auslöse-Bereich hineinreicht. An der Oberfläche siehst du alles.
• **immer alle** (∞): Der Regler wechselt nur das Bild.`,

    ausblenden: tr`Manche Blöcke sind nur **Baumaterial** – z. B. Regale als Deko an der Wand. Blende sie aus, dann erscheinen sie weder auf der Karte noch in der Liste und werden **nie befüllt**.

• **Alle ausblenden**: die ganze Art, z. B. alle Regale
• **Leere ausblenden**: nur Stellen dieser Art, die beim Scan leer waren (Spalte „inhalt_jetzt“ der CSV = 0) – Baublöcke sind meist leer, Loot-Regale hast du vielleicht schon bestückt
• **Einzeln**: in der Liste mit ⊘ ausblenden, mit ↺ wieder einblenden; mehrere über die Auswahl

Einzelne Entscheidungen gehen vor die Regeln: Ein Regal, das du mit ↺ zurückholst, bleibt sichtbar, auch wenn alle Regale ausgeblendet sind. Beim erneuten CSV-Import bleibt alles erhalten, die Regeln gelten auch für neue Stellen. Mit „Ausgeblendete zeigen“ siehst du sie wieder (blass).`,

    zuordnen: tr`So ordnest du Stellen ihren Kategorien zu:

• **Ganze Art**: z. B. alle Regale → Bibliothek. Das gilt auch für neue Stellen dieser Art beim nächsten Import.
• **Mehrfachauswahl**: filtern, Zeilen anhaken (oder „alle gefilterten wählen“), Kategorie wählen, „Zuordnen“.
• **Einzeln**: direkt in der Zeile.

Die Spalte „Plätze“ zeigt, wie viel hineinpasst (Regal 3, Bücherregal 6, Topf 1, Lagerfeuer 4, Lesepult 1, Plattenspieler 1, Rüstungsständer 6, Trichterlore 5). Was nicht passt, fällt im Spiel weg – im Braustand kommt jedes Item in seinen Platz (Tränke, Zutat, Lohenstaub), der Rest fällt ebenso weg.`,

    karte: tr`Die **Karte** ist dein Planungstisch: Hier siehst du alles, was zur Runde gehört, und bearbeitest es direkt.

• **Auswählen** (V): Klick wählt, Umschalt + Klick nimmt dazu, im Leeren ziehen wählt alles in einem Rechteck oder Lasso. Gewähltes ziehst du mit der Maus an eine andere Stelle; Flächen haben Griffe zum Anpassen.
• **Rechteck** (R) und **Kreis** (C): als Spawn-Gebiet oder als Zone nur zur Planung
• **Punkt** (P): Loot-Stelle, Spawnpunkt eines Gebiets oder Startplattform setzen – mit der Höhe Y aus der Leiste oder – mit Höhenkarten im Karten-Export – automatisch auf Bodenhöhe + 1
• **Weg** (W), **Notiz** (N): Planung, z. B. Laufwege oder „Hier kommt die Brücke hin“
• **Messen** (M): Entfernung in Blöcken
• **Rückgängig**: Strg/⌘ + Z, **Löschen**: Entf

Rechts stehen die Eigenschaften der Auswahl: Kategorie einer Loot-Stelle, Name und Ecken eines Gebiets, Team einer Plattform … Bei mehreren Loot-Stellen ordnest du alle auf einmal einer Kategorie zu oder blendest sie aus.

**Aussehen der Loot-Stellen**: Die Farbe ist die Kategorie. Weit herausgezoomt hat jede Art ihre eigene Form (Kreis = Behälter, Quadrat = Regal, Dreieck = Ofen …), nah herangezoomt erscheint das Bild des Blocks. Die Legende links zeigt alle Arten auf der Karte.

Loot-Stellen aus der CSV bleiben an ihrem Ort (so stehen sie in der Welt). Selbst gesetzte Stellen (gestrichelter Rand) lassen sich verschieben und löschen und bleiben beim nächsten CSV-Import erhalten.

**Nach Regel wählen**: z. B. alle Regale, die beim Scan leer waren, nur in der gewählten Höhe oder im sichtbaren Ausschnitt – dann rechts zuordnen oder ausblenden.

**Höhe**: Der Regler neben der Karte geht Schicht für Schicht nach unten. Mit „nur in dieser Höhe“ zeigt die Karte nur, was in der Schicht liegt – so planst du auch Höhlen, Keller und Dungeons.

**Karte laden**: Am besten den Karten-Export des Panels (ZIP mit Oberfläche und Schichten) – die Bilder tragen ihre Koordinaten und liegen sofort richtig. Ein anderes Bild (z. B. aus Xaero’s World Map, Norden oben) passt du über zwei Stellen mit bekannten Koordinaten ein. Bilder werden verkleinert (höchstens etwa 2 MB je Ebene) in die Projektdatei eingebettet. Ohne Bild zeigt die Karte ein Koordinatengitter.`
};

/* ---------- Anleitung: Überblick vorne, Datapack-Schritte hinten ---------- */
function guideBox(no, title, text) {
    return h('div', { class: 'g-step' }, h('span', { class: 'step-no' }, no), h('div', null, h('b', null, title), h('div', { class: 'muted' }, text)));
}
GUIDE_STEPS.unshift({ key: 'start', title: tr('Überblick: die Bereiche'), icon: 'command_block', body: () => [
    h('p', null, tr('Mit diesem Generator baust du ein '), h('b', null, tr('Datapack für PvP-Runden')), tr(': Truhen-Loot zum Rundenstart, Mobs in Gebieten, Angriffswellen, Weltgrenze, Startplattformen und mehr. Heraus kommt eine ZIP-Datei, die auf jedem Server läuft – ohne Mods oder Plugins.')),
    h('div', { class: 'g-steps' },
        guideBox('1', tr('Loot-Tables'), tr('Beute für Truhen, Regale, Töpfe … – einzeln bauen, testen und als JSON herunterladen.')),
        guideBox('2', tr('Mobs'), tr('Eigene Mobs als Vorlagen, mit Varianten (stark, Boss). Auch als /summon, Spawn-Ei oder Spawner.')),
        guideBox('3', tr('Bausteine'), tr('Was zu einem Zeitpunkt passiert: Startplattformen, Countdown, Weltgrenze, Nachrichten, Effekte.')),
        guideBox('4', tr('Ereignisse'), tr('Mob-Spawns, Angriffswellen und Raids: Burg-Verteidigung, Dorf-Raid, Hinterhalt – mit eigenen und normalen Mobs.')),
        guideBox('5', tr('Karte'), tr('Die Welt von oben: Gebiete zeichnen, Loot-Stellen zuordnen, Plattformen setzen und die Runde planen.')),
        guideBox('6', tr('Zusammenbau'), tr('Hier wird die Runde daraus: welche Truhe was bekommt, wo Mobs erscheinen, was wann passiert – und der Download des Datapacks.'))),
    h('p', null, tr('Die ersten drei Bereiche sind Bibliotheken: Dort baust du Einzelteile, ohne an die Welt zu denken. Erst der Zusammenbau verbindet sie mit Orten in deiner Welt und einem zeitlichen Ablauf.')),
    h('p', { class: 'muted' }, tr('Einzelne Loot-Tables und Mobs kannst du weiterhin auch ohne Datapack benutzen – für jede Version ab 1.21. Der Datapack-Teil geht ab 1.21.5.'))
] });
GUIDE_STEPS.push(
    { key: 'mobs', title: tr('Mobs fürs Datapack'), icon: 'skeleton_skull', body: () => [
        h('p', null, tr('Jeder Mob, den du baust, ist eine '), h('b', null, tr('Vorlage')), tr(' in der Liste „Meine Mobs“. Im Datapack wird daraus eine Funktion, z. B. '), h('code', null, 'pvp_event:mobs/burgwache'), tr(', die Spawn-Gebiete und Wellen aufrufen.')),
        h('ul', null,
            h('li', null, h('b', null, tr('Event-Markierung: ')), tr('Jeder beschworene Mob bekommt Tags, damit das Datapack ihn zählen und am Ende aufräumen kann.')),
            h('li', null, h('b', null, tr('Kein Despawn, kein Plündern: ')), tr('Voreinstellung für Event-Mobs, abschaltbar.')),
            h('li', null, h('b', null, tr('Varianten: ')), tr('„Stark“ oder „Boss“ mit mehr Leben, mehr Schaden, anderer Ausrüstung, Größe und eigenen Drops – ohne den Mob zu kopieren.'))),
        h('p', { class: 'muted' }, tr('Die Einstellungen dazu findest du ganz unten im Mob unter „Im Datapack (Event-Mob)“.'))
    ] },
    { key: 'blocks', title: tr('Bausteine'), icon: 'repeater', body: () => [
        h('p', null, tr('Bausteine sind alles, was eine Runde braucht und weder Loot noch Mob ist. Leg links einen an, stell ihn in der Mitte ein – rechts siehst du, was im Datapack daraus wird.')),
        h('ul', null, BLOCK_TYPES.map(t => h('li', null, h('b', null, t.label + ': '), t.desc))),
        h('p', null, tr('Ein Baustein wirkt erst, wenn er im Zusammenbau im '), h('b', null, tr('Ablauf')), tr(' steht – zum Beispiel beim Rundenstart oder nach dem Countdown.'))
    ] },
    { key: 'events', title: tr('Ereignisse'), icon: 'spawner', body: () => [
        h('p', null, tr('Ein Ereignis ist ein Ort, an dem Mobs erscheinen – eine Burg, die sich verteidigt, ein Dorf, das überfallen wird, ein Hinterhalt in der Mine.')),
        h('ul', null,
            h('li', null, h('b', null, tr('Vorlagen: ')), tr('Burg-Verteidigung, Dorf-Raid, Hinterhalt und Arena als Startpunkt; den Auslöser wählst du frei')),
            h('li', null, h('b', null, tr('Wellen: ')), tr('eigene Mobs und normale Minecraft-Mobs mischen, Zeitleiste zum Verschieben, Generator für immer schwerere Wellen')),
            h('li', null, h('b', null, tr('Auslöser: ')), tr('betreten, Nähe, Zeitpunkt, nach einer anderen Welle, Takt, Glocke läuten oder per Knopf')),
            h('li', null, h('b', null, tr('Raid-Anzeige: ')), tr('Bossbar mit Welle und verbleibenden Mobs'))),
        h('p', { class: 'muted' }, tr('Wo das Gebiet liegt, zeichnest du am einfachsten auf der Karte. Rechts prüft der Generator jedes Ereignis einzeln.'))
    ] },
    { key: 'map', title: tr('Karte'), icon: 'map', body: () => [
        h('p', null, tr('Die Karte zeigt deine Welt von oben – mit einem eingepassten Bild oder als Koordinatengitter. Darauf planst du die Runde mit Werkzeugen wie in einem Zeichenprogramm:')),
        h('ul', null,
            h('li', null, h('b', null, tr('Auswählen: ')), tr('klicken, Rechteck oder Lasso aufziehen, Gewähltes verschieben; rechts bearbeiten')),
            h('li', null, h('b', null, tr('Zeichnen: ')), tr('Rechteck und Kreis als Spawn-Gebiet oder Planungszone, Wege und Notizen')),
            h('li', null, h('b', null, tr('Punkte: ')), tr('Loot-Stellen, Spawnpunkte und Startplattformen direkt setzen')),
            h('li', null, h('b', null, tr('Loot-Stellen: ')), tr('mehrere wählen und einer Kategorie zuordnen oder ausblenden'))),
        h('p', { class: 'muted' }, tr('Links schaltest du Ebenen ein und aus, wählst die Dimension und lädst ein Kartenbild. Strg/⌘ + Z macht jeden Schritt rückgängig.'))
    ] },
    { key: 'assembly', title: tr('Zusammenbau'), icon: 'crafting_table', body: () => [
        h('p', null, tr('Im Zusammenbau entsteht die Runde. Er hat drei Teile:')),
        h('div', { class: 'g-steps' },
            guideBox('1', tr('Spiel-Einstellungen'), tr('Was für die ganze Runde gilt: Teams, Kit, Spielregeln, Leben und Sieg, Schutzzeit, Zeitlimit, Anzeige, Belohnungen, Ortung, verbotene Items.')),
            guideBox('2', tr('Loot-Stellen'), tr('CSV aus dem Server-Panel oder tools/lootscan.py importieren, Kategorien (Burg, Mine …) mit Loot-Tables anlegen und zuordnen.')),
            guideBox('3', tr('Ablauf der Runde'), tr('Bausteine und Aktionen auf eine Zeitleiste ziehen: was beim Start, nach X Minuten oder bei einem Ereignis passiert.'))),
        h('p', null, tr('Links stellst du Name, Namespace und die Sprache der Ansagen ein. Rechts prüft der Generator alles – rote Einträge müssen weg, bevor das Datapack heruntergeladen werden kann.'))
    ] },
    { key: 'server', title: tr('Auf den Server bringen'), icon: 'chest_minecart', body: () => [
        h('ol', null,
            h('li', null, tr('Im Zusammenbau '), h('b', null, tr('Datapack herunterladen (.zip)'))),
            h('li', null, tr('Die ZIP-Datei unentpackt in '), h('code', null, 'world/datapacks/'), tr(' deines Servers legen – oder im Minecraft Server Panel unter Datapacks → Hochladen')),
            h('li', null, h('code', null, '/reload'), tr(' ausführen und mit '), h('code', null, '/datapack list'), tr(' prüfen')),
            h('li', null, tr('Runde starten: '), h('code', null, `/function ${dpNamespace()}:start`), tr(' – stoppen: '), h('code', null, `/function ${dpNamespace()}:stop`))),
        h('p', null, tr('Weitere Funktionen: '), h('code', null, `${dpNamespace()}:loot/befuellen`), ', ', h('code', null, `${dpNamespace()}:loot/leeren`), ', ',
            h('code', null, `${dpNamespace()}:gebiete/<id>/ausloesen`), tr(' – ohne Panel per Befehl oder Befehlsblock.')),
        h('p', null, tr('Im Server-Panel erscheinen die wichtigsten davon als Knöpfe: Die ZIP enthält dafür eine Datei '), h('code', null, 'panel.json'),
            tr(' (Runde starten und stoppen, Loot befüllen und leeren, jede Kategorie nachfüllen, jede Welle auslösen). Minecraft selbst ignoriert sie.')),
        h('p', { class: 'muted' }, tr('Ein Neustart des Servers mitten in der Runde ist kein Problem: Die Runde läuft danach weiter oder lässt sich sauber stoppen.'))
    ] }
);
// Mit welchem Schritt die Anleitung im jeweiligen Bereich beginnt
function guideStartFor(view) {
    const key = { loot: null, mob: 'mobs', blocks: 'blocks', events: 'events', map: 'map', assembly: 'assembly' }[view];
    if (view === 'mob') return Math.max(0, GUIDE_STEPS.findIndex(s => s.title === tr('Mob-Generator')));
    if (!key) return 0;
    return Math.max(0, GUIDE_STEPS.findIndex(s => s.key === key));
}
