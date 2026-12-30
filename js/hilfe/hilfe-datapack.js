'use strict';

/* Erklärtexte („?“-Knöpfe) für Karte, Tags, Runde, Bausteine und Export – Format wie in hilfe/hilfe.js */
const HELP_DP = {
    settings: tr`Ein **Datapack** ist ein Ordner bzw. eine ZIP-Datei im Welt-Ordner deines Servers (world/datapacks/). Es kann Loot-Tables, Funktionen (Befehlslisten) und mehr enthalten – ganz ohne Mods oder Plugins.

• **Name**: nur für dich, z. B. „PvP-Event“.
• **Namespace**: der Ordnername im Datapack. Alle Funktionen heißen danach, z. B. /function pvp_event:start.
• **Sprache der Ansagen**: in dieser Sprache schreibt das Datapack alles, was Spieler im Spiel lesen.`,

    sprache: tr`Titel, Chat-Nachrichten, Countdown und Siegeransage werden beim Export in **einer** Sprache ins Datapack geschrieben. Für jede Nachricht kannst du einen deutschen und einen englischen Text eingeben; fehlt der englische, wird der deutsche benutzt.

Willst du beide Sprachen anbieten, exportiere das Datapack zweimal und lege das passende auf den Server.`,

    testhilfen: tr`Für den Probelauf auf dem Server. Mit dem Haken kommen zusätzliche Funktionen ins Datapack:

• **/function <namespace>:test/an** schaltet das **Protokoll** ein: Im Chat steht dann, welche Regel wann auslöst, welche an welchem „Nur wenn“ scheitert und welche Ereignisse passieren. Das sehen nur Spieler mit dem Tag <namespace>_debug. Selbst aufgerufen gilt es für dich, aus dem Panel oder der Konsole für alle.
• Dazu erscheint die **Liste aller Regeln**: Ein Klick löst eine Regel sofort aus, ohne „Wenn“, „Nur wenn“ und „Wie oft“ (dafür brauchst du Operator-Rechte). Es muss eine Runde laufen.
• **/function <namespace>:test/aus** schaltet das Protokoll ab.
• Im Server-Panel kommen Test-Knöpfe dazu, in der Gruppe „Test“.

Nimm den Haken vor der echten Runde heraus und lade das Datapack neu herunter.`,

    kartenpruefung: tr`Die Karte prüft laufend, ob alles passt, und zeigt Probleme als Marker am Ort. Klick auf eine Zeile springt hin.

• **Rot**: blockiert den Export, z. B. ein Gebiet ohne Mobs
• **Gelb**: Warnung, z. B. eine Regel, die zu viele Chunks lädt, oder eine Loot-Stelle, die im letzten Scan fehlte
• **Blau**: Loot-Stelle, die nichts bekommt – ihr fehlt ein Tag mit Loot (abschaltbar)

Mit dem **Welt-Export** prüft sie auch die Welt selbst: Steckt ein Spawnpunkt oder eine Plattform in der Wand? Reicht die Kopfhöhe für den größten Mob? Ist Boden darunter? Hat ein Raum Spawnplätze? Steht am Schalter wirklich ein Schalter? Das gilt für den Stand des Exports – hast du danach gebaut, lade die Welt neu.`,

    export: tr`Hier siehst du, was im Datapack landet, und ob alles zusammenpasst.

• **Rote Einträge** sind Fehler – dann wird kein Datapack erzeugt, weil es im Spiel nicht laden oder nicht funktionieren würde.
• **Gelbe Einträge** sind Hinweise – das Datapack funktioniert, aber vielleicht nicht so, wie du denkst.

Die ZIP-Datei legst du unentpackt in world/datapacks/ und führst /reload aus.`,

    mobLibrary: tr`Jeder Mob, den du hier baust, ist eine **Vorlage** im Projekt. Im Datapack wird jede Vorlage eine Funktion, die Spawn-Gebiete und Wellen aufrufen.

• **+ Neuer Mob** legt eine weitere Vorlage an – die anderen bleiben erhalten.
• **⧉** dupliziert eine Vorlage, z. B. um daraus eine ähnliche zu bauen.
• **🗑** löscht sie. Wird sie noch in einer Welle benutzt, fragt der Generator nach.

Spawn-Ei, Spawner und /summon stehen unter „Ausgabe zeigen“ – auch für Vorlagen, die im Datapack benutzt werden.`,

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
• **Wann** geht es los? Das sagen **Regeln**: wenn ein Spieler kommt, zu einer bestimmten Zeit, nach einer anderen Welle, beim Läuten einer Glocke … – oder dauernd im Takt
• **Welche und wie viele?** Eine oder mehrere Wellen – eigene Mobs aus der Bibliothek und normale Minecraft-Mobs gemischt
• **Wann ist Schluss?** Grenzen, damit der Server nicht überläuft

Mit **✨ Aus Vorlage** fängst du mit einem fertigen Ereignis an: Burg-Verteidigung, Dorf-Raid, Hinterhalt in der Mine oder eine endlose Arena. Danach passt du alles an.

Während der Runde hält das Datapack die Chunks der Gebiete geladen, damit Mobs gezählt und am Ende sicher entfernt werden.`,

    maxMobs: tr`Wie viele Event-Mobs es in der ganzen Runde höchstens gleichzeitig geben darf – über alle Gebiete zusammen. Ist die Grenze erreicht, warten die Wellen, bis wieder Platz ist.`,

    wo: tr`• **Feste Spawnpunkte**: für Dungeons, Höhlen und Burgräume – überall, wo es auf den genauen Block ankommt. Ein Mob erscheint zufällig an einem der Punkte. Die Y-Koordinate ist der Block, auf dem der Mob steht (eins über dem Boden).
• **Fläche**: für offenes Gelände, Wälder und Wiesen. Ein Mob erscheint an einer zufälligen Stelle auf der Oberfläche (nicht im Wasser).

Koordinaten siehst du im Spiel mit F3. Mehrere Punkte kannst du auf einmal einfügen, je Zeile „x y z“.`,

    bereich: tr`Der **Auslöse-Bereich** ist das Gebiet selbst plus ein Rand. Ist ein Spieler darin, gilt er als „im Gebiet“ – für Regeln an diesem Gebiet („jemand betritt …“), den Takt, die Ansage und das Zurücksetzen.

Mit **Höhe von … bis** begrenzt du den Bereich nach oben und unten, damit z. B. ein Dungeon unter der Erde nicht durch Spieler darüber ausgelöst wird.`,

    wann: tr`Ein Gebiet startet auf eine von zwei Arten:

• **Durch Regeln**: Eine Regel sagt, wann es losgeht – z. B. „Jemand betritt das Gebiet → Wellen starten“, „Nach 5 Minuten → Wellen starten“, „Glocke im Dorf geläutet → Wellen starten“ oder „Welle 3 der Burg besiegt → Wellen starten“. Die Knöpfe unten legen solche Regeln an; bearbeitet werden sie unter **Runde → Regeln** oder auf der Karte (⚡).
• **Dauernd im Takt**: alle X Sekunden die nächste Welle, solange ein Spieler im Bereich ist – ohne Regel.

Ein Gebiet kann von mehreren Regeln gestartet werden. Läuft es schon, passiert nichts; nach der letzten Welle kann es erneut gestartet werden, wenn eine Regel „immer“ auslöst (mit Abkühlzeit).

Von Hand: /function <namespace>:gebiete/<id>/ausloesen. Läuft es schon, startet das die nächste Welle.`,

    wellen: tr`Eine **Welle** ist eine Gruppe von Mobs, z. B. 4 Skelette und 2 Zombies. **+ Eigener Mob** nimmt eine Vorlage aus der Bibliothek (mit Varianten wie „stark“), **+ Normaler Mob** einen Minecraft-Mob ohne eigene Einstellungen. Beide lassen sich mischen.

• **Verzögerung**: wie lange es nach dem Start der Welle dauert, bis der erste Mob erscheint
• **Abstand**: alle X Sekunden ein Mob statt alle auf einmal
• **Nächste Welle**: wenn alle tot sind, wenn nur noch X übrig sind oder nach einer Zeit
• **Ansage**: Titel und Ton beim Start, z. B. „Die Burgwache erwacht!“

Eine Welle gilt als **besiegt**, wenn alle ihre Mobs erschienen und tot sind. Darauf können Regeln reagieren – z. B. das nächste Gebiet starten oder eine Nachricht zeigen.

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

• **Loot eines Tags nachfüllen**: alle Truhen mit diesem Tag werden neu befüllt
• **Gesperrte Truhe entsperren**: eine Truhe in der Welt ist während der Runde verschlossen und wird jetzt geöffnet und befüllt
• **Neue Truhe setzen**: an der Stelle erscheint eine Truhe mit Beute (beim Rundenende wird sie wieder entfernt)
• **Items fallen lassen**: die Beute fällt an der Stelle auf den Boden`,

    grenzen: tr`Damit der Server nicht überläuft und PvP im Vordergrund bleibt:

• **Höchstens gleichzeitig**: mehr Mobs dieses Gebiets gibt es nie auf einmal; die Welle wartet, bis wieder Platz ist
• **Mindestabstand**: kein Mob erscheint näher als so viele Blöcke an einem Spieler
• **Zurücksetzen**: sind alle Spieler länger als die angegebene Zeit weg, verschwinden die Mobs und die Wellen beginnen von vorn

Beim Rundenende werden alle Event-Mobs entfernt – ohne Beute fallen zu lassen.`,

    bausteine: tr`**Bausteine** sind Dinge, die zu einem bestimmten Zeitpunkt der Runde passieren. Jeder wird einzeln gebaut und wirkt erst, wenn eine **Regel** ihn ausführt (Runde → Regeln, „Dann: Baustein“).

Beispiel: beim Start Startplattformen und Countdown, nach dem Countdown die Weltgrenze, nach 5 Minuten eine Nachricht.

Was für die ganze Runde gilt – Teams, Kit, Spielregeln, Leben und Sieg, Zeitlimit … –, steht im Bereich **Runde**.`,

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

    b_countdown: tr`Zählt die Sekunden als großen Titel oder in der Actionbar herunter, auf Wunsch mit Ton. Mit „festhalten“ können sich Spieler bis zum Ende nicht bewegen. Ist der Countdown fertig, können Regeln darauf reagieren („Wenn: Ereignis → Countdown fertig“).`,

    b_weltgrenze: tr`Die **Weltgrenze** zwingt die Spieler in die Mitte. Erst wird sie auf die Startgröße gesetzt, dann schrumpft sie in **Phasen**: warten, dann in einer bestimmten Zeit auf eine neue Größe.

In der Regel wählst du, ob du nur die Startgröße setzt, eine einzelne Phase startest oder alle Phasen nacheinander laufen lässt.`,

    b_nachricht: tr`Eine Nachricht an alle (oder ein Team): als großer Titel mit Untertitel, im Chat oder in der Actionbar, mit Farbe und Ton. Gib den Text auf Deutsch und Englisch ein – ins Datapack kommt die Sprache aus den Datapack-Einstellungen.`,

    b_regeln: tr`Spielregeln, die beim Rundenstart gesetzt werden – z. B. natürliches Mob-Spawnen aus (wichtig bei Spawn-Gebieten), feste Tageszeit, kein Feuer, Spielmodus Abenteuer. „unverändert“ lässt die Regel, wie sie ist.

Mit „Nach der Runde die Regeln wie vorher“ merkt sich das Datapack die alten Werte und stellt sie am Ende wieder her.`,

    b_effekte: tr`Ein Effekt für alle Spieler (z. B. Tempo zum Start) oder nur für Spieler in einem Spawn-Gebiet (z. B. Langsamkeit im Sumpf), für eine bestimmte Zeit oder bis zum Rundenende.`,

    b_sieg: tr`Wann ist die Runde gewonnen? Wenn nur noch **ein Spieler** bzw. **ein Team** übrig ist.

• **Leben**: wie oft man sterben darf, bevor man ausscheidet. Ausgeschiedene schauen zu.
• **Respawn**: wo man mit Leben übrig wieder erscheint.
• **Wer zu spät kommt**: schaut zu oder steigt mit Team, Plattform und Kit ein.

Die Prüfung läuft ab Rundenstart. Mit „Schutz nach dem Respawn“ sind Wiederbelebte ein paar Sekunden unverwundbar.`,

    kitRespawn: tr`Wann gibt es dieses Kit?

• **Zum Start**: einmal am Anfang der Runde.
• **Zum Start und nach jedem Respawn**: Wer noch Leben hat, bekommt es nach jedem Tod wieder.
• **Nur nach dem Respawn**: ein Notpaket, das am Anfang niemand hat.

Bei „Inventar leeren“ wird vorher geleert. Der Respawn gehört zur Siegbedingung.`,

    kitFenster: tr`Statt Links im Chat öffnet sich in der Lobby ein **Fenster**: je Kit ein Bild, der Name und die Beschreibung, darunter die Knöpfe. Wer es schließt, öffnet es über den Link im Chat wieder.

Fenster gibt es ab Minecraft 1.21.6. In älteren Versionen bleibt es bei der Auswahl im Chat.`,

    aufstellenImmer: tr`Rahmen, Rüstungsständer, Loren und Boote gehen leicht kaputt. Mit diesem Haken prüft das Datapack bei **jedem Rundenstart**, ob alle da sind, die Loot bekommen:

• **Fehlt eins**, stellt es das Datapack am alten Platz wieder auf und befüllt es.
• **Steht dort schon ein neues**, kommt kein zweites dazu.
• **Weggerollte Loren und Boote** kommen an ihren Platz zurück.

Der Platz ist der aus dem letzten Welt-Export. Was du nach dem Import als „Gewollt“ entfernt hast, bleibt weg. Ohne den Haken stellt das Datapack nur auf, was beim Import gefehlt hat und „Nicht beabsichtigt“ war.`,

    kitItem: tr`In der Lobby liegt in der Mitte der Schnellleiste eine Truhe **„Kit wählen“**. Ein Rechtsklick damit öffnet die Kitwahl, so oft man möchte. Wer sie wegwirft, bekommt sie wieder; beim Rundenstart verschwindet sie.`,

    spielerTod: tr`Der Generator unterscheidet, **woran** jemand stirbt:

• **durch einen Spieler**: kostet ein Leben oder heißt „sofort raus“, auch wenn noch Leben übrig sind.
• **durch Monster oder Unfall** (Sturz, Lava, Ertrinken …): kostet immer ein Leben.

Die **Kampf-Frist** schließt eine Lücke: Wer von einem Spieler getroffen wird und sich danach in die Lava rettet, stirbt eigentlich an der Lava. Mit einer Frist von 15 Sekunden zählt das trotzdem als Kill des letzten Angreifers. Bei 0 gilt nur, was Minecraft selbst anrechnet (etwa 5 Sekunden).`,

    ortsname: tr`Betritt ein Spieler während der Runde einen Ort, steht dessen Name klein über der Schnellleiste – auf Wunsch mit der **Gefahr**, von Grün (1) bis Dunkelrot (5).

• Es zählen alle Bereiche, Räume und Biome mit Namen. Liegen Orte ineinander, gewinnt der kleinste: der Keller vor der Burg, die Burg vor dem Wald.
• Die Gefahr und „Name nicht anzeigen“ stellst du rechts neben der Karte an jedem Ort ein.
• Spawn-Gebiete sind zuerst ausgenommen, weil sie oft „Hinterhalt“ oder ähnlich heißen. Nimm den Haken weg, wenn ihr Name erscheinen soll.`,

    boss: tr`Ein Boss zeigt seine **Lebenspunkte als Leiste** oben am Bildschirm, für alle Spieler im eingestellten Umkreis. Stehen mehrere davon in der Welt, zeigt die Leiste ihr Leben zusammen.

**Ereignisse bei wenig Leben**: Fällt der Boss unter z. B. 50 %, löst das ein Ereignis aus, einmal je Boss. Eine Regel mit „bei einem Ereignis“ sagt dann, was passiert: Helfer spawnen, ein Effekt, eine Nachricht. Auch wenn er stirbt, kann eine Regel reagieren („Ein bestimmter Mob ist tot“).

Varianten können die Leiste einzeln ein- oder ausschalten.`,

    mobTeam: tr`Mobs im selben **Team** greifen sich nicht an. So lassen Räuber ihre Gefangenen in Ruhe, und Wachen treffen sich nicht gegenseitig.

Du kannst ein Team der Spieler wählen (dann kämpfen die Mobs auf dieser Seite) oder ein eigenes Team nur für Mobs anlegen. Einstellen lässt es sich bei jeder Mob-Vorlage und bei Mobs, die schon in der Welt stehen.`,

    festhalten: tr`Während des Countdowns können sich die Spieler nicht bewegen und nicht springen. Am Ende (oder wenn die Runde gestoppt wird) wird das wieder aufgehoben.`,

    phasen: tr`Jede Phase: erst **warten**, dann in der angegebenen Zeit auf die neue **Größe** schrumpfen. Die Größe ist die Kantenlänge in Blöcken (100 = 50 Blöcke in jede Richtung von der Mitte).`,

    blockOutput: tr`So sieht der Baustein im Datapack aus. Eine Regel ruft die erste Funktion auf; manche Bausteine haben Hilfsfunktionen (z. B. ein Spieler bekommt das Kit, eine Sekunde Countdown).`,

    regeln: tr`Eine **Regel** sagt: **Wo** · **Wenn** · **Nur wenn** · **Dann** · **Wie oft**. Alles, was in der Runde passiert, ist eine Regel – z. B. „Beim Rundenstart → Startplattformen, Countdown“, „Jemand betritt die Krypta → Wellen der Krypta“, „Knopf am Tor gedrückt → Block setzen (Tor auf)“.

• **Wo**: überall, in einem Raum, einem Spawn-Gebiet, einem Bereich der Karte oder um einen Punkt (mit Radius). Optional nur zwischen zwei Höhen.
• **Wenn**: beim Rundenstart, zu einer Zeit, alle X Sekunden, bei einem Ereignis (Welle besiegt, Countdown fertig, andere Regel …), jemand betritt / der Letzte verlässt den Ort, der Ort ist X Sekunden leer, solange jemand da ist, Glocke geläutet, Knopf/Hebel/Druckplatte an einer Stelle, ein Spieler stirbt / tötet jemanden / benutzt ein Item (z. B. ein Horn), ein bestimmter Mob ist tot, die Runde endet – oder nur per Knopf im Panel.
• **Nur wenn**: genug Spieler im Ort, nach/vor einer Zeit, eine andere Regel ist (nicht) schon ausgelöst, Zufall, ein bestimmtes Team.
• **Dann**: Wellen eines Gebiets starten, Mobs am Ort erscheinen lassen, Loot befüllen/leeren, Baustein, Nachricht, Ton, Effekt, Leben ändern, Block setzen, eigener Befehl, Runde beenden. Nachricht, Ton, Effekt und Leben gelten für alle, für die Spieler im Ort oder für den Auslöser (wer gestorben ist, getötet oder das Item benutzt hat). Mehrere Aktionen laufen in ihrer Reihenfolge.
• **Wie oft**: einmal pro Runde oder immer wieder, mit Abkühlzeit.

Jede Regel ist eine Funktion <namespace>:regeln/<id>/ausloesen – von Hand aufrufbar. „Nur per Knopf“ erscheint im Server-Panel als Knopf. Andere Regeln können auf „Regel … ausgelöst“ reagieren.

Auf der **Karte** steht jede Regel mit Ort als ⚡; Werkzeug „Regel“ (E) legt eine an, wo du klickst.`,

    vergleich: tr`Hier siehst du, ob Kits, Loot, Drops und Wellen zueinander passen. Alles wird in **Punkten** gemessen, berechnet aus den Werten von Minecraft: Schaden, Rüstung, Heilung, Verzauberungen. 10 Punkte mehr heißt etwa 1,3-mal so stark, 40 Punkte mehr etwa 2,7-mal.

**Die vier Stufen**

• **Stufe 1**: mit dem Start-Kit schaffbar
• **Stufe 2**: mit dem, was man in Stufe 1 dazu findet
• **Stufe 3**: mit Items der Stufe 2
• **Stufe 4**: schwierig, mit gutem Spielen machbar

Steht die Stufe im Namen (zum Beispiel „Loot-Stufe 3“ oder „stufe_3“), gilt sie als gewollt. Sonst wird sie berechnet. In jeder Tabelle kannst du sie unter **Gedacht für** selbst festlegen. Passt der Inhalt nicht dazu, steht es unter **Auffällig**.

**Was verglichen wird**

• **Kits**: Ist eines deutlich stärker oder schwächer als das mittlere?
• **Loot**: Passt die Ausrüstung zur Stufe, und sticht eine Loot-Table heraus?
• **Drops**: Lassen stärkere Gegner auch mehr fallen?
• **Wellen**: Mit welcher Ausrüstung sind sie zu schaffen, und lohnen sie sich?

**Sprachmodell** beurteilt dasselbe in Worten und schlägt Änderungen vor. Nur was du anhakst und übernimmst, kommt ins Projekt.

Die Punkte sind Schätzungen. Können, Gelände und besondere Fähigkeiten zählen nicht mit. Unter **Maßstab** gibst du Items und Gegnern eigene Punkte und stellst die Regeln ein. Im Datapack steht von alldem nichts.`,
    geschichte: tr`Auf der Seite **Geschichte** schreibst du auf, worum es in deiner Welt geht: wer dort lebte, was geschah, was heute los ist. Der Text ist das Konzept im Hintergrund. Er steht nur im Projekt, nie im Datapack.

Ein Sprachmodell kann daraus Entwürfe machen, in zwei Schritten:

• **Ideen**: Name und ein Satz, dazu der Ort auf der Karte. Du änderst sie, hakst ab, was dir nicht gefällt, oder schreibst eigene dazu.
• **Entwürfe**: Nur das Angehakte wird ausgearbeitet. Jeden Entwurf kannst du aufklappen, ändern, neu ausarbeiten lassen oder verwerfen.

Erst **Übernehmen** bringt etwas ins Projekt, und „Rückgängig“ nimmt es wieder heraus. Was ein Entwurf braucht (zum Beispiel die Beute eines Mobs), kommt mit.

• **Orte und Räume** geben einem vorhandenen Ort Namen und Beschreibung. Die Beschreibung ist eine Notiz für dich.
• **Mobs und Bosse** landen in der Bibliothek, mit Ausrüstung, Werten, Effekten und Beute.
• **Loot und Gegenstände** werden Loot-Tables. Auf Wunsch füllt ein neuer Tag gleich die Truhen am Ort damit.
• **Ereignisse und Ansagen** werden eine Regel, mit Wellen ein Tag am Ort.

Gefragt wird ein Modell auf deinem Rechner (Ollama, LM Studio) oder ein Programm wie Claude Code. Mitgeschickt werden die Geschichte und eine Übersicht des Projekts; „Ansehen“ zeigt den genauen Text.`,

    csv: tr`Die CSV-Datei hat eine Kopfzeile mit den Spalten **dimension, x, y, z, block, gruppe, plaetze, inhalt_jetzt, name, uuid, facing** (Trennzeichen ; oder ,). Nötig sind nur x, y und z.

Du bekommst sie aus dem **Minecraft Server Panel** (Datapacks → Loot-Stellen als CSV) oder ohne Panel mit dem Skript aus dem Ordner tools/ des Generators:
python3 lootscan.py /pfad/zur/welt --groesse 1000 > loot-stellen.csv

Die Spalte **gruppe** sagt, wie eine Stelle befüllt wird (behaelter, regal, buecherregal, topf, ofen, braustand, lagerfeuer, lesepult, plattenspieler, archaeologie, rahmen, ruestungsstaender, fahrzeug, redstone). Fehlt sie, leitet der Generator das aus dem Block ab und zeigt einen Hinweis.

Die Spalte **facing** sagt, in welche Richtung ein Block oder Rüstungsständer schaut – die Karte zeigt sie als kleinen Pfeil, Lesepulte brauchen sie zum Befüllen. Ältere Dateien ohne diese Spalte gehen weiter.

Importierst du nach Umbauten erneut, gleicht der Generator über die Koordinaten ab: Bekannte Stellen behalten ihre Tags, neue werden als „neu“ und fehlende als „verschwunden“ markiert.

**Rahmen, Rüstungsständer, Loren und Boote** gehen leicht kaputt. Fehlen welche in der neuen Datei, fragt der Generator nach:
• **Gewollt**: Die Loot-Stelle wird aus dem Projekt entfernt.
• **Nicht beabsichtigt**: Sie bleibt, und das Datapack stellt das Ding beim Rundenstart am alten Platz wieder auf, falls es fehlt.
Eine weggerollte Lore oder ein neuer Ständer am selben Platz gilt nicht als fehlend. Später ändern: Karte → Welt.`,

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

    start: tr`Das **Startpaket** bringt alle zum Rundenstart in die Luft und lässt sie ins Spiel gleiten:

1. **Plattformen**: Jeder kommt auf eine der Startplattformen (Baustein „Startplattformen“ – die Plattformen selbst baust du in die Welt, z. B. auf Y 200). Auf Wunsch im Abenteuermodus, damit niemand etwas abbaut.
2. **Countdown**: festgehalten, mit Zahlen in der Bildschirmmitte.
3. **Gleiter**: Beim „Los!“ bekommt jeder einmal einen unsichtbaren Gleiter (wie eine Elytra, aber ohne Flügel am Rücken) – abspringen und im Fallen die Leertaste drücken. Geflogen wird, solange man es schafft; es gibt kein Zeitlimit. Bis zur Landung schützt Widerstand V vor jedem Schaden, und PvP ist aus. Wer fällt, ohne zu gleiten, bekommt einen **Fallschirm** (Sanfter Fall).
4. **Landung**: Auf dem Boden oder im Wasser ist der Gleiter weg – für immer, auch beim Tod fällt er nicht heraus. Dann gibt es das **Kit** und ein paar Sekunden **Landeschutz**.
5. **PvP**: Sind alle gelandet (oder ist die Wartezeit vorbei), wird PvP nach der eingestellten Zeit eingeschaltet.

Regeln können auf „Startpaket: alle gelandet“ und „Startpaket: PvP an“ reagieren, z. B. Loot befüllen oder die Weltgrenze starten. Braucht Minecraft 1.21.11 oder neuer.`,

    raeume: tr`Ein **Raum** ist ein Bereich, in dem man stehen kann – ein Zimmer, ein Gang, eine Höhle, ein Burghof. Das Datapack weiß während der Runde, in welchem Raum jeder Spieler ist.

**Anlegen** mit dem Werkzeug „Raum“ (U):
• **Erkennen**: Höhe mit dem Regler auf den Raum stellen und hineinklicken. Der Raum wird bis zu Türen, Falltüren und Zauntoren gefüllt – auf Wunsch auch bis zu Engstellen; ein längerer Gang wird dann ein eigener Raum.\n• **Eine Etage**: Ein erkannter Raum liegt immer auf einer Höhe, höchstens eine Stufe höher oder tiefer. Treppen und andere Stockwerke gehören nicht dazu. Ältere Räume über mehrere Etagen trennst du rechts mit „Nach Etagen trennen“.
• **Alle im Bereich**: Rechteck aufziehen – alle Innenräume darin, deren Boden zwischen der Schnitthöhe und „Tiefe“ darunter liegt.
• **Von Hand**: Rechteck aufziehen, Höhe rechts einstellen. Für Außenräume wie ein Dorf oder einen Burghof – automatisch erkannt wird nur, was ein Dach oder eine Decke hat.
• **Teilen**: Linie durch einen Raum ziehen. **Zusammenfassen**: mehrere Räume wählen (Umschalt + Klick), dann rechts.

**Benutzen**:
• Spawn-Gebiet „Raum“: Die Mobs erscheinen auf den **Spawnplätzen** des Raums (32 bis 256 echte Bodenstellen, je nach Größe, mit zwei Blöcken Platz, möglichst weit verteilt), ausgelöst wird von Spielern im Raum.
• Regeln mit Ort „Raum“: z. B. „Jemand betritt den Raum → Mobs erscheinen“ oder „Der Raum ist 60 s leer → Loot neu“. Auf der Karte: Raum wählen, „⚡ Regel hier“.
• „Raumnamen im Spiel anzeigen“ zeigt beim Betreten den Namen – praktisch zum Testen.

Im Datapack ist jeder Raum eine Handvoll Quader. Ein Suchbaum findet den Raum eines Spielers mit wenigen Vergleichen, auch bei vielen Räumen.`,

    mobplan: tr`Der **Mob-Plan** sagt, was mit den Mobs passiert, die schon in deiner Welt stehen – und wo neue dazukommen.

**Mob-Scan**: Der Welt-Export des Panels enthält alle Entities der Welt (entities.json) – Monster, Tiere, Dorfbewohner, Rüstungsständer, Loren … Sie erscheinen auf der Karte. Links unter „Mobs in der Welt“ blendest du ganze Gruppen (z. B. alle Tiere) oder einzelne Arten aus, per Rechtsklick auch einzelne Mobs. Ausgeblendet heißt nur: nicht auf der Karte.

**Für jeden Mob** (oder eine ganze Auswahl, oder über einen **Tag** für alle Mobs, an denen er klebt):
• **unverändert**: Das Datapack lässt ihn in Ruhe.
• **bleibt**: Er verschwindet nie von selbst. Auf Wunsch kommt er zu Rundenbeginn zurück an seinen Platz.
• **jede Runde neu**: Das Original wird einmal entfernt. Jede Runde erscheint eine genaue Kopie (Name, Ausrüstung, Leben …), die am Rundenende wieder verschwindet – so ist jede Runde gleich.
• **ersetzen durch …**: Original einmal weg, jede Runde steht dort der gewählte Mob – z. B. eine eigene Vorlage.
• **entfernen**: einmal ohne Beute weg.

**Neue Mobs**: Werkzeug „Mob“ (B), Mob oben wählen, auf die Karte klicken. Mit Weltmodell rastet er auf den Boden ein – mit so viel Platz, wie der Mob braucht (Enderman 3 Blöcke, Huhn 1). „Jede Runde“ oder „einmal“ (bleibt dauerhaft in der Welt).

**Im Datapack**: Einmalige Änderungen (entfernen, ersetzen, „bleibt“, neue Mobs „einmal“) macht die Funktion <namespace>:mobplan/welt – von selbst beim ersten Rundenstart nach einer Änderung oder per Panel-Knopf „Mob-Plan anwenden“. Die Mobs jeder Runde erscheinen zu Rundenbeginn und zählen nicht zur Höchstzahl der Spawn-Gebiete.

Nach einem neuen Scan findet der Plan die Mobs über ihre UUID wieder. Schon entfernte oder ersetzte Mobs bleiben gestrichelt sichtbar („nicht mehr im Scan“), ihre Entscheidung gilt weiter.

**Gut zu wissen**: Das Datapack erreicht einen Mob nur, wenn sein Chunk geladen ist. Es lädt dafür den Chunk des Platzes und bei „bleibt“ und neuen Mobs „einmal“ auch die Chunks drumherum. Ist ein solcher Mob weiter weggelaufen, findet ihn das Datapack nicht mehr: „zurück an den Platz“ klappt dann nicht, und nach einer Änderung am Plan steht ein Mob „einmal“ doppelt da. Beim Stoppen dauert das Aufräumen der Kopien 2 Sekunden.`,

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

    hoehe: tr`Der **Höhen-Regler** neben der Karte zeigt die Etagen, auf denen **im sichtbaren Ausschnitt** Räume, Gänge oder Höhlen liegen. Höhen, auf denen nur Luft oder Stein ist, fehlen. Zoomst du auf die Burg, stehen dort nur noch ihre Stockwerke. Die Zahl ist die Höhe der Füße (Y), der Balken zeigt, wie viel Fläche dort ist.

Klick, Mausrad oder Bild auf/ab springen zur nächsten Etage. **▴ ▾** (oder Umschalt + Mausrad) gehen einen Block weiter, im Zahlenfeld geht jede Höhe.

Die Karte zeigt dann je Stelle den ersten Boden unter der Schnitthöhe – Höhlen, Keller und Räume. Boden auf der gewählten Höhe behält seine Farbe, höherer bekommt einen **orangen**, tieferer einen **blauen** Stich, an jeder Stufe ist eine Kante, und in Räumen und Gängen steht ihre Höhe. Eine **Linie** zeigt, wo ein Gang langführt; ▲ und ▼ heißt, dass er über oder unter dieser Höhe weitergeht. Beides lässt sich unter „Ansicht“ abschalten. Was tiefer liegt als die eingestellte Tiefe, wird dunkel.

• **⇕**: Nur Dinge und Orte dieser Höhe sind zu sehen
• **∞**: Der Regler wechselt nur das Bild

Zeichnest du bei einem Schnitt einen Ort, bekommt er gleich die passende Höhe.`,

    tags: tr`Ein **Tag** ist ein Etikett, das du an Truhen, Mobs und ganze Orte klebst. Auf seiner Seite steht, was mit allem passiert, woran er klebt – zum Beispiel „Alle Loot-Stellen bekommen diese Loot-Table“ oder „Betritt jemand den Ort, erscheinen Wellen“.

**Zuordnen** geht auf drei Wegen:
• **Einzeln oder als Auswahl**: auf der Karte wählen, dann „+ Tag“ rechts, Rechtsklick → Tag geben oder die Tasten 1 – 9
• **Über einen Ort**: Der Tag gilt für alles darin, auch für Orte im Ort
• **Von selbst**: über einen Filter, z. B. alle Fässer unter Y 60 – auch für Dinge, die erst beim nächsten Export dazukommen

**Wenn mehrere passen**: Was du von Hand geklebt hast, geht vor den Ort, der kleinere Ort vor den größeren, der Ort vor die automatische Zuordnung. Bleibt es gleich, gewinnt der Tag, der in der Liste weiter oben steht.

**Nicht benutzt**: Baumaterial wie leere Regale bekommt einen Tag, der sagt „gehört nicht zum Loot“ – dann wird es nie befüllt.`,

    orte: tr`Ein **Ort** ist ein Stück der Welt, für das etwas gilt. Es gibt vier Arten:

• **Bereich**: ein Rechteck oder Kreis, den du zeichnest (R oder C)
• **Raum**: folgt den Wänden – hineinklicken genügt (U)
• **Spawn-Gebiet**: ein Ort mit Mob-Wellen
• **Biom**: ein ganzes Biom, mehrere zusammen oder die ganze Dimension, ohne etwas zu zeichnen („+“ neben „Orte“)

Orte dürfen **ineinander** liegen: die Schatzkammer im Keller, der Keller in der Burg. Was der innere Ort sagt, geht vor; was er offen lässt, kommt vom äußeren. Ein Biom ist immer der äußerste Ort: Was ein Bereich darin sagt, geht vor.

Orte dürfen auch **übereinander** liegen: Mit „Höhe von … bis“ gilt ein Bereich nur zwischen zwei Höhen. Stell den Höhen-Regler auf das Stockwerk und zeichne – die Höhe wird vorgeschlagen. Unter „Von der Seite“ ziehst du Boden und Decke mit der Maus.`,

    spawn: tr`**Mob-Spawning** lässt an einem Ort oder in einem Biom laufend Mobs erscheinen: normale Mobs und deine eigenen Vorlagen. Es gehört zu einem Tag, gilt also für alles, woran der Tag klebt.

• **Welche**: Je Mob stellst du Häufigkeit und Gruppengröße ein. „Mischung einfügen“ bringt fertige Listen, zum Beispiel für Wüste oder Schnee.
• **Wie viele**: höchstens so viele auf einmal, je Spieler dort oder insgesamt, und alle paar Sekunden eine Gruppe.
• **Wo und wann**: Tag oder Nacht, Licht, Land oder Wasser, Abstand zu den Spielern.
• **Nur in der Runde** oder **immer**: „Immer“ läuft auch ohne Runde weiter.

Der genauere Ort geht vor: Hat die Burg im Wald ihr eigenes Mob-Spawning, erscheinen dort nur ihre Mobs. Eine leere Liste hält einen Ort frei.

Minecraft spawnt daneben weiter seine eigenen Mobs. Das lässt sich nur für die ganze Welt abschalten, nicht je Biom.`,

    mcp: tr`Ein **Sprachmodell** wie Claude kann den Generator für dich bedienen. Du sagst zum Beispiel „In der Wüste sollen nachts Wüstenzombies spawnen“ oder „Füll alle Truhen in der Burg mit Waffen“, und es baut das hier ein.

• **Einrichten**: Projektmenü oben links → „Mit Sprachmodell verbinden …“. Dort steht der Befehl für Claude Code. Du brauchst Node auf deinem Rechner.
• **Verbinden**: Das Sprachmodell nennt dir einen Code, den gibst du dort einmal ein. Oben erscheint dann „Sprachmodell“ mit einem grünen Punkt.
• **Zusehen**: Jede Änderung erscheint sofort, mit einem Hinweis und „Rückgängig“.
• **Ohne Browser** geht es auch: Das Sprachmodell öffnet eine Projektdatei, ändert sie und schreibt das Datapack.

Die Verbindung läuft nur auf deinem Rechner. Was das Sprachmodell liest, zum Beispiel Namen aus deinem Projekt, geht aber an dessen Anbieter.`,

    filter: tr`Der **Filter** sucht einzelne Dinge heraus: nach Art, Mob-Art, Tag, Ort, Höhe, danach, ob beim Scan etwas darin lag, oder nach Name und Koordinaten. Er gilt für Karte und Liste.

Innerhalb einer Gruppe reicht ein Treffer (Truhe **oder** Fass), zwischen den Gruppen muss alles stimmen (Fass **und** im Keller **und** ohne Tag). Die Zahlen zeigen, wie viel übrig bliebe.

Unten machst du mit den Treffern weiter: auswählen, Tag geben, ausblenden. Unter „···“ speicherst du den Filter oder machst ihn zur **automatischen Zuordnung** eines Tags.`,

    karte: tr`Auf der **Karte** liegt alles, was zur Runde gehört. Du bearbeitest es dort, wo es steht.

• **Auswählen** (V): Klick wählt, Umschalt + Klick nimmt dazu, Ziehen im Leeren wählt ein Rechteck oder Lasso. Rechts steht dann, was gewählt ist und was damit passiert.
• **Rechtsklick**: zeigt überall, was an dieser Stelle geht – auf einem Ding, einem Ort, einem Häufchen oder im Leeren.
• **Häufchen** mit Zahl fassen Dinge zusammen, die dicht beieinander liegen. Klick wählt alle, Hineinzoomen trennt sie.
• **Farbe**: die Farbe des obersten Tags. Grau heißt: noch kein Tag.
• **Von der Seite** (S): Linie ziehen – darunter erscheint der senkrechte Schnitt. Braucht den Welt-Export.
• **Liste**: dieselben Dinge als Tabelle, mit demselben Filter.

Loot-Stellen aus dem Export bleiben an ihrem Ort, so stehen sie in der Welt. Selbst gesetzte lassen sich verschieben und löschen; beim nächsten Export bleiben sie erhalten.

**Welt laden**: den Welt-Export des Panels (Export → Welt für den Datapack-Generator). Er enthält die Welt blockgenau, alle Loot-Stellen und alle Mobs und wird in die Projektdatei eingebettet – wer die Datei bekommt, hat alles.`
};

/* ---------- Anleitung: Überblick und die vier Bereiche vorne, die Bibliothek hinten ---------- */
function guideBox(no, title, text) {
    return h('div', { class: 'g-step' }, h('span', { class: 'step-no' }, no), h('div', null, h('b', null, title), h('div', { class: 'muted' }, text)));
}
GUIDE_STEPS.unshift({ key: 'start', title: tr('Überblick'), icon: 'command_block', body: () => [
    h('p', null, tr('Mit diesem Generator baust du ein '), h('b', null, tr('Datapack für PvP-Runden')), tr(': Truhen-Loot zum Rundenstart, Mobs in Gebieten, Angriffswellen, Weltgrenze, Startplattformen und mehr. Heraus kommt eine ZIP-Datei, die auf jedem Server läuft – ohne Mods oder Plugins.')),
    h('div', { class: 'g-steps' },
        guideBox('1', tr('Karte'), tr('Wo ist was? Welt laden, Orte einzeichnen, Truhen und Mobs auswählen und ihnen Tags geben.')),
        guideBox('2', tr('Tags'), tr('Was passiert damit? Je Tag: welcher Loot, was mit den Mobs geschieht, was beim Betreten passiert.')),
        guideBox('3', tr('Bibliothek'), tr('Die Einzelteile, die Tags und Runde benutzen: Loot-Tables, Mobs, Wellen, Bausteine und Kits. „Vergleich“ zeigt, ob alles zusammenpasst.')),
        guideBox('4', tr('Runde'), tr('Wie läuft es ab? Lobby, Start, Schutzzeit, Weltgrenze, Ende, Spielregeln und eigene Regeln.')),
        guideBox('5', tr('Geschichte'), tr('Hintergrund und Entwürfe, die dazu passen') + '.')),
    h('p', null, tr('Ein typischer Weg: Welt laden, die Burg einzeichnen, ihr den Tag „Burgbeute“ geben und auf der Tag-Seite eine Loot-Table wählen. Oben rechts exportierst du das Datapack.')),
    h('p', { class: 'muted' }, tr('Rechtsklick zeigt auf der Karte und in den Listen, was gerade geht. Die Suche oben (Strg/⌘ + K) findet Tags, Orte, Loot-Tables, Mobs und Einstellungen.')),
    h('p', { class: 'muted' }, tr('Einzelne Loot-Tables und Mobs kannst du weiterhin auch ohne Datapack benutzen – für jede Version ab 1.21. Der Datapack-Teil geht ab 1.21.5.'))
] },
    { key: 'map', title: tr('Karte'), icon: 'map', body: () => [
        renderHelp(HELP_DP.karte),
        h('p', { class: 'muted' }, tr('Alle Tasten zeigt das „?“ über der Karte. Strg/⌘ + Z macht jeden Schritt rückgängig, auch in den anderen Bereichen.'))
    ].flat() },
    { key: 'orte', title: tr('Orte und Höhe'), icon: 'filled_map', body: () => [renderHelp(HELP_DP.orte), renderHelp(HELP_DP.hoehe)].flat() },
    { key: 'filter', title: tr('Filter'), icon: 'hopper', body: () => [renderHelp(HELP_DP.filter)].flat() },
    { key: 'tags', title: tr('Tags'), icon: 'name_tag', body: () => [renderHelp(HELP_DP.tags)].flat() },
    { key: 'spawn', title: tr('Mob-Spawning und Biome'), icon: 'spawner', body: () => [renderHelp(HELP_DP.spawn)].flat() },
    { key: 'assembly', title: tr('Runde'), icon: 'clock', body: () => [
        h('p', null, tr('Der Bereich Runde hat vier Seiten:')),
        h('div', { class: 'g-steps' },
            guideBox('1', tr('Ablauf'), tr('Vom Warten in der Lobby bis zum Ende als Zeitstrahl. Klick auf einen Abschnitt, um ihn einzustellen.')),
            guideBox('2', tr('Spielmodus und Spielregeln'), tr('Was immer gilt: Teams, Hunger, Schwierigkeit, Anzeige, verbotene Items.')),
            guideBox('3', tr('Regeln'), tr('Wo · Wenn · Dann: was beim Start, nach X Minuten, beim Betreten eines Raums oder bei einem Ereignis passiert.')),
            guideBox('4', tr('Aus Tags'), tr('Was deine Tags zur Runde beitragen – zum Nachsehen.'))),
        h('p', null, tr('Oben rechts prüft „Datapack exportieren“ alles – rote Einträge müssen weg, bevor das Datapack heruntergeladen werden kann. Dort stehen auch Name, Namespace und die Sprache der Ansagen.'))
    ] },
    { key: 'story', title: tr('Geschichte'), icon: 'writable_book', body: () => [renderHelp(HELP_DP.geschichte)].flat() },
    { key: 'mcp', title: tr('Mit Sprachmodell bedienen'), icon: 'writable_book', body: () => [renderHelp(HELP_DP.mcp)].flat() },
    { key: 'server', title: tr('Auf den Server bringen'), icon: 'chest_minecart', body: () => [
        h('ol', null,
            h('li', null, tr('Oben rechts auf '), h('b', null, tr('Datapack exportieren')), tr(' klicken, dann die ZIP herunterladen')),
            h('li', null, tr('Die ZIP-Datei unentpackt in '), h('code', null, 'world/datapacks/'), tr(' deines Servers legen – oder im Minecraft Server Panel unter Datapacks → Hochladen')),
            h('li', null, h('code', null, '/reload'), tr(' ausführen und mit '), h('code', null, '/datapack list'), tr(' prüfen')),
            h('li', null, tr('Runde starten: '), h('code', null, `/function ${dpNamespace()}:start`), tr(' – stoppen: '), h('code', null, `/function ${dpNamespace()}:stop`))),
        h('p', null, tr('Weitere Funktionen: '), h('code', null, `${dpNamespace()}:loot/befuellen`), ', ', h('code', null, `${dpNamespace()}:loot/leeren`), ', ',
            h('code', null, `${dpNamespace()}:gebiete/<id>/ausloesen`), tr(' – ohne Panel per Befehl oder Befehlsblock.')),
        h('p', null, tr('Im Server-Panel erscheinen die wichtigsten davon als Knöpfe: Die ZIP enthält dafür eine Datei '), h('code', null, 'panel.json'),
            tr(' (Runde starten und stoppen, Loot befüllen und leeren, jeden Loot-Tag nachfüllen, jede Welle auslösen). Minecraft selbst ignoriert sie.')),
        h('p', null, tr('Zum Ausprobieren: Im Export-Fenster „Test-Hilfen einbauen“ anhaken. Dann zeigt der Chat, welche Regel wann auslöst, und jede Regel lässt sich per Klick auslösen.')),
        h('p', { class: 'muted' }, tr('Ein Neustart des Servers mitten in der Runde ist kein Problem: Die Runde läuft danach weiter oder lässt sich sauber stoppen.'))
    ] }
);
GUIDE_STEPS.push(
    { key: 'mobs', title: tr('Bibliothek: Mobs'), icon: 'skeleton_skull', body: () => [
        h('p', null, tr('Jeder Mob, den du baust, ist eine '), h('b', null, tr('Vorlage')), tr(' in der Liste „Meine Mobs“. Im Datapack wird daraus eine Funktion, z. B. '), h('code', null, 'pvp_event:mobs/burgwache'), tr(', die Spawn-Gebiete und Wellen aufrufen.')),
        h('ul', null,
            h('li', null, h('b', null, tr('Event-Markierung: ')), tr('Jeder beschworene Mob bekommt Tags, damit das Datapack ihn zählen und am Ende aufräumen kann.')),
            h('li', null, h('b', null, tr('Kein Despawn, kein Plündern: ')), tr('Voreinstellung für Event-Mobs, abschaltbar.')),
            h('li', null, h('b', null, tr('Varianten: ')), tr('„Stark“ oder „Boss“ mit mehr Leben, mehr Schaden, anderer Ausrüstung, Größe und eigenen Drops – ohne den Mob zu kopieren.'))),
        h('p', { class: 'muted' }, tr('Die Einstellungen dazu findest du ganz unten im Mob unter „Im Datapack (Event-Mob)“.'))
    ] },
    { key: 'events', title: tr('Bibliothek: Wellen'), icon: 'spawner', body: () => [
        h('p', null, tr('Wellen sind Gruppen von Mobs, die nacheinander erscheinen – eine Burg, die sich verteidigt, ein Dorf, das überfallen wird, ein Hinterhalt in der Mine.')),
        h('ul', null,
            h('li', null, h('b', null, tr('Vorlagen: ')), tr('Burg-Verteidigung, Dorf-Raid, Hinterhalt und Arena als Startpunkt; wann es losgeht, wählst du frei')),
            h('li', null, h('b', null, tr('Wellen: ')), tr('eigene Mobs und normale Minecraft-Mobs mischen, Zeitleiste zum Verschieben, Generator für immer schwerere Wellen')),
            h('li', null, h('b', null, tr('Start: ')), tr('über Regeln (betreten, Zeitpunkt, nach einer anderen Welle, Glocke, Knopf …) oder dauernd im Takt')),
            h('li', null, h('b', null, tr('Raid-Anzeige: ')), tr('Bossbar mit Welle und verbleibenden Mobs'))),
        h('p', { class: 'muted' }, tr('Entweder zeichnest du dafür ein Spawn-Gebiet auf der Karte, oder ein Tag löst die Wellen an jedem Ort aus, an dem er klebt.'))
    ] },
    { key: 'blocks', title: tr('Bibliothek: Bausteine'), icon: 'repeater', body: () => [
        h('p', null, tr('Bausteine sind alles, was eine Runde braucht und weder Loot noch Mob ist. Leg links einen an, stell ihn in der Mitte ein. „Ausgabe zeigen“ zeigt, was im Datapack daraus wird.')),
        h('ul', null, BLOCK_TYPES.map(t => h('li', null, h('b', null, t.label + ': '), t.desc))),
        h('p', null, tr('Ein Baustein wirkt erst, wenn ihn eine '), h('b', null, tr('Regel')), tr(' ausführt – zum Beispiel beim Rundenstart oder nach dem Countdown.'))
    ] },
    { key: 'vergleich', title: tr('Bibliothek: Vergleich'), icon: 'comparator', body: () => [renderHelp(HELP_DP.vergleich)].flat() }
);
// Mit welchem Schritt die Anleitung im jeweiligen Bereich beginnt
function guideStartFor(view) {
    const key = { loot: 'loot', mob: 'mob', blocks: 'blocks', events: 'events', map: 'map', tags: 'tags', assembly: 'assembly', story: 'story' }[view];
    return key ? Math.max(0, GUIDE_STEPS.findIndex(s => s.key === key)) : 0;
}
