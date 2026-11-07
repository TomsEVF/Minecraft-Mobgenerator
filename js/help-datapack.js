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

Beim Rundenende werden alle Event-Mobs entfernt – ohne Beute fallen zu lassen.`
};
