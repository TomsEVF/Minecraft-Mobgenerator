'use strict';

/* =====================================================================
 * Karte: Prüfung (Warnungen als Marker, Liste links, Meldungen in den Eigenschaften)
 *
 * Was geprüft wird, steht in welt/pruefung.js. Die Marker liegen auf der Ebene „Prüfung“ rechts oberhalb ihres
 * Elements; dicht beieinander liegende werden zu einem Marker mit Anzahl zusammengefasst (Klick zoomt hinein).
 * Rot = blockiert den Export, gelb = Warnung, blau = Hinweis (Loot-Stellen, die nichts bekommen, links abschaltbar).
 * ===================================================================== */

mapUI.pruefInfo = mapUI.pruefInfo === true;

// Ergebnis für die gewählte Dimension; gilt nur für den laufenden Zeichen-Durchgang (danach kann sich alles ändern)
let pruefMerker = null;
function mapPruefung() {
    if (!pruefMerker) {
        pruefMerker = kartenPruefung(mapUI.dim);
        queueMicrotask(() => { pruefMerker = null; });
    }
    return pruefMerker;
}
const PRUEF_ZEICHEN = { err: '!', warn: '!', info: 'i' };

function pruefLayer(u) {
    const zelle = 26 * u;
    const gruppen = new Map();
    for (const e of mapPruefung()) {
        if (e.stufe === 'info' && !mapUI.pruefInfo) continue;
        if (e.y != null && !inY(e.y)) continue;
        // Hinweise nicht mit Warnungen mischen, sonst verdecken viele Hinweise eine Warnung
        const key = `${e.stufe === 'info' ? 'i' : 'w'},${Math.floor(e.x / zelle)},${Math.floor(e.z / zelle)}`;
        if (!gruppen.has(key)) gruppen.set(key, []);
        gruppen.get(key).push(e);
    }
    const out = [];
    for (const liste of gruppen.values()) {
        const e = liste[0], n = liste.length;   // die schwerste Meldung steht vorne
        const x = e.x + 10 * u, z = e.z - 10 * u, r = (e.stufe === 'info' ? 5.5 : 8) * u;
        const refs = new Set(liste.map(q => q.ref));
        const eins = refs.size === 1 && e.ref;
        const g = svg('g', { class: 'map-check ' + e.stufe, 'data-ref': eins ? e.ref : null },
            e.stufe === 'info' ? svg('circle', { cx: x, cy: z, r }) : svg('path', { d: `M${x} ${z - r} L${x + r} ${z + r * 0.8} L${x - r} ${z + r * 0.8} Z` }),
            svg('text', { x, y: z + (e.stufe === 'info' ? 3 : 5) * u, 'font-size': (e.stufe === 'info' ? 8 : 10) * u, 'text-anchor': 'middle' }, n > 1 ? (n > 99 ? '99+' : n) : PRUEF_ZEICHEN[e.stufe]),
            svg('title', null, liste.slice(0, 12).map(q => q.text).join('\n') + (n > 12 ? '\n' + tr`… und ${n - 12} weitere` : '')));
        // mehrere Elemente unter einem Marker: hineinzoomen
        if (!eins && refs.size > 1) g.addEventListener('pointerdown', ev => {
            if (ev.button || mapUI.tool !== 'auswahl' || mapUI.space) return;
            ev.stopPropagation();
            const w = mapUI.vb.w / 3, hh = mapUI.vb.h / 3;
            mapUI.vb = { x: e.x - w / 2, z: e.z - hh / 2, w, h: hh };
            drawMap();
        });
        out.push(g);
    }
    return out;
}

// Zur Stelle springen: Ausschnitt, Höhe und Auswahl
function pruefZeigen(e) {
    mapUI.layers.pruefung = true;
    mapUI.sel = new Set(e.ref ? [e.ref] : []);
    mapUI.tool = 'auswahl';
    mapUI.liste = false;
    if (hatWelt() && e.y != null) {
        const g = wmGelaende(weltModell, e.x, e.z);
        const i = g != null && e.y < g ? mapStufen().findIndex(s => s.schnitt === Math.floor(e.y) + 1) : 0;
        mapUI.stufe = Math.max(0, i);
    }
    mapUI.vb = { x: e.x - 32, z: e.z - 32, w: 64, h: 64 };
    renderMapView();
}

// Links: Zahlen und Liste
function pruefSide() {
    const alle = mapPruefung();
    const wichtig = alle.filter(e => e.stufe !== 'info'), info = alle.length - wichtig.length;
    const MAX = 40;
    return h('div', null,
        wichtig.length ? h('div', { class: 'check-list' },
            wichtig.slice(0, MAX).map(e => h('button', { type: 'button', class: 'check-row ' + e.stufe, title: tr('Auf der Karte zeigen'), onclick: () => pruefZeigen(e) }, e.text)),
            wichtig.length > MAX ? h('div', { class: 'hint' }, tr`… und ${wichtig.length - MAX} weitere`) : null)
            : h('div', { class: 'hint' }, tr('Keine Warnungen in dieser Dimension.') + (hatWelt() || mapUI.dim !== 'minecraft:overworld' ? '' : ' ' + tr('Mit Welt-Export prüft die Karte auch Wände, Kopfhöhe und Boden.'))),
        info ? checkInput(mapUI, 'pruefInfo', tr`${info} Hinweise auf der Karte zeigen (Loot, das nichts bekommt)`, { ch: saveMapPrefs, after: drawMap }) : null);
}

// Rechts: Meldungen zum gewählten Element (beim Gebiet auch die seiner Spawnpunkte)
function pruefInspector(ref) {
    const [t, id] = ref.split(SEP);
    const l = mapPruefung().filter(e => e.ref === ref || (t === 'g' && e.ref?.startsWith('sp' + SEP + id + SEP)));
    return h('ul', { class: 'warnings insp-checks', hidden: !l.length }, l.slice(0, 8).map(e => h('li', { class: e.stufe === 'info' ? 'ok' : e.stufe }, e.text)));
}
// Nach einer Eingabe rechts nur die Meldungen erneuern (die Felder behalten den Fokus)
function pruefInspectorNeu() {
    const el = $('.insp-checks');
    if (el && mapUI.sel.size === 1) el.replaceWith(pruefInspector([...mapUI.sel][0]));
}
