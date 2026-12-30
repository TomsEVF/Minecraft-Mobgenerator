'use strict';

/* Start: alle Bereiche in der richtigen Reihenfolge einrichten (nachdem alle Skripte geladen sind). */
init();          // loot/loot.js – Zustand laden, Loot-Bereich
initMob();       // mobs/mob.js
initBlocks();    // bausteine/bausteine.js
initAssembly();  // zusammenbau/zusammenbau.js
initEvents();    // ereignisse/ereignisse.js – Spawn-Gebiete, Wellen, Raids
initMapView();   // karte/karte.js – Planer
initWeltModell(); // welt/modell.js – Weltmodell aus IndexedDB
initSettings();  // kern/einstellungen.js – Einstellungsfenster
initTagSeite();  // oberflaeche/tagseite.js
initBibliothek(); // oberflaeche/bibliothek.js
initVergleich(); // oberflaeche/vergleich.js – Bibliothek, Abschnitt „Vergleich“
initGeschichte(); // oberflaeche/geschichte.js
initRahmen();    // oberflaeche/rahmen.js – Kopfzeile, Suche, Bereiche, Rückgängig
showLastView();
initVerbindung(); // oberflaeche/verbindung.js – Sprachmodell (MCP)
noteMigratedDisplay();   // loot/loot.js – alte Typen „Regal / Rahmen / Topf“
noteSpielMigration();    // datapack/spiel.js – alte Bausteine → Spiel-Einstellungen
noteRegelMigration();    // kern/projekt.js – alter Ablauf und Gebiets-Auslöser → Regeln
