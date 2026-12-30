'use strict';

/* =====================================================================
 * Rückgängig und Wiederholen – für das ganze Projekt, in jedem Bereich
 *
 * Bei jedem Speichern (saveState) wird der Stand mit dem letzten verglichen; hat sich etwas geändert, kommt der alte
 * auf den Stapel. verlaufPunkt() hält den Stand sofort fest (vor einem größeren Schritt). Kurz hintereinander Getipptes
 * wird zu einem Schritt. Das Weltmodell und die Auswahl gehören nicht dazu.
 * ===================================================================== */
const VERLAUF_TEILE = ['datapack', 'tables', 'mobs', 'spiel', 'bausteine', 'welt', 'regeln', 'geschichte', 'vergleich'];
const VERLAUF_MAX = 60;
const verlauf = { zurueck: [], vor: [], stand: null, zeit: 0 };

const verlaufStand = () => JSON.stringify(Object.fromEntries(VERLAUF_TEILE.map(k => [k, state[k]])));
// Nach dem Laden eines Projekts: von hier an zählt neu
function verlaufLeeren() { Object.assign(verlauf, { zurueck: [], vor: [], stand: verlaufStand(), zeit: 0 }); }
function verlaufPunkt(getippt = false) {
    const jetzt = verlaufStand();
    if (verlauf.stand === null) { verlauf.stand = jetzt; return; }
    if (jetzt === verlauf.stand) return;
    const nah = getippt && Date.now() - verlauf.zeit < 900 && verlauf.zurueck.length;
    if (!nah) {
        verlauf.zurueck.push(verlauf.stand);
        if (verlauf.zurueck.length > VERLAUF_MAX) verlauf.zurueck.shift();
    }
    verlauf.vor = [];
    verlauf.stand = jetzt;
    verlauf.zeit = Date.now();
}
function verlaufZurueck(wieder = false) {
    verlaufPunkt();
    const von = wieder ? verlauf.vor : verlauf.zurueck, nach = wieder ? verlauf.zurueck : verlauf.vor;
    if (!von.length) { toast(wieder ? tr('Nichts zum Wiederholen') : tr('Nichts zum Rückgängigmachen')); return; }
    nach.push(verlauf.stand);
    verlauf.stand = von.pop();
    verlauf.zeit = 0;
    Object.assign(state, JSON.parse(verlauf.stand));
    if (!state.tables.some(t => t.id === state.current)) state.current = state.tables[0]?.id;
    setMobFromEntry();
    tagsNeu();
    mapUI.spotIdx = null;
    mapUI.sel = new Set([...mapUI.sel].filter(r => resolveRef(r)));
    saveState();
    renderAllViews();
    toast(wieder ? tr('Wiederholt') : tr('Rückgängig gemacht'));
}
