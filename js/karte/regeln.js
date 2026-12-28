'use strict';

/* =====================================================================
 * Karte: Regeln
 *
 * Jede Regel mit Ort steht als ⚡ in der Mitte ihres Orts (mehrere am selben Ort nebeneinander). Wirkt sie woanders
 * (Schalter hier → Tor dort, Wellen eines anderen Gebiets, Ereignis aus einem Gebiet), führt eine Linie hin.
 * Werkzeug „Regel“ (E): Klick in einen Ort legt dort eine Regel an (der innerste zählt), sonst um den Punkt.
 * Bearbeitet wird rechts mit demselben Editor wie in der Runde (zusammenbau/regeln.js).
 * Ref auf der Karte: 'e~<id>'.
 * ===================================================================== */

mapUI.regelWenn = mapUI.regelWenn || 'betritt';

// Wo steht das ⚡ einer Regel? (Mitte des Orts; „überall“ hat keinen Platz auf der Karte)
function regelAnker(r) {
    const o = r.ort;
    if (o.art === 'punkt') return isNum(o.punkt.x) && isNum(o.punkt.z) ? { x: N(o.punkt.x) + 0.5, z: N(o.punkt.z) + 0.5 } : null;
    if (o.art === 'raum') { const b = raumBox(raumById(o.raum)); return b ? { x: (b.x1 + b.x2 + 1) / 2, z: (b.z1 + b.z2 + 1) / 2 } : null; }
    if (o.art === 'gebiet') { const g = gebietById(o.gebiet), c = g && gebietCenter(g); return c ? { x: c.x + 0.5, z: c.z + 0.5 } : null; }
    if (o.art === 'zone') { const n = zoneById(o.zone); return n ? planCenter(n) : null; }
    return null;
}
const mapRegeln = () => (state.regeln || []).filter(r => regelOrtDim(r.ort) === mapUI.dim && regelAnker(r) && (r.ort.art !== 'punkt' || inY(r.ort.punkt.y)));

// Punkte, auf die eine Regel wirkt oder von denen sie ausgeht: [{ x, z, von (true = Ursache), title }]
function regelZiele(r) {
    const out = [];
    const pt = (p, von, title) => { if (isNum(p.x) && isNum(p.z)) out.push({ x: N(p.x) + 0.5, z: N(p.z) + 0.5, von, title }); };
    if (r.wenn.art === 'schalter') pt(r.wenn.pos, true, tr('Schalter'));
    if (r.wenn.art === 'ereignis') {
        const g = (state.welt.gebiete || []).find(x => String(r.wenn.ereignis).startsWith(x.id + '_'));
        const c = g && g.id !== r.ort.gebiet && gebietCenter(g);
        if (c) out.push({ x: c.x + 0.5, z: c.z + 0.5, von: true, title: regelEventText(r.wenn.ereignis) });
    }
    for (const d of r.dann) {
        if (d.art === 'wellen' && !(r.ort.art === 'gebiet' && r.ort.gebiet === d.gebiet)) {
            const g = gebietById(d.gebiet), c = g && gebietCenter(g);
            if (c) out.push({ x: c.x + 0.5, z: c.z + 0.5, von: false, title: dannText(d) });
        }
        if (d.art === 'block') pt(d.pos, false, dannText(d));
    }
    return out;
}

function regelLayer(u, isSel, label) {
    const out = [];
    const gruppen = new Map();
    for (const r of mapRegeln()) {
        const a = regelAnker(r);
        const key = `${Math.round(a.x)},${Math.round(a.z)}`;
        if (!gruppen.has(key)) gruppen.set(key, { a, list: [] });
        gruppen.get(key).list.push(r);
    }
    const R = 8 * u, gap = 18 * u;
    for (const { a, list } of gruppen.values()) {
        list.forEach((r, i) => {
            const ref = 'e' + SEP + r.id;
            const on = isSel(ref);
            const x = a.x + (i - (list.length - 1) / 2) * gap, z = a.z;
            const g = svg('g', { class: 'map-rule' + (on ? ' sel' : '') + (r.an ? '' : ' aus') });
            // Linien zu Ursache und Wirkung
            for (const t of regelZiele(r)) {
                g.append(svg('line', { x1: x, y1: z, x2: t.x, y2: t.z, class: 'map-rule-link' + (t.von ? ' von' : '') }),
                    svg('circle', { cx: t.x, cy: t.z, r: 3 * u, class: 'map-rule-end' + (t.von ? ' von' : '') }, svg('title', null, t.title)));
            }
            // Punkt mit Radius: der Kreis, in dem Spieler zählen
            if (r.ort.art === 'punkt' && (on || list.length === 1)) {
                g.append(svg('circle', { cx: N(r.ort.punkt.x) + 0.5, cy: N(r.ort.punkt.z) + 0.5, r: Math.max(1, num(r.ort.radius, 8)), class: 'map-rule-radius' }));
            }
            g.append(svg('circle', { cx: x, cy: z, r: on ? R * 1.2 : R, class: 'map-rule-dot', 'data-ref': ref },
                svg('title', null, `${regelName(r)}: ${regelSummary(r)}${r.an ? '' : ' · ' + tr('aus')}`)),
            svg('text', { x, y: z + 4 * u, 'font-size': 11 * u, 'text-anchor': 'middle', class: 'map-rule-icon' }, '⚡'));
            if (on || list.length === 1) g.append(label(x, z + R + 12 * u, regelName(r), 10));
            out.push(g);
        });
    }
    return out;
}

/* ---------- Anlegen ---------- */
const REGEL_WERKZEUG_WENN = [
    ['betritt', tr('Jemand betritt den Ort')],
    ['verlaesst', tr('Der Letzte verlässt den Ort')],
    ['da', tr('Solange jemand im Ort ist')],
    ['glocke', tr('Glocke im Ort')],
    ['schalter', tr('Knopf / Hebel an dieser Stelle')]
];

function regelToolHint() {
    return mapUI.regelWenn === 'schalter'
        ? tr('Klick auf den Knopf, Hebel oder die Druckplatte: neue Regel, die auslöst, wenn er angeht. Die Höhe stellst du rechts genau ein.')
        : tr('Klick in einen Ort: neue Regel für den innersten Ort an dieser Stelle. Klick daneben: Regel um diesen Punkt.');
}
function regelToolOptions() {
    return [h('span', { class: 'hint' }, tr('Neue Regel, wenn')),
        selectInput(mapUI, 'regelWenn', REGEL_WERKZEUG_WENN, { ch: () => {}, after: renderMapMain, style: 'width:auto' })];
}

// Ort unter einem Klick: der innerste in dieser Höhe – oder null
function ortAmPunkt(pt) {
    const y = pt.y ?? punktY(pt.x, pt.z);
    const o = orteBei(pt.x, pt.z, y)[0] || orteBei(pt.x, pt.z)[0];
    return o ? { ...ortAlsRegelOrt(o), name: o.name } : null;
}

function regelKlick(pt) {
    const wenn = mapUI.regelWenn || 'betritt';
    const p = { x: pt.x, y: punktY(pt.x, pt.z), z: pt.z };
    if (wenn === 'schalter') {
        regelAmOrt({ art: 'punkt', dimension: mapUI.dim, punkt: { ...p }, radius: 8 }, tr('Schalter'), 'schalter', { pos: { ...p } });
        return;
    }
    const ort = ortAmPunkt(p) || { art: 'punkt', dimension: mapUI.dim, punkt: p, radius: 8 };
    regelAmOrt(ort, ort.name, wenn);
}

// Neue Regel an einem Ort anlegen und wählen (von der Karte aus: Werkzeug oder „⚡ Regel hier“)
function regelAmOrt(ort, name = '', wenn = 'betritt', wennExtra = {}) {
    const { name: _n, ...o } = ort;
    let r;
    mapUI.layers.regeln = true;
    mapEdit(() => {
        r = regelAnlegen({ ort: { ...newRegel().ort, ...o }, wenn: { ...newRegel().wenn, art: wenn, ...wennExtra } }, name || tr('Regel'));
        mapUI.sel = new Set(['e' + SEP + r.id]);
    });
    if (mapUI.tool !== 'regel' && mapUI.tool !== 'auswahl') setMapTool('auswahl');
    melde(tr`Regel „${regelName(r)}“ angelegt – rechts wählst du, was dann passiert.`);
    return r;
}

/* ---------- Eigenschaften ---------- */
function regelInspector(it, head) {
    const r = it.obj;
    return [
        head(regelName(r), regelSummary(r)),
        regelEditor(r, inspChange, () => { mapPushUndo(false); mapCommit(); }),
        h('div', { class: 'knoepfe' },
            h('button', { class: 'btn btn-small', onclick: () => openRegel(r.id) }, tr('In der Runde zeigen')),
            delBtn())
    ];
}
