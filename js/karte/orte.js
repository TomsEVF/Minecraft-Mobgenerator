'use strict';

/* =====================================================================
 * Karte: Orte – Bereiche (Zonen), Räume, Spawn-Gebiete und Biome in einem Baum
 *
 * Orte dürfen ineinander und übereinander liegen: ein Bereich im Raum, zwei Bereiche in derselben Fläche mit
 * verschiedener Höhe. Wer in wem liegt, rechnet welt/tags.js aus der Lage aus (orteBauen). Hier: Höhe beim Zeichnen
 * vorschlagen, Spawnplätze eines Bereichs, Baum links, Kontextmenü und der gemeinsame Teil der Eigenschaften.
 *
 * Schlüssel: n~<id> Bereich · r~<id> Raum · g~<id> Spawn-Gebiet · b~<id> Biom (karte/biome.js) – dieselben wie die Refs der Karte.
 * ===================================================================== */

const ortVon = key => tagStand().orte.idx.get(key) || null;
const ortListe = (dim = mapUI.dim) => tagStand().orte.liste.filter(o => o.dim === dim);
const ORT_ART = { zone: tr('Bereich'), raum: tr('Raum'), gebiet: tr('Spawn-Gebiet'), biom: tr('Biom') };
const ORT_EBENE = { zone: 'planung', raum: 'raeume', gebiet: 'gebiete', biom: 'biome' };
const ortHoeheText = o => {
    const [a, b] = DIM_Y[o.dim] || [-64, 320];
    return o.box.y1 <= a && o.box.y2 >= b - 1 ? '' : `Y ${o.box.y1}–${o.box.y2}`;
};
// Alle Orte über einem Punkt der Karte, der innerste zuerst; mit Höhe nur die, die dort wirklich liegen
function orteBei(x, z, y = null) {
    const r = yRange();
    return ortListe().filter(o => {
        if (!mapUI.layers[ORT_EBENE[o.art]]) return false;
        if (o.art === 'biom') return o.enthaelt(x, y ?? punktY(x, z), z);
        if (y != null) return o.enthaelt(x, y, z);
        const b = o.box, von = r ? Math.max(b.y1, r[0]) : b.y1, bis = r ? Math.min(b.y2, r[1]) : b.y2;
        if (von > bis || x < b.x1 || x > b.x2 || z < b.z1 || z > b.z2) return false;
        if (o.art !== 'raum') return o.enthaelt(x, von, z);
        return o.obj.quader.some(q => x >= q.x1 && x <= q.x2 && z >= q.z1 && z <= q.z2 && (!r || yOverlap(q.y1, q.y2, r[0], r[1])));
    }).sort((a, b) => a.groesse - b.groesse);
}

/* ---------- Höhe und Spawnplätze eines Bereichs ---------- */
// Vorschlag beim Zeichnen: an der Oberfläche die ganze Höhe, unter einem Schnitt die Höhe des Orts drumherum oder vom Boden bis zur Decke
function zoneHoeheVorschlag(rect) {
    const st = aktStufe();
    if (st.ebene !== 'schicht') return ['', ''];
    const mx = Math.floor((rect.x1 + rect.x2) / 2), mz = Math.floor((rect.z1 + rect.z2) / 2);
    const steh = hatWelt() && st.schnitt != null ? wmStehY(weltModell, mx, mz, st.schnitt) : null;
    // Kopf und Füße müssen darin sein – sonst gälte auf dem Dach eines Orts noch dessen Höhe
    const um = orteBei(mx, mz, steh).find(o => ortHoeheText(o) && (steh == null || o.enthaelt(mx, steh + 1, mz)) && o.box.x1 <= rect.x1 && o.box.x2 >= rect.x2 && o.box.z1 <= rect.z1 && o.box.z2 >= rect.z2);
    if (um) return [um.box.y1, um.box.y2];
    const v = hatWelt() ? raumHoeheVorschlag(weltModell, rect, st.schnitt, Math.max(1, +mapUI.tiefe || 16)) : null;
    if (!v) return [st.y_unten, st.y_oben];
    // liegt an derselben Stelle schon ein Ort darunter oder darüber: daran anschließen statt überlappen
    if (st.schnitt != null) for (const o of ortListe()) {
        if (o.dim !== mapUI.dim || !ortHoeheText(o) || o.box.x2 < rect.x1 || o.box.x1 > rect.x2 || o.box.z2 < rect.z1 || o.box.z1 > rect.z2) continue;
        if (o.box.y2 < st.schnitt && o.box.y2 + 1 < v[1]) v[0] = Math.max(v[0], o.box.y2 + 1);
        else if (o.box.y1 > st.schnitt) v[1] = Math.min(v[1], o.box.y1 - 1);
    }
    return v;
}
// Plätze, auf denen Mobs in einem höhenbegrenzten Bereich erscheinen (leer = ganze Höhe: dann sucht das Datapack selbst den Boden)
function zonePlaetzeNeu(n) {
    n.plaetze = [];
    const b = zoneBox(n);
    if (!b || !zoneHatHoehe(n) || !weltModell || (n.dim || OVERWORLD) !== OVERWORLD) return n;
    if ((b.x2 - b.x1 + 1) * (b.z2 - b.z1 + 1) > 700 * 700) return n;
    const { Z, zellen } = raumZellenAusQuader(weltModell, [{ x1: b.x1, x2: b.x2, z1: b.z1, z2: b.z2, y1: b.y1, y2: b.y2 }]);
    if (!Z) return n;
    const im = n.form === 'kreis' ? zellen.filter(i => Math.hypot(Z.x(i) - Math.floor(N(n.x)), Z.z(i) - Math.floor(N(n.z))) <= N(n.r)) : zellen;
    n.plaetze = raumPlaetze(Z, im, raumPlaetzeZahl(im.length, n.plaetzeZahl));
    return n;
}
// Nach dem Ändern von Lage oder Höhe (verzögert, während getippt wird)
const zoneNeuBald = debounce(n => { zonePlaetzeNeu(n); mapCommit(); }, 400);
// Bereiche ohne Plätze nachrechnen, sobald ein Welt-Export da ist
function zonenPlaetzeAlle(neu = false) {
    for (const n of state.welt.planung || []) if (n.typ === 'zone' && zoneHatHoehe(n) && (neu || !n.plaetze?.length)) zonePlaetzeNeu(n);
}

/* ---------- Zeigen und wählen ---------- */
function ortZeigen(key) {
    const o = ortVon(key);
    if (!o) return;
    mapUI.dim = o.dim;
    mapUI.sel = new Set([key]);
    mapUI.tool = 'auswahl';
    mapUI.liste = false;
    mapUI.layers[ORT_EBENE[o.art]] = true;
    if (o.weit || o.obj.alle) { renderMapView(); return; }      // nirgends oder überall: Ausschnitt lassen
    // liegt der Ort nicht in der eingestellten Höhe: Regler auf seine Decke stellen
    const r = yRange();
    if (ortHoeheText(o) && (!r || !yOverlap(o.box.y1, o.box.y2, r[0], r[1])) && hatWelt()) {
        const g = wmGelaende(weltModell, Math.floor((o.box.x1 + o.box.x2) / 2), Math.floor((o.box.z1 + o.box.z2) / 2));
        const i = g != null && o.box.y2 < g ? mapStufen().findIndex(s => s.schnitt === o.box.y2) : 0;
        mapUI.stufe = Math.max(0, i);
    } else if (r && !yOverlap(o.box.y1, o.box.y2, r[0], r[1])) mapUI.stufe = 0;
    karteAusschnitt(o.box.x1, o.box.z1, o.box.x2, o.box.z2, 10);
}
const ortDinge = o => tagStand().dinge.filter(d => d.dim === o.dim && o.enthaelt(d.x, d.y, d.z));
function ortTaggen(key, t, an = true) {
    const o = ortVon(key);
    mapEdit(() => ortTagSetzen(key, t.id, an));
    melde(an ? tr`Tag „${t.name}“ an ${o.name} – gilt für alles darin` : tr`Tag „${t.name}“ von ${o.name} entfernt`);
}

/* ---------- Kontextmenü ---------- */
function ortPunkte(o) {
    const key = o.key, tags = ortTags(key), dinge = ortDinge(o), rest = ohneInneres(o, dinge);
    const wellen = state.welt.gebiete.filter(g => g.id !== o.obj.id);
    const arten = [...new Set(dinge.map(d => d.art))];
    return [
        { text: tr('Zeigen'), tun: () => ortZeigen(key) },
        { text: tr('Umbenennen …'), tun: () => ortUmbenennen(o) },
        { text: tr('Tag für alles darin'), unter: () => tagWahl(t => ortTaggen(key, t), { ohne: tags.map(t => t.id) }) },
        tags.length ? { text: tr('Tag entfernen'), unter: tags.map(t => ({ el: schild(t), tun: () => ortTaggen(key, t, false) })) } : null,
        '-',
        { text: tr('Alles darin auswählen'), rechts: nf(dinge.length), aus: !dinge.length, tun: () => karteWaehlen(dinge.map(d => d.key), false) },
        o.kinder.length ? { text: tr('Nur, was in keinem inneren Ort liegt'), rechts: nf(rest.length), aus: !rest.length, tun: () => karteWaehlen(rest.map(d => d.key), false) } : null,
        arten.length > 1 ? { text: tr('Nur eine Art darin'), unter: arten.map(a => { const l = dinge.filter(d => d.art === a); return { text: artLabel(a), rechts: nf(l.length), tun: () => karteWaehlen(l.map(d => d.key), false) }; }) } : null,
        { text: tr('Danach filtern'), tun: () => { showView('map'); filterSetzen(newFilter({ orte: [key] })); } },
        '-',
        { text: tr('Mobs hier spawnen lassen'), tun: () => ortSpawnen(o) },
        o.art === 'biom' ? null : { text: tr('Bereich darin zeichnen'), tun: () => { ortZeigen(key); mapUI.als = 'zone'; mapUI.sel.clear(); setMapTool('rechteck'); } },
        { text: tr('Regel an diesem Ort'), tun: () => { showView('map'); regelAmOrt(ortAlsRegelOrt(o), o.name); } },
        o.art !== 'gebiet' ? { text: tr('Wellen hier erscheinen lassen'), unter: [
            ...wellen.map(g => ({ text: g.name || g.id, rechts: g.vorlage ? tr('Vorlage') : '', tun: () => ortWellen(o, g) })), wellen.length ? '-' : null,
            { text: tr('Neue Wellen nur für diesen Ort'), tun: () => (o.art === 'raum' ? raumGebiet(o.obj) : o.art === 'biom' ? ortWellenNeu(o) : zoneToGebiet(o.obj, true)) }] } : { text: tr('Wellen bearbeiten'), tun: () => openGebietEditor(o.obj.id) },
        '-',
        { text: tr('Löschen'), rot: true, tun: () => { mapUI.sel = new Set([key]); deleteSelection(); } }
    ];
}
const ortMenue = (X, Y, key) => { const o = ortVon(key); if (o) menue(X, Y, ortPunkte(o), [h('b', null, o.name), [ORT_ART[o.art], ortHoeheText(o), tr`${nf(ortDinge(o).length)} Dinge darin`].filter(Boolean).join(' · ')]); };
const ohneInneres = (o, dinge = ortDinge(o)) => { const k = o.kinder.map(ortVon); return dinge.filter(d => !k.some(x => x.enthaelt(d.x, d.y, d.z))); };
function ortUmbenennen(o) {
    const name = prompt(tr`Name für „${o.name}“`, o.art === 'zone' ? o.obj.text : o.obj.name);
    if (name == null || !name.trim()) return;
    mapEdit(() => { if (o.art === 'zone') o.obj.text = name.trim(); else o.obj.name = name.trim(); });
}
// Wellen (Vorlage oder die eines anderen Gebiets) an diesem Ort: über einen Tag, damit sie eine Quelle behalten
function ortWellen(o, g) {
    const t = state.welt.tags.find(x => x.tut.some(w => w.art === 'wellen' && w.gebiet === g.id));
    mapEdit(() => {
        const z = t || tagAnlegen(g.name || g.id);
        if (!t) z.tut.push({ ...newWirkung('wellen'), gebiet: g.id });
        ortTagSetzen(o.key, z.id, true);
    });
    melde(tr`Die Wellen „${g.name || g.id}“ erscheinen jetzt auch an ${o.name}`);
}

/* ---------- Baum links ---------- */
function ortBaum() {
    const zu = mapUI.ortZu, liste = ortListe(), out = [];
    const mit = o => o.name.toLowerCase();
    const zahl = new Map(liste.map(o => [o.key, 0]));
    for (const d of tagStand().dinge) if (d.dim === mapUI.dim) for (const o of liste) if (o.enthaelt(d.x, d.y, d.z)) zahl.set(o.key, zahl.get(o.key) + 1);
    // Biome stehen unter den gezeichneten Orten
    const dazu = (eltern, tiefe) => liste.filter(o => (o.eltern || null) === eltern).sort((a, b) => (a.art === 'biom') - (b.art === 'biom') || (mit(a) < mit(b) ? -1 : 1)).forEach(o => {
        const offen = !zu.includes(o.key), tags = ortTags(o.key);
        out.push(h('div', { class: 'zeile' + (mapUI.sel.has(o.key) ? ' an' : ''), role: 'button', tabindex: 0, style: `padding-left:${7 + tiefe * 14}px`, title: [ORT_ART[o.art], ortHoeheText(o), ...tags.map(t => t.name)].filter(Boolean).join(' · '),
            onclick: () => ortZeigen(o.key), onkeydown: ev => { if (ev.key === 'Enter') ortZeigen(o.key); }, ...kontext((X, Y) => ortMenue(X, Y, o.key)) },
        o.kinder.length ? h('span', { class: 'klapp', onclick: ev => { ev.stopPropagation(); if (offen) zu.push(o.key); else zu.splice(zu.indexOf(o.key), 1); saveMapPrefs(); renderMapSide(); } }, offen ? '▾' : '▸') : tiefe || liste.some(x => x.kinder.length) ? h('span', { class: 'klapp' }) : null,
        h('span', { class: 'farbe', style: `--c:${o.farbe}` }), h('span', { class: 'z-name' }, o.name),
        ortHoeheText(o) ? h('span', { class: 'z-hoehe' }, ortHoeheText(o)) : o.art === 'biom' ? h('span', { class: 'z-hoehe' }, o.obj.alle ? tr('Dimension') : tr('Biom')) : null, h('span', { class: 'zahl' }, o.daten === false ? '' : nf(zahl.get(o.key)))));
        if (offen) dazu(o.key, tiefe + 1);
    });
    dazu(null, 0);
    return out;
}

/* ---------- Eigenschaften: Teil, den alle Orte gemeinsam haben ---------- */
function ortTeil(key) {
    const o = ortVon(key);
    if (!o) return null;
    const tags = ortTags(key), dinge = ortDinge(o), st = tagStand(), arten = new Map();
    dinge.forEach(d => arten.set(d.art, (arten.get(d.art) || 0) + 1));
    const eltern = [];
    for (let p = o.eltern; p; p = ortVon(p)?.eltern) eltern.unshift(ortVon(p));
    const erbt = [...new Set(eltern.flatMap(e => ortTags(e.key)))].filter(t => !tags.includes(t));
    const link = x => h('button', { class: 'link-btn', onclick: () => ortZeigen(x.key) }, x.name);
    const reihe = (l, trenn) => l.map((x, i) => [i ? trenn : '', link(x)]);
    return [
        h('div', { class: 'tags' }, tags.map(t => { const s = schild(t, () => ortTaggen(key, t, false)); s.classList.add('klick'); s.querySelector('b').addEventListener('click', () => oeffneTag(t.id)); return s; }),
            h('button', { type: 'button', class: 'dazu', onclick: ev => menueAn(ev.currentTarget, tagWahl(t => ortTaggen(key, t), { ohne: tags.map(t => t.id) })) }, tr('+ Tag für alles darin'))),
        h('div', { class: 'folge' },
            o.daten === false ? null : folgeZeile(tr('Darin'), dinge.length ? [h('button', { class: 'link-btn', onclick: () => karteWaehlen(dinge.map(d => d.key), false) }, tr`${nf(dinge.length)} Dinge auswählen`),
                h('small', null, [...arten].sort((a, b) => b[1] - a[1]).map(([a, n]) => `${nf(n)} ${artLabel(a)}`).join(', '))] : tr('keine Loot-Stellen oder Mobs')),
            eltern.length ? folgeZeile(tr('Liegt in'), reihe(eltern, ' › '), erbt.length ? tr`Von dort gelten mit: ${erbt.map(t => t.name).join(', ')}. Was dieser Ort selbst sagt, geht vor.` : null) : null,
            o.kinder.length ? folgeZeile(tr('Enthält'), reihe(o.kinder.map(k => st.orte.idx.get(k)), ', ')) : null)
    ];
}

// Beschreibung eines Orts: Hintergrund, nur im Projekt
const ortInfoFeld = o => field(tr('Beschreibung'), h('textarea', { rows: 2, class: 'ort-info', value: o.info || '', placeholder: tr('Was hat es mit dem Ort auf sich?'), oninput: ev => { o.info = ev.target.value; inspChange(); } }), tr('Nur für dich, im Spiel steht sie nicht.'));

// Zahl der Spawnplätze (Räume und Bereiche mit Höhe); neu wählt sie im Weltmodell
const plaetzeFeld = (o, neu) => field(tr('Spawnplätze'), h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
    h('input', { type: 'number', min: 1, max: RAUM_PLAETZE_MAX, step: 1, value: o.plaetzeZahl ?? '', placeholder: tr('automatisch'), style: 'width:110px', onchange: ev => { mapEdit(() => { o.plaetzeZahl = ev.target.value === '' ? '' : +ev.target.value; neu(); }); renderMapInspector(); } }),
    h('button', { type: 'button', class: 'btn btn-small', onclick: () => { mapEdit(neu); renderMapInspector(); } }, tr('↻ Neu wählen'))),
    tr`Zurzeit ${o.plaetze?.length || 0}. Leer heißt: je größer, desto mehr (32 bis 256).`);

// Eigenschaften eines Bereichs (Zone)
function zoneInspector(it, head) {
    const n = it.obj, key = 'n' + SEP + n.id;
    const lage = () => { mapPushUndo(false); saveState(); drawMapSoon(); zoneNeuBald(n); };
    const hoehe = zoneHatHoehe(n);
    const setzeHoehe = (a, b) => { mapEdit(() => { n.yVon = a; n.yBis = b; zonePlaetzeNeu(n); }); };
    const nutzer = state.regeln.filter(r => r.ort.art === 'zone' && r.ort.zone === n.id);
    return [
        head(zoneName(n), [tr('Bereich'), n.form === 'kreis' ? tr('Kreis') : tr('Rechteck')].join(' · '), h('span', { class: 'farbe', style: `--c:${n.farbe};margin-top:4px` })),
        ortTeil(key),
        h('details', { open: true }, h('summary', null, tr('Name und Höhe')),
            field(tr('Name'), h('div', { class: 'row', style: 'gap:6px' }, textInput(n, 'text', { ch: () => { inspChange(); const t = $('#map-inspector h2'); if (t) t.textContent = zoneName(n); }, placeholder: tr('z. B. Thronsaal, linke Seite') }),
                h('input', { type: 'color', class: 'color-input', value: n.farbe, 'aria-label': tr('Farbe'), oninput: ev => { n.farbe = ev.target.value; inspChange(); } }))),
            ortInfoFeld(n),
            ortsnameFeld(n, inspChange),
            field(tr('Höhe'), h('div', null,
                h('div', { class: 'range-input' }, numInput(n, 'yVon', { step: 1, width: 74, ch: lage, placeholder: tr('unten') }), h('span', null, tr('bis')), numInput(n, 'yBis', { step: 1, width: 74, ch: lage, placeholder: tr('oben') })),
                h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-top:6px' },
                    hoehe ? h('button', { class: 'btn btn-small', onclick: () => setzeHoehe('', '') }, tr('Ganze Höhe')) : null,
                    aktStufe().ebene === 'schicht' ? h('button', { class: 'btn btn-small', title: tr('Vom Boden bis zur Decke unter dem Höhen-Regler'), onclick: () => { const b = zoneBox(n); if (b) { const alt = [n.yVon, n.yBis]; n.yVon = ''; n.yBis = ''; tagsNeu(); const v = zoneHoeheVorschlag(b); [n.yVon, n.yBis] = alt; setzeHoehe(...v); } } }, tr('Wie der Höhen-Regler')) : null,
                    hatWelt() ? h('button', { class: 'btn btn-small', title: tr('Von der Seite ansehen und die Höhe mit der Maus ziehen'), onclick: () => zoneVonDerSeite(n) }, tr('Von der Seite')) : null)),
                hoehe ? tr('Nur was in dieser Höhe liegt, gehört dazu. Darüber und darunter ist Platz für andere Bereiche.') : tr('Leer heißt: vom tiefsten bis zum höchsten Block.'))),
        h('details', null, h('summary', null, tr('Lage')),
            field(n.form === 'kreis' ? tr('Mitte und Radius') : tr('Ecken'), n.form === 'kreis' ? coordRow(n, ['x', 'z', 'r'], lage) : coordRow(n, ['x1', 'z1', 'x2', 'z2'], lage), tr('Auf der Karte: ziehen zum Verschieben, Griffe zum Anpassen.')),
            hoehe && hatWelt() && (n.dim || OVERWORLD) === OVERWORLD ? plaetzeFeld(n, () => zonePlaetzeNeu(n)) : null,
            hoehe && (n.dim || OVERWORLD) === OVERWORLD ? h('div', { class: 'hint' }, n.plaetze?.length ? tr`${n.plaetze.length} Plätze, auf denen Mobs erscheinen können` : tr('Kein Platz für Mobs gefunden – der Welt-Export fehlt, oder in dieser Höhe ist kein Boden.')) : null,
            h('div', { class: 'hint' }, `ID ${n.id}`)),
        nutzer.length ? h('div', { class: 'hint', style: 'margin-top:10px' }, tr('Benutzt von: '), nutzer.map((r, i) => [i ? ', ' : '', h('button', { class: 'link-btn', onclick: () => openRegel(r.id) }, regelName(r))])) : null,
        h('div', { class: 'knoepfe' },
            h('button', { class: 'btn btn-small', onclick: () => ortSpawnen(ortVon(key)) }, tr('Mobs hier spawnen lassen')),
            h('button', { class: 'btn btn-small', onclick: () => regelAmOrt({ art: 'zone', zone: n.id, dimension: n.dim }, n.text) }, tr('Regel hier')),
            h('button', { class: 'btn btn-small', title: tr('Aus dem Bereich ein Spawn-Gebiet mit eigenen Wellen machen'), onclick: () => zoneToGebiet(n) }, tr('In Spawn-Gebiet umwandeln')),
            delBtn())
    ];
}
// Seitenansicht quer durch den Bereich
function zoneVonDerSeite(n) {
    const b = zoneBox(n);
    if (!b) return;
    const zm = (b.z1 + b.z2 + 1) / 2, xm = (b.x1 + b.x2 + 1) / 2, quer = b.x2 - b.x1 >= b.z2 - b.z1, rand = 8;
    mapUI.schnitt = quer ? { a: { x: b.x1 - rand, z: zm }, b: { x: b.x2 + 1 + rand, z: zm }, vb: null, pos: null } : { a: { x: xm, z: b.z1 - rand }, b: { x: xm, z: b.z2 + 1 + rand }, vb: null, pos: null };
    // nah heran, wenn die Höhe begrenzt ist: der Bereich mit etwas Luft darüber und darunter
    if (zoneHatHoehe(n)) {
        const L = Math.hypot(mapUI.schnitt.b.x - mapUI.schnitt.a.x, mapUI.schnitt.b.z - mapUI.schnitt.a.z), w = Math.max(L * 1.1, (b.y2 - b.y1 + 30) * ($('#map-main').clientWidth - 310) / SCHNITT_H);
        const hoch = w * SCHNITT_H / ($('#map-main').clientWidth - 310);
        mapUI.schnitt.vb = { s: L / 2 - w / 2, y: -(b.y1 + b.y2 + 1) / 2 - hoch / 2, w, h: hoch };
    }
    renderMapMain();
}
