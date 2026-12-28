'use strict';

/* =====================================================================
 * Karte: Räume (Werkzeug „Raum“, Ebene, Eigenschaften)
 *
 * Werkzeug „Raum“ mit vier Arten:
 *   Erkennen      Klick in einen Raum unter der Schnitthöhe: er wird bis zu Türen und Engstellen gefüllt
 *   Im Bereich    Rechteck aufziehen: alle Innenräume darin (Höhe: von „Tiefe“ unter dem Schnitt bis zum Schnitt)
 *   Von Hand      Rechteck aufziehen: Raum mit Höhe von … bis (für Außenräume wie Dorf oder Burghof)
 *   Teilen        Linie durch einen Raum ziehen: zwei Räume
 * Mehrere gewählte Räume lassen sich rechts zusammenfassen. Die Logik steht in welt/raeume.js, das Datapack in
 * datapack/raeume.js. Ref auf der Karte: r~<id>.
 * ===================================================================== */

const RAUM_MODI = [['fuellen', tr('Erkennen (Klick)')], ['bereich', tr('Alle im Bereich')], ['hand', tr('Von Hand')], ['teilen', tr('Teilen')]];

// Liegt die Zelle (Füße) in einem schon vorhandenen Raum?
const raumVergeben = (Z, i) => {
    const x = Z.x(i), y = Z.fuss(i), z = Z.z(i);
    return (state.welt.raeume || []).some(r => r.quader.some(q => x >= q.x1 && x <= q.x2 && z >= q.z1 && z <= q.z2 && y >= q.y1 && y <= q.y2));
};
const raumAmOrt = (x, y, z) => (state.welt.raeume || []).find(r => raumEnthaelt(r, x, y, z));

function neuerRaum(name, daten, quelle = 'erkannt') {
    const list = state.welt.raeume;
    const r = { ...newRaum(name), ...daten, quelle };
    r.id = uniqueId(list, name || 'raum');
    r.farbe = RAUM_FARBEN[list.length % RAUM_FARBEN.length];
    return r;
}
const naechsterRaumName = (k = 0, art = 'raum') => `${RAUM_ART[art] || RAUM_ART.raum} ${state.welt.raeume.length + 1 + k}`;
const schnittJetzt = () => { const st = aktStufe(); return st.ebene === 'schicht' && st.schnitt != null ? st.schnitt : null; };

/* ---------- Werkzeug ---------- */
function raumToolOptions() {
    const welt = hatWelt();
    return [h('span', { class: 'hint' }, tr('Art')),
        seg(mapUI, 'raumModus', RAUM_MODI, { ch: () => {}, after: () => { saveMapPrefs(); renderMapMain(); } }),
        mapUI.raumModus === 'fuellen' || mapUI.raumModus === 'bereich' ? checkInput(mapUI, 'raumTeilen', tr('an Engstellen teilen'), { ch: saveMapPrefs,
            title: tr('Stellen, die höchstens etwa 4 Blöcke breit sind, trennen Räume; ein längerer Gang wird ein eigener Raum. Türen und Etagen trennen immer.') }) : null,
        !welt && mapUI.raumModus !== 'hand' ? h('span', { class: 'hint' }, tr('Braucht den Welt-Export (im Projektmenü oben links).')) : null];
}
function raumToolHint() {
    return {
        fuellen: tr('Klick in einen Raum: Er wird bis zu Türen (und Engstellen) gefüllt, immer nur auf einer Etage. Stell vorher mit dem Höhen-Regler die Höhe des Raums ein.'),
        bereich: tr('Rechteck aufziehen: alle Innenräume darin, deren Boden zwischen der Schnitthöhe und „Tiefe“ darunter liegt (an der Oberfläche: alle Höhen).'),
        hand: tr('Rechteck aufziehen: Raum von Hand, z. B. ein Dorf oder ein Burghof. Die Höhe stellst du danach rechts ein.'),
        teilen: tr('Linie durch einen Raum ziehen: Er wird in zwei Räume geteilt.')
    }[mapUI.raumModus] || '';
}

// Klick (Erkennen)
function raumKlick(pt) {
    if (!hatWelt()) { toast(tr('Räume erkennen geht nur mit dem Welt-Export (im Projektmenü oben links).')); return; }
    const schnitt = schnittJetzt();
    const y = schnitt == null ? wmStehY(weltModell, pt.x, pt.z, null) : wmStehY(weltModell, pt.x, pt.z, schnitt);
    const da = y != null && raumAmOrt(pt.x, y, pt.z);
    if (da) { mapUI.sel = new Set(['r' + SEP + da.id]); drawMap(); renderMapInspector(); toast(tr`Das gehört schon zu „${da.name}“.`); return; }
    const e = raumFuellen(weltModell, pt.x, pt.z, schnitt, { teilen: mapUI.raumTeilen, vergeben: raumVergeben });
    if (e.fehler) { toast(e.fehler + (schnitt == null ? ' ' + tr('(An der Oberfläche liegt oft das Dach – stell mit dem Höhen-Regler die Höhe des Raums ein.)') : '')); return; }
    const r = neuerRaum(naechsterRaumName(0, e.zellen.art), raumAusZellen(e.Z, e.zellen, 1));
    mapEdit(() => { state.welt.raeume.push(r); mapUI.sel = new Set(['r' + SEP + r.id]); });
    toast(tr`„${r.name}“: ${r.zellen} Zellen, ${r.quader.length} Quader, ${r.plaetze.length} Spawnplätze`
        + (e.abgeschnitten ? ' · ' + tr('am Rand der Suche abgeschnitten – vielleicht von Hand ergänzen') : ''));
}

// Rechteck (Im Bereich oder Von Hand)
function raumRechteck(rect) {
    const schnitt = schnittJetzt(), tiefe = Math.max(1, +mapUI.tiefe || 16);
    if (mapUI.raumModus === 'hand') {
        let yy = hatWelt() ? raumHoeheVorschlag(weltModell, rect, schnitt, tiefe) : null;
        if (!yy) { const st = aktStufe(); yy = st.ebene === 'schicht' ? [st.y_unten + 1, st.y_oben] : [63, 70]; }
        const r = neuerRaum(naechsterRaumName(), raumVonHand(hatWelt() ? weltModell : null, rect, yy[0], yy[1]), 'hand');
        mapEdit(() => { state.welt.raeume.push(r); mapUI.sel = new Set(['r' + SEP + r.id]); });
        toast(tr`„${r.name}“ angelegt – Name und Höhe stellst du rechts ein.`);
        setTimeout(() => $('#map-inspector input[type=text]')?.focus(), 30);
        return;
    }
    if (!hatWelt()) { toast(tr('Räume erkennen geht nur mit dem Welt-Export (im Projektmenü oben links).')); return; }
    const flaeche = (rect.x2 - rect.x1 + 1) * (rect.z2 - rect.z1 + 1);
    if (flaeche > 1200 * 1200) { toast(tr('Der Bereich ist zu groß – höchstens etwa 1200 × 1200 Blöcke auf einmal.')); return; }
    const e = raeumeImBereich(weltModell, rect, { y: schnitt == null ? null : [schnitt - tiefe, schnitt], teilen: mapUI.raumTeilen, vergeben: raumVergeben });
    if (!e.raeume.length) { toast(tr('Keine Innenräume gefunden. Stimmt die Höhe? (Höhen-Regler und „Tiefe“ unter „Ansicht“)')); return; }
    const neu = [];
    e.raeume.sort((a, b) => b.length - a.length).forEach((t, k) => { for (const i of t) e.Z.raum[i] = k + 1; });
    e.raeume.forEach((t, k) => neu.push(neuerRaum(naechsterRaumName(k, t.art), raumAusZellen(e.Z, t, k + 1))));
    // IDs untereinander eindeutig
    neu.forEach((r, k) => { r.id = uniqueId([...state.welt.raeume, ...neu.slice(0, k)], r.name); r.farbe = RAUM_FARBEN[(state.welt.raeume.length + k) % RAUM_FARBEN.length]; });
    mapEdit(() => { state.welt.raeume.push(...neu); mapUI.sel = new Set(neu.map(r => 'r' + SEP + r.id)); });
    toast(tr`${neu.length} Räume erkannt – rechts benennen, zusammenfassen oder löschen.`);
}

// Linie (Teilen)
function raumLinie(a, b) {
    if (!hatWelt()) { toast(tr('Teilen geht nur mit dem Welt-Export (im Projektmenü oben links).')); return; }
    const gew = selItems().filter(it => it.t === 'r').map(it => it.obj);
    const mitte = { x: Math.floor((a.x + b.x) / 2), z: Math.floor((a.z + b.z) / 2) };
    const r = gew.length === 1 ? gew[0] : mapRaeume().find(x => x.quader.some(q => mitte.x >= q.x1 && mitte.x <= q.x2 && mitte.z >= q.z1 && mitte.z <= q.z2));
    if (!r) { toast(tr('Kein Raum unter der Linie – wähle den Raum vorher aus.')); return; }
    const teile = raumTeilenLinie(weltModell, r, a, b);
    if (!teile) { toast(tr('Die Linie teilt den Raum nicht.')); return; }
    const zweiter = neuerRaum(r.name + ' 2', teile[1]);
    mapEdit(() => {
        Object.assign(r, teile[0], { quelle: 'erkannt' });
        state.welt.raeume.splice(state.welt.raeume.indexOf(r) + 1, 0, zweiter);
        mapUI.sel = new Set(['r' + SEP + r.id, 'r' + SEP + zweiter.id]);
    });
    toast(tr`Geteilt: „${r.name}“ (${r.zellen} Zellen) und „${zweiter.name}“ (${zweiter.zellen} Zellen)`);
}

// Räume, die über mehrere Etagen gehen (früher so erkannt oder zusammengefasst): ein Raum je Etage. Der größte Teil
// behält Name, Tags und Regeln
function raeumeNachEtagen(raeume) {
    const plan = raeume.map(r => [r, raumNachEtagen(weltModell, r)]).filter(([, t]) => t);
    if (!plan.length) { toast(tr('Da gibt es nichts zu trennen.')); return; }
    const sel = new Set();
    let neu = 0;
    mapEdit(() => {
        for (const [r, teile] of plan) {
            const name = r.name;
            Object.assign(r, teile[0], { quelle: 'erkannt' });
            sel.add('r' + SEP + r.id);
            for (const t of teile.slice(1)) {
                const x = neuerRaum(`${name} Y ${t.y}`, t);
                state.welt.raeume.splice(state.welt.raeume.indexOf(r) + 1, 0, x);
                sel.add('r' + SEP + x.id);
                neu++;
            }
        }
        mapUI.sel = sel;
    });
    toast(neu ? tr`Nach Etagen getrennt, neue Räume: ${neu}. Der größte Teil behält Name, Tags und Regeln.` : tr('Auf eine Etage begrenzt – die Treppe gehört nicht mehr dazu.'));
}

// Mehrere Räume zu einem
function raeumeZusammenfassen(raeume) {
    const [erst, ...rest] = raeume;
    const weg = new Set(rest.map(r => r.id));
    mapEdit(() => {
        erst.quader = raeume.flatMap(r => r.quader);
        erst.zellen = raeume.reduce((s, r) => s + (r.zellen || 0), 0);
        erst.plaetze = raeume.flatMap(r => r.plaetze).slice(0, RAUM_PLAETZE_AUTO);
        erst.innen = raeume.every(r => r.innen);
        if (erst.quader.length > 1) erst.quelle = 'erkannt';
        if (hatWelt()) raumPlaetzeNeu(weltModell, erst);
        state.welt.raeume = state.welt.raeume.filter(r => !weg.has(r.id));
        raumVerweiseUmlenken(weg, erst.id);
        mapUI.sel = new Set(['r' + SEP + erst.id]);
    });
    toast(tr`${raeume.length} Räume zu „${erst.name}“ zusammengefasst`);
}
// Gebiete und Regeln, die auf entfernte Räume zeigen, auf einen anderen Raum umstellen
function raumVerweiseUmlenken(weg, neu) {
    for (const g of state.welt.gebiete) if (g.art === 'raum' && weg.has(g.raum)) g.raum = neu;
    for (const r of state.regeln) if (r.ort.art === 'raum' && weg.has(r.ort.raum)) r.ort.raum = neu;
    ortVerweise(new Set([...weg].map(id => 'r' + SEP + id)), 'r' + SEP + neu);
}
// Wer braucht diesen Raum?
function raumBenutzer(r) {
    const out = state.welt.gebiete.filter(g => g.art === 'raum' && g.raum === r.id).map(g => tr`Gebiet „${g.name || g.id}“`);
    for (const x of state.regeln) if (x.ort.art === 'raum' && x.ort.raum === r.id) out.push(tr`Regel „${regelName(x)}“`);
    return out;
}

/* ---------- Ebene ---------- */
function mapRaeume() {
    if (mapUI.dim !== 'minecraft:overworld') return [];
    const r = yRange();
    return (state.welt.raeume || []).filter(x => !r || x.quader.some(q => yOverlap(q.y1, q.y2, r[0], r[1])));
}
function raumLayer(u, isSel, label) {
    const out = [];
    const r = yRange();
    for (const raum of mapRaeume()) {
        const ref = 'r' + SEP + raum.id;
        const on = isSel(ref);
        const qs = raum.quader.filter(q => !r || yOverlap(q.y1, q.y2, r[0], r[1]));
        const b = raumBox({ quader: qs });
        const groesst = qs.reduce((m, q) => ((q.x2 - q.x1 + 1) * (q.z2 - q.z1 + 1) > (m.x2 - m.x1 + 1) * (m.z2 - m.z1 + 1) ? q : m), qs[0]);
        out.push(svg('g', { class: 'map-room' + (on ? ' sel' : '') + (raum.quelle === 'hand' ? ' hand' : ''), style: `--c:${raum.farbe}`, 'data-ref': ref },
            qs.map(q => svg('rect', { x: q.x1, y: q.z1, width: q.x2 - q.x1 + 1, height: q.z2 - q.z1 + 1 })),
            on ? raum.plaetze.map(p => svg('circle', { cx: p[0] + 0.5, cy: p[2] + 0.5, r: Math.max(0.35, 2.2 * u), class: 'room-spot' })) : null,
            b ? label((groesst.x1 + groesst.x2 + 1) / 2, (groesst.z1 + groesst.z2 + 1) / 2 + 4 * u, raum.name, 11) : null,
            svg('title', null, `${raum.name} – ${raumSummary(raum)}`)));
    }
    return out;
}
const raumSummary = r => [tr`${r.zellen} Zellen`, tr`${r.quader.length} Quader`, tr`${r.plaetze.length} Spawnplätze`,
    r.quelle === 'hand' ? tr('von Hand') : r.innen ? tr('innen') : tr('außen')].join(' · ');

/* ---------- Eigenschaften ---------- */
function raumInspector(it, head) {
    const r = it.obj;
    const b = raumBox(r);
    const hand = r.quelle === 'hand' && r.quader.length === 1;
    const imRaum = s => raumEnthaelt(r, N(s.x), N(s.y), N(s.z));
    const sp = state.welt.gebiete.flatMap(g => (g.art === 'punkte' && g.dimension === 'minecraft:overworld' ? g.punkte : []).filter(p => isNum(p.x) && imRaum(p)));
    const plats = state.bausteine.filter(x => x.typ === 'plattformen' && x.dimension === 'minecraft:overworld').flatMap(x => x.punkte).filter(p => isNum(p.x) && imRaum(p));
    const nutzer = raumBenutzer(r);
    const hoeheCh = () => { mapPushUndo(false); raumHandNeu(r); };
    return [
        head(r.name, [RAUM_ART[r.art] || RAUM_ART.raum, r.innen ? tr('innen') : r.quelle === 'hand' ? tr('von Hand') : tr('außen')].join(' · '), h('span', { class: 'farbe', style: `--c:${r.farbe};margin-top:4px` })),
        ortTeil('r' + SEP + r.id),
        h('details', { open: true }, h('summary', null, tr('Name und Höhe')),
        field(tr('Name'), h('div', { class: 'row', style: 'gap:6px' }, textInput(r, 'name', { ch: inspChange }),
            h('input', { type: 'color', class: 'color-input', value: r.farbe, 'aria-label': tr('Farbe'), oninput: ev => { r.farbe = ev.target.value; inspChange(); } }))),
        ortInfoFeld(r),
        ortsnameFeld(r, inspChange),
        hand ? [
            field(tr('Ecken'), coordRow(r.quader[0], ['x1', 'z1', 'x2', 'z2'], hoeheCh), tr('Auf der Karte: ziehen zum Verschieben, Griffe zum Anpassen.')),
            field(tr('Höhe (Füße) von … bis'), h('div', { class: 'range-input' }, numInput(r.quader[0], 'y1', { step: 1, width: 80, ch: hoeheCh }), h('span', null, tr('bis')), numInput(r.quader[0], 'y2', { step: 1, width: 80, ch: hoeheCh })),
                tr('Wo die Füße eines Spielers sein können. Im Datapack zählt ein Block darunter und darüber mit.'))
        ] : b ? h('div', { class: 'hint' }, tr`X ${b.x1} … ${b.x2} · Z ${b.z1} … ${b.z2} · Füße auf Y ${b.y1} … ${b.y2}`) : null,
        ),
        h('details', null, h('summary', null, tr('Details')),
            hatWelt() ? plaetzeFeld(r, () => raumPlaetzeNeu(weltModell, r)) : null,
            h('div', { class: 'hint' }, raumSummary(r)),
            sp.length || plats.length ? h('div', { class: 'hint' }, tr`${sp.length} Spawnpunkte und ${plats.length} Startplattformen darin`) : null,
            nutzer.length ? h('div', { class: 'hint' }, tr`Benutzt von: ${nutzer.join(', ')}`) : null,
            h('div', { class: 'hint' }, `ID ${r.id}`)),
        h('div', { class: 'knoepfe' },
            h('button', { class: 'btn btn-small', title: tr('Regel mit diesem Raum als Ort anlegen, z. B. „wenn jemand ihn betritt → Mobs spawnen“'), onclick: () => regelAmOrt({ art: 'raum', raum: r.id }, r.name) }, tr('Regel hier')),
            h('button', { class: 'btn btn-small', title: tr('Spawn-Gebiet anlegen, dessen Mobs auf den Spawnplätzen dieses Raums erscheinen'), onclick: () => raumGebiet(r) }, tr('Spawn-Gebiet im Raum')),
            hatWelt() ? h('button', { class: 'btn btn-small', title: tr('Spawnplätze aus dem Weltmodell neu wählen'), onclick: () => { mapEdit(() => raumPlaetzeNeu(weltModell, r)); toast(tr`${r.plaetze.length} Spawnplätze`); } }, tr('↻ Spawnplätze')) : null,
            hatWelt() && raumMehrereEtagen(r) ? h('button', { class: 'btn btn-small', title: tr('Der Raum geht über mehrere Höhen. Danach gibt es einen Raum je Etage; der größte behält Name, Tags und Regeln.'), onclick: () => raeumeNachEtagen([r]) }, tr('Nach Etagen trennen')) : null,
            delBtn())
    ];
}

// Raum von Hand geändert: Spawnplätze neu (verzögert, während getippt wird)
const raumHandNeu = debounce(r => {
    const q = r.quader[0];
    if (q) ['x1', 'y1', 'z1', 'x2', 'y2', 'z2'].forEach(k => { q[k] = Math.round(num(q[k], 0)); });
    if (q && (q.x1 > q.x2 || q.y1 > q.y2 || q.z1 > q.z2)) Object.assign(q, { x1: Math.min(q.x1, q.x2), x2: Math.max(q.x1, q.x2), y1: Math.min(q.y1, q.y2), y2: Math.max(q.y1, q.y2), z1: Math.min(q.z1, q.z2), z2: Math.max(q.z1, q.z2) });
    if (hatWelt()) raumPlaetzeNeu(weltModell, r);
    mapCommit();
}, 400);

function raumGebiet(r) {
    const list = state.welt.gebiete;
    const g = newGebiet(r.name);
    g.id = uniqueId(list, r.name);
    g.farbe = r.farbe;
    g.dimension = 'minecraft:overworld';
    g.art = 'raum';
    g.raum = r.id;
    mapEdit(() => { list.push(g); regelFuerGebiet(g); mapUI.sel = new Set(['g' + SEP + g.id]); });
    toast(tr`Spawn-Gebiet „${g.name}“ angelegt, dazu die Regel „wer den Raum betritt, startet die Wellen“ – Wellen stellst du über „Wellen bearbeiten“ ein.`);
}

// Seitenleiste: Räume
function raumSide() {
    const n = (state.welt.raeume || []).length, hoch = hatWelt() ? (state.welt.raeume || []).filter(raumMehrereEtagen) : [];
    return [
        h('div', { class: 'hint', style: 'margin-bottom:6px' }, n ? tr`${n} Räume – sie stehen oben bei den Orten.` : tr('Noch keine. Klick ins Leere mit der rechten Maustaste: „Raum hier erkennen“.')),
        state.welt.ortsname.an ? null : checkInput(state.welt, 'raumAnzeige', tr('Raumnamen im Spiel anzeigen'), { ch: () => saveState(), title: tr('Beim Betreten eines Raums steht sein Name in der Actionbar – praktisch zum Testen.') }),
        n && hatWelt() ? h('button', { class: 'btn btn-small', style: 'margin-top:6px', onclick: () => {
            mapEdit(() => state.welt.raeume.forEach(r => raumPlaetzeNeu(weltModell, r)));
            toast(tr`Spawnplätze für ${n} Räume neu gewählt`);
        } }, tr('↻ Alle Spawnplätze neu')) : null,
        hoch.length ? h('button', { class: 'btn btn-small', style: 'margin-top:6px', title: hoch.map(r => r.name).join(', '), onclick: () => raeumeNachEtagen(hoch) }, tr`Räume nach Etagen trennen (${hoch.length})`) : null
    ];
}
