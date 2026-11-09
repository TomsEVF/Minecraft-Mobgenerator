'use strict';

/* =====================================================================
 * Karte: Planungswerkzeug (eigener Tab)
 *
 * Links: Dimension, Ebenen, Legende (Kategorien), Kartenbild · Mitte: Werkzeuge und Karte ·
 * Rechts: Eigenschaften der Auswahl.
 *
 * Werkzeuge: Auswählen (Klick, Umschalt = dazu, Rechteck oder Lasso aufziehen, Gewähltes ziehen),
 * Verschieben (Hand), Rechteck und Kreis (Spawn-Gebiet oder Planungszone), Punkt (Loot-Stelle,
 * Spawnpunkt, Startplattform), Weg, Notiz, Messen. Rückgängig/Wiederholen, Tastenkürzel.
 *
 * Gezeichnet wird ein SVG in Weltkoordinaten (x nach rechts, z nach unten = Süden).
 * Alles wird direkt im Projekt geändert (Loot-Stellen, Gebiete, Bausteine); reine Planungs-Elemente
 * (Notizen, Zonen, Wege) liegen in state.welt.planung und kommen nicht ins Datapack.
 *
 * Auswahl als „Refs“: l~<Csv.key> Loot-Stelle · g~<id> Gebiet · sp~<id>~<i> Spawnpunkt ·
 * p~<baustein>~<i> Startplattform · w~<baustein> Weltgrenze · n~<id> Planungs-Element
 *
 * Höhe: Der lange Regler neben der Karte rastet auf Stufen ein – oben „Oberfläche“, darunter die Schichten
 * aus dem Karten-Export (karte/bild.js) bzw. gleich dicke Stufen, wenn es keinen Export gibt. Der Hintergrund
 * zeigt das Bild der Stufe. „Nur in dieser Höhe“ zeigt Loot-Stellen, Spawnpunkte, Plattformen und Gebiete nur
 * innerhalb ihrer Y-Grenzen; an der Oberfläche immer alles.
 * ===================================================================== */

const MAP_TOOLS = [
    ['auswahl', '↖', tr('Auswählen'), 'V'],
    ['hand', '✋', tr('Verschieben'), 'H'],
    ['rechteck', '▭', tr('Rechteck'), 'R'],
    ['kreis', '◯', tr('Kreis'), 'C'],
    ['punkt', '⦿', tr('Punkt'), 'P'],
    ['weg', '〰', tr('Weg'), 'W'],
    ['notiz', '✎', tr('Notiz'), 'N'],
    ['messen', '📏', tr('Messen'), 'M']
];
const MAP_LAYERS = [
    ['bild', tr('Kartenbild')], ['gitter', tr('Gitter')], ['loot', tr('Loot-Stellen')], ['gebiete', tr('Spawn-Gebiete')],
    ['ausloeser', tr('Auslöse-Bereiche')], ['plattformen', tr('Startplattformen')], ['grenze', tr('Weltgrenze')],
    ['planung', tr('Planung (Notizen, Zonen, Wege)')], ['namen', tr('Beschriftungen')]
];
// Block für Loot-Stellen, die man auf der Karte setzt (wie das Blockobjekt in der CSV)
const ART_BLOCK = {
    behaelter: 'minecraft:chest', regal: 'minecraft:shelf', buecherregal: 'minecraft:chiseled_bookshelf', topf: 'minecraft:decorated_pot',
    ofen: 'minecraft:furnace', braustand: 'minecraft:brewing_stand', lagerfeuer: 'minecraft:campfire', archaeologie: 'minecraft:brushable_block',
    rahmen: 'minecraft:item_frame', redstone: 'minecraft:dispenser'
};
const FACING_LABEL = { north: tr('Norden'), south: tr('Süden'), east: tr('Osten'), west: tr('Westen'), up: tr('oben'), down: tr('unten') };
// „north_up“ (Werkzeugbank): Blickrichtung und Oberseite
const facingLabel = f => {
    const [a, b] = String(f).split('_');
    return (FACING_LABEL[a] || a) + (b ? ` (${tr('Oberseite')} ${FACING_LABEL[b] || b})` : '');
};
/* Loot-Stellen: Nah herangezoomt das Bild des Blocks mit Ring in der Kategoriefarbe, weit weg ein Punkt mit
 * eigener Form je Art. Selbst gesetzte Stellen haben einen gestrichelten Rand. */
const SPOT_FORM = {
    behaelter: 'kreis', regal: 'quadrat', buecherregal: 'fuenfeck', topf: 'raute', ofen: 'dreieck', braustand: 'sechseck',
    lagerfeuer: 'stern', archaeologie: 'dreieck_unten', rahmen: 'kreuz', redstone: 'achteck', lesepult: 'breit',
    plattenspieler: 'ring', ruestungsstaender: 'hoch', fahrzeug: 'kapsel'
};
const ICON_ZOOM = 0.45;   // ab hier (Welt-Einheiten je Bildschirm-Pixel) Block-Bilder statt Punkte
function formPath(form, x, z, r) {
    const poly = (n, rot = -Math.PI / 2, rad = i => r) => 'M' + Array.from({ length: n }, (_, i) => {
        const a = rot + i * 2 * Math.PI / n;
        return `${x + Math.cos(a) * rad(i)} ${z + Math.sin(a) * rad(i)}`;
    }).join(' L') + ' Z';
    const rect = (w, h) => `M${x - w} ${z - h} H${x + w} V${z + h} H${x - w} Z`;
    const circ = rr => `M${x - rr} ${z} a${rr} ${rr} 0 1 0 ${2 * rr} 0 a${rr} ${rr} 0 1 0 ${-2 * rr} 0`;
    switch (form) {
        case 'quadrat': return rect(r * 0.88, r * 0.88);
        case 'fuenfeck': return poly(5, -Math.PI / 2, () => r * 1.1);
        case 'raute': return poly(4, -Math.PI / 2, () => r * 1.2);
        case 'dreieck': return poly(3, -Math.PI / 2, () => r * 1.3);
        case 'dreieck_unten': return poly(3, Math.PI / 2, () => r * 1.3);
        case 'sechseck': return poly(6, 0, () => r * 1.08);
        case 'achteck': return poly(8, Math.PI / 8, () => r * 1.05);
        case 'stern': return poly(10, -Math.PI / 2, i => (i % 2 ? r * 0.55 : r * 1.35));
        case 'kreuz': { const a = r * 0.38, b = r * 1.1; return `M${x - a} ${z - b} H${x + a} V${z - a} H${x + b} V${z + a} H${x + a} V${z + b} H${x - a} V${z + a} H${x - b} V${z - a} H${x - a} Z`; }
        case 'breit': return rect(r * 1.25, r * 0.6);
        case 'hoch': return rect(r * 0.6, r * 1.25);
        case 'kapsel': return `M${x - r * 1.2} ${z} a${r * 0.65} ${r * 0.65} 0 0 1 ${r * 0.65} ${-r * 0.65} H${x + r * 0.55} a${r * 0.65} ${r * 0.65} 0 0 1 0 ${r * 1.3} H${x - r * 0.55} a${r * 0.65} ${r * 0.65} 0 0 1 ${-r * 0.65} ${-r * 0.65} Z`;
        case 'ring': return circ(r * 1.05) + ' ' + circ(r * 0.45);
        default: return circ(r);
    }
}
// kleines Formsymbol für die Legende
const formSymbol = (art, farbe = 'currentColor') => svg('svg', { class: 'form-sym', viewBox: '-10 -10 20 20', width: 16, height: 16 },
    svg('path', { d: formPath(SPOT_FORM[art] || 'kreis', 0, 0, 6.5), fill: farbe, 'fill-rule': 'evenodd' }));

const AREA_COLORS = ['#d14b3d', '#3d8bd1', '#5fbf4a', '#d1a43d', '#9b59b6', '#16a085'];

const mapUI = {
    tool: 'auswahl', form: 'rechteck', als: 'gebiet', punktAls: 'loot', punktZiel: '', lootArt: 'behaelter', lootKat: '', y: 64,
    layers: Object.fromEntries(MAP_LAYERS.map(([k]) => [k, true])), bildDeckkraft: 100, zeigeAus: false,
    dim: 'minecraft:overworld', sel: new Set(), vb: null, fitStep: 0, fitPx: null,
    stufe: 0, nachHoehe: true, yAuto: true,
    undo: [], redo: [], weg: null, mess: null, space: false, spotIdx: null
};
const MAP_PREF_KEYS = ['tool', 'form', 'als', 'punktAls', 'lootArt', 'y', 'layers', 'bildDeckkraft', 'dim', 'stufe', 'nachHoehe', 'yAuto'];
try {
    const p = JSON.parse(localStorage.getItem('tools.karte') || '{}');
    MAP_PREF_KEYS.forEach(k => { if (p[k] !== undefined) mapUI[k] = k === 'layers' ? { ...mapUI.layers, ...p[k] } : p[k]; });
} catch { /* egal */ }
const saveMapPrefs = debounce(() => {
    try { localStorage.setItem('tools.karte', JSON.stringify(Object.fromEntries(MAP_PREF_KEYS.map(k => [k, mapUI[k]])))); } catch { /* egal */ }
}, 300);

/* ---------- Planungs-Elemente ---------- */
function newPlanItem(typ, props = {}) {
    const farbe = { zone: '#f2c14e', weg: '#57b3e6', notiz: '#ffffff' }[typ];
    return { id: uid(), typ, dim: mapUI.dim, farbe, text: '', ...props };
}

/* ---------- Refs und Objekte ---------- */
const SEP = '~';
function spotByKey(key) {
    if (!mapUI.spotIdx) mapUI.spotIdx = new Map(state.welt.lootStellen.map(s => [Csv.key(s), s]));
    return mapUI.spotIdx.get(key);
}
function resolveRef(ref) {
    const [t, a, b] = ref.split(SEP);
    switch (t) {
        case 'l': { const s = spotByKey(a); return s ? { t, obj: s } : null; }
        case 'g': { const g = gebietById(a); return g ? { t, obj: g } : null; }
        case 'sp': { const g = gebietById(a); return g && g.punkte[+b] ? { t, obj: g, i: +b } : null; }
        case 'p': { const bl = blockById(a); return bl && bl.punkte?.[+b] ? { t, obj: bl, i: +b } : null; }
        case 'w': { const bl = blockById(a); return bl ? { t, obj: bl } : null; }
        case 'n': { const n = (state.welt.planung || []).find(x => x.id === a); return n ? { t, obj: n } : null; }
    }
    return null;
}
function refOf(it) {
    switch (it.t) {
        case 'l': return 'l' + SEP + Csv.key(it.obj);
        case 'g': case 'w': case 'n': return it.t + SEP + it.obj.id;
        default: return it.t + SEP + it.obj.id + SEP + it.i;
    }
}
const selItems = () => [...mapUI.sel].map(resolveRef).filter(Boolean);

// Bezugspunkt (für Rechteck-/Lasso-Auswahl)
function anchorOf(it) {
    const o = it.obj;
    switch (it.t) {
        case 'l': return { x: o.x + 0.5, z: o.z + 0.5 };
        case 'g': { const c = gebietCenter(o); return c ? { x: c.x + 0.5, z: c.z + 0.5 } : null; }
        case 'sp': case 'p': { const p = o.punkte[it.i]; return isNum(p.x) && isNum(p.z) ? { x: N(p.x) + 0.5, z: N(p.z) + 0.5 } : null; }
        case 'w': return { x: N(o.mitte.x), z: N(o.mitte.z) };
        case 'n': return planCenter(o);
    }
    return null;
}
function planCenter(n) {
    if (n.typ === 'notiz') return { x: N(n.x), z: N(n.z) };
    if (n.typ === 'weg') { const p = n.punkte[0]; return p ? { x: p.x, z: p.z } : null; }
    if (n.form === 'kreis') return { x: N(n.x), z: N(n.z) };
    return { x: (N(n.x1) + N(n.x2) + 1) / 2, z: (N(n.z1) + N(n.z2) + 1) / 2 };
}
// Was lässt sich ziehen? CSV-Stellen nicht (sie stehen so in der Welt), selbst gesetzte schon
const movable = it => it.t !== 'l' || !!it.obj.manuell;
const deletable = it => it.t !== 'w';

/* ---------- Ändern mit Rückgängig ---------- */
function mapSnapshot() {
    return JSON.stringify({ l: state.welt.lootStellen, g: state.welt.gebiete, n: state.welt.planung, b: state.bausteine });
}
function mapRestore(snap) {
    const d = JSON.parse(snap);
    state.welt.lootStellen = d.l; state.welt.gebiete = d.g; state.welt.planung = d.n; state.bausteine = d.b;
}
let lastSnapAt = 0;
function mapPushUndo(force = true) {
    // Eingaben im Eigenschaften-Feld: höchstens ein Schritt pro Sekunde
    if (!force && Date.now() - lastSnapAt < 1000) { lastSnapAt = Date.now(); return; }
    lastSnapAt = Date.now();
    mapUI.undo.push(mapSnapshot());
    if (mapUI.undo.length > 80) mapUI.undo.shift();
    mapUI.redo = [];
}
function mapUndo(redo = false) {
    const from = redo ? mapUI.redo : mapUI.undo, to = redo ? mapUI.undo : mapUI.redo;
    if (!from.length) { toast(redo ? tr('Nichts zum Wiederholen') : tr('Nichts zum Rückgängigmachen')); return; }
    to.push(mapSnapshot());
    mapRestore(from.pop());
    mapUI.sel = new Set([...mapUI.sel].filter(r => { mapUI.spotIdx = null; return resolveRef(r); }));
    mapCommit(true);
}
// Nach jeder Änderung: speichern, neu zeichnen
function mapCommit(full = false) {
    mapUI.spotIdx = null;
    saveState();
    if (full) renderMapView(); else { drawMap(); renderMapInspector(); renderMapSide(); renderMapActions(); }
}
function mapEdit(fn) {
    mapPushUndo();
    fn();
    mapCommit();
}
const inspCh = debounce(() => { mapUI.spotIdx = null; saveState(); drawMap(); renderMapSide(); }, 120);
const inspChange = () => { mapPushUndo(false); inspCh(); };

/* ---------- Ansicht ---------- */
function renderMapView() {
    renderMapActions();
    renderMapSide();
    renderMapMain();
    renderMapInspector();
}

function renderMapActions() {
    const el = $('#map-actions');
    if (!el) return;
    el.replaceChildren(
        h('button', { class: 'btn', title: tr('Rückgängig (Strg/⌘ + Z)'), disabled: mapUI.undo.length ? null : true, onclick: () => mapUndo() }, '↶ ' + tr('Rückgängig')),
        h('button', { class: 'btn', title: tr('Wiederholen (Strg/⌘ + Umschalt + Z)'), disabled: mapUI.redo.length ? null : true, onclick: () => mapUndo(true) }, '↷ ' + tr('Wiederholen')),
        h('button', { class: 'btn', title: tr('Alles zeigen'), onclick: () => { mapUI.vb = null; drawMap(); } }, '⤢ ' + tr('Alles zeigen')));
}

// Legende der Arten: Form (weit weg) und Block-Bild (nah) – nur Arten, die es in dieser Dimension gibt
function artLegend() {
    const n = new Map();
    for (const s of state.welt.lootStellen || []) {
        if ((s.dimension || 'minecraft:overworld') !== mapUI.dim || (spotHidden(s) && !mapUI.zeigeAus)) continue;
        const a = spotArt(s);
        if (!n.has(a)) n.set(a, { anzahl: 0, item: spotItem(s) });
        n.get(a).anzahl++;
    }
    if (!n.size) return null;
    return h('div', null,
        h('div', { class: 'section-label', style: 'margin-top:14px' }, tr('Legende – Arten')),
        h('div', { class: 'map-legend' }, [...n].map(([a, x]) => h('div', { class: 'legend-row' },
            formSymbol(a), icon(x.item, { cls: 'legend-icon' }),
            h('span', { class: 'legend-name' }, LOOT_ARTS[a]?.label || a), h('span', { class: 'muted' }, x.anzahl),
            h('button', { class: 'link-btn', title: tr('Alle Stellen dieser Art auswählen'), onclick: () => selectSpots(s => spotArt(s) === a) }, tr('wählen'))))),
        h('div', { class: 'hint' }, tr('Weit herausgezoomt zeigt die Karte die Form, nah das Bild des Blocks. Die Farbe ist die Kategorie, ein gestrichelter Rand heißt: selbst gesetzt.')));
}

// Links: Dimension, Ebenen, Legende, Kartenbild
function renderMapSide() {
    const el = $('#map-side');
    if (!el) return;
    const w = state.welt;
    const spots = w.lootStellen.filter(s => s.dimension === mapUI.dim && (mapUI.zeigeAus || !spotHidden(s)));
    const kats = w.kategorien.map(k => [k, spots.filter(s => s.kategorie === k.id).length]);
    const ohne = spots.filter(s => !s.kategorie || !w.kategorien.some(k => k.id === s.kategorie)).length;
    const selectSpots = pred => { mapUI.sel = new Set(spots.filter(pred).map(s => 'l' + SEP + Csv.key(s))); mapUI.tool = 'auswahl'; renderMapView(); };
    const fit = mapFit(w.karte);
    el.replaceChildren(
        h('h2', null, tr('Ansicht'), infoBtn(HELP_DP.karte, tr('Karte'))),
        field(tr('Dimension'), selectInput(mapUI, 'dim', DIMENSIONS, { ch: () => {}, after: () => { mapUI.vb = null; mapUI.sel.clear(); saveMapPrefs(); renderMapView(); } })),
        h('div', { class: 'section-label' }, tr('Loot & Bereiche')),
        seg(mapUI, 'nachHoehe', [[true, tr('nur in dieser Höhe')], [false, tr('immer alle')]], { ch: () => {}, after: () => { saveMapPrefs(); renderMapView(); } }),
        h('div', { class: 'hint', style: 'margin:4px 0 12px' }, mapUI.nachHoehe
            ? tr('Mit dem Höhen-Regler neben der Karte zeigt die Karte nur, was in der gewählten Schicht liegt. An der Oberfläche immer alles.')
            : tr('Der Höhen-Regler wechselt nur das Bild – Loot-Stellen und Bereiche bleiben alle sichtbar.')),
        h('div', { class: 'section-label' }, tr('Ebenen')),
        h('div', { class: 'map-layers' }, MAP_LAYERS.map(([k, l]) => checkInput(mapUI.layers, k, l, { ch: () => {}, after: () => { saveMapPrefs(); drawMap(); } }))),
        mapUI.layers.bild && (karteBild || (state.welt.kartenExport || {})[mapUI.dim]) ? h('label', { class: 'map-range' }, tr('Deckkraft Bild'),
            h('input', { type: 'range', min: 10, max: 100, step: 5, value: mapUI.bildDeckkraft, oninput: ev => { mapUI.bildDeckkraft = +ev.target.value; saveMapPrefs(); drawMap(); } })) : null,
        checkInput(mapUI, 'zeigeAus', tr('Ausgeblendete Loot-Stellen zeigen'), { ch: () => {}, after: () => { renderMapSide(); drawMap(); } }),

        h('div', { class: 'section-label', style: 'margin-top:14px' }, tr('Legende – Kategorien')),
        h('div', { class: 'map-legend' },
            kats.map(([k, n]) => h('div', { class: 'legend-row' },
                h('span', { class: 'color-dot', style: `background:${k.farbe}` }), h('span', { class: 'legend-name' }, k.name || k.id), h('span', { class: 'muted' }, n),
                n ? h('button', { class: 'link-btn', title: tr('Alle Stellen dieser Kategorie auswählen'), onclick: () => selectSpots(s => s.kategorie === k.id) }, tr('wählen')) : null)),
            h('div', { class: 'legend-row' },
                h('span', { class: 'color-dot', style: 'background:#888' }), h('span', { class: 'legend-name' }, tr('ohne Kategorie')), h('span', { class: 'muted' }, ohne),
                ohne ? h('button', { class: 'link-btn', onclick: () => selectSpots(s => !s.kategorie || !w.kategorien.some(k => k.id === s.kategorie)) }, tr('wählen')) : null),
            !w.kategorien.length ? h('div', { class: 'hint' }, tr('Kategorien legst du im Zusammenbau unter „Loot-Stellen“ an.')) : null),
        artLegend(),

        h('div', { class: 'section-label', style: 'margin-top:14px' }, tr('Kartenbild')),
        mapImageBox(fit));
}

function mapImageBox(fit) {
    const exp = (state.welt.kartenExport || {})[mapUI.dim];
    const schichten = exp ? exp.ebenen.filter(e => e.ebene === 'schicht').length : 0;
    return h('div', null,
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
            h('button', { class: 'btn btn-small', onclick: pickMapImage }, exp || karteBild ? tr('Andere Karte …') : tr('Karte laden …')),
            exp ? h('button', { class: 'btn btn-small btn-ghost', onclick: async () => {
                if (!confirm(tr('Karten-Export dieser Dimension entfernen? Loot-Stellen, Gebiete und Plattformen bleiben erhalten.'))) return;
                for (const datei of exportDateien(exp)) { ebenenBilder.delete(`${mapUI.dim}|${datei}`); await MapStore.del(ebeneKey(mapUI.dim, datei)); }
                delete state.welt.kartenExport[mapUI.dim]; mapUI.stufe = 0; saveState(); renderMapView();
            } }, tr('Export entfernen')) : null,
            !exp && karteBild && mapUI.dim === 'minecraft:overworld' ? h('button', { class: 'btn btn-small', onclick: () => { mapUI.fitStep = 1; mapUI.fitPx = null; mapUI.vb = null; renderMapView(); } }, tr('Neu einpassen')) : null,
            !exp && karteBild ? h('button', { class: 'btn btn-small btn-ghost', onclick: async () => {
                if (!confirm(tr('Kartenbild entfernen? Loot-Stellen, Gebiete und Plattformen bleiben erhalten.'))) return;
                karteBild = null; await MapStore.del('karte'); state.welt.karte = null; saveState(); renderMapView();
            } }, tr('Bild entfernen')) : null),
        h('div', { class: 'hint', style: 'margin-top:6px' }, exp
            ? tr`Karten-Export: X ${exp.x1} … ${exp.x2}, Z ${exp.z1} … ${exp.z2}, ${schichten} Schichten` + (exp.ebenen.some(e => e.ebene === 'oberflaeche') ? tr(' und Oberfläche') : '')
            : karteBild ? (fit ? tr('Eingepasst – gilt für die Oberwelt.') : tr('Noch nicht eingepasst.'))
            : tr('Lade den Karten-Export des Panels (die ZIP oder alle Dateien des entpackten Ordners) oder ein anderes Bild deiner Welt – das wird dann über zwei Punkte eingepasst.')));
}

// Mitte: Werkzeuge, Optionen, Karte
function renderMapMain() {
    const el = $('#map-main');
    if (!el) return;
    const fitting = !(state.welt.kartenExport || {})[mapUI.dim] && karteBild && mapUI.dim === 'minecraft:overworld' && (mapUI.fitStep || !mapFit(state.welt.karte));
    const wrap = h('div', { class: 'map-wrap map-big', id: 'map-wrap' });
    el.replaceChildren(
        h('div', { class: 'map-tools', role: 'toolbar' }, MAP_TOOLS.map(([k, ic, label, key]) => h('button', {
            type: 'button', class: 'map-tool' + (mapUI.tool === k ? ' on' : ''), title: `${label} (${key})`,
            onclick: () => setMapTool(k)
        }, h('span', { class: 'map-tool-ic' }, ic), h('span', null, label)))),
        h('div', { class: 'map-options', id: 'map-options' }, toolOptions()),
        fitting ? fitBar() : null,
        h('div', { class: 'map-stage' }, wrap, fitting ? null : heightRail()),
        h('div', { class: 'hint map-help' }, toolHint()));
    requestAnimationFrame(drawMap);
}

// Langer Höhen-Regler: rastet auf Stufen ein (oben Oberfläche)
function setStufe(i) {
    const n = mapStufen().length;
    const v = Math.max(0, Math.min(n - 1, i));
    if (v === mapUI.stufe) return;
    mapUI.stufe = v;
    saveMapPrefs();
    const rail = $('#height-rail');
    if (rail) rail.replaceWith(heightRail());
    drawMap();
}
function heightRail() {
    const st = mapStufen();
    const cur = Math.max(0, Math.min(st.length - 1, mapUI.stufe | 0));
    mapUI.stufe = cur;
    const exp = (state.welt.kartenExport || {})[mapUI.dim];
    // viele dünne Schichten (z. B. 4 Blöcke): nur jede k-te beschriften, damit der Regler neben die Karte passt
    const k = Math.max(1, Math.ceil(st.length / 24));
    const steps = h('div', { class: 'rail-steps' + (st.length > 24 ? ' dicht' : '') }, st.map((x, i) => h('div', {
        class: 'rail-step' + (i === cur ? ' on' : '') + (exp && !x.datei ? ' ohne-bild' : '') + (i === 0 ? ' top' : ''),
        title: i === 0 ? tr('Oberfläche||Karte') : `Y ${x.y_oben} … ${x.y_unten}`
    }, i === 0 || i === cur || (i % k === 0 && Math.abs(i - cur) > 1) ? h('span', null, i === 0 ? tr('Oben') : x.y_oben) : null)));
    const pick = ev => {
        const r = steps.getBoundingClientRect();
        setStufe(Math.floor((ev.clientY - r.top) / r.height * st.length));
    };
    let down = false;
    steps.addEventListener('pointerdown', ev => { down = true; try { steps.setPointerCapture(ev.pointerId); } catch { /* egal */ } pick(ev); });
    steps.addEventListener('pointermove', ev => { if (down) pick(ev); });
    steps.addEventListener('pointerup', () => { down = false; });
    const x = st[cur];
    const rail = h('div', { class: 'height-rail', id: 'height-rail', title: tr('Höhe: klicken, ziehen oder Mausrad · Bild auf/ab') },
        h('div', { class: 'rail-head' }, tr('Höhe')),
        steps,
        h('div', { class: 'rail-foot' }, cur === 0 ? tr('Oberfläche||Karte') : h('span', null, `Y ${x.y_oben}`, h('br'), `… ${x.y_unten}`)),
        h('button', { type: 'button', class: 'rail-mode' + (mapUI.nachHoehe ? ' on' : ''), title: mapUI.nachHoehe ? tr('Loot und Bereiche: nur in dieser Höhe (klicken: immer alle)') : tr('Loot und Bereiche: immer alle (klicken: nur in dieser Höhe)'),
            onclick: () => { mapUI.nachHoehe = !mapUI.nachHoehe; saveMapPrefs(); renderMapView(); } }, mapUI.nachHoehe ? '⇕' : '∞'));
    rail.addEventListener('wheel', ev => { ev.preventDefault(); setStufe(mapUI.stufe + (ev.deltaY > 0 ? 1 : -1)); }, { passive: false });
    return rail;
}

function setMapTool(k) {
    if (mapUI.weg && k !== 'weg') finishWeg();
    mapUI.tool = k;
    mapUI.mess = null;
    saveMapPrefs();
    renderMapMain();
}

function toolHint() {
    return {
        auswahl: tr('Klick: wählen · Umschalt + Klick: dazu/weg · Ziehen im Leeren: Bereich wählen · Gewähltes ziehen: verschieben · Entf: löschen · Mausrad: zoomen · Leertaste + Ziehen: Karte verschieben'),
        hand: tr('Ziehen: Karte verschieben · Mausrad: zoomen'),
        rechteck: tr('Ziehen: Rechteck aufziehen. Danach kannst du es rechts benennen und an den Ecken anpassen.'),
        kreis: tr('Von der Mitte aus ziehen: Kreis aufziehen.'),
        punkt: tr('Klick setzt einen Punkt mit der eingestellten Höhe (Y).'),
        weg: tr('Klicks setzen Wegpunkte · Doppelklick oder Enter: fertig · Esc: abbrechen'),
        notiz: tr('Klick setzt eine Notiz – den Text schreibst du rechts.'),
        messen: tr('Ziehen: Entfernung in Blöcken messen.')
    }[mapUI.tool];
}

function toolOptions() {
    const after = () => { saveMapPrefs(); renderMapMain(); };
    const gebiete = state.welt.gebiete.filter(g => g.art === 'punkte');
    const plats = state.bausteine.filter(b => b.typ === 'plattformen');
    switch (mapUI.tool) {
        case 'auswahl':
            return [h('span', { class: 'hint' }, tr('Bereich wählen als')), seg(mapUI, 'form', [['rechteck', tr('Rechteck')], ['lasso', tr('Lasso')]], { ch: () => {}, after: saveMapPrefs }),
                h('span', { class: 'spacer' }),
                h('button', { class: 'btn btn-small', title: tr('z. B. alle Regale, die beim Scan leer waren'), onclick: openRuleSelect }, tr('Nach Regel …')),
                h('button', { class: 'btn btn-small', onclick: () => selectAllVisible() }, tr('Alles wählen')),
                mapUI.sel.size ? h('button', { class: 'btn btn-small btn-ghost', onclick: () => { mapUI.sel.clear(); drawMap(); renderMapInspector(); renderMapMain(); } }, tr`Auswahl aufheben (${mapUI.sel.size})`) : null];
        case 'rechteck': case 'kreis':
            return [h('span', { class: 'hint' }, tr('Zeichnen als')), seg(mapUI, 'als', [['gebiet', tr('Spawn-Gebiet')], ['zone', tr('Zone (nur Planung)')]], { ch: () => {}, after: saveMapPrefs })];
        case 'punkt': {
            if (mapUI.punktAls === 'spawn' && !gebiete.some(g => g.id === mapUI.punktZiel)) mapUI.punktZiel = gebiete[0]?.id || '';
            if (mapUI.punktAls === 'plattform' && !plats.some(b => b.id === mapUI.punktZiel)) mapUI.punktZiel = plats[0]?.id || '';
            return [h('span', { class: 'hint' }, tr('Setzen als')),
                seg(mapUI, 'punktAls', [['loot', tr('Loot-Stelle')], ['spawn', tr('Spawnpunkt')], ['plattform', tr('Startplattform')], ...(state.spiel?.lobby?.an ? [['lobby', tr('Lobby')]] : [])], { ch: () => {}, after }),
                mapUI.punktAls === 'loot' ? [
                    selectInput(mapUI, 'lootArt', Object.entries(LOOT_ARTS).map(([k, a]) => [k, a.label]), { ch: saveMapPrefs, style: 'width:auto' }),
                    selectInput(mapUI, 'lootKat', [['', tr('– keine Kategorie –')], ...state.welt.kategorien.map(k => [k.id, k.name])], { ch: () => {}, style: 'width:auto' })
                ] : null,
                mapUI.punktAls === 'spawn' ? (gebiete.length ? selectInput(mapUI, 'punktZiel', gebiete.map(g => [g.id, g.name || g.id]), { ch: () => {}, style: 'width:auto' })
                    : h('span', { class: 'hint' }, tr('Erst ein Gebiet mit „Feste Spawnpunkte“ anlegen'))) : null,
                mapUI.punktAls === 'plattform' ? (plats.length ? selectInput(mapUI, 'punktZiel', plats.map(b => [b.id, b.name || b.id]), { ch: () => {}, style: 'width:auto' })
                    : h('span', { class: 'hint' }, tr('Erst einen Baustein „Startplattformen“ anlegen'))) : null,
                h('span', { class: 'range-input' }, h('span', null, 'Y'), hatHoehen(mapUI.dim) && mapUI.yAuto
                    ? h('span', { class: 'hint' }, tr('Bodenhöhe + 1')) : numInput(mapUI, 'y', { step: 1, width: 70, ch: saveMapPrefs })),
                hatHoehen(mapUI.dim) ? checkInput(mapUI, 'yAuto', tr('automatisch'), { ch: saveMapPrefs, after: renderMapMain,
                    title: tr('Y aus den Höhenkarten des Karten-Exports: in einer Schicht deren Boden, sonst das Gelände') }) : null];
        }
        case 'weg':
            return mapUI.weg ? [h('span', { class: 'hint' }, tr`${mapUI.weg.punkte.length} Punkte`), h('button', { class: 'btn btn-small btn-primary', onclick: finishWeg }, tr('Fertig')),
                h('button', { class: 'btn btn-small btn-ghost', onclick: () => { mapUI.weg = null; renderMapMain(); } }, tr('Abbrechen'))] : [h('span', { class: 'hint' }, tr('Zum Planen, z. B. Laufwege oder Grenzen – kommt nicht ins Datapack.'))];
        case 'messen':
            return mapUI.mess ? [h('b', null, tr`${fmtDist(mapUI.mess)} Blöcke`), h('span', { class: 'hint' }, `(Δx ${Math.round(mapUI.mess.x2 - mapUI.mess.x1)}, Δz ${Math.round(mapUI.mess.z2 - mapUI.mess.z1)})`)] : [];
    }
    return [];
}
const fmtDist = m => Math.round(Math.hypot(m.x2 - m.x1, m.z2 - m.z1) * 10) / 10;

function fitBar() {
    const k = state.welt.karte;
    const step = mapUI.fitStep || 1;
    const P = step === 1 ? 'punktA' : 'punktB';
    const inp = { x: k[P]?.x ?? '', z: k[P]?.z ?? '' };
    return h('div', { class: 'fit-bar' },
        h('b', null, tr`Einpassen, Schritt ${step} von 2: `),
        mapUI.fitPx
            ? h('span', { class: 'row', style: 'gap:6px;flex-wrap:wrap;display:inline-flex' },
                tr`Pixel ${Math.round(mapUI.fitPx.px)}, ${Math.round(mapUI.fitPx.py)} – Weltkoordinaten dieser Stelle:`,
                h('span', { class: 'range-input' }, h('span', null, 'X'), numInput(inp, 'x', { step: 1, width: 90, ch: () => {} }), h('span', null, 'Z'), numInput(inp, 'z', { step: 1, width: 90, ch: () => {} })),
                h('button', { class: 'btn btn-small btn-primary', onclick: () => {
                    if (!isNum(inp.x) || !isNum(inp.z)) { toast(tr('Bitte X und Z eingeben.')); return; }
                    k[P] = { px: mapUI.fitPx.px, py: mapUI.fitPx.py, x: N(inp.x), z: N(inp.z) };
                    mapUI.fitPx = null;
                    if (step === 1) mapUI.fitStep = 2;
                    else {
                        if (!mapFit(k)) { toast(tr('Die zwei Punkte passen nicht zusammen – sie müssen weiter auseinander liegen (und die Karte nach Norden zeigen).')); k.punktB = null; saveState(); renderMapView(); return; }
                        mapUI.fitStep = 0;
                        mapUI.vb = null;
                        toast(tr('Karte eingepasst'));
                    }
                    saveState();
                    renderMapView();
                } }, tr('Übernehmen')))
            : h('span', null, step === 1 ? tr('Klick auf eine Stelle im Bild, deren Koordinaten du kennst (z. B. Spawn, eine Burg-Ecke).') : tr('Klick auf eine zweite Stelle, möglichst weit weg von der ersten.')),
        h('button', { class: 'btn btn-small btn-ghost', onclick: () => { mapUI.fitStep = 0; mapUI.fitPx = null; mapUI.vb = null; renderMapView(); } }, tr('Abbrechen')));
}

/* ---------- Was liegt in dieser Dimension? ---------- */
const inDim = d => (d || 'minecraft:overworld') === mapUI.dim;
// Höhen-Stufen: Oberfläche, dann die Schichten des Karten-Exports von oben nach unten
// (ohne Export gleich dicke Stufen zu 32 Blöcken, damit die Höhe trotzdem filterbar ist)
function mapStufen(dim = mapUI.dim) {
    const exp = (state.welt.kartenExport || {})[dim];
    const top = { name: tr('Oberfläche||Karte'), ebene: 'oberflaeche', datei: exp?.ebenen.find(e => e.ebene === 'oberflaeche')?.datei };
    const schichten = exp ? exp.ebenen.filter(e => e.ebene === 'schicht') : [];
    if (schichten.length) return [top, ...schichten];
    const [ymin, ymax] = DIM_Y[dim] || [-64, 320];
    const out = [top];
    for (let y = ymax - 1; y >= ymin; y -= 32) out.push({ name: `Y ${y} … ${Math.max(ymin, y - 31)}`, ebene: 'schicht', y_oben: y, y_unten: Math.max(ymin, y - 31) });
    return out;
}
const aktStufe = () => { const st = mapStufen(); return st[Math.max(0, Math.min(st.length - 1, mapUI.stufe | 0))]; };
// Y-Grenzen für die Anzeige oder null (Oberfläche oder „immer alle“)
function yRange() {
    const st = aktStufe();
    if (!mapUI.nachHoehe || st.ebene !== 'schicht') return null;
    return [st.y_unten, st.y_oben];
}
const yOverlap = (a1, a2, b1, b2) => Math.min(a2, b2) >= Math.max(a1, b1);
const inY = y => { const r = yRange(); return !r || !isNum(y) || (N(y) >= r[0] && N(y) <= r[1]); };
const mapSpots = () => state.welt.lootStellen.filter(s => inDim(s.dimension) && (mapUI.zeigeAus || !spotHidden(s)) && inY(s.y));
// Gebiete: in der Höhen-Ansicht nur, wenn ihr Auslöse-Bereich (bzw. ihre Spawnpunkte) in die Höhe reichen
const gebietInY = g => {
    const r = yRange();
    if (!r) return true;
    if (g.art === 'punkte') return g.punkte.some(p => inY(p.y));
    const tb = triggerBox(g);
    return !tb || yOverlap(tb.y1, tb.y2, r[0], r[1]);
};
const mapGebiete = () => state.welt.gebiete.filter(g => inDim(g.dimension) && gebietInY(g));

const mapPlans = () => (state.welt.planung || []).filter(n => inDim(n.dim));
const mapPlatforms = () => state.bausteine.filter(b => b.typ === 'plattformen' && inDim(b.dimension));
const mapBorders = () => (mapUI.dim === 'minecraft:overworld' ? state.bausteine.filter(b => b.typ === 'weltgrenze') : []);

// Auswahl nach Regel: Art, Kategorie, Zustand beim Scan, Höhe, Ausschnitt, Name
const ruleSel = { art: '', kategorie: '', scan: '', hoehe: true, ausschnitt: false, ausgeblendete: false, text: '', modus: 'neu' };
function ruleMatches() {
    const r = ruleSel, vb = mapUI.vb;
    const q = r.text.trim().toLowerCase();
    const st = aktStufe();
    return state.welt.lootStellen.filter(s => inDim(s.dimension)
        && (r.ausgeblendete || !spotHidden(s))
        && (!r.art || spotArt(s) === r.art)
        && (!r.kategorie || (r.kategorie === '#ohne' ? !s.kategorie : s.kategorie === r.kategorie))
        && (!r.scan || (r.scan === 'leer' ? spotEmptyAtScan(s) : (s.inhalt !== '' && s.inhalt != null && Number(s.inhalt) > 0)))
        && (!r.hoehe || st.ebene !== 'schicht' || (N(s.y) >= st.y_unten && N(s.y) <= st.y_oben))
        && (!r.ausschnitt || !vb || (s.x >= vb.x && s.x <= vb.x + vb.w && s.z >= vb.z && s.z <= vb.z + vb.h))
        && (!q || `${s.name} ${s.block} ${itemName(spotItem(s))}`.toLowerCase().includes(q)));
}
function openRuleSelect() {
    const w = state.welt;
    const arten = Object.keys(LOOT_ARTS).filter(a => w.lootStellen.some(s => spotArt(s) === a && inDim(s.dimension)));
    const count = h('b');
    const upd = () => { count.textContent = tr`${ruleMatches().length} Loot-Stellen passen`; };
    const ch = () => upd();
    const st = aktStufe();
    const body = h('div', null,
        h('div', { class: 'grid-2' },
            field(tr('Art'), selectInput(ruleSel, 'art', [['', tr('alle Arten')], ...arten.map(a => [a, LOOT_ARTS[a].label])], { ch })),
            field(tr('Kategorie'), selectInput(ruleSel, 'kategorie', [['', tr('egal')], ['#ohne', tr('ohne Kategorie')], ...w.kategorien.map(k => [k.id, k.name])], { ch }))),
        field(tr('Beim Scan'), seg(ruleSel, 'scan', [['', tr('egal')], ['leer', tr('leer')], ['voll', tr('nicht leer')]], { ch }), tr('Spalte „inhalt_jetzt“ der CSV – Baublöcke sind meist leer')),
        field(tr('Name oder Block enthält'), textInput(ruleSel, 'text', { ch, placeholder: tr('optional') })),
        h('div', { class: 'row', style: 'gap:14px;flex-wrap:wrap' },
            st.ebene === 'schicht' ? checkInput(ruleSel, 'hoehe', tr`nur in der gewählten Höhe (Y ${st.y_oben} … ${st.y_unten})`, { ch }) : null,
            checkInput(ruleSel, 'ausschnitt', tr('nur im sichtbaren Kartenausschnitt'), { ch }),
            checkInput(ruleSel, 'ausgeblendete', tr('auch ausgeblendete'), { ch })),
        field(tr('Auswahl'), seg(ruleSel, 'modus', [['neu', tr('neu wählen')], ['dazu', tr('zur Auswahl hinzufügen')], ['weg', tr('aus der Auswahl nehmen')]], { ch })),
        h('div', { style: 'margin-top:8px' }, count));
    upd();
    const m = openModal({
        title: tr('Loot-Stellen nach Regel wählen'), body,
        foot: [h('button', { class: 'btn', onclick: () => m.close() }, tr('Abbrechen')),
            h('button', { class: 'btn btn-primary', onclick: () => {
                const refs = ruleMatches().map(s => 'l' + SEP + Csv.key(s));
                if (ruleSel.modus === 'neu') mapUI.sel = new Set(refs);
                else if (ruleSel.modus === 'dazu') refs.forEach(r => mapUI.sel.add(r));
                else refs.forEach(r => mapUI.sel.delete(r));
                if (ruleSel.ausgeblendete) mapUI.zeigeAus = true;
                m.close();
                mapUI.tool = 'auswahl';
                renderMapView();
                toast(tr`${mapUI.sel.size} ausgewählt – rechts zuordnen oder ausblenden`);
            } }, tr('Auswählen'))]
    });
}

function selectAllVisible() {
    const refs = [];
    if (mapUI.layers.loot) mapSpots().forEach(s => refs.push('l' + SEP + Csv.key(s)));
    if (mapUI.layers.gebiete) mapGebiete().forEach(g => refs.push('g' + SEP + g.id));
    if (mapUI.layers.planung) mapPlans().forEach(n => refs.push('n' + SEP + n.id));
    mapUI.sel = new Set(refs);
    renderMapMain();
    renderMapInspector();
}

function mapContentBounds() {
    const pts = [];
    mapSpots().forEach(s => pts.push([s.x, s.z]));
    mapGebiete().forEach(g => { const b = triggerBox(g) || spawnBox(g); if (b) pts.push([b.x1, b.z1], [b.x2, b.z2]); });
    mapPlatforms().forEach(b => b.punkte.forEach(p => isNum(p.x) && pts.push([N(p.x), N(p.z)])));
    const exp = (state.welt.kartenExport || {})[mapUI.dim];
    if (exp) pts.push([exp.x1, exp.z1], [exp.x2, exp.z2]);
    mapBorders().forEach(b => { if (isNum(b.start)) pts.push([N(b.mitte.x) - N(b.start) / 2, N(b.mitte.z) - N(b.start) / 2], [N(b.mitte.x) + N(b.start) / 2, N(b.mitte.z) + N(b.start) / 2]); });
    mapPlans().forEach(n => { const c = planCenter(n); if (c) pts.push([c.x, c.z]); });
    const fit = mapFit(state.welt.karte);
    if (fit && karteBild && mapUI.dim === 'minecraft:overworld') pts.push([fit.x, fit.z], [fit.x + fit.w, fit.z + fit.h]);
    if (!pts.length) return { x: -128, z: -128, w: 256, h: 256 };
    const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
    const x1 = Math.min(...xs), x2 = Math.max(...xs), z1 = Math.min(...zs), z2 = Math.max(...zs);
    const pad = Math.max(16, (x2 - x1 + z2 - z1) * 0.06);
    return { x: x1 - pad, z: z1 - pad, w: Math.max(32, x2 - x1 + 2 * pad), h: Math.max(32, z2 - z1 + 2 * pad) };
}

const SVGNS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, ...kids) {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) el.setAttribute(k, v);
    kids.flat(Infinity).forEach(c => c != null && c !== false && el.append(c instanceof Node ? c : document.createTextNode(String(c))));
    return el;
}

/* ---------- Zeichnen ---------- */
let mapDrawQueued = false;
function drawMapSoon() {
    if (mapDrawQueued) return;
    mapDrawQueued = true;
    requestAnimationFrame(() => { mapDrawQueued = false; drawMap(); });
}

function drawMap() {
    const wrap = $('#map-wrap');
    if (!wrap || !wrap.isConnected) return;
    const k = state.welt.karte || {};
    const exp = (state.welt.kartenExport || {})[mapUI.dim];
    const fitMode = !!(!exp && karteBild && mapUI.dim === 'minecraft:overworld' && (mapUI.fitStep || !mapFit(k)));
    const fit = mapFit(k);
    const content = fitMode ? { x: 0, z: 0, w: k.w, h: k.h } : mapContentBounds();
    if (!mapUI.vb || mapUI.vbFit !== fitMode) { mapUI.vb = { ...content }; mapUI.vbFit = fitMode; }
    const vb = mapUI.vb;
    const W = wrap.clientWidth || 800;
    const H = Math.max(420, Math.round(window.innerHeight - wrap.getBoundingClientRect().top - 46));
    const ratio = W / H;
    if (vb.w / vb.h > ratio) { const nh = vb.w / ratio; vb.z -= (nh - vb.h) / 2; vb.h = nh; } else { const nw = vb.h * ratio; vb.x -= (nw - vb.w) / 2; vb.w = nw; }
    const u = vb.w / W;           // Welt-Einheiten pro Bildschirm-Pixel
    const root = svg('svg', { class: 'map-svg tool-' + mapUI.tool, width: W, height: H, viewBox: `${vb.x} ${vb.z} ${vb.w} ${vb.h}`, preserveAspectRatio: 'none' });
    if (fitMode) {
        root.append(svg('image', { href: karteBild, x: 0, y: 0, width: k.w, height: k.h, preserveAspectRatio: 'none', style: 'image-rendering:pixelated' }));
        for (const P of ['punktA', 'punktB']) if (k[P]) root.append(svg('circle', { cx: k[P].px, cy: k[P].py, r: 6 * u, class: 'fit-pt' }));
        if (mapUI.fitPx) root.append(svg('circle', { cx: mapUI.fitPx.px, cy: mapUI.fitPx.py, r: 7 * u, class: 'fit-pt new' }));
    } else {
        const L = mapUI.layers;
        // Bild der Höhen-Stufe aus dem Export, sonst das eingepasste Oberwelt-Bild (nur an der Oberfläche)
        const st = aktStufe();
        const expBild = exp && st.datei ? ebenenBilder.get(`${mapUI.dim}|${st.datei}`) : null;
        // Schicht: darunter die (leicht abgedunkelte) Oberfläche – sie scheint überall durch, wo die Schicht keinen Boden hat
        const oben = exp && st.ebene === 'schicht' ? exp.ebenen.find(e => e.ebene === 'oberflaeche') : null;
        const obenBild = oben ? ebenenBilder.get(`${mapUI.dim}|${oben.datei}`) : null;
        const expImg = href => svg('image', { href, x: exp.x1, y: exp.z1, width: exp.x2 - exp.x1, height: exp.z2 - exp.z1, preserveAspectRatio: 'none', opacity: mapUI.bildDeckkraft / 100, style: 'image-rendering:pixelated' });
        let hatBild = false;
        const stE = exp && st.datei ? exp.ebenen.find(e => e.datei === st.datei) : null;
        if (L.bild && expBild && stE?.transparent) {
            // neuer Export: Schicht ist über dem Gelände schon durchsichtig – darunter die Oberfläche (freier Himmel, hell),
            // darüber die Abdunkelung aus den Höhenkarten (alles unter Blöcken dunkel)
            if (obenBild) root.append(expImg(obenBild));
            // Höhlenluft: Blöcke der tieferen Schichten zeigen (sobald zusammengesetzt, bis dahin das Original)
            root.append(expImg(schichtDurchblick(mapUI.dim, stE, drawMapSoon) || expBild));
            const schatten = schichtSchatten(mapUI.dim, stE, drawMapSoon);
            if (schatten) root.append(expImg(schatten));
            hatBild = true;
        } else if (L.bild && expBild && obenBild) {
            root.append(expImg(obenBild),
                svg('rect', { x: exp.x1, y: exp.z1, width: exp.x2 - exp.x1, height: exp.z2 - exp.z1, class: 'map-abdunkeln', opacity: 0.35 * mapUI.bildDeckkraft / 100 }));
            const frei = schichtDurchsichtig(mapUI.dim, st.datei, expBild, drawMapSoon);
            if (frei) root.append(expImg(frei));
            hatBild = true;
        } else if (L.bild && expBild) {
            root.append(expImg(expBild));
            hatBild = true;
        } else if (L.bild && !exp && fit && karteBild && mapUI.dim === 'minecraft:overworld' && st.ebene === 'oberflaeche') {
            root.append(svg('image', { href: karteBild, x: fit.x, y: fit.z, width: fit.w, height: fit.h, preserveAspectRatio: 'none', opacity: mapUI.bildDeckkraft / 100, style: 'image-rendering:pixelated' }));
            hatBild = true;
        }
        if (L.gitter || !hatBild) root.append(gridLayer(vb, u));
        root.append(...overlayLayers(u));
    }
    root.append(svg('g', { id: 'map-draft' }));
    wrap.replaceChildren(root, h('div', { class: 'map-coords' }));
    attachMapEvents(wrap, root, fitMode);
    drawDraft();
}

function gridLayer(vb, u) {
    const g = svg('g', { class: 'map-grid' });
    const target = vb.w / 8;
    const step = [16, 32, 64, 128, 256, 512, 1024, 2048, 4096].find(s => s >= target) || 8192;
    for (let x = Math.floor(vb.x / step) * step; x < vb.x + vb.w; x += step) {
        g.append(svg('line', { x1: x, y1: vb.z, x2: x, y2: vb.z + vb.h, class: x === 0 ? 'axis' : '' }));
        g.append(svg('text', { x: x + 3 * u, y: vb.z + 12 * u, 'font-size': 10 * u }, String(x)));
    }
    for (let z = Math.floor(vb.z / step) * step; z < vb.z + vb.h; z += step) {
        g.append(svg('line', { x1: vb.x, y1: z, x2: vb.x + vb.w, y2: z, class: z === 0 ? 'axis' : '' }));
        g.append(svg('text', { x: vb.x + 3 * u, y: z - 3 * u, 'font-size': 10 * u }, String(z)));
    }
    return g;
}

function overlayLayers(u) {
    const w = state.welt;
    const L = mapUI.layers;
    const sel = mapUI.sel;
    const isSel = r => sel.has(r);
    const out = [];
    const label = (x, z, text, size = 12) => (L.namen && text ? svg('text', { x, y: z, 'font-size': size * u, 'text-anchor': 'middle', class: 'map-label' }, text) : null);

    // Weltgrenze(n)
    if (L.grenze) mapBorders().forEach(b => {
        const s = N(b.start), cx = N(b.mitte.x), cz = N(b.mitte.z);
        if (![s, cx, cz].every(Number.isFinite)) return;
        const r = 'w' + SEP + b.id;
        out.push(svg('g', { class: 'map-border-g' + (isSel(r) ? ' sel' : ''), 'data-ref': r },
            svg('rect', { x: cx - s / 2, y: cz - s / 2, width: s, height: s, class: 'map-border' }),
            b.phasen.map(p => { const ps = N(p.groesse); return Number.isFinite(ps) ? svg('rect', { x: cx - ps / 2, y: cz - ps / 2, width: ps, height: ps, class: 'map-border phase' }) : null; }),
            svg('path', { d: `M${cx - 6 * u} ${cz} H${cx + 6 * u} M${cx} ${cz - 6 * u} V${cz + 6 * u}`, class: 'map-border-mid' }),
            svg('title', null, tr`Weltgrenze „${b.name}“: ${s} Blöcke`)));
    });

    // Planung: Zonen und Wege (unter allem anderen)
    if (L.planung) mapPlans().filter(n => n.typ !== 'notiz').forEach(n => {
        const r = 'n' + SEP + n.id;
        const cls = 'map-plan ' + n.typ + (isSel(r) ? ' sel' : '');
        if (n.typ === 'weg') {
            if (n.punkte.length < 2) return;
            out.push(svg('g', { class: cls, style: `--c:${n.farbe}`, 'data-ref': r },
                svg('polyline', { points: n.punkte.map(p => `${p.x},${p.z}`).join(' '), class: 'hit' }),
                svg('polyline', { points: n.punkte.map(p => `${p.x},${p.z}`).join(' ') }),
                label(n.punkte[0].x, n.punkte[0].z - 4 * u, n.text, 11)));
            return;
        }
        const shape = n.form === 'kreis'
            ? svg('circle', { cx: N(n.x) + 0.5, cy: N(n.z) + 0.5, r: N(n.r) })
            : svg('rect', { x: Math.min(N(n.x1), N(n.x2)), y: Math.min(N(n.z1), N(n.z2)), width: Math.abs(N(n.x2) - N(n.x1)) + 1, height: Math.abs(N(n.z2) - N(n.z1)) + 1 });
        const c = planCenter(n);
        out.push(svg('g', { class: cls, style: `--c:${n.farbe}`, 'data-ref': r }, shape, label(c.x, c.z, n.text, 12)));
    });

    // Spawn-Gebiete
    if (L.gebiete) mapGebiete().forEach(g => {
        const tb = triggerBox(g);
        const r = 'g' + SEP + g.id;
        const grp = svg('g', { class: 'map-area' + (isSel(r) ? ' sel' : ''), style: `--c:${g.farbe}` });
        if (tb && L.ausloeser) grp.append(svg('rect', { x: tb.x1, y: tb.z1, width: tb.x2 - tb.x1 + 1, height: tb.z2 - tb.z1 + 1, class: 'trigger' }));
        if (g.art === 'kreis' && isNum(g.kreis.x) && isNum(g.kreis.r)) grp.append(svg('circle', { cx: N(g.kreis.x) + 0.5, cy: N(g.kreis.z) + 0.5, r: N(g.kreis.r), class: 'spawn', 'data-ref': r }));
        else if (g.art === 'rechteck') { const b = spawnBox(g); if (b) grp.append(svg('rect', { x: b.x1, y: b.z1, width: b.x2 - b.x1 + 1, height: b.z2 - b.z1 + 1, class: 'spawn', 'data-ref': r })); }
        else {
            const b = spawnBox(g);
            if (b) grp.append(svg('rect', { x: b.x1 - 1, y: b.z1 - 1, width: b.x2 - b.x1 + 3, height: b.z2 - b.z1 + 3, class: 'spawn hull', 'data-ref': r }));
            g.punkte.forEach((p, i) => {
                if (!isNum(p.x) || !isNum(p.z) || !inY(p.y)) return;
                const pr = 'sp' + SEP + g.id + SEP + i;
                grp.append(svg('rect', { x: N(p.x) + 0.5 - 3.5 * u, y: N(p.z) + 0.5 - 3.5 * u, width: 7 * u, height: 7 * u, class: 'spawn-pt' + (isSel(pr) ? ' sel' : ''), 'data-ref': pr },
                    svg('title', null, tr`Spawnpunkt ${i + 1} von „${g.name}“ (${p.x} ${p.y} ${p.z})`)));
            });
        }
        const c = gebietCenter(g);
        if (c) grp.append(label(c.x + 0.5, (tb ? tb.z1 : c.z) - 4 * u, g.name || g.id));
        grp.append(svg('title', null, `${g.name || g.id} – ${gebietSummary(g)}`));
        out.push(grp);
    });

    // Lobby-Punkt (Spiel-Einstellungen)
    const lp = state.spiel?.lobby?.an && state.spiel.lobby.punkt;
    if (L.plattformen && lp && (lp.dim || 'minecraft:overworld') === mapUI.dim && inY(lp.y)) {
        const x = N(lp.x) + 0.5, z = N(lp.z) + 0.5;
        out.push(svg('g', { class: 'map-lobby' },
            svg('path', { d: formPath('stern', x, z, 7 * u) }),
            label(x, z - 11 * u, tr('Lobby')),
            svg('title', null, tr`Lobby-Punkt (${lp.x} ${lp.y} ${lp.z})`)));
    }

    // Startplattformen
    if (L.plattformen) mapPlatforms().forEach(b => b.punkte.forEach((p, i) => {
        if (!isNum(p.x) || !isNum(p.z) || !inY(p.y)) return;
        const x = N(p.x) + 0.5, z = N(p.z) + 0.5;
        const r = 'p' + SEP + b.id + SEP + i;
        out.push(svg('g', { class: 'map-flag' + (isSel(r) ? ' sel' : ''), 'data-ref': r },
            svg('circle', { cx: x, cy: z, r: 5 * u, class: 'hit' }),
            svg('line', { x1: x, y1: z, x2: x, y2: z - 14 * u }),
            svg('path', { d: `M${x} ${z - 14 * u} L${x + 9 * u} ${z - 11 * u} L${x} ${z - 8 * u} Z`, fill: COLOR_HEX[p.team] || '#f2c14e' }),
            svg('title', null, tr`${b.name} – Plattform ${i + 1} (${p.x} ${p.y} ${p.z})`)));
    }));

    // Loot-Stellen
    if (L.loot) {
        const kat = new Map(w.kategorien.map(k => [k.id, k]));
        const bilder = u < ICON_ZOOM;
        const rr = bilder ? 13 * u : Math.max(5 * u, 0.6);
        const lg = svg('g', { class: 'map-loot' });
        // Blickrichtung (Spalte facing) als kleiner Pfeil – erst, wenn ein Block groß genug zu sehen ist
        const DIR = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
        const arrows = u < 0.35;
        for (const s of mapSpots()) {
            const k = kat.get(s.kategorie);
            const r = 'l' + SEP + Csv.key(s);
            const on = isSel(r);
            const farbe = k ? k.farbe : '#888';
            const cls = 'spot' + (k ? '' : ' none') + (on ? ' sel' : '') + (s.status === 'weg' ? ' weg' : '') + (spotHidden(s) ? ' aus' : '') + (s.manuell ? ' manuell' : '');
            const titel = svg('title', null, `${spotLabel(s)}${k ? ' – ' + k.name : ''}${spotHidden(s) ? ' · ' + tr('ausgeblendet') : ''}`);
            const cx = s.x + 0.5, cz = s.z + 0.5;
            const url = bilder ? iconUrl(spotItem(s), drawMapSoon) : null;
            if (url) {
                // Block-Bild in einer Scheibe, Ring in der Kategoriefarbe
                lg.append(svg('g', { class: cls + ' bild', 'data-ref': r },
                    svg('circle', { cx, cy: cz, r: rr * (on ? 1.15 : 1), class: 'ring', stroke: farbe }),
                    svg('image', { href: url, x: cx - rr * 0.68, y: cz - rr * 0.68, width: rr * 1.36, height: rr * 1.36, style: 'image-rendering:pixelated' }),
                    titel));
            } else {
                lg.append(svg('path', { d: formPath(SPOT_FORM[spotArt(s)] || "kreis", cx, cz, on ? rr * 1.35 : rr), 'fill-rule': 'evenodd', class: cls, fill: farbe, 'data-ref': r }, titel));
            }
            const d = arrows && s.facing && DIR[s.facing.split('_')[0]];   // Werkzeugbank: erster Teil von „orientation“
            if (d) {
                const L = bilder ? rr * 1.6 : rr * 2.4, w = bilder ? rr * 0.45 : rr * 0.9;
                const tx = cx + d[0] * L, tz = cz + d[1] * L;
                lg.append(svg('path', { class: 'map-facing', d: `M${tx} ${tz} L${cx + d[0] * rr - d[1] * w} ${cz + d[1] * rr + d[0] * w} L${cx + d[0] * rr + d[1] * w} ${cz + d[1] * rr - d[0] * w} Z`, fill: k ? k.farbe : '#888' }));
            }
        }
        out.push(lg);
    }

    // Notizen (ganz oben)
    if (L.planung) mapPlans().filter(n => n.typ === 'notiz').forEach(n => {
        const r = 'n' + SEP + n.id;
        out.push(svg('g', { class: 'map-note' + (isSel(r) ? ' sel' : ''), style: `--c:${n.farbe}`, 'data-ref': r },
            svg('circle', { cx: N(n.x), cy: N(n.z), r: 4 * u }),
            svg('text', { x: N(n.x) + 7 * u, y: N(n.z) + 4 * u, 'font-size': 12 * u, class: 'map-label' }, n.text || tr('Notiz'))));
    });

    // Griffe zum Anpassen (eine gewählte Fläche)
    const one = sel.size === 1 ? resolveRef([...sel][0]) : null;
    if (one) out.push(...handlesFor(one, u));
    return out;
}

// Griffe: Ecken eines Rechtecks, Rand eines Kreises
function shapeOf(it) {
    const o = it.obj;
    if (it.t === 'g' && o.art === 'rechteck' && spawnBox(o)) return { form: 'rechteck', r: o.rechteck };
    if (it.t === 'g' && o.art === 'kreis' && spawnBox(o)) return { form: 'kreis', r: o.kreis };
    if (it.t === 'n' && o.typ === 'zone') return o.form === 'kreis' ? { form: 'kreis', r: o } : { form: 'rechteck', r: o };
    return null;
}
function handlesFor(it, u) {
    const sh = shapeOf(it);
    if (!sh) return [];
    const s = 5 * u;
    const hd = (x, z, name) => svg('rect', { x: x - s, y: z - s, width: 2 * s, height: 2 * s, class: 'map-handle', 'data-handle': name });
    if (sh.form === 'kreis') return [hd(N(sh.r.x) + 0.5 + N(sh.r.r), N(sh.r.z) + 0.5, 'r')];
    const r = sh.r;
    const x1 = Math.min(N(r.x1), N(r.x2)), x2 = Math.max(N(r.x1), N(r.x2)) + 1, z1 = Math.min(N(r.z1), N(r.z2)), z2 = Math.max(N(r.z1), N(r.z2)) + 1;
    return [hd(x1, z1, 'nw'), hd(x2, z1, 'ne'), hd(x1, z2, 'sw'), hd(x2, z2, 'se')];
}

// Vorschau beim Zeichnen, Weg in Arbeit, Messlinie
let mapDraft = null;
function drawDraft() {
    const g = document.getElementById('map-draft');
    if (!g) return;
    const vb = mapUI.vb;
    const u = vb.w / ($('#map-wrap')?.clientWidth || 800);
    const kids = [];
    const d = mapDraft;
    if (d?.band) kids.push(svg('rect', { x: Math.min(d.a.x, d.b.x), y: Math.min(d.a.z, d.b.z), width: Math.abs(d.b.x - d.a.x), height: Math.abs(d.b.z - d.a.z), class: 'map-band' }));
    if (d?.lasso) kids.push(svg('polygon', { points: d.lasso.map(p => `${p.x},${p.z}`).join(' '), class: 'map-band' }));
    if (d?.shape === 'rechteck') {
        const r = normRect(d.a, d.b);
        kids.push(svg('rect', { x: r.x1, y: r.z1, width: r.x2 - r.x1 + 1, height: r.z2 - r.z1 + 1, class: 'map-band' }),
            svg('text', { x: r.x2 + 1 + 4 * u, y: r.z2 + 1, 'font-size': 11 * u, class: 'map-label' }, `${r.x2 - r.x1 + 1} × ${r.z2 - r.z1 + 1}`));
    }
    if (d?.shape === 'kreis') {
        const c = snap(d.a), rad = Math.max(1, Math.round(Math.hypot(d.b.x - d.a.x, d.b.z - d.a.z)));
        kids.push(svg('circle', { cx: c.x + 0.5, cy: c.z + 0.5, r: rad, class: 'map-band' }),
            svg('text', { x: c.x + rad + 4 * u, y: c.z, 'font-size': 11 * u, class: 'map-label' }, `r = ${rad}`));
    }
    if (mapUI.weg?.punkte.length) {
        const pts = [...mapUI.weg.punkte, ...(mapUI.weg.maus ? [mapUI.weg.maus] : [])];
        kids.push(svg('polyline', { points: pts.map(p => `${p.x},${p.z}`).join(' '), class: 'map-draft-line' }));
        mapUI.weg.punkte.forEach(p => kids.push(svg('circle', { cx: p.x, cy: p.z, r: 3 * u, class: 'map-draft-pt' })));
    }
    if (mapUI.mess) {
        const m = mapUI.mess;
        kids.push(svg('line', { x1: m.x1, y1: m.z1, x2: m.x2, y2: m.z2, class: 'map-measure' }),
            svg('text', { x: (m.x1 + m.x2) / 2, y: (m.z1 + m.z2) / 2 - 5 * u, 'font-size': 12 * u, 'text-anchor': 'middle', class: 'map-label' }, tr`${fmtDist(m)} Blöcke`));
    }
    g.replaceChildren(...kids);
}

const snap = p => ({ x: Math.floor(p.x), z: Math.floor(p.z) });
function normRect(a, b) {
    const A = snap(a), B = snap(b);
    return { x1: Math.min(A.x, B.x), z1: Math.min(A.z, B.z), x2: Math.max(A.x, B.x), z2: Math.max(A.z, B.z) };
}
function pointInPoly(p, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a.z > p.z) !== (b.z > p.z) && p.x < (b.x - a.x) * (p.z - a.z) / (b.z - a.z) + a.x) inside = !inside;
    }
    return inside;
}

/* ---------- Bedienung ---------- */
function attachMapEvents(wrap, root, fitMode) {
    const vb = mapUI.vb;
    const coords = wrap.querySelector('.map-coords');
    const toWorld = ev => {
        const r = root.getBoundingClientRect();
        return { x: vb.x + (ev.clientX - r.left) / r.width * vb.w, z: vb.z + (ev.clientY - r.top) / r.height * vb.h };
    };
    const setVB = () => root.setAttribute('viewBox', `${vb.x} ${vb.z} ${vb.w} ${vb.h}`);
    root.addEventListener('wheel', ev => {
        ev.preventDefault();
        const p = toWorld(ev);
        const f = Math.exp(ev.deltaY * 0.0015);
        vb.x = p.x - (p.x - vb.x) * f; vb.z = p.z - (p.z - vb.z) * f; vb.w *= f; vb.h *= f;
        setVB();
        clearTimeout(attachMapEvents.t);
        attachMapEvents.t = setTimeout(drawMap, 120);   // Größen der Punkte anpassen
    }, { passive: false });
    root.addEventListener('contextmenu', ev => ev.preventDefault());

    let drag = null;
    root.addEventListener('pointerdown', ev => {
        if (ev.button === 2) return;
        const p = toWorld(ev);
        const ref = ev.target.closest?.('[data-ref]')?.getAttribute('data-ref');
        const handle = ev.target.getAttribute?.('data-handle');
        try { root.setPointerCapture(ev.pointerId); } catch { /* z. B. simulierte Ereignisse */ }
        const base = { start: p, sx: ev.clientX, sy: ev.clientY, moved: false, vb0: { ...vb } };
        if (ev.button === 1 || mapUI.tool === 'hand' || mapUI.space) { drag = { ...base, kind: 'pan' }; return; }
        if (fitMode) { drag = { ...base, kind: 'fit' }; return; }
        switch (mapUI.tool) {
            case 'auswahl':
                if (handle) { drag = { ...base, kind: 'resize', handle, item: resolveRef([...mapUI.sel][0]), orig: null }; return; }
                if (ref) {
                    const was = mapUI.sel.has(ref);
                    if (ev.shiftKey || ev.metaKey || ev.ctrlKey) { was ? mapUI.sel.delete(ref) : mapUI.sel.add(ref); drawMap(); renderMapInspector(); drag = null; return; }
                    if (!was) { mapUI.sel = new Set([ref]); drawMap(); renderMapInspector(); }
                    const items = selItems();
                    drag = { ...base, kind: items.every(movable) ? 'move' : 'click', ref, was, items, orig: null };
                    return;
                }
                drag = { ...base, kind: mapUI.form === 'lasso' ? 'lasso' : 'band', add: ev.shiftKey || ev.metaKey || ev.ctrlKey };
                if (drag.kind === 'lasso') mapDraft = { lasso: [p] };
                return;
            case 'rechteck': case 'kreis':
                drag = { ...base, kind: 'shape' };
                mapDraft = { shape: mapUI.tool, a: p, b: p };
                drawDraft();
                return;
            case 'messen':
                drag = { ...base, kind: 'mess' };
                mapUI.mess = { x1: p.x, z1: p.z, x2: p.x, z2: p.z };
                return;
            default:
                drag = { ...base, kind: 'click' };
        }
    });
    root.addEventListener('pointermove', ev => {
        const p = toWorld(ev);
        coords.textContent = fitMode ? tr`Pixel ${Math.round(p.x)}, ${Math.round(p.z)}` : `X ${Math.floor(p.x)} · Z ${Math.floor(p.z)}`;
        if (!fitMode && hatHoehen(mapUI.dim)) zeigeHoehe(coords, p);
        if (mapUI.weg && !drag) { mapUI.weg.maus = { x: Math.floor(p.x) + 0.5, z: Math.floor(p.z) + 0.5 }; drawDraft(); }
        if (!drag) return;
        if (Math.abs(ev.clientX - drag.sx) + Math.abs(ev.clientY - drag.sy) > 4) drag.moved = true;
        if (!drag.moved) return;
        const dx = Math.round(p.x - drag.start.x), dz = Math.round(p.z - drag.start.z);
        switch (drag.kind) {
            case 'pan': {
                const r = root.getBoundingClientRect();
                vb.x = drag.vb0.x - (ev.clientX - drag.sx) / r.width * vb.w;
                vb.z = drag.vb0.z - (ev.clientY - drag.sy) / r.height * vb.h;
                setVB();
                return;
            }
            case 'band': mapDraft = { band: true, a: drag.start, b: p }; drawDraft(); return;
            case 'lasso': mapDraft.lasso.push(p); drawDraft(); return;
            case 'shape': mapDraft.b = p; drawDraft(); return;
            case 'mess': Object.assign(mapUI.mess, { x2: p.x, z2: p.z }); drawDraft(); return;
            case 'move':
                if (!drag.orig) { mapPushUndo(); drag.orig = drag.items.map(it => clone(it.obj)); }
                drag.items.forEach((it, i) => moveItem(it, drag.orig[i], dx, dz));
                mapUI.spotIdx = null;
                drawMapSoon();
                return;
            case 'resize':
                if (!drag.item) return;
                if (!drag.orig) { mapPushUndo(); drag.orig = clone(drag.item.obj); }
                resizeItem(drag.item, drag.handle, p);
                drawMapSoon();
                return;
        }
    });
    root.addEventListener('pointerup', ev => {
        if (!drag) return;
        const d = drag;
        drag = null;
        const p = toWorld(ev);
        switch (d.kind) {
            case 'pan': return;
            case 'fit': if (!d.moved) { mapUI.fitPx = { px: p.x, py: p.z }; mapUI.fitStep = mapUI.fitStep || 1; renderMapMain(); } return;
            case 'band': case 'lasso': {
                const draft = mapDraft;
                mapDraft = null;
                if (!d.moved) { if (!d.add) mapUI.sel.clear(); drawMap(); renderMapInspector(); renderMapMain(); return; }
                const inside = d.kind === 'band'
                    ? (q => q.x >= Math.min(d.start.x, p.x) && q.x <= Math.max(d.start.x, p.x) && q.z >= Math.min(d.start.z, p.z) && q.z <= Math.max(d.start.z, p.z))
                    : (q => pointInPoly(q, draft.lasso));
                if (!d.add) mapUI.sel.clear();
                selectableItems().forEach(it => { const a = anchorOf(it); if (a && inside(a)) mapUI.sel.add(refOf(it)); });
                renderMapMain();
                renderMapInspector();
                return;
            }
            case 'move':
                if (d.orig) {
                    // neue Schlüssel (Koordinaten der Loot-Stellen haben sich geändert)
                    mapUI.sel = new Set(d.items.map(refOf));
                    mapCommit();
                } else if (d.was && mapUI.sel.size > 1) { mapUI.sel = new Set([d.ref]); drawMap(); renderMapInspector(); }
                return;
            case 'resize': if (d.orig) mapCommit(); return;
            case 'click':
                if (d.moved) return;
                if (d.ref && d.was && mapUI.sel.size > 1) { mapUI.sel = new Set([d.ref]); drawMap(); renderMapInspector(); }
                if (mapUI.tool !== 'auswahl') toolClick(p, ev);
                return;
            case 'shape': {
                mapDraft = null;
                if (!d.moved) { drawDraft(); return; }
                createShape(d.start, p);
                return;
            }
            case 'mess': renderMapMain(); return;
        }
    });
    root.addEventListener('dblclick', ev => { if (mapUI.tool === 'weg' && mapUI.weg) { ev.preventDefault(); finishWeg(); } });
}

// Alles, was sich mit Rechteck/Lasso wählen lässt (sichtbare Ebenen)
function selectableItems() {
    const out = [];
    const L = mapUI.layers;
    if (L.loot) mapSpots().forEach(s => out.push({ t: 'l', obj: s }));
    if (L.gebiete) mapGebiete().forEach(g => {
        if (g.art === 'punkte') g.punkte.forEach((p, i) => { if (inY(p.y)) out.push({ t: 'sp', obj: g, i }); });
        else out.push({ t: 'g', obj: g });
    });
    if (L.plattformen) mapPlatforms().forEach(b => b.punkte.forEach((p, i) => { if (inY(p.y)) out.push({ t: 'p', obj: b, i }); }));
    if (L.planung) mapPlans().forEach(n => out.push({ t: 'n', obj: n }));
    return out;
}

const addN = (v, d) => (isNum(v) ? N(v) + d : v);
function moveItem(it, o, dx, dz) {
    const x = it.obj;
    switch (it.t) {
        case 'l': x.x = o.x + dx; x.z = o.z + dz; break;
        case 'g':
            if (x.art === 'rechteck') Object.assign(x.rechteck, { x1: addN(o.rechteck.x1, dx), x2: addN(o.rechteck.x2, dx), z1: addN(o.rechteck.z1, dz), z2: addN(o.rechteck.z2, dz) });
            else if (x.art === 'kreis') Object.assign(x.kreis, { x: addN(o.kreis.x, dx), z: addN(o.kreis.z, dz) });
            else x.punkte.forEach((p, i) => { p.x = addN(o.punkte[i].x, dx); p.z = addN(o.punkte[i].z, dz); });
            if (isNum(o.ausloeser.punkt.x)) Object.assign(x.ausloeser.punkt, { x: addN(o.ausloeser.punkt.x, dx), z: addN(o.ausloeser.punkt.z, dz) });
            break;
        case 'sp': case 'p': { const p = x.punkte[it.i], q = o.punkte[it.i]; p.x = addN(q.x, dx); p.z = addN(q.z, dz); break; }
        case 'w': x.mitte.x = addN(o.mitte.x, dx); x.mitte.z = addN(o.mitte.z, dz); break;
        case 'n':
            if (x.typ === 'weg') x.punkte.forEach((p, i) => { p.x = o.punkte[i].x + dx; p.z = o.punkte[i].z + dz; });
            else if (x.typ === 'notiz' || x.form === 'kreis') { x.x = addN(o.x, dx); x.z = addN(o.z, dz); }
            else Object.assign(x, { x1: addN(o.x1, dx), x2: addN(o.x2, dx), z1: addN(o.z1, dz), z2: addN(o.z2, dz) });
            break;
    }
}
function resizeItem(it, handle, p) {
    const sh = shapeOf(it);
    if (!sh) return;
    const r = sh.r;
    if (sh.form === 'kreis') { r.r = Math.max(1, Math.round(Math.hypot(p.x - (N(r.x) + 0.5), p.z - (N(r.z) + 0.5)))); return; }
    const x1 = Math.min(N(r.x1), N(r.x2)), x2 = Math.max(N(r.x1), N(r.x2)), z1 = Math.min(N(r.z1), N(r.z2)), z2 = Math.max(N(r.z1), N(r.z2));
    const px = Math.round(p.x), pz = Math.round(p.z);
    const nx1 = handle.includes('w') ? Math.min(px, x2) : x1, nx2 = handle.includes('e') ? Math.max(px - 1, x1) : x2;
    const nz1 = handle.includes('n') ? Math.min(pz, z2) : z1, nz2 = handle.includes('s') ? Math.max(pz - 1, z1) : z2;
    Object.assign(r, { x1: nx1, z1: nz1, x2: nx2, z2: nz2 });
}

// Höhe unter der Maus an die Koordinaten hängen (nur die letzte Anfrage zählt)
let hoeheSeq = 0;
function zeigeHoehe(el, p) {
    const n = ++hoeheSeq, x = Math.floor(p.x), z = Math.floor(p.z), st = aktStufe();
    hoeheAn(mapUI.dim, x, z, st).then(h => {
        if (n !== hoeheSeq || !h) return;
        const teile = [`X ${x} · Z ${z}`];
        if (st.ebene === 'schicht') teile.push(h.fels ? tr('Fels') : h.boden != null ? tr`Boden Y ${h.boden}` : tr('kein Boden'));
        if (h.gelaende != null) teile.push(tr`Gelände Y ${h.gelaende}`);
        el.textContent = teile.join(' · ');
    });
}
// Y für einen neuen Punkt: aus den Höhenkarten (Boden + 1), sonst das Feld in der Werkzeugleiste
async function punktY(x, z) {
    if (mapUI.yAuto && hatHoehen(mapUI.dim)) {
        const h = await hoeheAn(mapUI.dim, x, z, aktStufe());
        const y = h && (h.boden ?? (h.fels ? null : h.gelaende));
        if (y != null) return y + 1;
    }
    return Math.round(num(mapUI.y, 64));
}

// Klick mit Punkt-, Weg- oder Notiz-Werkzeug
async function toolClick(p) {
    const pt = { x: Math.floor(p.x), y: Math.round(num(mapUI.y, 64)), z: Math.floor(p.z) };
    if (mapUI.tool === 'punkt') pt.y = await punktY(pt.x, pt.z);
    if (mapUI.tool === 'weg') {
        if (!mapUI.weg) mapUI.weg = { punkte: [] };
        mapUI.weg.punkte.push({ x: pt.x + 0.5, z: pt.z + 0.5 });
        drawDraft();
        const opt = $('#map-options');
        if (opt) opt.replaceChildren(...toolOptions().flat(Infinity).filter(Boolean));
        return;
    }
    if (mapUI.tool === 'notiz') {
        const n = newPlanItem('notiz', { x: pt.x + 0.5, z: pt.z + 0.5 });
        mapEdit(() => { state.welt.planung.push(n); mapUI.sel = new Set(['n' + SEP + n.id]); });
        setTimeout(() => $('#map-inspector input[type=text]')?.focus(), 30);
        return;
    }
    if (mapUI.tool !== 'punkt') return;
    if (mapUI.punktAls === 'lobby') {
        state.spiel.lobby.punkt = { dim: mapUI.dim, ...pt };
        saveState(); drawMap();
        toast(tr`Lobby-Punkt bei ${pt.x} ${pt.y} ${pt.z} gesetzt`);
        return;
    }
    if (mapUI.punktAls === 'loot') {
        const key = Csv.key({ dimension: mapUI.dim, ...pt, uuid: '' });
        if (spotByKey(key)) { toast(tr('Dort gibt es schon eine Loot-Stelle.')); return; }
        const s = { dimension: mapUI.dim, ...pt, block: ART_BLOCK[mapUI.lootArt], gruppe: mapUI.lootArt, plaetze: '', inhalt: '', name: '', uuid: '', kategorie: mapUI.lootKat, status: '', manuell: true };
        mapEdit(() => { state.welt.lootStellen.push(s); mapUI.sel = new Set(['l' + SEP + key]); });
        toast(tr`${LOOT_ARTS[mapUI.lootArt].label} bei ${pt.x} ${pt.y} ${pt.z} gesetzt`);
        return;
    }
    const target = mapUI.punktAls === 'spawn' ? gebietById(mapUI.punktZiel) : blockById(mapUI.punktZiel);
    if (!target) { toast(mapUI.punktAls === 'spawn' ? tr('Erst ein Gebiet mit „Feste Spawnpunkte“ anlegen') : tr('Erst einen Baustein „Startplattformen“ anlegen')); return; }
    mapEdit(() => {
        target.punkte.push(mapUI.punktAls === 'spawn' ? pt : { ...pt, team: '' });
        mapUI.sel = new Set([(mapUI.punktAls === 'spawn' ? 'sp' : 'p') + SEP + target.id + SEP + (target.punkte.length - 1)]);
    });
    toast(mapUI.punktAls === 'spawn' ? tr`Spawnpunkt ${pt.x} ${pt.y} ${pt.z} zu „${target.name}“ hinzugefügt` : tr`Plattform ${pt.x} ${pt.y} ${pt.z} zu „${target.name}“ hinzugefügt`);
}

function finishWeg() {
    const w = mapUI.weg;
    mapUI.weg = null;
    if (!w || w.punkte.length < 2) { renderMapMain(); return; }
    const n = newPlanItem('weg', { punkte: w.punkte });
    mapEdit(() => { state.welt.planung.push(n); mapUI.sel = new Set(['n' + SEP + n.id]); });
    renderMapMain();
}

function createShape(a, b) {
    const kreis = mapUI.tool === 'kreis';
    const c = snap(a), rad = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z)));
    const r = normRect(a, b);
    if (mapUI.als === 'zone') {
        const n = newPlanItem('zone', kreis ? { form: 'kreis', x: c.x, z: c.z, r: rad } : { form: 'rechteck', ...r });
        mapEdit(() => { state.welt.planung.push(n); mapUI.sel = new Set(['n' + SEP + n.id]); });
        setTimeout(() => $('#map-inspector input[type=text]')?.focus(), 30);
        return;
    }
    const list = state.welt.gebiete;
    const g = newGebiet(tr`Gebiet ${list.length + 1}`);
    g.id = uniqueId(list, g.name);
    g.farbe = AREA_COLORS[list.length % AREA_COLORS.length];
    g.dimension = mapUI.dim;
    if (kreis) { g.art = 'kreis'; g.kreis = { x: c.x, z: c.z, r: rad }; } else { g.art = 'rechteck'; g.rechteck = { ...r }; }
    mapEdit(() => { list.push(g); mapUI.sel = new Set(['g' + SEP + g.id]); });
    toast(tr`Spawn-Gebiet „${g.name}“ angelegt – Wellen und Auslöser stellst du rechts über „Wellen bearbeiten“ ein.`);
}

/* ---------- Löschen ---------- */
function deleteSelection() {
    const items = selItems().filter(deletable);
    if (!items.length) return;
    const csv = items.filter(it => it.t === 'l' && !it.obj.manuell);
    const areas = items.filter(it => it.t === 'g');
    let msg = tr`${items.length} ${items.length === 1 ? tr('Element') : tr('Elemente')} löschen?`;
    if (areas.length) msg += '\n\n' + tr`Darunter Spawn-Gebiete mit allen Wellen: ${areas.map(it => it.obj.name).join(', ')}`;
    if (csv.length) msg += '\n\n' + tr`${csv.length} Loot-Stellen stammen aus der CSV – sie werden ausgeblendet statt gelöscht (beim nächsten Import kämen sie sonst wieder).`;
    if ((items.length > 1 || areas.length) && !confirm(msg)) return;
    mapEdit(() => {
        const w = state.welt;
        csv.forEach(it => setSpotHidden(it.obj, true));
        const del = new Set(items.filter(it => it.t === 'l' && it.obj.manuell).map(it => it.obj));
        w.lootStellen = w.lootStellen.filter(s => !del.has(s));
        const g = new Set(areas.map(it => it.obj));
        w.gebiete = w.gebiete.filter(x => !g.has(x));
        const n = new Set(items.filter(it => it.t === 'n').map(it => it.obj));
        w.planung = w.planung.filter(x => !n.has(x));
        // Punkte: von hinten löschen, damit die Nummern stimmen
        items.filter(it => it.t === 'sp' || it.t === 'p').sort((a, b) => b.i - a.i).forEach(it => it.obj.punkte.splice(it.i, 1));
        mapUI.sel.clear();
    });
    if (csv.length) toast(tr`${csv.length} Loot-Stellen ausgeblendet`);
}

/* ---------- Rechts: Eigenschaften ---------- */
// Eine einzelne Loot-Stelle gewählt: Höhen-Regler auf ihre Schicht stellen (einmal je Auswahl)
let folgeRef = null;
function schichtZurAuswahl() {
    const ref = mapUI.sel.size === 1 ? [...mapUI.sel][0] : null;
    if (ref === folgeRef) return;
    folgeRef = ref;
    if (!ref || !ref.startsWith('l' + SEP)) return;
    const s = spotByKey(ref.slice(2));
    if (!s || !isNum(s.y)) return;
    const st = mapStufen(), cur = aktStufe();
    if (cur.ebene === 'schicht' && N(s.y) >= cur.y_unten && N(s.y) <= cur.y_oben) return;
    const i = st.findIndex(x => x.ebene === 'schicht' && N(s.y) >= x.y_unten && N(s.y) <= x.y_oben);
    if (i > 0) setTimeout(() => setStufe(i), 0);
}

function renderMapInspector() {
    const el = $('#map-inspector');
    if (!el) return;
    const items = selItems();
    if (items.length !== mapUI.sel.size) mapUI.sel = new Set(items.map(refOf));
    schichtZurAuswahl();
    const head = (title, sub) => h('div', { class: 'insp-head' }, h('h2', null, title), sub ? h('div', { class: 'hint' }, sub) : null);
    if (!items.length) {
        el.replaceChildren(h('div', { class: 'insp' }, head(tr('Nichts ausgewählt')),
            explain(tr('Wähle etwas auf der Karte aus, um es hier zu bearbeiten – oder zeichne mit den Werkzeugen oben neue Gebiete, Zonen, Wege und Punkte.')),
            h('div', { class: 'section-label' }, tr('Tastenkürzel')),
            h('table', { class: 'stats keys' }, h('tbody', null,
                MAP_TOOLS.map(([, ic, l, k]) => h('tr', null, h('td', null, h('kbd', null, k)), h('td', null, `${ic} ${l}`))),
                [['Entf', tr('Auswahl löschen')], ['Esc', tr('Abbrechen / Auswahl aufheben')], ['⌘/Strg Z', tr('Rückgängig')], ['⌘/Strg ⇧ Z', tr('Wiederholen')], ['⌘/Strg A', tr('Alles wählen')], [tr('Leertaste'), tr('gedrückt halten: Karte ziehen')]]
                    .map(([k, l]) => h('tr', null, h('td', null, h('kbd', null, k)), h('td', null, l)))))));
        return;
    }
    if (items.length > 1) { el.replaceChildren(h('div', { class: 'insp' }, multiInspector(items, head))); return; }
    const it = items[0];
    el.replaceChildren(h('div', { class: 'insp' }, ({ l: spotInspector, g: gebietInspector, sp: pointInspector, p: pointInspector, w: borderInspector, n: planInspector }[it.t])(it, head)));
}

function delBtn(label = tr('Löschen')) {
    return h('button', { class: 'btn btn-small btn-danger', onclick: deleteSelection }, '🗑 ' + label);
}
const coordRow = (obj, keys, ch = inspChange) => h('div', { class: 'range-input' }, keys.map(k => [h('span', null, k.toUpperCase().replace(/\d/, '')), numInput(obj, k, { step: 1, width: 74, ch })]));

function spotInspector(it, head) {
    const s = it.obj;
    const w = state.welt;
    const hidden = spotHidden(s);
    const reselect = () => { mapUI.sel = new Set(['l' + SEP + Csv.key(s)]); };
    return [
        head(h('span', { class: 'item-cell' }, icon(spotItem(s)), LOOT_ARTS[spotArt(s)].label), s.manuell ? tr('Auf der Karte gesetzt') : tr('Aus der CSV')),
        field(tr('Kategorie'), selectInput(s, 'kategorie', [['', tr('– keine –')], ...w.kategorien.map(k => [k.id, k.name])], { ch: () => { mapPushUndo(); mapCommit(); }, style: 'width:100%' })),
        s.manuell ? field(tr('Art'), selectInput(s, 'gruppe', Object.entries(LOOT_ARTS).map(([k, a]) => [k, a.label]), { ch: () => { mapPushUndo(); s.block = ART_BLOCK[s.gruppe]; mapCommit(); }, style: 'width:100%' })) : null,
        field(tr('Position'), s.manuell
            ? h('div', { class: 'range-input' }, ['x', 'y', 'z'].map(k => [h('span', null, k.toUpperCase()), numInput(s, k, { step: 1, width: 70, ch: () => {} })]),
                h('button', { class: 'btn btn-small', onclick: () => { mapPushUndo(); ['x', 'y', 'z'].forEach(k => { s[k] = Math.floor(num(s[k], 0)); }); reselect(); mapCommit(); } }, tr('Übernehmen')))
            : h('span', { class: 'mono' }, `${s.x} ${s.y} ${s.z}`), s.manuell ? tr('Ziehen auf der Karte geht auch.') : null),
        field(tr('Name'), textInput(s, 'name', { ch: inspChange, placeholder: tr('optional') })),
        h('div', { class: 'hint' }, tr`${spotSlots(s)} Plätze` + (s.inhalt !== '' && s.inhalt != null ? ' · ' + tr`beim Scan ${s.inhalt} belegt` : '')
            + (s.facing ? ' · ' + tr`schaut nach ${facingLabel(s.facing)}` : '') + (s.uuid ? ` · UUID ${s.uuid.slice(0, 8)}…` : '')),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-top:12px' },
            h('button', { class: 'btn btn-small', onclick: () => mapEdit(() => setSpotHidden(s, !hidden)) }, hidden ? tr('↺ Einblenden') : tr('⊘ Ausblenden')),
            s.manuell ? delBtn() : null)
    ];
}

function gebietInspector(it, head) {
    const g = it.obj;
    const shape = g.art === 'rechteck' ? coordRow(g.rechteck, ['x1', 'z1', 'x2', 'z2']) : g.art === 'kreis' ? coordRow(g.kreis, ['x', 'z', 'r']) : null;
    return [
        head(h('span', { class: 'item-cell' }, h('span', { class: 'color-dot', style: `background:${g.farbe}` }), tr('Spawn-Gebiet')), gebietSummary(g)),
        field(tr('Name'), textInput(g, 'name', { ch: inspChange })),
        field(tr('Farbe'), h('input', { type: 'color', class: 'color-input', value: g.farbe, oninput: ev => { g.farbe = ev.target.value; inspChange(); } })),
        field(tr('Form'), h('span', null, { punkte: tr('Feste Spawnpunkte'), rechteck: tr('Fläche: Rechteck'), kreis: tr('Fläche: Kreis') }[g.art])),
        shape ? field(g.art === 'kreis' ? tr('Mitte und Radius') : tr('Ecken'), shape, tr('Auf der Karte: ziehen zum Verschieben, Griffe zum Anpassen.')) : null,
        g.art === 'punkte' ? h('div', { class: 'hint' }, tr`${g.punkte.length} Spawnpunkte – neue setzt du mit dem Punkt-Werkzeug („Spawnpunkt“).`) : null,
        field(tr('Rand des Auslöse-Bereichs'), numInput(g.ausloeser, 'rand', { min: 0, step: 1, width: 80, ch: inspChange }), tr('Blöcke um das Gebiet (gestrichelt)')),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-top:12px' },
            h('button', { class: 'btn btn-small btn-primary', onclick: () => openGebietEditor(g.id) }, tr('Wellen bearbeiten →')),
            delBtn())
    ];
}

function pointInspector(it, head) {
    const p = it.obj.punkte[it.i];
    const isPlat = it.t === 'p';
    return [
        head(isPlat ? tr`Startplattform ${it.i + 1}` : tr`Spawnpunkt ${it.i + 1}`, isPlat ? tr`Baustein „${it.obj.name}“` : tr`Gebiet „${it.obj.name}“`),
        field(tr('Position'), coordRow(p, ['x', 'y', 'z'])),
        isPlat ? field(tr('Team'), selectInput(p, 'team', teamOptions(tr('jedes Team')), { ch: inspChange, style: 'width:100%' })) : null,
        h('div', { class: 'row', style: 'gap:6px;margin-top:12px' },
            isPlat ? h('button', { class: 'btn btn-small', onclick: () => { state.currentBlock = it.obj.id; showView('blocks'); } }, tr('Baustein öffnen →'))
                : h('button', { class: 'btn btn-small', onclick: () => openGebietEditor(it.obj.id) }, tr('Gebiet öffnen →')),
            delBtn())
    ];
}

function borderInspector(it, head) {
    const b = it.obj;
    return [
        head(tr('Weltgrenze'), tr`Baustein „${b.name}“`),
        field(tr('Mitte'), coordRow(b.mitte, ['x', 'z']), tr('Auf der Karte: ziehen zum Verschieben.')),
        field(tr('Startgröße'), numInput(b, 'start', { min: 1, step: 1, width: 90, ch: inspChange }), tr('Blöcke Kantenlänge')),
        h('div', { class: 'hint' }, tr`${b.phasen.length} Schrumpf-Phasen (gestrichelt)`),
        h('button', { class: 'btn btn-small', style: 'margin-top:12px', onclick: () => { state.currentBlock = b.id; showView('blocks'); } }, tr('Baustein öffnen →'))
    ];
}

function planInspector(it, head) {
    const n = it.obj;
    const title = { zone: tr('Zone'), weg: tr('Weg'), notiz: tr('Notiz') }[n.typ];
    const len = n.typ === 'weg' ? Math.round(n.punkte.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - n.punkte[i].x, p.z - n.punkte[i].z), 0)) : 0;
    return [
        head(title, tr('Nur zur Planung – kommt nicht ins Datapack')),
        field(n.typ === 'notiz' ? tr('Text') : tr('Beschriftung'), textInput(n, 'text', { ch: inspChange, placeholder: n.typ === 'notiz' ? tr('z. B. Hier kommt die Brücke hin') : tr('optional') })),
        field(tr('Farbe'), h('input', { type: 'color', class: 'color-input', value: n.farbe, oninput: ev => { n.farbe = ev.target.value; inspChange(); } })),
        n.typ === 'zone' ? field(n.form === 'kreis' ? tr('Mitte und Radius') : tr('Ecken'), n.form === 'kreis' ? coordRow(n, ['x', 'z', 'r']) : coordRow(n, ['x1', 'z1', 'x2', 'z2'])) : null,
        n.typ === 'zone' ? h('button', { class: 'btn btn-small', title: tr('Aus der Zone ein Spawn-Gebiet machen'), onclick: () => zoneToGebiet(n) }, tr('→ Spawn-Gebiet daraus machen')) : null,
        n.typ === 'weg' ? h('div', { class: 'hint' }, tr`${n.punkte.length} Punkte · etwa ${len} Blöcke lang`) : null,
        n.typ === 'notiz' ? field(tr('Position'), coordRow(n, ['x', 'z'])) : null,
        h('div', { style: 'margin-top:12px' }, delBtn())
    ];
}

function zoneToGebiet(n) {
    const list = state.welt.gebiete;
    const g = newGebiet(n.text || tr`Gebiet ${list.length + 1}`);
    g.id = uniqueId(list, g.name);
    g.farbe = AREA_COLORS[list.length % AREA_COLORS.length];
    g.dimension = n.dim;
    if (n.form === 'kreis') { g.art = 'kreis'; g.kreis = { x: N(n.x), z: N(n.z), r: N(n.r) }; } else { g.art = 'rechteck'; g.rechteck = { x1: N(n.x1), z1: N(n.z1), x2: N(n.x2), z2: N(n.z2) }; }
    mapEdit(() => { list.push(g); state.welt.planung = state.welt.planung.filter(x => x !== n); mapUI.sel = new Set(['g' + SEP + g.id]); });
}

function multiInspector(items, head) {
    const w = state.welt;
    const spots = items.filter(it => it.t === 'l').map(it => it.obj);
    const counts = {};
    items.forEach(it => { counts[it.t] = (counts[it.t] || 0) + 1; });
    const names = { l: tr('Loot-Stellen'), g: tr('Spawn-Gebiete'), sp: tr('Spawnpunkte'), p: tr('Startplattformen'), w: tr('Weltgrenzen'), n: tr('Planungs-Elemente') };
    const arten = {};
    spots.forEach(s => { const a = spotArt(s); arten[a] = (arten[a] || 0) + 1; });
    const assign = { v: '' };
    const keepOnly = pred => { mapUI.sel = new Set(items.filter(pred).map(refOf)); renderMapView(); };
    return [
        head(tr`${items.length} ausgewählt`, Object.entries(counts).map(([t, n]) => `${n} ${names[t]}`).join(' · ')),
        spots.length ? [
            h('div', { class: 'section-label' }, tr`Loot-Stellen (${spots.length})`),
            h('div', { class: 'hint', style: 'margin-bottom:6px' }, Object.entries(arten).map(([a, n]) => `${n} ${LOOT_ARTS[a].label}`).join(', ')),
            h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
                selectInput(assign, 'v', [['', tr('– Kategorie wählen –')], ['#ohne', tr('(keine)')], ...w.kategorien.map(k => [k.id, k.name])], { ch: () => {}, style: 'width:auto' }),
                h('button', { class: 'btn btn-small btn-primary', onclick: () => {
                    if (!assign.v) { toast(tr('Erst eine Kategorie wählen.')); return; }
                    mapEdit(() => spots.forEach(s => { s.kategorie = assign.v === '#ohne' ? '' : assign.v; }));
                    toast(tr`${spots.length} Stellen zugeordnet`);
                } }, tr('Zuordnen'))),
            h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-top:8px' },
                h('button', { class: 'btn btn-small', onclick: () => { mapEdit(() => spots.forEach(s => setSpotHidden(s, true))); toast(tr`${spots.length} Stellen ausgeblendet`); } }, tr('⊘ Ausblenden')),
                spots.some(spotHidden) ? h('button', { class: 'btn btn-small', onclick: () => mapEdit(() => spots.forEach(s => setSpotHidden(s, false))) }, tr('↺ Einblenden')) : null)
        ] : null,
        h('div', { class: 'section-label', style: 'margin-top:14px' }, tr('Auswahl eingrenzen')),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
            Object.keys(counts).length > 1 ? Object.keys(counts).map(t => h('button', { class: 'btn btn-small', onclick: () => keepOnly(it => it.t === t) }, tr`nur ${names[t]}`)) : null,
            Object.keys(arten).length > 1 ? Object.keys(arten).map(a => h('button', { class: 'btn btn-small', onclick: () => keepOnly(it => it.t === 'l' && spotArt(it.obj) === a) }, tr`nur ${LOOT_ARTS[a].label}`)) : null,
            spots.length ? h('button', { class: 'btn btn-small', title: tr('Alle sichtbaren Loot-Stellen derselben Arten dazunehmen'), onclick: () => {
                const a = new Set(Object.keys(arten));
                mapSpots().filter(s => a.has(spotArt(s))).forEach(s => mapUI.sel.add('l' + SEP + Csv.key(s)));
                renderMapView();
            } }, tr('+ gleiche Art überall')) : null),
        h('div', { style: 'margin-top:14px' }, items.some(deletable) ? delBtn(tr('Auswahl löschen')) : null)
    ];
}

/* ---------- Tastatur ---------- */
function mapKeys(ev) {
    if (currentView() !== 'map' || $('#modal-root').children.length) return;
    const tag = (ev.target.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag) || ev.target.isContentEditable) return;
    const mod = ev.metaKey || ev.ctrlKey;
    if (ev.type === 'keyup') { if (ev.code === 'Space') { mapUI.space = false; $('#map-wrap')?.classList.remove('panning'); } return; }
    if (ev.code === 'Space') { mapUI.space = true; $('#map-wrap')?.classList.add('panning'); ev.preventDefault(); return; }
    if (mod && ev.key.toLowerCase() === 'z') { ev.preventDefault(); mapUndo(ev.shiftKey); return; }
    if (mod && ev.key.toLowerCase() === 'y') { ev.preventDefault(); mapUndo(true); return; }
    if (mod && ev.key.toLowerCase() === 'a') { ev.preventDefault(); selectAllVisible(); return; }
    if (mod) return;
    if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); deleteSelection(); return; }
    if (ev.key === 'Escape') {
        if (mapUI.weg) { mapUI.weg = null; renderMapMain(); return; }
        mapUI.mess = null; mapUI.sel.clear(); renderMapMain(); renderMapInspector(); return;
    }
    if (ev.key === 'Enter' && mapUI.weg) { finishWeg(); return; }
    if (ev.key === 'PageUp' || ev.key === 'PageDown') { ev.preventDefault(); setStufe(mapUI.stufe + (ev.key === 'PageDown' ? 1 : -1)); return; }
    const t = MAP_TOOLS.find(x => x[3].toLowerCase() === ev.key.toLowerCase());
    if (t) setMapTool(t[0]);
}

function initMapView() {
    viewRenderers.map = renderMapView;
    $('#tab-icon-map').append(icon('map', { eager: true }));
    document.addEventListener('keydown', mapKeys);
    document.addEventListener('keyup', mapKeys);
    window.addEventListener('resize', debounce(() => { if (currentView() === 'map') drawMap(); }, 150));
}
