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

Jede Variante wird eine eigene Funktion (mobs/<mob>/<variante>). In einer Welle wählst du, welche Variante erscheint.`
};
