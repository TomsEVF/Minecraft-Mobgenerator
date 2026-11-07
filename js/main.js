'use strict';

/* Start: alle Bereiche in der richtigen Reihenfolge einrichten (nachdem alle Skripte geladen sind). */
init();          // app.js – Zustand laden, Loot-Bereich
initMob();       // mob.js
initBlocks();    // blocks.js
initAssembly();  // assembly.js
initWorldMap();  // worldmap.js – Kartenbild aus IndexedDB
$('#tab-icon-blocks').append(icon('command_block', { eager: true }));
$('#tab-icon-assembly').append(icon('filled_map', { eager: true }));
showLastView();
