'use strict';

/* Start: alle Bereiche in der richtigen Reihenfolge einrichten (nachdem alle Skripte geladen sind). */
init();          // loot/loot.js – Zustand laden, Loot-Bereich
initMob();       // mobs/mob.js
initBlocks();    // bausteine/bausteine.js
initAssembly();  // zusammenbau/zusammenbau.js
initEvents();    // ereignisse/ereignisse.js – Spawn-Gebiete, Wellen, Raids
initMapView();   // karte/karte.js – Planer
initWorldMap();  // karte/bild.js – Kartenbild aus IndexedDB
loadHoehlenBilder(); // karte/hoehlen.js – Höhlenbilder aus IndexedDB
initSettings();  // kern/einstellungen.js – Einstellungsfenster
$('#tab-icon-blocks').append(icon('command_block', { eager: true }));
$('#tab-icon-assembly').append(icon('crafting_table', { eager: true }));
showLastView();
noteMigratedDisplay();   // loot/loot.js – alte Typen „Regal / Rahmen / Topf“
noteSpielMigration();    // datapack/spiel.js – alte Bausteine → Spiel-Einstellungen
