'use strict';

/* Erklärtexte („?“-Knöpfe) für Datapack, Bausteine und Zusammenbau – Format wie in help.js */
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
• **Welche und wie viele?** Eine oder mehrere Wellen aus deinen Mob-Vorlagen
• **Wann ist Schluss?** Grenzen, damit der Server nicht überläuft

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
• **Nur per Knopf**: im Server-Panel oder per /function

Von Hand auslösen kannst du jedes Gebiet: /function <namespace>:gebiete/<id>/ausloesen. Läuft es schon, startet das die nächste Welle.

**Einmal pro Runde** oder **wiederholbar**: Nach der letzten Welle wartet das Gebiet die Abkühlzeit ab und kann dann erneut ausgelöst werden.`,

    wellen: tr`Eine **Welle** ist eine Gruppe von Mobs aus deinen Vorlagen, z. B. 4 Skelette und 2 Zombies.

• **Verzögerung**: wie lange es nach dem Start der Welle dauert, bis der erste Mob erscheint
• **Abstand**: alle X Sekunden ein Mob statt alle auf einmal
• **Nächste Welle**: wenn alle tot sind, wenn nur noch X übrig sind oder nach einer Zeit
• **Ansage**: Titel und Ton beim Start, z. B. „Die Burgwache erwacht!“

Eine Welle gilt als **besiegt**, wenn alle ihre Mobs erschienen und tot sind. Darauf können andere Gebiete und der Ablauf reagieren.`,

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

    bausteine: tr`**Bausteine** sind die Teile einer Runde, die weder Loot noch Mob sind. Jeder wird einzeln gebaut und im Zusammenbau auf die Zeitleiste (den Ablauf) gezogen – erst dann wirkt er.

Beispiel für eine Runde: Spielregeln → Teams → Startplattformen → Kit → Countdown → Siegbedingung, nach 5 Minuten die Weltgrenze.`,

    b_modus: tr`**Jeder gegen jeden** oder **Teams**. Bei Teams legst du Namen, Farben, die höchste Teamgröße und Freundbeschuss fest.

• **Zufällig**: alle Spieler werden beim Aufruf gleichmäßig verteilt.
• **Per Befehl**: du teilst vor dem Start selbst zu (/team join …); wer kein Team hat, wird zufällig verteilt.`,

    b_runde: tr`**Einzelne Runde**: du startest sie von Hand, sie endet mit dem Sieg.

**Serie**: mehrere Runden am Stück. Nach jeder Runde wird alles zurückgesetzt, nach der Pause beginnt die nächste. Punkte gibt es für Rundensiege, Kills und fürs Überleben (je Gegner, der vor dir ausscheidet); am Ende wird der Gesamtsieger angesagt.`,

    b_kit: tr`Die **Startausrüstung**: Items mit Verzauberungen, Rüstung und Effekte. Klick ein Item an, um Verzauberungen, Namen und mehr einzustellen. Mit „Für“ gibst du das Kit nur einem Team – für jedes Team ein eigenes Kit, einfach den Baustein duplizieren.`,

    b_plattformen: tr`Startplattformen sind Positionen, auf die die Spieler beim Aufruf teleportiert werden – jeder auf eine eigene.

• **Zufällig**: welche Plattformen benutzt werden, ist jede Runde anders.
• **Der Reihe nach**: zuerst Plattform 1, dann 2 …

Bei Teams kannst du Plattformen einem Team zuordnen.`,

    b_countdown: tr`Zählt die Sekunden als großen Titel oder in der Actionbar herunter, auf Wunsch mit Ton. Mit „festhalten“ können sich Spieler bis zum Ende nicht bewegen. Ist der Countdown fertig, kann der Ablauf darauf reagieren.`,

    b_weltgrenze: tr`Die **Weltgrenze** zwingt die Spieler in die Mitte. Erst wird sie auf die Startgröße gesetzt, dann schrumpft sie in **Phasen**: warten, dann in einer bestimmten Zeit auf eine neue Größe.

Im Ablauf wählst du, ob du nur die Startgröße setzt, eine einzelne Phase startest oder alle Phasen nacheinander laufen lässt.`,

    b_nachricht: tr`Eine Nachricht an alle (oder ein Team): als großer Titel mit Untertitel, im Chat oder in der Actionbar, mit Farbe und Ton. Gib den Text auf Deutsch und Englisch ein – ins Datapack kommt die Sprache aus den Datapack-Einstellungen.`,

    b_regeln: tr`Spielregeln, die beim Aufruf gesetzt werden – z. B. natürliches Mob-Spawnen aus (wichtig bei Spawn-Gebieten), feste Tageszeit, kein Feuer, Spielmodus Abenteuer. „unverändert“ lässt die Regel, wie sie ist.

Mit „Nach der Runde die Regeln wie vorher“ merkt sich das Datapack die alten Werte und stellt sie am Ende wieder her.`,

    b_effekte: tr`Ein Effekt für alle Spieler (z. B. Tempo zum Start) oder nur für Spieler in einem Spawn-Gebiet (z. B. Langsamkeit im Sumpf), für eine bestimmte Zeit oder bis zum Rundenende.`,

    b_sieg: tr`Wann ist die Runde gewonnen? Wenn nur noch **ein Spieler** bzw. **ein Team** übrig ist.

• **Leben**: wie oft man sterben darf, bevor man ausscheidet. Ausgeschiedene schauen zu.
• **Respawn**: wo man mit Leben übrig wieder erscheint.
• **Wer zu spät kommt**: schaut zu oder steigt mit Team, Plattform und Kit ein.

Die Prüfung startet, wenn der Baustein im Ablauf aufgerufen wird.`,

    kitRespawn: tr`Spieler mit Leben übrig bekommen dieses Kit nach jedem Respawn erneut (bei „Inventar leeren“ wird vorher geleert). Wirkt zusammen mit der Siegbedingung.`,

    festhalten: tr`Während des Countdowns können sich die Spieler nicht bewegen und nicht springen. Am Ende (oder wenn die Runde gestoppt wird) wird das wieder aufgehoben.`,

    phasen: tr`Jede Phase: erst **warten**, dann in der angegebenen Zeit auf die neue **Größe** schrumpfen. Die Größe ist die Kantenlänge in Blöcken (100 = 50 Blöcke in jede Richtung von der Mitte).`,

    blockOutput: tr`So sieht der Baustein im Datapack aus. Der Ablauf ruft die erste Funktion auf; manche Bausteine haben Hilfsfunktionen (z. B. ein Spieler bekommt das Kit, eine Sekunde Countdown).`,

    ablauf: tr`Der **Ablauf** ist die Zeitleiste der Runde: was beim Start passiert, was nach 5 Minuten passiert und worauf reagiert wird (z. B. „Welle 3 besiegt“).

• Zieh einen Baustein oder eine Aktion aus der Liste links auf einen Zeitpunkt – oder klick ihn an.
• Einträge kannst du auf einen anderen Zeitpunkt ziehen; mit ⚡ hängst du sie an ein Ereignis.
• Zum selben Zeitpunkt läuft alles in der angezeigten Reihenfolge (↑ zum Umsortieren).

Fest eingebaut: **Runde beenden** (beendet die Runde, bei einer Serie folgt die nächste), **Loot befüllen**, **Loot leeren** und **Gebiet auslösen**.`,

    lootStellen: tr`**Loot-Stellen** sind die Truhen, Fässer, Regale, Töpfe, Öfen, verdächtigen Sand-/Kiesblöcke und Item-Rahmen deiner Welt, die zum Rundenstart Beute bekommen sollen.

1. Positionen als CSV importieren (aus dem Server-Panel oder dem mitgelieferten Skript)
2. **Kategorien** anlegen, z. B. Burg, Mine, Mitte – jede mit einer Loot-Table
3. Stellen den Kategorien zuordnen (einzeln, per Mehrfachauswahl oder ganze Gruppen)
4. Im Ablauf „Loot befüllen“ an den Rundenstart setzen

Stellen ohne Kategorie bleiben unberührt.`,

    csv: tr`Die CSV-Datei hat eine Kopfzeile mit den Spalten **dimension, x, y, z, block, gruppe, plaetze, inhalt_jetzt, name, uuid** (Trennzeichen ; oder ,). Nötig sind nur x, y und z.

Importierst du nach Umbauten erneut, gleicht der Generator über die Koordinaten ab: Bekannte Stellen behalten ihre Kategorie, neue werden als „neu“ und fehlende als „verschwunden“ markiert.`,

    kategorien: tr`Eine **Kategorie** fasst Loot-Stellen zusammen, die dieselbe Beute bekommen – z. B. alle Truhen in der Burg. Jede Stelle gehört zu höchstens einer Kategorie.

• **Loot-Table**: aus deiner Liste oder eine eigene ID (z. B. eine Vanilla-Table)
• **Behälter**: wie Vanilla (die Beute wird beim ersten Öffnen zufällig verteilt) oder sofort befüllen (Items liegen ab dem ersten Platz)
• **Nachfüllen**: z. B. die Mitte nach 10 Minuten erneut befüllen

Jede Kategorie ist eine eigene Funktion – zum Nachfüllen per Knopf oder als Belohnung eines Spawn-Gebiets.`,

    befuellung: tr`• **Wie Vanilla**: Die Truhe bekommt die Loot-Table und würfelt ihre Beute beim ersten Öffnen – zufällig über alle Plätze verteilt, wie bei Dungeon-Truhen.
• **Sofort befüllen**: Die Beute liegt sofort in der Truhe, lückenlos ab dem ersten Platz. So kannst du den Inhalt direkt prüfen.

Regale, Töpfe, Öfen und Item-Rahmen werden immer sofort befüllt.`,

    zuordnen: tr`So ordnest du Stellen ihren Kategorien zu:

• **Ganze Gruppe**: z. B. alle Fässer → Mine. Das gilt auch für neue Stellen dieser Gruppe beim nächsten Import.
• **Mehrfachauswahl**: filtern, Zeilen anhaken (oder „alle gefilterten wählen“), Kategorie wählen, „Zuordnen“.
• **Einzeln**: direkt in der Zeile.

Die Spalte „Plätze“ zeigt, wie viel hineinpasst (Regal 3, Bücherregal 6, Topf 1). Was nicht passt, fällt im Spiel weg.`,

    karte: tr`Die **Karte** zeigt alles, was zur Runde gehört: Loot-Stellen als Punkte in der Farbe ihrer Kategorie, Spawn-Gebiete als Flächen (gestrichelt der Auslöse-Bereich), Startplattformen als Fähnchen und die Weltgrenze als Rahmen.

**Einpassen**: Lade ein Bild deiner Welt (z. B. aus Xaero’s World Map, Norden oben) und klick zwei Stellen an, deren Koordinaten du kennst – möglichst weit auseinander. Ohne Bild zeigt die Karte ein Koordinatengitter.

• **Mausrad**: zoomen · **ziehen**: verschieben
• **Umschalt + ziehen**: Bereich aufziehen – alle Loot-Stellen darin werden markiert und lassen sich unten einer Kategorie zuordnen (mit Strg/⌘ zur Auswahl hinzufügen)
• **Loot-Stelle antippen**: Kategorie direkt ändern · **Gebiet antippen**: öffnet es unten
• **Punkt setzen**: Spawnpunkte oder Startplattformen per Klick hinzufügen (die Höhe Y gibst du oben an)

Das Bild wird verkleinert (höchstens etwa 2 MB) in die Projektdatei eingebettet.`
};
