'use strict';

/* Start: alle Bereiche in der richtigen Reihenfolge einrichten (nachdem alle Skripte geladen sind). */
init();          // loot/loot.js – Zustand laden, Loot-Bereich
initMob();       // mobs/mob.js
initBlocks();    // bausteine/bausteine.js
initAssembly();  // zusammenbau/zusammenbau.js
initWorldMap();  // zusammenbau/karte.js – Kartenbild aus IndexedDB
initSettings();  // kern/einstellungen.js – Einstellungsfenster
$('#tab-icon-blocks').append(icon('command_block', { eager: true }));
$('#tab-icon-assembly').append(icon('filled_map', { eager: true }));
showLastView();
noteMigratedDisplay();   // loot/loot.js – alte Typen „Regal / Rahmen / Topf“
