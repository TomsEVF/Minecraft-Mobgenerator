'use strict';

/* =====================================================================
 * Karte: was ist wo in der Welt?
 *
 * Die Karte füllt den ganzen Bereich, darüber schweben Fenster: links Übersicht (Tags, Orte) und Filter
 * (oberflaeche/filter.js), oben „Karte | Liste“ und „Ansicht“ (Dimension, Ebenen, Höhe), unten die Werkzeuge mit ihren
 * Optionen, rechts die Eigenschaften der Auswahl und der Höhen-Regler. Rechtsklick öffnet überall ein Menü.
 *
 * Werkzeuge: Auswählen (Klick, Umschalt = dazu, Rechteck oder Lasso aufziehen, Gewähltes ziehen), Verschieben (Hand),
 * Rechteck und Kreis (Bereich oder Spawn-Gebiet), Raum (karte/raeume.js), Punkt (Loot-Stelle, Spawnpunkt,
 * Startplattform), Mob (karte/mobs.js), Notiz, Regel (karte/regeln.js), Messen, Weg, Seitenansicht (karte/schnitt.js).
 * Dinge (Loot, Mobs): karte/dinge.js · Orte: karte/orte.js · Warnungen: karte/pruefung.js · Rückgängig: kern/verlauf.js.
 *
 * Gezeichnet wird ein SVG in Weltkoordinaten (x nach rechts, z nach unten = Süden).
 * Alles wird direkt im Projekt geändert (Loot-Stellen, Gebiete, Bausteine); Bereiche (Zonen), Notizen und Wege liegen
 * in state.welt.planung. Notizen und Wege sind nur zum Planen und kommen nicht ins Datapack.
 *
 * Auswahl als „Refs“: l~<Csv.key> Loot-Stelle · m~<uuid> Mob · mw~<id> neuer Mob · g~<id> Gebiet · sp~<id>~<i> Spawnpunkt ·
 * p~<baustein>~<i> Startplattform · w~<baustein> Weltgrenze · n~<id> Bereich, Weg, Notiz · r~<id> Raum · e~<id> Regel
 *
 * Hintergrund: das Weltmodell aus dem Welt-Export des Panels (welt/modell.js), als Bild auf einem Canvas unter dem SVG.
 * Höhe: Der Regler rechts unten geht blockweise – oben „Oberfläche“, darunter jede Schnitthöhe Y. Die Karte
 * zeigt dann je Säule den ersten Boden unter dem Schnitt (Höhlen, Räume, Keller); was tiefer als „Tiefe“ liegt, bleibt
 * dunkel. Ohne Weltmodell gibt es gleich dicke Stufen zu 32 Blöcken (nur zum Filtern). „Nur in dieser Höhe“ zeigt
 * Dinge und Orte nur innerhalb ihrer Y-Grenzen; an der Oberfläche immer alles.
 * ===================================================================== */

const MAP_TOOLS = [
    ['auswahl', tr('Auswählen'), 'V'], ['hand', tr('Verschieben'), 'H'],
    ['rechteck', tr('Rechteck'), 'R'], ['kreis', tr('Kreis'), 'C'], ['raum', tr('Raum'), 'U'],
    ['punkt', tr('Punkt'), 'P'], ['mob', tr('Mob'), 'B'], ['notiz', tr('Notiz'), 'N'],
    ['regel', tr('Regel'), 'E'],
    ['messen', tr('Messen'), 'M'], ['weg', tr('Weg'), 'W'], ['schnitt', tr('Seitenansicht'), 'S']
];
// Knöpfe unten: jede Gruppe merkt sich ihr zuletzt benutztes Werkzeug
const MAP_GRUPPEN = [
    ['auswahl', tr('Auswählen'), ['auswahl', 'hand'], 'M4 2l9 6.5-4 .8L6.8 13z'],
    ['ort', tr('Ort zeichnen'), ['rechteck', 'kreis', 'raum'], 'M2.5 4.5v-2h2M11.5 2.5h2v2M13.5 11.5v2h-2M4.5 13.5h-2v-2M6.5 2.5h3M6.5 13.5h3M2.5 6.5v3M13.5 6.5v3'],
    ['setzen', tr('Einfügen'), ['punkt', 'mob', 'notiz'], 'M8 3v10M3 8h10'],
    ['regel', tr('Regel'), ['regel'], 'M9 1.5L3.5 9H7l-1 5.5L12.5 7H9z'],
    ['messen', tr('Messen'), ['messen', 'weg'], 'M2 10.5L10.5 2 14 5.5 5.5 14zM5 7.5l1.5 1.5M7.5 5L9 6.5'],
    ['schnitt', tr('Von der Seite'), ['schnitt'], 'M1.5 13.5h13M3 13.5V8h3v5.5M6 13.5V4h4v9.5M10 13.5v-4h3v4']
];
const mapSymbol = d => svg('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, svg('path', { d }));
const MAP_LAYERS = [
    ['bild', tr('Welt')], ['gitter', tr('Gitter')], ['loot', tr('Loot-Stellen')], ['planung', tr('Bereiche, Notizen und Wege')], ['raeume', tr('Räume')], ['biome', tr('Biome')], ['gebiete', tr('Spawn-Gebiete')], ['mobs', tr('Mobs')], ['regeln', tr('Regeln')],
    ['ausloeser', tr('Auslöse-Bereiche')], ['plattformen', tr('Startplattformen')], ['grenze', tr('Weltgrenze')],
    ['pruefung', tr('Prüfung (Warnungen)')], ['namen', tr('Beschriftungen')]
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
/* Loot-Stellen: Nah herangezoomt das Bild des Blocks mit Ring in der Farbe des Tags, sonst ein Punkt mit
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
    tool: 'auswahl', form: 'rechteck', als: 'zone', punktAls: 'loot', punktZiel: '', lootArt: 'behaelter', lootTag: '', y: 64,
    layers: Object.fromEntries(MAP_LAYERS.map(([k]) => [k, true])), bildDeckkraft: 100, zeigeAus: false,
    dim: 'minecraft:overworld', sel: new Set(), vb: null,
    stufe: 0, tiefe: 16, nachHoehe: true, yAuto: true, hoehenTon: true, gangLinien: true, raumModus: 'fuellen', raumTeilen: true,
    reiter: 'uebersicht', filter: newFilter(), filterBlass: true, licht: null, liste: false, listeBis: 200, listeSort: ['name', 1], ortZu: [], klappAuf: [],
    weg: null, mess: null, schnitt: null, space: false, spotIdx: null, zuletzt: {}
};
const MAP_PREF_KEYS = ['tool', 'form', 'als', 'punktAls', 'lootArt', 'y', 'layers', 'bildDeckkraft', 'dim', 'stufe', 'tiefe', 'nachHoehe', 'yAuto', 'hoehenTon', 'gangLinien', 'raumModus', 'raumTeilen', 'mobNeu', 'mobWann', 'zeigeAusMobs', 'pruefInfo', 'schnittBreite', 'filterBlass', 'ortZu', 'klappAuf'];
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
        case 'r': { const r = raumById(a); return r ? { t, obj: r } : null; }
        case 'b': { const b = biomById(a); return b ? { t, obj: b } : null; }
        case 'e': { const r = regelById(a); return r ? { t, obj: r } : null; }
        case 'm': { const e = mobEintrag(a); return e ? { t, obj: e } : null; }
        case 'mw': { const w = wunschById(a); return w ? { t, obj: w } : null; }
    }
    return null;
}
function refOf(it) {
    switch (it.t) {
        case 'l': return 'l' + SEP + Csv.key(it.obj);
        case 'g': case 'w': case 'n': case 'r': case 'b': case 'e': case 'mw': return it.t + SEP + it.obj.id;
        case 'm': return 'm' + SEP + it.obj.uuid;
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
        case 'r': { const b = raumBox(o); return b ? { x: (b.x1 + b.x2 + 1) / 2, z: (b.z1 + b.z2 + 1) / 2 } : null; }
        case 'e': return regelAnker(o);
        case 'm': return { x: num(o.x, 0), z: num(o.z, 0) };
        case 'mw': return { x: N(o.x) + 0.5, z: N(o.z) + 0.5 };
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
const movable = it => (it.t === 'b' ? false : it.t === 'r' ? it.obj.quelle === 'hand' : it.t === 'e' ? it.obj.ort.art === 'punkt' : it.t === 'm' ? false : it.t !== 'l' || !!it.obj.manuell);
const deletable = it => it.t !== 'w' && it.t !== 'm';

/* ---------- Ändern mit Rückgängig (kern/verlauf.js) ---------- */
// Eingaben im Eigenschaften-Feld (force = false) werden beim Speichern zusammengefasst
function mapPushUndo(force = true) { if (force) verlaufPunkt(); }
// Nach jeder Änderung: speichern, neu zeichnen
function mapCommit(full = false) {
    mapUI.spotIdx = null;
    saveState();
    // Tags und Orte lassen sich auch aus anderen Bereichen heraus ändern
    if (currentView() !== 'map') { viewRenderers[currentView()]?.(); return; }
    if (full) { renderMapView(); return; }
    drawMap(); renderMapInspector(); renderMapSide(); renderListe(); drawSchnitt();
}
function mapEdit(fn) {
    mapPushUndo();
    fn();
    mapCommit();
}
const inspCh = debounce(() => { mapUI.spotIdx = null; saveState(); drawMap(); renderMapSide(); renderListe(); drawSchnitt(); pruefInspectorNeu(); }, 120);
const inspChange = () => { mapPushUndo(false); inspCh(); };

/* ---------- Ansicht ---------- */
function mapGeruest() {
    const el = $('#map-main');
    if (!el || $('#map-wrap')) return el;
    el.replaceChildren(
        h('div', { class: 'map-wrap map-big', id: 'map-wrap' }),
        h('div', { class: 'karten-liste', id: 'map-liste', hidden: true }),
        h('div', { class: 'oben-leiste', id: 'map-oben' }),
        h('aside', { class: 'schwebt links', id: 'map-side' }),
        h('div', { class: 'unten' }, h('div', { class: 'schwebt map-options', id: 'map-options' }), h('div', { class: 'schwebt werkzeuge', id: 'map-tools', role: 'toolbar', 'aria-label': tr('Werkzeuge') })),
        h('div', { class: 'height-rail', id: 'height-rail' }),
        h('aside', { class: 'schwebt pruefer', id: 'map-inspector' }),
        h('div', { id: 'map-section' }));
    return el;
}
function renderMapView() {
    if (!mapGeruest()) return;
    renderMapSide();
    renderMapMain();
    renderMapInspector();
}

// Formen der Arten (weit weg) und Block-Bild (nah) – nur Arten, die es in dieser Dimension gibt
function artLegend() {
    const n = new Map();
    for (const d of tagStand().dinge) {
        if (d.k !== 'loot' || d.dim !== mapUI.dim) continue;
        if (!n.has(d.art)) n.set(d.art, { anzahl: 0, item: dingIcon(d) });
        n.get(d.art).anzahl++;
    }
    if (!n.size) return null;
    return h('details', { class: 'ansicht-teil' }, h('summary', null, tr('Was bedeuten die Formen?')),
        h('div', { class: 'map-legend' }, [...n].map(([a, x]) => h('div', { class: 'legend-row' },
            formSymbol(a), icon(x.item, { cls: 'legend-icon' }), h('span', { class: 'legend-name' }, LOOT_ARTS[a]?.label || a), h('span', { class: 'muted zahl' }, nf(x.anzahl))))),
        h('div', { class: 'hint' }, tr('Die Farbe ist der Tag, der gilt. Ein gestrichelter Rand heißt: selbst gesetzt.')));
}

// Oben: Karte oder Liste, Ansicht, Hilfe
function renderMapOben() {
    const el = $('#map-oben');
    if (!el) return;
    const teil = (an, text, tun, extra = {}) => h('button', { type: 'button', class: an ? 'an' : '', onclick: tun, ...extra }, text);
    const dim = DIMENSIONS.find(d => d[0] === mapUI.dim)?.[1] || mapUI.dim;
    el.replaceChildren(
        h('div', { class: 'schwebt', role: 'group' },
            teil(!mapUI.liste, tr('Karte'), () => { mapUI.liste = false; renderMapView(); }), teil(mapUI.liste, tr('Liste'), () => { mapUI.liste = true; renderMapView(); })),
        h('div', { class: 'schwebt' }, teil(false, mapUI.dim === 'minecraft:overworld' ? tr('Ansicht') : tr`Ansicht: ${dim}`, ev => ansichtMenue(ev.currentTarget), { 'aria-haspopup': 'menu' }),
            teil(false, '?', mapHilfe, { title: tr('Bedienung und Tastenkürzel'), 'aria-label': tr('Bedienung und Tastenkürzel') })),
        mapUI.licht ? h('div', { class: 'schwebt' }, teil(true, tr`Nur „${mapUI.licht === '-' ? tr('ohne Tag') : tagById(mapUI.licht)?.name || ''}“ ×`, () => { mapUI.licht = null; renderMapView(); }, { title: tr('Hervorhebung aufheben') })) : null,
        mapUI.liste && filterAktiv() ? h('div', { class: 'schwebt' }, teil(true, tr`Filter: ${filterText(mapUI.filter)}`.slice(0, 60), () => filterSetzen(newFilter()), { title: tr('Filter zurücksetzen') })) : null);
}
// Dimension, Ebenen, Höhe – alles, was nur die Ansicht ändert
function ansichtMenue(el) {
    const neu = () => { saveMapPrefs(); drawMap(); renderListe(); };
    const welt = hatWelt();
    const m = menueAn(el, [h('div', { class: 'ansicht' },
        field(tr('Dimension'), selectInput(mapUI, 'dim', DIMENSIONS, { ch: () => {}, after: () => { mapUI.vb = null; mapUI.sel.clear(); mapUI.schnitt = null; saveMapPrefs(); renderMapView(); } })),
        h('div', { class: 'section-label' }, tr('Ebenen')),
        h('div', { class: 'map-layers' }, MAP_LAYERS.map(([k, l]) => checkInput(mapUI.layers, k, l, { ch: () => {}, after: neu }))),
        h('div', { class: 'section-label', style: 'margin-top:12px' }, tr('Unter dem Höhen-Regler')),
        seg(mapUI, 'nachHoehe', [[true, tr('nur diese Höhe')], [false, tr('immer alles')]], { ch: () => {}, after: () => { saveMapPrefs(); renderMapMain(); renderMapSide(); } }),
        welt ? field(tr('Tiefe unter dem Schnitt'), selectInput(mapUI, 'tiefe', [4, 8, 16, 32, 64].map(l => [l, tr`${l} Blöcke`]),
            { ch: () => {}, after: () => { mapUI.tiefe = +mapUI.tiefe; saveMapPrefs(); renderMapMain(); }, style: 'width:auto' }),
        tr('Boden, der tiefer unter der Schnitthöhe liegt, bleibt dunkel. Unter freiem Himmel sieht man das Gelände immer.')) : null,
        welt ? h('label', { class: 'map-range' }, tr('Deckkraft Welt'),
            h('input', { type: 'range', min: 10, max: 100, step: 5, value: mapUI.bildDeckkraft, oninput: ev => { mapUI.bildDeckkraft = +ev.target.value; saveMapPrefs(); paintMapCanvas(); } })) : null,
        welt ? h('div', { class: 'section-label', style: 'margin-top:12px' }, tr('Höhen erkennen')) : null,
        welt ? h('div', { class: 'map-layers' }, checkInput(mapUI, 'hoehenTon', tr('Höhen einfärben, mit Kanten und Zahlen'), { ch: () => {}, after: neu, title: tr('In Räumen und Höhlen: Boden über der gewählten Höhe ist leicht orange, darunter leicht blau. Die Zahl ist die Höhe der Füße.') }),
            checkInput(mapUI, 'gangLinien', tr('Gänge nachzeichnen'), { ch: () => {}, after: neu, title: tr('Eine Linie zeigt, wo ein Gang langführt; ▲ und ▼ heißt: Er geht über oder unter dieser Höhe weiter.') })) : null,
        h('div', { class: 'section-label', style: 'margin-top:12px' }, tr('Ausgeblendetes')),
        h('div', { class: 'map-layers' }, checkInput(mapUI, 'zeigeAus', tr('Ausgeblendete Loot-Stellen zeigen'), { ch: () => {}, after: neu }),
            checkInput(mapUI, 'zeigeAusMobs', tr('Ausgeblendete Mobs zeigen'), { ch: () => {}, after: neu })),
        artLegend())]);
    m.classList.add('breit-menue');
}
function mapHilfe() {
    const zeile = ([k, l]) => h('tr', null, h('td', null, h('kbd', null, k)), h('td', null, l));
    openModal({ title: tr('Bedienung der Karte'), body: h('div', null,
        h('p', null, tr('Klick wählt aus, Umschalt + Klick nimmt dazu, Ziehen im Leeren wählt einen Bereich. Rechtsklick zeigt, was an der Stelle geht. Gewählte Orte und selbst gesetzte Punkte lassen sich ziehen.')),
        h('table', { class: 'stats keys' }, h('tbody', null,
            MAP_TOOLS.map(([, l, k]) => zeile([k, l])),
            [[tr('Mausrad'), tr('Zoomen')], [tr('Leertaste'), tr('gedrückt halten: Karte ziehen (geht auch mit der mittleren Maustaste)')], [tr('Bild ↑ ↓'), tr('Zur nächsten Etage mit Räumen oder Höhlen (mit Umschalt: einen Block)')], ['1 – 9', tr('Der Auswahl einen Tag geben')], ['0', tr('Alles zeigen')],
                [tr('Entf'), tr('Auswahl löschen')], ['Esc', tr('Abbrechen / Auswahl aufheben')], [TASTE + 'A', tr('Alles Sichtbare wählen')], [TASTE + 'Z', tr('Rückgängig')], [TASTE + 'K', tr('Suchen')]].map(zeile)))) });
}

/* ---------- Links ---------- */
let mapSideStand = '';
function klapp(key, titel, inhalt, info = null) {
    return klappMerken(key, h('details', { class: 'klappt' }, h('summary', null, titel, info ? infoBtn(info, titel) : null), h('div', { class: 'innen' }, inhalt)));
}
// Die Seitenleiste wird nach jeder Änderung neu gebaut: Aufgeklapptes merken, sonst klappt es beim Anklicken zu
function klappMerken(key, d) {
    d.open = mapUI.klappAuf.includes(key);
    d.addEventListener('toggle', () => { mapUI.klappAuf = mapUI.klappAuf.filter(k => k !== key); if (d.open) mapUI.klappAuf.push(key); saveMapPrefs(); });
    return d;
}
const AUGE = 'M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8zM8 6.2a1.8 1.8 0 100 3.6 1.8 1.8 0 000-3.6z';
function auge(aus, tun, titel) {
    return h('span', { class: 'auge' + (aus ? ' aus' : ''), role: 'button', title: titel, onclick: ev => { ev.stopPropagation(); tun(); } }, mapSymbol(aus ? AUGE + 'M2.5 13.5l11-11' : AUGE));
}
function renderMapSide(neu = false) {
    const el = $('#map-side');
    if (!el) return;
    const w = state.welt, st = tagStand();
    // Der Filter wird nicht neu gebaut, solange man darin arbeitet
    const stand = JSON.stringify([mapUI.dim, w.filter.map(f => [f.id, f.name])]);
    if (!neu && mapUI.reiter === 'filter' && filterFormEl?.isConnected && filterFormEl.von === mapUI.filter && stand === mapSideStand) { filterNachziehen(); return; }
    mapSideStand = stand;
    const alt = el.querySelector('.rollt'), rollt = alt && el.dataset.reiter === mapUI.reiter ? alt.scrollTop : 0;
    const innen = new Map([...el.querySelectorAll('[data-rollt]')].map(x => [x.dataset.rollt, x.scrollTop]));   // Listen darin
    el.dataset.reiter = mapUI.reiter;
    const reiter = h('div', { class: 'reiter' }, [['uebersicht', tr('Übersicht')], ['filter', tr('Filter')]].map(([k, l]) => h('button', { type: 'button', class: mapUI.reiter === k ? 'an' : '', onclick: () => { mapUI.reiter = k; renderMapView(); } },
        l, k === 'filter' && !filterLeer(mapUI.filter) ? h('span', { class: 'punkt-an', title: tr('Es ist ein Filter gesetzt') }) : null)));
    if (mapUI.reiter === 'filter') {
        el.replaceChildren(reiter, ...filterSpalte());
        filterFormEl.von = mapUI.filter;
    } else {
        const zaehlt = st.dinge.filter(d => d.obj.ausgeblendet !== true && !(d.k === 'mob' && mobVersteckt(d.obj)));
        const loot = zaehlt.filter(d => d.k === 'loot'), ohne = zaehlt.filter(d => !dingTags(d.key).length), mitTag = loot.filter(d => dingTags(d.key).length).length;
        const licht = id => { mapUI.licht = mapUI.licht === id ? null : id; renderMapSide(); renderMapOben(); drawMap(); renderListe(); };
        el.replaceChildren(reiter, h('div', { class: 'rollt' },
            h('div', { class: 'ab-kopf' }, tr('Tags'), infoBtn(HELP_DP.tags, tr('Tags')), h('button', { class: 'rechts', title: tr('Neuer Tag'), 'aria-label': tr('Neuer Tag'), onclick: () => tagNeuUndOeffnen() }, '+')),
            w.tags.map(t => h('div', { class: 'zeile' + (mapUI.licht === t.id ? ' an' : ''), role: 'button', tabindex: 0, title: tr('Klick hebt hervor, Doppelklick öffnet den Tag'),
                onclick: () => licht(t.id), ondblclick: () => oeffneTag(t.id), onkeydown: ev => { if (ev.key === 'Enter') licht(t.id); }, ...kontext((X, Y) => tagMenue(X, Y, t)) },
            schild(t), h('span', { class: 'zahl' }, nf(st.zahl[t.id] || 0)),
            auge(t.versteckt, () => mapEdit(() => { t.versteckt = !t.versteckt; }), t.versteckt ? tr('Auf der Karte zeigen') : tr('Auf der Karte ausblenden')))),
            zaehlt.length ? h('div', { class: 'zeile' + (mapUI.licht === '-' ? ' an' : ''), role: 'button', tabindex: 0, onclick: () => licht('-'), ...kontext((X, Y) => menue(X, Y, [
                { text: tr('Alles ohne Tag auswählen'), rechts: nf(ohne.length), tun: () => karteWaehlen(ohne.map(d => d.key), false) }, { text: tr('Tag geben'), unter: () => tagWahl(t => dingeTaggen(ohne, t)) }])) },
            h('span', { class: 'farbe', style: `--c:${OHNE_TAG_FARBE}` }), h('span', { class: 'z-name', style: 'color:var(--text-2)' }, tr('Ohne Tag')), h('span', { class: 'zahl' }, nf(ohne.length)), h('span', { class: 'auge' })) : null,
            !w.tags.length ? h('p', { class: 'm-hinweis' }, tr('Ein Tag sagt, was mit allem passiert, woran er klebt. Wähl etwas auf der Karte aus und gib ihm einen Tag.')) : null,
            h('div', { class: 'ab-kopf' }, tr('Orte'), infoBtn(HELP_DP.orte, tr('Orte')), h('button', { class: 'rechts', title: tr('Neuer Ort'), 'aria-label': tr('Neuer Ort'), onclick: ev => ortNeuMenue(ev.currentTarget) }, '+')),
            ortBaum().length ? ortBaum() : h('p', { class: 'm-hinweis' }, tr('Zeichne Burg, Dorf oder Mine ein, oder nimm ein ganzes Biom. Orte dürfen ineinander und übereinander liegen.')),
            h('div', { style: 'height:8px' }),
            klapp('pruefung', tr('Prüfung'), pruefSide(), HELP_DP.kartenpruefung),
            klapp('raeume', tr('Räume'), raumSide(), HELP_DP.raeume),
            klapp('mobs', tr('Mobs in der Welt'), mobSide(), HELP_DP.mobplan),
            klapp('welt', tr('Welt'), weltBox())),
        loot.length ? h('div', { class: 'fuss' }, h('div', { class: 'row' }, h('span', null, tr('Loot mit Tag')), h('span', { class: 'spacer' }), h('span', { class: 'zahl' }, tr`${nf(mitTag)} von ${nf(loot.length)}`)),
            h('div', { class: 'balken' }, h('i', { style: `width:${mitTag / loot.length * 100}%` }))) : null);
    }
    const jetzt = el.querySelector('.rollt');
    if (jetzt && rollt) jetzt.scrollTop = rollt;
    el.querySelectorAll('[data-rollt]').forEach(x => { x.scrollTop = innen.get(x.dataset.rollt) || 0; });
}

// Ist für die gewählte Dimension ein Weltmodell geladen? (nur Oberwelt)
const hatWelt = () => !!weltModell && mapUI.dim === 'minecraft:overworld';

function weltBox() {
    const m = state.welt.modell;
    const geladen = !!weltModell;
    return h('div', null,
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
            h('button', { class: 'btn btn-small', onclick: pickWeltExport }, m ? tr('Neuen Welt-Export laden …') : tr('Welt-Export laden …')),
            m ? h('button', { class: 'btn btn-small btn-ghost', onclick: async () => {
                if (!confirm(tr('Weltmodell entfernen? Loot-Stellen, Gebiete und Plattformen bleiben erhalten.'))) return;
                await wmEntfernen(); mapUI.stufe = 0; mapUI.schnitt = null; saveState(); renderMapView();
            } }, tr('Entfernen')) : null),
        h('div', { class: 'hint', style: 'margin-top:6px' }, m
            ? [tr`${m.welt || tr('Welt')}: X ${m.x1} … ${m.x2}, Z ${m.z1} … ${m.z2}, Y ${m.y_min} … ${m.y_max}`, h('br'),
                tr`${m.chunks} Chunks · ${m.loot} Loot-Stellen · ${m.entities} Entities`
                + (m.erstellt ? ' · ' + tr`Stand ${new Date(m.erstellt * 1000).toLocaleDateString()}` : '')
                + (m.fehlend ? ' · ' + tr`${m.fehlend} Chunks fehlen` : ''),
                geladen ? null : [h('br'), h('b', null, tr('Wird geladen …'))]]
            : tr('Lade den Welt-Export des Panels (Export → Welt für den Datapack-Generator). Er enthält die Welt blockgenau, alle Loot-Stellen und alle Mobs – und kommt mit in die Projektdatei.')),
        abgleichZeilen(), aufstellenImmerZeile());
}

// Mitte: Werkzeuge, Optionen, Karte
function renderMapMain() {
    const el = mapGeruest();
    if (!el) return;
    if (mapUI.liste && !['auswahl', 'hand'].includes(mapUI.tool)) mapUI.liste = false;
    el.classList.toggle('mit-schnitt', !!mapUI.schnitt && hatWelt() && !mapUI.liste);
    renderMapOben();
    $('#map-tools').replaceChildren(...MAP_GRUPPEN.map(([k, label, werkz, d]) => {
        const an = werkz.includes(mapUI.tool), t = an ? mapUI.tool : mapUI.zuletzt[k] || werkz[0];
        return h('button', { type: 'button', class: an ? 'an' : '', 'aria-pressed': String(an), title: `${label} (${werkz.map(x => MAP_TOOLS.find(y => y[0] === x)[2]).join(', ')})`, onclick: () => setMapTool(t) }, mapSymbol(d), h('span', null, label));
    }));
    renderMapOptionen();
    railNeu();
    renderListe();
    requestAnimationFrame(drawMap);
    renderSchnitt();
}
function renderMapOptionen() {
    const el = $('#map-options');
    if (!el) return;
    const gr = MAP_GRUPPEN.find(g => g[2].includes(mapUI.tool));
    const wahl = { t: mapUI.tool };
    const inhalt = [gr && gr[2].length > 1 && mapUI.tool !== 'auswahl' && mapUI.tool !== 'hand' ? seg(wahl, 't', gr[2].map(t => [t, MAP_TOOLS.find(x => x[0] === t)[1]]), { ch: () => {}, after: () => setMapTool(wahl.t) }) : null, ...toolOptions()].flat(Infinity).filter(Boolean);
    const tipp = mapUI.tool === 'auswahl' ? null : toolHint();
    el.replaceChildren(...inhalt, tipp ? h('div', { class: 'm-tipp explain-inline' }, tipp) : '');
    if (!inhalt.length && !tipp) el.replaceChildren();
}

function setMapTool(k) {
    if (mapUI.weg && k !== 'weg') finishWeg();
    mapUI.tool = k;
    mapUI.mess = null;
    mapUI.zuletzt[MAP_GRUPPEN.find(g => g[2].includes(k))?.[0]] = k;
    if (!['auswahl', 'hand'].includes(k)) mapUI.liste = false;
    saveMapPrefs();
    if (currentView() !== 'map') showView('map'); else renderMapMain();
}

function toolHint() {
    return {
        hand: tr('Ziehen: Karte verschieben · Mausrad: zoomen'),
        rechteck: tr('Rechteck aufziehen, auch innerhalb eines anderen Orts. Unter dem Höhen-Regler bekommt es gleich die passende Höhe.'),
        kreis: tr('Von der Mitte aus ziehen, auch innerhalb eines anderen Orts.'),
        raum: raumToolHint(),
        regel: regelToolHint(),
        mob: mobToolHint(),
        punkt: tr('Klick setzt einen Punkt. Mit Weltmodell rastet er auf den Boden unter der Schnitthöhe ein (zwei Blöcke Platz darüber).'),
        weg: tr('Klicks setzen Wegpunkte · Doppelklick oder Enter: fertig · Esc: abbrechen'),
        notiz: tr('Klick setzt eine Notiz – den Text schreibst du rechts.'),
        messen: tr('Ziehen: Entfernung in Blöcken messen.'),
        schnitt: schnittToolHint()
    }[mapUI.tool];
}

function toolOptions() {
    const after = () => { saveMapPrefs(); renderMapMain(); };
    const gebiete = punktZiele('spawn'), plats = punktZiele('plattform');
    switch (mapUI.tool) {
        case 'auswahl': case 'hand': return [];
        case 'rechteck': case 'kreis':
            return [h('span', { class: 'hint' }, tr('Zeichnen als')), seg(mapUI, 'als', [['zone', tr('Bereich')], ['gebiet', tr('Spawn-Gebiet')]], { ch: () => {}, after: saveMapPrefs })];
        case 'punkt': {
            if (mapUI.punktAls === 'spawn' && !gebiete.some(g => g.id === mapUI.punktZiel)) mapUI.punktZiel = gebiete[0]?.id || '';
            if (mapUI.punktAls === 'plattform' && !plats.some(b => b.id === mapUI.punktZiel)) mapUI.punktZiel = plats[0]?.id || '';
            return [h('span', { class: 'hint' }, tr('Setzen als')),
                seg(mapUI, 'punktAls', [['loot', tr('Loot-Stelle')], ['spawn', tr('Spawnpunkt')], ['plattform', tr('Startplattform')], ...(state.spiel?.lobby?.an ? [['lobby', tr('Lobby')]] : [])], { ch: () => {}, after }),
                mapUI.punktAls === 'loot' ? [
                    selectInput(mapUI, 'lootArt', Object.entries(LOOT_ARTS).map(([k, a]) => [k, a.label]), { ch: saveMapPrefs, style: 'width:auto' }),
                    state.welt.tags.length ? selectInput(mapUI, 'lootTag', [['', tr('ohne Tag')], ...state.welt.tags.map(t => [t.id, t.name])], { ch: () => {}, style: 'width:auto' }) : null
                ] : null,
                mapUI.punktAls === 'spawn' ? (gebiete.length ? selectInput(mapUI, 'punktZiel', gebiete.map(g => [g.id, g.name || g.id]), { ch: () => {}, style: 'width:auto' })
                    : h('button', { class: 'btn btn-small', onclick: () => {
                        const g = newGebietNamed();
                        g.art = 'punkte'; g.dimension = mapUI.dim;
                        mapEdit(() => { state.welt.gebiete.push(g); regelFuerGebiet(g); });
                        mapUI.punktZiel = g.id;
                        renderMapMain();
                    } }, tr('Spawn-Gebiet mit festen Punkten anlegen'))) : null,
                mapUI.punktAls === 'plattform' ? (plats.length ? selectInput(mapUI, 'punktZiel', plats.map(b => [b.id, b.name || b.id]), { ch: () => {}, style: 'width:auto' })
                    : h('span', { class: 'hint' }, tr('Der erste Punkt legt die Startplattformen an'))) : null,
                mapUI.punktAls === 'plattform' ? spawnMarkenKnopf() : null,
                h('span', { class: 'range-input' }, h('span', null, 'Y'), hatWelt() && mapUI.yAuto
                    ? h('span', { class: 'hint' }, tr('Bodenhöhe + 1')) : numInput(mapUI, 'y', { step: 1, width: 70, ch: saveMapPrefs })),
                hatWelt() ? checkInput(mapUI, 'yAuto', tr('automatisch'), { ch: saveMapPrefs, after: renderMapMain,
                    title: tr('Y aus dem Weltmodell: der Boden unter der Schnitthöhe (an der Oberfläche das Gelände), mit zwei freien Blöcken darüber') }) : null];
        }
        case 'raum': return raumToolOptions();
        case 'regel': return regelToolOptions();
        case 'mob': return mobToolOptions();
        case 'schnitt': return schnittToolOptions();
        case 'weg':
            return mapUI.weg ? [h('span', { class: 'hint' }, tr`${mapUI.weg.punkte.length} Punkte`), h('button', { class: 'btn btn-small btn-primary', onclick: finishWeg }, tr('Fertig')),
                h('button', { class: 'btn btn-small btn-ghost', onclick: () => { mapUI.weg = null; renderMapMain(); } }, tr('Abbrechen'))] : [h('span', { class: 'hint' }, tr('Zum Planen, z. B. Laufwege oder Grenzen – kommt nicht ins Datapack.'))];
        case 'messen':
            return mapUI.mess ? [h('b', null, tr`${fmtDist(mapUI.mess)} Blöcke`), h('span', { class: 'hint' }, `(Δx ${Math.round(mapUI.mess.x2 - mapUI.mess.x1)}, Δz ${Math.round(mapUI.mess.z2 - mapUI.mess.z1)})`)] : [];
    }
    return [];
}
const fmtDist = m => Math.round(Math.hypot(m.x2 - m.x1, m.z2 - m.z1) * 10) / 10;

/* ---------- Was liegt in dieser Dimension? ---------- */
const inDim = d => (d || 'minecraft:overworld') === mapUI.dim;
// Höhen-Stufen: Oberfläche, dann mit Weltmodell jede Schnitthöhe von oben nach unten (der Filter reicht von „Tiefe“
// unter dem Schnitt bis einen Block darüber), ohne Weltmodell gleich dicke Stufen zu 32 Blöcken
function mapStufen(dim = mapUI.dim) {
    const top = { name: tr('Oberfläche||Karte'), ebene: 'oberflaeche' };
    const out = [top];
    if (weltModell && dim === 'minecraft:overworld') {
        const t = Math.max(1, +mapUI.tiefe || 16);
        for (let y = weltModell.yMax - 1; y >= weltModell.yMin; y--) out.push({ ebene: 'schicht', schnitt: y, y_oben: y + 1, y_unten: y - t });
        return out;
    }
    const [ymin, ymax] = DIM_Y[dim] || [-64, 320];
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
// Gebiete: in der Höhen-Ansicht nur, wenn ihr Auslöse-Bereich (bzw. ihre Spawnpunkte) in die Höhe reichen
const gebietInY = g => {
    const r = yRange();
    if (!r) return true;
    if (g.art === 'punkte') return g.punkte.some(p => inY(p.y));
    const tb = triggerBox(g);
    return !tb || yOverlap(tb.y1, tb.y2, r[0], r[1]);
};
const mapGebiete = () => state.welt.gebiete.filter(g => !g.vorlage && inDim(g.dimension) && gebietInY(g));

const mapPlans = () => {
    const r = yRange();
    return (state.welt.planung || []).filter(n => {
        if (!inDim(n.dim)) return false;
        const b = r && n.typ === 'zone' && zoneBox(n);
        return !b || yOverlap(b.y1, b.y2, r[0], r[1]);
    });
};
const mapPlatforms = () => state.bausteine.filter(b => b.typ === 'plattformen' && inDim(b.dimension));
const mapBorders = () => (mapUI.dim === 'minecraft:overworld' ? state.bausteine.filter(b => b.typ === 'weltgrenze') : []);

function selectAllVisible() {
    const refs = kartenDinge().hell.map(d => d.key);
    if (mapUI.layers.gebiete) mapGebiete().forEach(g => refs.push('g' + SEP + g.id));
    if (mapUI.layers.planung) mapPlans().forEach(n => refs.push('n' + SEP + n.id));
    mapUI.sel = new Set(refs);
    renderMapMain();
    renderMapInspector();
}

function mapContentBounds() {
    const pts = [];
    tagStand().dinge.forEach(d => { if (d.dim === mapUI.dim && inY(d.y)) pts.push([d.x, d.z]); });
    mapGebiete().forEach(g => { const b = triggerBox(g) || spawnBox(g); if (b) pts.push([b.x1, b.z1], [b.x2, b.z2]); });
    mapPlatforms().forEach(b => b.punkte.forEach(p => isNum(p.x) && pts.push([N(p.x), N(p.z)])));
    mapRaeume().forEach(r => { const b = raumBox(r); if (b) pts.push([b.x1, b.z1], [b.x2 + 1, b.z2 + 1]); });
    if (hatWelt()) pts.push([weltModell.x1, weltModell.z1], [weltModell.x2, weltModell.z2]);
    mapBorders().forEach(b => { if (isNum(b.start)) pts.push([N(b.mitte.x) - N(b.start) / 2, N(b.mitte.z) - N(b.start) / 2], [N(b.mitte.x) + N(b.start) / 2, N(b.mitte.z) + N(b.start) / 2]); });
    mapPlans().forEach(n => { const c = planCenter(n); if (c) pts.push([c.x, c.z]); });
    if (mapUI.layers.mobs) mapWuensche().forEach(w => pts.push([N(w.x), N(w.z)]));
    if (!pts.length) return { x: -128, z: -128, w: 256, h: 256 };
    let x1 = Infinity, x2 = -Infinity, z1 = Infinity, z2 = -Infinity;
    for (const [x, z] of pts) { x1 = Math.min(x1, x); x2 = Math.max(x2, x); z1 = Math.min(z1, z); z2 = Math.max(z2, z); }
    const pad = Math.max(16, (x2 - x1 + z2 - z1) * 0.025);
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
    if (!wrap || !wrap.isConnected || !wrap.clientWidth) return;
    if (!mapUI.vb) mapUI.vb = mapContentBounds();
    const vb = mapUI.vb;
    const W = wrap.clientWidth || 800;
    const H = Math.max(200, wrap.clientHeight);
    const ratio = W / H;
    if (vb.w / vb.h > ratio) { const nh = vb.w / ratio; vb.z -= (nh - vb.h) / 2; vb.h = nh; } else { const nw = vb.h * ratio; vb.x -= (nw - vb.w) / 2; vb.w = nw; }
    const u = vb.w / W;           // Welt-Einheiten pro Bildschirm-Pixel
    const root = svg('svg', { class: 'map-svg tool-' + mapUI.tool, width: W, height: H, viewBox: `${vb.x} ${vb.z} ${vb.w} ${vb.h}`, preserveAspectRatio: 'none' });
    const L = mapUI.layers;
    const welt = L.bild && hatWelt();
    if (L.gitter || !welt) root.append(gridLayer(vb, u));
    root.append(svg('g', { class: 'hoehen-layer' }, hoehenLayer(u)), ...overlayLayers(u));
    root.append(svg('g', { id: 'map-draft' }));
    const canvas = h('canvas', { class: 'map-canvas', id: 'map-canvas' });
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    wrap.replaceChildren(canvas, root, h('div', { class: 'map-coords' }), kartenLeer() || '');
    paintMapCanvas();
    attachMapEvents(wrap, root);
    drawDraft();
    railBald();
}

/* Weltbild der aktuellen Höhe (1 Pixel je Block) – je Schnitt einmal berechnet */
let mapBild = { key: null, canvas: null };
function weltBildCanvas() {
    const m = weltModell;
    if (!m || !hatWelt()) return null;
    const st = aktStufe();
    const schnitt = st.ebene === 'schicht' && st.schnitt != null ? st.schnitt : null;
    const tiefe = Math.max(1, +mapUI.tiefe || 16);
    const key = `${m.info.erstellt}|${m.x1}|${m.z1}|${schnitt}|${tiefe}|${mapUI.hoehenTon}`;
    if (mapBild.key === key) return mapBild.canvas;
    const b = wmBildCache(m, schnitt, tiefe);
    const c = mapBild.canvas || document.createElement('canvas');
    c.width = b.W; c.height = b.H;
    c.getContext('2d').putImageData(new ImageData(mapUI.hoehenTon ? wmHoehenTon(b, schnitt) : b.px, b.W, b.H), 0, 0);
    mapBild = { key, canvas: c };
    return c;
}
// Canvas unter dem SVG passend zum Ausschnitt malen (auch beim Zoomen und Verschieben)
function paintMapCanvas() {
    const cv = document.getElementById('map-canvas');
    if (!cv || !mapUI.vb) return;
    const vb = mapUI.vb, dpr = window.devicePixelRatio || 1;
    const W = parseFloat(cv.style.width) || cv.clientWidth, H = parseFloat(cv.style.height) || cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    const src = mapUI.layers.bild ? weltBildCanvas() : null;
    if (!src) { g.setTransform(cv.width / vb.w, 0, 0, cv.height / vb.h, -vb.x * cv.width / vb.w, -vb.z * cv.height / vb.h); biomeMalen(g); return; }
    const sx = cv.width / vb.w, sz = cv.height / vb.h;
    g.setTransform(sx, 0, 0, sz, -vb.x * sx, -vb.z * sz);
    g.imageSmoothingEnabled = false;
    g.globalAlpha = mapUI.bildDeckkraft / 100;
    g.drawImage(src, weltModell.x1, weltModell.z1);
    // Schleier, damit sich Dinge und Orte vom Gelände abheben
    g.globalAlpha = 1;
    g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--welt-schleier') || 'rgba(16,20,20,.38)';
    g.fillRect(weltModell.x1, weltModell.z1, src.width, src.height);
    hoehenKanten(g, vb, sx);
    biomeMalen(g);
}

// Noch nichts da: womit fängt man an?
function kartenLeer() {
    if (hatWelt() || tagStand().dinge.length || (state.welt.planung || []).length || state.welt.gebiete.length || state.welt.biome.length || state.welt.modell) return null;
    return h('div', { class: 'karte-leer' }, h('b', null, tr('Womit willst du anfangen?')),
        h('p', null, tr('Am schnellsten geht es mit dem Welt-Export aus dem Server-Panel: Er bringt die Welt, alle Truhen und alle Mobs mit.')),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;justify-content:center' },
            h('button', { class: 'btn btn-primary', onclick: pickWeltExport }, tr('Welt-Export laden …')),
            h('button', { class: 'btn', onclick: pickLootCsv }, tr('Loot-Stellen importieren (CSV) …')),
            h('button', { class: 'btn', onclick: () => { mapUI.als = 'zone'; setMapTool('rechteck'); } }, tr('Ort zeichnen'))));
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

    // Orte, die großen zuerst: Was innen liegt, liegt auch oben und lässt sich anklicken
    const orte = [], idx = tagStand().orte.idx;
    const ort = (key, g) => {
        const t = mapUI.licht && mapUI.licht !== '-' ? tagById(mapUI.licht) : null;
        g.classList.add('map-ort');
        if (mapUI.licht && !t?.orte.includes(key)) g.classList.add('blass');
        // Ein gewählter Ort liegt über denen, die an derselben Stelle darüber oder darunter liegen – aber unter dem, was in ihm liegt
        let vorn = 0;
        const o = idx.get(key);
        for (let e = o; e; e = idx.get(e.eltern)) if (isSel(e.key)) vorn = 1;
        orte.push({ g, vorn, groesse: o?.groesse || 0 });
    };

    // Bereiche und Wege
    if (L.planung) mapPlans().filter(n => n.typ !== 'notiz').forEach(n => {
        const r = 'n' + SEP + n.id;
        const cls = 'map-plan ' + n.typ + (isSel(r) ? ' sel' : '') + (n.typ === 'zone' && zoneHatHoehe(n) ? ' begrenzt' : '');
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
        const o = idx.get(r), c = planCenter(n), oben = o ? o.box.z1 : c.z;
        ort(r, svg('g', { class: cls, style: `--c:${n.farbe}`, 'data-ref': r }, shape, label(c.x, oben + 14 * u, n.text, 12),
            svg('title', null, [zoneName(n), o && ortHoeheText(o), ...ortTags(r).map(t => t.name)].filter(Boolean).join(' · '))));
    });

    // Räume
    if (L.raeume) for (const g of raumLayer(u, isSel, label)) ort(g.getAttribute('data-ref'), g);

    // Spawn-Gebiete
    if (L.gebiete) mapGebiete().forEach(g => {
        const tb = triggerBox(g);
        const r = 'g' + SEP + g.id;
        const grp = svg('g', { class: 'map-area' + (isSel(r) ? ' sel' : ''), style: `--c:${g.farbe}` });
        if (tb && L.ausloeser) grp.append(svg('rect', { x: tb.x1, y: tb.z1, width: tb.x2 - tb.x1 + 1, height: tb.z2 - tb.z1 + 1, class: 'trigger' }));
        if (g.art === 'kreis' && isNum(g.kreis.x) && isNum(g.kreis.r)) grp.append(svg('circle', { cx: N(g.kreis.x) + 0.5, cy: N(g.kreis.z) + 0.5, r: N(g.kreis.r), class: 'spawn', 'data-ref': r }));
        else if (g.art === 'rechteck') { const b = spawnBox(g); if (b) grp.append(svg('rect', { x: b.x1, y: b.z1, width: b.x2 - b.x1 + 1, height: b.z2 - b.z1 + 1, class: 'spawn', 'data-ref': r })); }
        else if (g.art === 'raum') (raumById(g.raum)?.quader || []).forEach(q => grp.append(svg('rect', { x: q.x1, y: q.z1, width: q.x2 - q.x1 + 1, height: q.z2 - q.z1 + 1, class: 'spawn raum', 'data-ref': r })));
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
        ort(r, grp);
    });
    out.push(...orte.sort((a, b) => a.vorn - b.vorn || b.groesse - a.groesse).map(x => x.g));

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

    // Loot-Stellen und gescannte Mobs (karte/dinge.js), darüber die neuen Mobs
    out.push(...dingeLayer(u, isSel, label));
    if (L.mobs) out.push(...wunschLayer(u, isSel, label));

    // Regeln (⚡ am Ort, Linien zu dem, worauf sie wirken)
    if (L.regeln) out.push(...regelLayer(u, isSel, label));

    // Notizen (ganz oben)
    if (L.planung) mapPlans().filter(n => n.typ === 'notiz').forEach(n => {
        const r = 'n' + SEP + n.id;
        out.push(svg('g', { class: 'map-note' + (isSel(r) ? ' sel' : ''), style: `--c:${n.farbe}`, 'data-ref': r },
            svg('circle', { cx: N(n.x), cy: N(n.z), r: 4 * u }),
            svg('text', { x: N(n.x) + 7 * u, y: N(n.z) + 4 * u, 'font-size': 12 * u, class: 'map-label' }, n.text || tr('Notiz'))));
    });

    // Warnungen der Prüfung
    if (L.pruefung) out.push(...pruefLayer(u));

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
    if (it.t === 'r' && o.quelle === 'hand' && o.quader.length === 1) return { form: 'rechteck', r: o.quader[0] };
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
    if (d?.linie) kids.push(svg('line', { x1: d.a.x, y1: d.a.z, x2: d.b.x, y2: d.b.z, class: 'map-measure' }));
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
    if (mapUI.schnitt) kids.push(...schnittAufKarte(u));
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
function attachMapEvents(wrap, root) {
    const vb = mapUI.vb;
    const coords = wrap.querySelector('.map-coords');
    const toWorld = ev => {
        const r = root.getBoundingClientRect();
        return { x: vb.x + (ev.clientX - r.left) / r.width * vb.w, z: vb.z + (ev.clientY - r.top) / r.height * vb.h };
    };
    const waehle = (keys, dazu) => { if (!dazu) mapUI.sel.clear(); keys.forEach(k => mapUI.sel.add(k)); drawMap(); renderMapInspector(); renderMapSide(); };
    const haufenAn = ev => { const g = ev.target.closest?.('[data-haufen]'); return g ? mapHaufen[+g.getAttribute('data-haufen')] : null; };
    const setVB = () => { root.setAttribute('viewBox', `${vb.x} ${vb.z} ${vb.w} ${vb.h}`); paintMapCanvas(); railBald(); };
    root.addEventListener('wheel', ev => {
        ev.preventDefault();
        const p = toWorld(ev);
        const f = Math.exp(ev.deltaY * 0.0015);
        vb.x = p.x - (p.x - vb.x) * f; vb.z = p.z - (p.z - vb.z) * f; vb.w *= f; vb.h *= f;
        setVB();
        clearTimeout(attachMapEvents.t);
        attachMapEvents.t = setTimeout(drawMap, 120);   // Größen der Punkte anpassen
    }, { passive: false });
    root.addEventListener('contextmenu', ev => {
        ev.preventDefault();
        if (mapUI.weg) { finishWeg(); return; }
        const X = ev.clientX, Y = ev.clientY, p = toWorld(ev), c = haufenAn(ev);
        const ref = ev.target.closest?.('[data-ref]')?.getAttribute('data-ref');
        if (c) { if (!c.dinge.every(d => mapUI.sel.has(d.key))) waehle(c.dinge.map(d => d.key)); dingMenue(X, Y); return; }
        if (!ref) { kartenMenue(X, Y, p); return; }
        if (mapDing(ref)) { if (!mapUI.sel.has(ref)) waehle([ref]); dingMenue(X, Y); return; }
        // im gewählten Ort gilt das Menü dem Ort, sonst der Stelle darunter (die Orte stehen mit darin)
        if (istFlaeche(ref)) { if (mapUI.sel.has(ref)) ortMenue(X, Y, ref); else kartenMenue(X, Y, p); return; }
        if (!mapUI.sel.has(ref)) waehle([ref]);
        elementMenue(X, Y, resolveRef(ref));
    });

    let drag = null;
    root.addEventListener('pointerdown', ev => {
        if (ev.button === 2) return;
        const p = toWorld(ev);
        const ref = ev.target.closest?.('[data-ref]')?.getAttribute('data-ref');
        const handle = ev.target.getAttribute?.('data-handle');
        try { root.setPointerCapture(ev.pointerId); } catch { /* z. B. simulierte Ereignisse */ }
        const base = { start: p, sx: ev.clientX, sy: ev.clientY, moved: false, vb0: { ...vb } };
        if (ev.button === 1 || mapUI.tool === 'hand' || mapUI.space) { drag = { ...base, kind: 'pan' }; return; }
        switch (mapUI.tool) {
            case 'auswahl': {
                if (handle) { drag = { ...base, kind: 'resize', handle, item: resolveRef([...mapUI.sel][0]), orig: null }; return; }
                const haufen = haufenAn(ev), was = ref && mapUI.sel.has(ref), dazu = ev.shiftKey || ev.metaKey || ev.ctrlKey;
                // Häufchen und noch nicht gewählte Flächen: Klick wählt, Ziehen zieht einen Auswahl-Rahmen auf
                if (haufen || (ref && istFlaeche(ref) && !was)) {
                    drag = { ...base, kind: mapUI.form === 'lasso' ? 'lasso' : 'band', add: dazu, klick: haufen ? haufen.dinge.map(d => d.key) : [ref] };
                    if (drag.kind === 'lasso') mapDraft = { lasso: [p] };
                    return;
                }
                if (ref) {
                    if (dazu) { was ? mapUI.sel.delete(ref) : mapUI.sel.add(ref); drawMap(); renderMapInspector(); drag = null; return; }
                    if (!was) waehle([ref]);
                    const items = selItems();
                    drag = { ...base, kind: items.every(movable) ? 'move' : 'click', ref, was, items, orig: null };
                    return;
                }
                drag = { ...base, kind: mapUI.form === 'lasso' ? 'lasso' : 'band', add: ev.shiftKey || ev.metaKey || ev.ctrlKey };
                if (drag.kind === 'lasso') mapDraft = { lasso: [p] };
                return;
            }
            case 'rechteck': case 'kreis':
                drag = { ...base, kind: 'shape' };
                mapDraft = { shape: mapUI.tool, a: p, b: p };
                drawDraft();
                return;
            case 'raum':
                if (mapUI.raumModus === 'fuellen') { drag = { ...base, kind: 'click' }; return; }
                drag = { ...base, kind: mapUI.raumModus === 'teilen' ? 'linie' : 'shape' };
                mapDraft = mapUI.raumModus === 'teilen' ? { linie: true, a: p, b: p } : { shape: 'rechteck', a: p, b: p };
                drawDraft();
                return;
            case 'schnitt':
                drag = { ...base, kind: 'linie' };
                mapDraft = { linie: true, a: p, b: p };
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
        coords.textContent = `X ${Math.floor(p.x)} · Z ${Math.floor(p.z)}`;
        if (hatWelt()) zeigeHoehe(coords, p);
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
            case 'shape': case 'linie': mapDraft.b = p; drawDraft(); return;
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
            case 'band': case 'lasso': {
                const draft = mapDraft;
                mapDraft = null;
                if (!d.moved) {
                    // Umschalt-Klick auf ein ganz gewähltes Häufchen nimmt es wieder heraus
                    if (d.add && d.klick?.every(k => mapUI.sel.has(k))) { d.klick.forEach(k => mapUI.sel.delete(k)); waehle([], true); } else waehle(d.klick || [], d.add);
                    return;
                }
                const inside = d.kind === 'band'
                    ? (q => q.x >= Math.min(d.start.x, p.x) && q.x <= Math.max(d.start.x, p.x) && q.z >= Math.min(d.start.z, p.z) && q.z <= Math.max(d.start.z, p.z))
                    : (q => pointInPoly(q, draft.lasso));
                if (!d.add) mapUI.sel.clear();
                selectableItems().forEach(it => { const a = anchorOf(it); if (a && inside(a)) mapUI.sel.add(refOf(it)); });
                drawMap();
                renderMapInspector();
                renderMapSide();
                return;
            }
            case 'move':
                if (d.orig) {
                    // neue Schlüssel (Koordinaten der Loot-Stellen haben sich geändert)
                    mapUI.sel = new Set(d.items.map(refOf));
                    if (hatWelt()) d.items.filter(it => it.t === 'r').forEach(it => raumPlaetzeNeu(weltModell, it.obj));
                    d.items.filter(it => it.t === 'n' && it.obj.typ === 'zone').forEach(it => zonePlaetzeNeu(it.obj));
                    mapCommit();
                } else if (d.was && mapUI.sel.size > 1) { mapUI.sel = new Set([d.ref]); drawMap(); renderMapInspector(); }
                return;
            case 'resize':
                if (d.orig && d.item?.t === 'r') raumHandNeu(d.item.obj);
                else if (d.orig) { if (d.item?.t === 'n') zonePlaetzeNeu(d.item.obj); mapCommit(); }
                return;
            case 'click':
                if (d.moved) return;
                if (d.ref && d.was && mapUI.sel.size > 1) { mapUI.sel = new Set([d.ref]); drawMap(); renderMapInspector(); }
                if (mapUI.tool !== 'auswahl') toolClick(p, ev);
                return;
            case 'shape': {
                mapDraft = null;
                if (!d.moved) { drawDraft(); return; }
                if (mapUI.tool === 'raum') { drawDraft(); raumRechteck(normRect(d.start, p)); return; }
                createShape(d.start, p);
                return;
            }
            case 'linie':
                mapDraft = null;
                drawDraft();
                if (d.moved) { if (mapUI.tool === 'schnitt') schnittLinie(d.start, p); else raumLinie(d.start, p); }
                return;
            case 'mess': renderMapMain(); return;
        }
    });
    root.addEventListener('dblclick', ev => {
        if (mapUI.tool === 'weg' && mapUI.weg) { ev.preventDefault(); finishWeg(); return; }
        const c = mapUI.tool === 'auswahl' && haufenAn(ev);
        if (c) karteHinZu(c.dinge);
    });
}

const istFlaeche = ref => { const it = resolveRef(ref); return !!it && (it.t === 'r' || it.t === 'g' || (it.t === 'n' && it.obj.typ === 'zone')); };
// Alles, was sich mit Rechteck/Lasso wählen lässt (sichtbare Ebenen)
function selectableItems() {
    const out = [];
    const L = mapUI.layers;
    kartenDinge().hell.forEach(d => out.push({ t: d.k === 'mob' ? 'm' : 'l', obj: d.obj }));
    if (L.gebiete) mapGebiete().forEach(g => {
        if (g.art === 'punkte') g.punkte.forEach((p, i) => { if (inY(p.y)) out.push({ t: 'sp', obj: g, i }); });
        else out.push({ t: 'g', obj: g });
    });
    if (L.plattformen) mapPlatforms().forEach(b => b.punkte.forEach((p, i) => { if (inY(p.y)) out.push({ t: 'p', obj: b, i }); }));
    if (L.planung) mapPlans().forEach(n => out.push({ t: 'n', obj: n }));
    if (L.raeume) mapRaeume().forEach(r => out.push({ t: 'r', obj: r }));
    if (L.regeln) mapRegeln().forEach(r => out.push({ t: 'e', obj: r }));
    if (L.mobs) mapWuensche().forEach(w => out.push({ t: 'mw', obj: w }));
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
            break;
        case 'e': Object.assign(x.ort.punkt, { x: addN(o.ort.punkt.x, dx), z: addN(o.ort.punkt.z, dz) }); break;
        case 'mw': x.x = addN(o.x, dx); x.z = addN(o.z, dz); break;
        case 'sp': case 'p': { const p = x.punkte[it.i], q = o.punkte[it.i]; p.x = addN(q.x, dx); p.z = addN(q.z, dz); break; }
        case 'w': x.mitte.x = addN(o.mitte.x, dx); x.mitte.z = addN(o.mitte.z, dz); break;
        case 'r':
            x.quader.forEach((q, i) => Object.assign(q, { x1: o.quader[i].x1 + dx, x2: o.quader[i].x2 + dx, z1: o.quader[i].z1 + dz, z2: o.quader[i].z2 + dz }));
            x.plaetze = o.plaetze.map(([px, py, pz]) => [px + dx, py, pz + dz]);
            break;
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

// Höhe und Block unter der Maus an die Koordinaten hängen
function zeigeHoehe(el, p) {
    const x = Math.floor(p.x), z = Math.floor(p.z), st = aktStufe();
    const info = wmInfo(weltModell, x, z, st.ebene === 'schicht' ? st.schnitt : null);
    if (!info) return;
    const teile = [`X ${x} · Z ${z}`];
    if (info.fels) teile.push(tr('im Fels'));
    if (info.boden != null) teile.push(tr`Boden Y ${info.boden}` + (info.block ? ` (${itemName(info.block)})` : ''));
    if (info.gelaende != null && info.gelaende !== info.boden) teile.push(tr`Gelände Y ${info.gelaende}`);
    const biom = biomBei(x, z);
    if (biom) teile.push(biomName(biom));
    el.textContent = teile.join(' · ');
}
// Y für einen neuen Punkt: aus dem Weltmodell (Boden + 1 unter der Schnitthöhe, zwei Blöcke frei), sonst das Feld
function punktY(x, z) {
    if (mapUI.yAuto && hatWelt()) {
        const st = aktStufe();
        const y = wmStehY(weltModell, x, z, st.ebene === 'schicht' ? st.schnitt : null);
        if (y != null) return y;
    }
    return Math.round(num(mapUI.y, 64));
}

// Klick mit Punkt-, Weg- oder Notiz-Werkzeug
function toolClick(p) {
    const pt = { x: Math.floor(p.x), y: Math.round(num(mapUI.y, 64)), z: Math.floor(p.z) };
    if (mapUI.tool === 'punkt') pt.y = punktY(pt.x, pt.z);
    if (mapUI.tool === 'weg') {
        if (!mapUI.weg) mapUI.weg = { punkte: [] };
        mapUI.weg.punkte.push({ x: pt.x + 0.5, z: pt.z + 0.5 });
        drawDraft();
        renderMapOptionen();
        return;
    }
    if (mapUI.tool === 'notiz') {
        const n = newPlanItem('notiz', { x: pt.x + 0.5, z: pt.z + 0.5 });
        mapEdit(() => { state.welt.planung.push(n); mapUI.sel = new Set(['n' + SEP + n.id]); });
        setTimeout(() => $('#map-inspector input[type=text]')?.focus(), 30);
        return;
    }
    if (mapUI.tool === 'raum') { raumKlick(pt); return; }
    if (mapUI.tool === 'regel') { regelKlick(pt); return; }
    if (mapUI.tool === 'mob') { mobKlick(pt); return; }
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
        const s = { dimension: mapUI.dim, ...pt, block: ART_BLOCK[mapUI.lootArt], gruppe: mapUI.lootArt, plaetze: '', inhalt: '', name: '', uuid: '', kategorie: '', status: '', manuell: true, ...(tagById(mapUI.lootTag) ? { tags: [mapUI.lootTag] } : {}) };
        mapEdit(() => { state.welt.lootStellen.push(s); mapUI.sel = new Set(['l' + SEP + key]); });
        toast(tr`${LOOT_ARTS[mapUI.lootArt].label} bei ${pt.x} ${pt.y} ${pt.z} gesetzt`);
        return;
    }
    let target = mapUI.punktAls === 'spawn' ? gebietById(mapUI.punktZiel) : null;
    if (!target && mapUI.punktAls === 'spawn') { toast(tr('Erst ein Spawn-Gebiet mit festen Punkten anlegen')); return; }
    mapEdit(() => {
        target ||= plattformZiel();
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
        const [yVon, yBis] = zoneHoeheVorschlag(kreis ? { x1: c.x - rad, x2: c.x + rad, z1: c.z - rad, z2: c.z + rad } : r);
        const n = newPlanItem('zone', { ...(kreis ? { form: 'kreis', x: c.x, z: c.z, r: rad } : { form: 'rechteck', ...r }), yVon, yBis, farbe: TAG_FARBEN[state.welt.planung.length % TAG_FARBEN.length] });
        zonePlaetzeNeu(n);
        mapEdit(() => { state.welt.planung.push(n); mapUI.sel = new Set(['n' + SEP + n.id]); });
        setMapTool('auswahl');
        setTimeout(() => $('#map-inspector input[type=text]')?.focus(), 30);
        return;
    }
    const list = state.welt.gebiete;
    const g = newGebiet(tr`Gebiet ${list.length + 1}`);
    g.id = uniqueId(list, g.name);
    g.farbe = AREA_COLORS[list.length % AREA_COLORS.length];
    g.dimension = mapUI.dim;
    if (kreis) { g.art = 'kreis'; g.kreis = { x: c.x, z: c.z, r: rad }; } else { g.art = 'rechteck'; g.rechteck = { ...r }; }
    mapEdit(() => { list.push(g); regelFuerGebiet(g); mapUI.sel = new Set(['g' + SEP + g.id]); });
    toast(tr`Spawn-Gebiet „${g.name}“ angelegt, dazu die Regel „wer den Bereich betritt, startet die Wellen“. Die Wellen stellst du rechts über „Wellen bearbeiten“ ein.`);
}

/* ---------- Löschen ---------- */
function deleteSelection() {
    const items = selItems().filter(deletable);
    if (!items.length) return;
    const csv = items.filter(it => it.t === 'l' && !it.obj.manuell);
    const areas = items.filter(it => it.t === 'g');
    const rooms = items.filter(it => it.t === 'r');
    const nutzer = [...rooms.flatMap(it => raumBenutzer(it.obj)), ...areas.flatMap(it => gebietBenutzer(it.obj).map(r => tr`Regel „${regelName(r)}“`)),
        ...items.filter(it => it.t === 'n').flatMap(it => state.regeln.filter(r => r.ort.art === 'zone' && r.ort.zone === it.obj.id).map(r => tr`Regel „${regelName(r)}“`)),
        ...items.filter(it => it.t === 'b').flatMap(it => state.regeln.filter(r => r.ort.art === 'biom' && r.ort.biom === it.obj.id).map(r => tr`Regel „${regelName(r)}“`))];
    const regeln = items.filter(it => it.t === 'e');
    let msg = tr`${items.length} ${items.length === 1 ? tr('Element') : tr('Elemente')} löschen?`;
    if (areas.length) msg += '\n\n' + tr`Darunter Spawn-Gebiete mit allen Wellen: ${areas.map(it => it.obj.name).join(', ')}`;
    if (nutzer.length) msg += '\n\n' + tr`Das wird noch gebraucht von: ${nutzer.join(', ')}`;
    if (csv.length) msg += '\n\n' + tr`${csv.length} Loot-Stellen stammen aus der CSV – sie werden ausgeblendet statt gelöscht (beim nächsten Import kämen sie sonst wieder).`;
    if ((items.length > 1 || areas.length || nutzer.length) && !confirm(msg)) return;
    mapEdit(() => {
        const w = state.welt;
        csv.forEach(it => setSpotHidden(it.obj, true));
        const del = new Set(items.filter(it => it.t === 'l' && it.obj.manuell).map(it => it.obj));
        w.lootStellen = w.lootStellen.filter(s => !del.has(s));
        const g = new Set(areas.map(it => it.obj));
        w.gebiete = w.gebiete.filter(x => !g.has(x));
        const n = new Set(items.filter(it => it.t === 'n').map(it => it.obj));
        w.planung = w.planung.filter(x => !n.has(x));
        ortVerweise(new Set(items.filter(it => ['g', 'n', 'r', 'b'].includes(it.t)).map(refOf)));
        const rr = new Set(rooms.map(it => it.obj));
        w.raeume = w.raeume.filter(x => !rr.has(x));
        const bi = new Set(items.filter(it => it.t === 'b').map(it => it.obj));
        w.biome = w.biome.filter(x => !bi.has(x));
        const re = new Set(regeln.map(it => it.obj));
        state.regeln = state.regeln.filter(x => !re.has(x));
        const mw = new Set(items.filter(it => it.t === 'mw').map(it => it.obj));
        if (mw.size) mobplan().wunsch = mobplan().wunsch.filter(x => !mw.has(x));
        // Punkte: von hinten löschen, damit die Nummern stimmen
        items.filter(it => it.t === 'sp' || it.t === 'p').sort((a, b) => b.i - a.i).forEach(it => it.obj.punkte.splice(it.i, 1));
        mapUI.sel.clear();
    });
    melde(csv.length ? tr`${csv.length} Loot-Stellen ausgeblendet` : tr`${items.length} ${items.length === 1 ? tr('Element') : tr('Elemente')} gelöscht`);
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
    const i = st.findIndex(x => x.ebene === 'schicht' && (x.schnitt != null ? x.schnitt === N(s.y) + 1 : N(s.y) >= x.y_unten && N(s.y) <= x.y_oben));
    if (i > 0) setTimeout(() => setStufe(i), 0);
}

function renderMapInspector() {
    const el = $('#map-inspector');
    if (!el) return;
    // Aufgeklapptes und Rollstand derselben Auswahl behalten
    const rollt = el.scrollTop, offen = [...el.querySelectorAll('details[open] > summary')].map(s => s.textContent);
    const items = selItems();
    if (items.length !== mapUI.sel.size) mapUI.sel = new Set(items.map(refOf));
    schichtZurAuswahl();
    const zu = () => { mapUI.sel.clear(); drawMap(); renderMapInspector(); renderMapSide(); renderListe(); drawSchnitt(); };
    const head = (title, sub, bild = null) => h('div', { class: 'insp-head' }, bild, h('div', null, h('h2', null, title), sub ? h('div', { class: 'hint' }, sub) : null),
        h('button', { type: 'button', class: 'zu', title: tr('Auswahl aufheben (Esc)'), 'aria-label': tr('Auswahl aufheben'), onclick: zu }, '×'));
    $('#map-main').classList.toggle('voll', !items.length);
    railSichtbar($('#height-rail .rail-liste')?.scrollTop || 0);   // der Regler ist jetzt höher oder niedriger
    if (!items.length) { el.replaceChildren(); return; }
    const it = items[0], stand = items.length > 1 ? 'viele' : refOf(it);
    if (items.length > 1) el.replaceChildren(h('div', { class: 'insp' }, multiInspector(items, head)));
    else el.replaceChildren(h('div', { class: 'insp' }, pruefInspector(refOf(it)), ({ l: spotInspector, g: gebietInspector, sp: pointInspector, p: pointInspector, w: borderInspector, n: planInspector, r: raumInspector, b: biomInspector, e: regelInspector, m: mobInspector, mw: wunschInspector }[it.t])(it, head)));
    if (el.dataset.stand === stand) {
        el.querySelectorAll('details > summary').forEach(s => { if (offen.includes(s.textContent)) s.parentElement.open = true; });
        el.scrollTop = rollt;
    }
    el.dataset.stand = stand;
}

function delBtn(label = tr('Löschen')) {
    return h('button', { class: 'btn btn-small btn-danger', onclick: deleteSelection }, '🗑 ' + label);
}
const coordRow = (obj, keys, ch = inspChange) => h('div', { class: 'range-input' }, keys.map(k => [h('span', null, k.toUpperCase().replace(/\d/, '')), numInput(obj, k, { step: 1, width: 74, ch })]));

function spotInspector(it, head) {
    const s = it.obj, d = mapDing(refOf(it));
    const hidden = s.ausgeblendet === true;
    const reselect = () => { mapUI.sel = new Set(['l' + SEP + Csv.key(s)]); };
    return [
        head(dingName(d), `${LOOT_ARTS[d.art].label} · ${s.x} / ${s.y} / ${s.z}`, icon(spotItem(s))),
        tagLeiste([d]),
        dingFolgeBlock(d),
        h('details', { open: s.manuell || null }, h('summary', null, tr('Details')),
            field(tr('Eigener Name'), textInput(s, 'name', { ch: inspChange, placeholder: tr('optional') })),
            s.manuell ? field(tr('Art'), selectInput(s, 'gruppe', Object.entries(LOOT_ARTS).filter(([k]) => ART_BLOCK[k]).map(([k, a]) => [k, a.label]), { ch: () => { mapPushUndo(); s.block = ART_BLOCK[s.gruppe]; mapCommit(); }, style: 'width:100%' })) : null,
            s.manuell ? field(tr('Position'), h('div', { class: 'range-input' }, ['x', 'y', 'z'].map(k => [h('span', null, k.toUpperCase()), numInput(s, k, { step: 1, width: 62, ch: () => {} })]),
                h('button', { class: 'btn btn-small', onclick: () => { mapPushUndo(); ['x', 'y', 'z'].forEach(k => { s[k] = Math.floor(num(s[k], 0)); }); reselect(); mapCommit(); } }, tr('Übernehmen'))), tr('Ziehen auf der Karte geht auch.')) : null,
            h('div', { class: 'hint' }, [s.manuell ? tr('Auf der Karte gesetzt') : tr('Aus der CSV'), tr`${spotSlots(s)} Plätze`, s.inhalt !== '' && s.inhalt != null ? tr`beim Scan ${s.inhalt} belegt` : '',
                s.facing ? tr`schaut nach ${facingLabel(s.facing)}` : '', s.status === 'neu' ? tr('neu seit dem letzten Import') : s.status === 'weg' ? tr('beim letzten Import verschwunden') : s.fehlt ? tr('fehlt in der Welt, wird beim Rundenstart wieder aufgestellt') : '', s.uuid ? `UUID ${s.uuid.slice(0, 8)}…` : ''].filter(Boolean).join(' · '))),
        h('div', { class: 'knoepfe' },
            h('button', { class: 'btn btn-small', title: tr('Ausgeblendete Stellen werden nie befüllt'), onclick: () => dingeAusblenden([d], !hidden) }, hidden ? tr('Wieder einblenden') : tr('Ausblenden')),
            istFehlend(s) ? h('button', { class: 'btn btn-small', onclick: () => fehlendeFragen([s]) }, tr('Fehlt: entscheiden …')) : null,
            s.manuell ? delBtn() : null)
    ];
}

function gebietInspector(it, head) {
    const g = it.obj;
    const shape = g.art === 'rechteck' ? coordRow(g.rechteck, ['x1', 'z1', 'x2', 'z2']) : g.art === 'kreis' ? coordRow(g.kreis, ['x', 'z', 'r']) : null;
    return [
        head(g.name || g.id, [tr('Spawn-Gebiet'), gebietSummary(g)].join(' · '), h('span', { class: 'farbe', style: `--c:${g.farbe};margin-top:4px` })),
        g.art === 'raum' ? null : ortTeil('g' + SEP + g.id),
        h('details', { open: true }, h('summary', null, tr('Name, Lage und Höhe')),
        field(tr('Name'), textInput(g, 'name', { ch: inspChange })),
        g.vorlage || g.art === 'raum' ? null : ortsnameFeld(g, inspChange),
        field(tr('Farbe'), h('input', { type: 'color', class: 'color-input', value: g.farbe, oninput: ev => { g.farbe = ev.target.value; inspChange(); } })),
        field(tr('Form'), h('span', null, { punkte: tr('Feste Spawnpunkte'), rechteck: tr('Fläche: Rechteck'), kreis: tr('Fläche: Kreis'), raum: tr('Im Raum') }[g.art])),
        shape ? field(g.art === 'kreis' ? tr('Mitte und Radius') : tr('Ecken'), shape, tr('Auf der Karte: ziehen zum Verschieben, Griffe zum Anpassen.')) : null,
        g.art === 'punkte' ? h('div', { class: 'hint' }, tr`${g.punkte.length} Spawnpunkte – neue setzt du mit dem Punkt-Werkzeug („Spawnpunkt“).`) : null,
        g.art === 'raum' ? null : field(tr('Höhe'), h('div', { class: 'range-input' }, numInput(g.ausloeser, 'yVon', { step: 1, width: 74, ch: inspChange, placeholder: tr('unten') }), h('span', null, tr('bis')), numInput(g.ausloeser, 'yBis', { step: 1, width: 74, ch: inspChange, placeholder: tr('oben') })),
            tr('Nur wer in dieser Höhe ist, löst das Gebiet aus. Leer heißt: ganze Höhe.')),
        field(tr('Rand des Auslöse-Bereichs'), numInput(g.ausloeser, 'rand', { min: 0, step: 1, width: 80, ch: inspChange }), tr('Blöcke um das Gebiet (gestrichelt)'))),
        h('div', { class: 'knoepfe' },
            h('button', { class: 'btn btn-small btn-primary', onclick: () => openGebietEditor(g.id) }, tr('Wellen bearbeiten')),
            h('button', { class: 'btn btn-small', title: tr('Regel mit dem Bereich dieses Gebiets als Ort anlegen'), onclick: () => regelAmOrt({ art: 'gebiet', gebiet: g.id }, g.name) }, tr('Regel hier')),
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
            isPlat ? h('button', { class: 'btn btn-small', onclick: () => { state.currentBlock = it.obj.id; showView('blocks'); } }, tr('Baustein öffnen'))
                : h('button', { class: 'btn btn-small', onclick: () => openGebietEditor(it.obj.id) }, tr('Gebiet öffnen')),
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
        h('button', { class: 'btn btn-small', style: 'margin-top:12px', onclick: () => { state.currentBlock = b.id; showView('blocks'); } }, tr('Baustein öffnen'))
    ];
}

function planInspector(it, head) {
    const n = it.obj;
    if (n.typ === 'zone') return zoneInspector(it, head);
    const title = { weg: tr('Weg'), notiz: tr('Notiz') }[n.typ];
    const len = n.typ === 'weg' ? Math.round(n.punkte.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - n.punkte[i].x, p.z - n.punkte[i].z), 0)) : 0;
    return [
        head(title, tr('Nur zur Planung – kommt nicht ins Datapack')),
        field(n.typ === 'notiz' ? tr('Text') : tr('Beschriftung'), textInput(n, 'text', { ch: inspChange, placeholder: n.typ === 'notiz' ? tr('z. B. Hier kommt die Brücke hin') : tr('optional') })),
        field(tr('Farbe'), h('input', { type: 'color', class: 'color-input', value: n.farbe, oninput: ev => { n.farbe = ev.target.value; inspChange(); } })),
        n.typ === 'weg' ? h('div', { class: 'hint' }, tr`${n.punkte.length} Punkte · etwa ${len} Blöcke lang`) : null,
        n.typ === 'notiz' ? field(tr('Position'), coordRow(n, ['x', 'z'])) : null,
        h('div', { style: 'margin-top:12px' }, delBtn())
    ];
}

// Aus einem Bereich ein Spawn-Gebiet machen. dazu = der Bereich bleibt, das Gebiet kommt in dieselbe Fläche
function zoneToGebiet(n, dazu = false) {
    const list = state.welt.gebiete;
    const g = newGebiet(n.text || tr`Gebiet ${list.length + 1}`);
    g.id = uniqueId(list, g.name);
    g.farbe = AREA_COLORS[list.length % AREA_COLORS.length];
    g.dimension = n.dim;
    if (n.form === 'kreis') { g.art = 'kreis'; g.kreis = { x: N(n.x), z: N(n.z), r: N(n.r) }; } else { g.art = 'rechteck'; g.rechteck = { x1: N(n.x1), z1: N(n.z1), x2: N(n.x2), z2: N(n.z2) }; }
    Object.assign(g.ausloeser, { yVon: n.yVon ?? '', yBis: n.yBis ?? '' });
    if (n.plaetze?.length) g.plaetze = clone(n.plaetze);
    mapEdit(() => {
        list.push(g);
        if (dazu) regelFuerGebiet(g);
        else {
            state.welt.planung = state.welt.planung.filter(x => x !== n);
            // Regeln, Tags und Filter an diesem Bereich gelten jetzt für das Gebiet
            for (const r of state.regeln) if (r.ort.art === 'zone' && r.ort.zone === n.id) Object.assign(r.ort, { art: 'gebiet', gebiet: g.id });
            ortVerweise(new Set(['n' + SEP + n.id]), 'g' + SEP + g.id);
        }
        mapUI.sel = new Set(['g' + SEP + g.id]);
    });
    if (dazu) openGebietEditor(g.id);
}

function multiInspector(items, head) {
    const dinge = wahlDinge(), loot = dinge.filter(d => d.k === 'loot');
    const counts = {};
    items.forEach(it => { counts[it.t] = (counts[it.t] || 0) + 1; });
    const names = { l: tr('Loot-Stellen'), g: tr('Spawn-Gebiete'), sp: tr('Spawnpunkte'), p: tr('Startplattformen'), w: tr('Weltgrenzen'), n: tr('Bereiche und Notizen'), r: tr('Räume'), e: tr('Regeln'), m: tr('Mobs'), mw: tr('neue Mobs') };
    const eins = { l: tr('Loot-Stelle'), g: tr('Spawn-Gebiet'), sp: tr('Spawnpunkt'), p: tr('Startplattform'), w: tr('Weltgrenze'), n: tr('Bereich'), r: tr('Raum'), e: tr('Regel'), m: tr('Mob'), mw: tr('neuer Mob') };
    const raeume = items.filter(it => it.t === 'r').map(it => it.obj), orte = items.filter(it => istFlaeche(refOf(it))).map(refOf);
    const arten = new Map();
    dinge.forEach(d => arten.set(d.art, (arten.get(d.art) || 0) + 1));
    const keepOnly = pred => { mapUI.sel = new Set(items.filter(pred).map(refOf)); renderMapView(); };
    const folgen = new Map();
    loot.forEach(d => { const t = folgeText(d); folgen.set(t, (folgen.get(t) || 0) + 1); });
    return [
        head(tr`${nf(items.length)} ausgewählt`, Object.entries(counts).map(([t, n]) => `${nf(n)} ${n === 1 ? eins[t] : names[t]}`).join(' · ')),
        dinge.length ? tagLeiste(dinge) : null,
        loot.length ? h('div', { class: 'folge' }, folgeZeile(tr('Bekommt'), h('div', null, [...folgen].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, n]) => h('div', { class: 'row' }, h('span', { style: 'flex:1;min-width:0' }, t), h('span', { class: 'zahl muted' }, nf(n))))))) : null,
        orte.length > 1 ? h('div', { class: 'knoepfe' }, h('button', { class: 'btn btn-small btn-primary', onclick: ev => menueAn(ev.currentTarget, tagWahl(t => { mapEdit(() => orte.forEach(k => ortTagSetzen(k, t.id, true))); melde(tr`Tag „${t.name}“ an ${orte.length} Orten`); })) }, tr`Tag an ${orte.length} Orte`),
            raeume.length > 1 ? h('button', { class: 'btn btn-small', title: tr('Alle gewählten Räume zu einem machen (Name und ID vom ersten)'), onclick: () => raeumeZusammenfassen(raeume) }, tr('Zu einem Raum zusammenfassen')) : null) : null,
        arten.size > 1 || Object.keys(counts).length > 1 ? h('details', { open: true }, h('summary', null, tr('Auswahl eingrenzen')),
            Object.keys(counts).length > 1 ? Object.entries(counts).map(([t, n]) => h('button', { class: 'zeile', onclick: () => keepOnly(it => it.t === t) }, h('span', { class: 'z-name' }, tr`nur ${names[t]}`), h('span', { class: 'zahl' }, nf(n)))) : null,
            arten.size > 1 ? [...arten].sort((a, b) => b[1] - a[1]).map(([a, n]) => h('button', { class: 'zeile', onclick: () => karteWaehlen(dinge.filter(d => d.art === a).map(d => d.key), false) },
                icon(a.startsWith('mob:') ? dingIcon(dinge.find(d => d.art === a)) : LOOT_ARTS[a].icon), h('span', { class: 'z-name' }, tr`nur ${artLabel(a)}`), h('span', { class: 'zahl' }, nf(n)))) : null) : null,
        mobMulti(items),
        h('div', { class: 'knoepfe' },
            dinge.length ? h('button', { class: 'btn btn-small', onclick: () => dingeAusblenden(dinge, true) }, tr('Ausblenden')) : null,
            dinge.some(d => (d.k === 'mob' ? mobVersteckt(d.obj) : d.obj.ausgeblendet === true)) ? h('button', { class: 'btn btn-small', onclick: () => dingeAusblenden(dinge, false) }, tr('Einblenden')) : null,
            loot.length ? h('button', { class: 'btn btn-small', title: tr('Alle sichtbaren Loot-Stellen derselben Arten dazunehmen'), onclick: () => {
                kartenDinge().hell.filter(d => d.k === 'loot' && arten.has(d.art)).forEach(d => mapUI.sel.add(d.key));
                renderMapView();
            } }, tr('Gleiche Art überall')) : null,
            items.some(it => deletable(it) && !(it.t === 'l' && !it.obj.manuell)) ? delBtn(tr('Auswahl löschen')) : null)
    ];
}

// Menü für alles, was kein Ding und kein Ort ist
function elementMenue(X, Y, it) {
    if (!it) return;
    const o = it.obj, name = { e: () => regelName(o), p: () => tr`Startplattform ${it.i + 1}`, sp: () => tr`Spawnpunkt ${it.i + 1}`, w: () => tr('Weltgrenze'), mw: () => wunschName(o), n: () => o.text || (o.typ === 'weg' ? tr('Weg') : tr('Notiz')) }[it.t]?.() || '';
    menue(X, Y, [
        it.t === 'e' ? { text: tr('Aktiv'), haken: o.an, tun: () => mapEdit(() => { o.an = !o.an; }) } : null,
        it.t === 'e' ? { text: tr('In der Runde zeigen'), tun: () => openRegel(o.id) } : null,
        it.t === 'p' || it.t === 'w' ? { text: tr('Baustein öffnen'), tun: () => { state.currentBlock = o.id; showView('blocks'); } } : null,
        it.t === 'sp' ? { text: tr('Wellen bearbeiten'), tun: () => openGebietEditor(o.id) } : null,
        deletable(it) ? { text: tr('Löschen'), rot: true, rechts: tr('Entf'), tun: deleteSelection } : null
    ], [h('b', null, name)]);
}

// Im Mob-Scan stehen oft unsichtbare Rüstungsständer als Startmarken (Tags spawn_1, spawn_2 …): als Startplattformen übernehmen
const spawnMarken = () => (typeof weltEntities !== 'undefined' && weltEntities || []).filter(e => (e.tags || []).some(t => /^spawn(_|$)|spawn_?point/i.test(t)));
function spawnMarkenKnopf() {
    const l = spawnMarken();
    if (!l.length) return null;
    return h('button', { class: 'btn btn-small', title: tr('Im Mob-Scan stehen unsichtbare Markierungen mit Tags wie spawn_1'), onclick: () => {
        const nr = e => Number(((e.tags || []).join(' ').match(/spawn_(\d+)/) || [])[1] || 1e6);
        let neu = 0;
        mapEdit(() => {
            const b = plattformZiel();
            for (const e of [...l].sort((a, c) => nr(a) - nr(c))) {
                const p = { x: Math.floor(e.x), y: Math.floor(e.y), z: Math.floor(e.z), team: '' };
                if (!b.punkte.some(q => +q.x === p.x && +q.y === p.y && +q.z === p.z)) { b.punkte.push(p); neu++; }
            }
        });
        renderMapMain();
        melde(tr`${neu} Startplattformen übernommen`);
    } }, tr`${l.length} Startmarken aus dem Scan übernehmen`);
}

/* ---------- Tastatur ---------- */
function mapKeys(ev) {
    if (currentView() !== 'map' || $('#modal-root').children.length) return;
    const tag = (ev.target.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag) || ev.target.isContentEditable) return;
    const mod = ev.metaKey || ev.ctrlKey;
    if (ev.type === 'keyup') { if (ev.code === 'Space') { mapUI.space = false; $('#map-wrap')?.classList.remove('panning'); } return; }
    if (ev.code === 'Space') { mapUI.space = true; $('#map-wrap')?.classList.add('panning'); ev.preventDefault(); return; }
    if (ev.target.closest?.('.menue,.befehl')) return;
    if (mod && ev.key.toLowerCase() === 'a') { ev.preventDefault(); selectAllVisible(); return; }
    if (mod) return;
    if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); deleteSelection(); return; }
    if (ev.key === 'Escape') {
        if (mapUI.weg) { mapUI.weg = null; renderMapMain(); return; }
        // erst das Werkzeug weglegen, dann Seitenansicht und Auswahl, zuletzt die Hervorhebung
        if (!['auswahl', 'hand'].includes(mapUI.tool)) { setMapTool('auswahl'); return; }
        if (mapUI.sel.size) mapUI.sel.clear(); else if (mapUI.schnitt) mapUI.schnitt = null; else mapUI.licht = null;
        renderMapView(); return;
    }
    if (ev.key === 'Enter' && mapUI.weg) { finishWeg(); return; }
    if (ev.key === 'PageUp' || ev.key === 'PageDown') { ev.preventDefault(); const d = ev.key === 'PageDown' ? 1 : -1; if (ev.shiftKey) setStufe(mapUI.stufe + d); else etageWechseln(d); return; }
    if (ev.key === '0') { mapUI.vb = null; drawMap(); return; }
    const zahl = /^[1-9]$/.test(ev.key) && state.welt.tags[+ev.key - 1], dinge = zahl ? wahlDinge() : [];
    if (zahl) { if (dinge.length) dingeTaggen(dinge, zahl, !dinge.every(d => dingTags(d.key).some(x => x.tag === zahl))); else if (mapUI.sel.size === 1 && istFlaeche([...mapUI.sel][0])) ortTaggen([...mapUI.sel][0], zahl); return; }
    const t = MAP_TOOLS.find(x => x[2].toLowerCase() === ev.key.toLowerCase());
    if (t) setMapTool(t[0]);
}

function initMapView() {
    viewRenderers.map = renderMapView;
    document.addEventListener('keydown', mapKeys);
    document.addEventListener('keyup', mapKeys);
    window.addEventListener('resize', debounce(() => { if (currentView() === 'map') drawMap(); }, 150));
}
