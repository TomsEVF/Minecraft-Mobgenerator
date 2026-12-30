'use strict';

/* =====================================================================
 * Karte: Dinge (Loot-Stellen und gescannte Mobs) – zeichnen, zu Häufchen fassen, taggen, Kontextmenüs, Liste
 *
 * Weit weg werden nahe Dinge zu einem Häufchen: ein Ring in den Farben ihrer Tags mit der Anzahl. Näher dran steht jedes
 * Ding einzeln (eigene Form je Art), ganz nah mit dem Bild des Blocks. Farbe = der Tag, der gilt.
 * Was sichtbar ist, entscheiden Ebenen, Höhe, ausgeblendete Tags und der Filter (oberflaeche/filter.js).
 * mapUI.licht = Tag-ID oder '-' (ohne Tag): dieser Tag ist hervorgehoben, der Rest blass.
 * ===================================================================== */

const OHNE_TAG_FARBE = '#8d9691';
function dingFarbe(d) {
    const t = dingTag(d.key);
    return t ? t.farbe : d.k === 'mob' && mobArt(d.obj) ? MOB_FARBE[mobArt(d.obj)] : OHNE_TAG_FARBE;
}
const filterAktiv = () => mapUI.reiter === 'filter' && !filterLeer(mapUI.filter);

// Dinge der Dimension in dieser Höhe: { hell: [passen zum Filter und zum hervorgehobenen Tag], blass: [der Rest, wenn er gezeigt wird] }
function kartenDinge() {
    const L = mapUI.layers, k = filterKontext(), f = mapUI.filter, aktiv = filterAktiv(), hell = [], blass = [];
    const ausDazu = aktiv && f.status.includes('aus');
    for (const d of tagStand().dinge) {
        if (d.dim !== mapUI.dim || !L[d.k === 'mob' ? 'mobs' : 'loot'] || !inY(d.y)) continue;
        if (!mapUI.sel.has(d.key) && !ausDazu && !(d.k === 'mob' ? mapUI.zeigeAusMobs : mapUI.zeigeAus) && dingVersteckt(d) && !(mapUI.licht && dingTags(d.key).some(x => x.tag.id === mapUI.licht))) continue;
        const passt = !aktiv || filterPasst(d, f, k);
        const licht = !mapUI.licht || (mapUI.licht === '-' ? !dingTags(d.key).length : dingTags(d.key).some(x => x.tag.id === mapUI.licht));
        if (passt && licht) hell.push(d); else if (!passt ? mapUI.filterBlass : true) blass.push(d);
    }
    return { hell, blass };
}

/* ---------- Zeichnen ---------- */
let mapHaufen = [];   // [{ x, z, r, dinge }] – data-haufen zeigt hierher
function haufenBilden(dinge, u) {
    // Zellen in Bildschirm-Pixeln: weit weg groß, nah klein, ganz nah gar nicht
    const px = u > 0.67 ? 40 : u > 0.25 ? 26 : u > 0.12 ? 15 : 0;
    if (!px) return dinge.map(d => ({ x: d.x + 0.5, z: d.z + 0.5, dinge: [d] }));
    const g = px * u, zellen = new Map(), vb = mapUI.vb, rand = 40 * u;
    for (const d of dinge) {
        if (d.x < vb.x - rand || d.x > vb.x + vb.w + rand || d.z < vb.z - rand || d.z > vb.z + vb.h + rand) continue;
        const key = Math.floor((d.x + 0.5) / g) + ',' + Math.floor((d.z + 0.5) / g);
        let c = zellen.get(key);
        if (!c) zellen.set(key, c = { x: 0, z: 0, dinge: [] });
        c.x += d.x + 0.5; c.z += d.z + 0.5; c.dinge.push(d);
    }
    return [...zellen.values()].map(c => ({ ...c, x: c.x / c.dinge.length, z: c.z / c.dinge.length }));
}
function dingeLayer(u, isSel, label) {
    const { hell, blass } = kartenDinge(), out = [];
    mapHaufen = [];
    for (const [l, cls] of [[blass, 'dinge blass'], [hell, 'dinge']]) {
        if (!l.length) continue;
        const g = svg('g', { class: cls });
        for (const c of haufenBilden(l, u)) g.append(c.dinge.length > 1 ? haufenZeichnen(c, u, isSel) : c.dinge[0].k === 'mob' ? mobZeichnen(c.dinge[0], u, isSel, label) : spotZeichnen(c.dinge[0], u, isSel));
        out.push(g);
    }
    return out;
}
function haufenZeichnen(c, u, isSel) {
    const n = c.dinge.length, r = Math.min(19, 8 + Math.sqrt(n) * 1.15) * u, i = mapHaufen.push(c) - 1;
    c.r = r;
    const anteile = new Map();
    for (const d of c.dinge) { const f = dingFarbe(d); anteile.set(f, (anteile.get(f) || 0) + 1); }
    const g = svg('g', { class: 'haufen' + (c.dinge.some(d => isSel(d.key)) ? ' sel' : ''), 'data-haufen': i }, svg('circle', { cx: c.x, cy: c.z, r: r + 1.5 * u, class: 'h-rand' }));
    let w = -Math.PI / 2;
    const P = a => `${c.x + Math.cos(a) * r} ${c.z + Math.sin(a) * r}`;
    if (anteile.size === 1) g.append(svg('circle', { cx: c.x, cy: c.z, r, fill: [...anteile.keys()][0] }));
    else for (const [f, k] of [...anteile].sort((a, b) => b[1] - a[1])) {
        const e = w + k / n * 2 * Math.PI;
        g.append(svg('path', { d: `M${c.x} ${c.z} L${P(w)} A${r} ${r} 0 ${e - w > Math.PI ? 1 : 0} 1 ${P(e)} Z`, fill: f }));
        w = e;
    }
    g.append(svg('circle', { cx: c.x, cy: c.z, r: r - 3.5 * u, class: 'h-mitte' }));
    if (r > 9.5 * u) g.append(svg('text', { x: c.x, y: c.z + 4 * u, 'font-size': (n > 99 ? 10 : 11) * u, 'text-anchor': 'middle' }, String(n)));
    const arten = new Map();
    c.dinge.forEach(d => arten.set(d.art, (arten.get(d.art) || 0) + 1));
    g.append(svg('title', null, [...arten].sort((a, b) => b[1] - a[1]).map(([a, k]) => `${k} ${artLabel(a)}`).join('\n')));
    return g;
}
const SPOT_DIR = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
function spotZeichnen(d, u, isSel) {
    const s = d.obj, on = isSel(d.key), farbe = dingFarbe(d), cx = s.x + 0.5, cz = s.z + 0.5;
    const bilder = u < 0.16, rr = bilder ? 13 * u : Math.max(6 * u, 0.6);
    const cls = 'spot' + (on ? ' sel' : '') + (s.status === 'weg' ? ' weg' : '') + (dingVersteckt(d) ? ' aus' : '') + (s.manuell ? ' manuell' : '');
    const titel = svg('title', null, `${dingName(d)} · ${s.x} ${s.y} ${s.z}\n${dingTags(d.key).map(x => x.tag.name).join(', ') || tr('ohne Tag')}`);
    const url = bilder ? iconUrl(spotItem(s), drawMapSoon) : null;
    const g = svg('g', { class: 'map-loot', 'data-ref': d.key });
    g.append(url
        ? svg('g', { class: cls + ' bild' }, svg('circle', { cx, cy: cz, r: rr * (on ? 1.15 : 1), class: 'ring', stroke: farbe }),
            svg('image', { href: url, x: cx - rr * 0.68, y: cz - rr * 0.68, width: rr * 1.36, height: rr * 1.36, style: 'image-rendering:pixelated' }), titel)
        : svg('path', { d: formPath(SPOT_FORM[d.art] || 'kreis', cx, cz, on ? rr * 1.35 : rr), 'fill-rule': 'evenodd', class: cls, fill: farbe }, titel));
    const v = u < 0.35 && s.facing && SPOT_DIR[s.facing.split('_')[0]];   // Blickrichtung; Werkzeugbank: erster Teil von „orientation“
    if (v) {
        const l = bilder ? rr * 1.6 : rr * 2.4, w = bilder ? rr * 0.45 : rr * 0.9;
        g.append(svg('path', { class: 'map-facing', d: `M${cx + v[0] * l} ${cz + v[1] * l} L${cx + v[0] * rr - v[1] * w} ${cz + v[1] * rr + v[0] * w} L${cx + v[0] * rr + v[1] * w} ${cz + v[1] * rr - v[0] * w} Z`, fill: farbe }));
    }
    return g;
}

/* ---------- Auswahl und Ausschnitt ---------- */
const mapDing = ref => tagStand().idx.get(ref);
const wahlDinge = () => [...mapUI.sel].map(mapDing).filter(Boolean);
// Auf der Karte wählen (aus jedem Bereich heraus). hin = auch dorthin zoomen
function karteWaehlen(keys, hin = true) {
    mapUI.sel = new Set(keys);
    mapUI.tool = 'auswahl';
    mapUI.licht = null;
    const l = wahlDinge();
    if (l.length) {
        if (!l.some(d => d.dim === mapUI.dim)) mapUI.dim = l[0].dim;
        for (const d of l) mapUI.layers[d.k === 'mob' ? 'mobs' : 'loot'] = true;
        if (l.length > 1 && !l.some(d => inY(d.y))) mapUI.stufe = 0;
    }
    if (hin && l.length) { karteHinZu(l); return; }
    if (currentView() === 'map') renderMapView(); else showView('map');
}
function karteAusschnitt(x1, z1, x2, z2, rand = 6) {
    const w = Math.max(24, x2 - x1 + 2 * rand), hh = Math.max(24, z2 - z1 + 2 * rand);
    // links und rechts liegen Fenster über der Karte
    const el = $('#map-wrap'), B = el?.clientWidth || innerWidth, frei = Math.max(0.3, (B - 270 - 340) / B), breit = Math.max(w / frei, hh / 0.75 * B / (el?.clientHeight || innerHeight));
    const hoch = breit * (el?.clientHeight || innerHeight) / B;
    mapUI.vb = { x: (x1 + x2 + 1) / 2 - breit * (270 + (B - 610) / 2) / B, z: (z1 + z2 + 1) / 2 - hoch * 0.46, w: breit, h: hoch };
    if (currentView() === 'map') renderMapView(); else showView('map');
}
function karteHinZu(l) {
    if (!l.length) return;
    let a = Infinity, b = Infinity, c = -Infinity, e = -Infinity;
    for (const d of l) { a = Math.min(a, d.x); b = Math.min(b, d.z); c = Math.max(c, d.x); e = Math.max(e, d.z); }
    karteAusschnitt(a, b, c, e);
}
const karteHin = (x, z) => karteAusschnitt(x - 24, z - 24, x + 24, z + 24, 0);

/* ---------- Taggen und Ausblenden ---------- */
function dingeTaggen(l, t, an = true) {
    mapEdit(() => l.forEach(d => dingTagSetzen(d, t.id, an)));
    const n = l.length === 1 ? dingName(l[0]) : tr`${nf(l.length)} Dinge`;
    melde(an ? tr`${n}: Tag „${t.name}“ gegeben` : tr`${n}: Tag „${t.name}“ entfernt`);
}
function dingeAusblenden(l, an) {
    mapEdit(() => l.forEach(d => (d.k === 'mob' ? setMobVersteckt(d.obj, an) : setSpotHidden(d.obj, an))));
    melde(an ? tr`${nf(l.length)} Dinge ausgeblendet – Loot-Stellen werden auch nicht befüllt` : tr`${nf(l.length)} Dinge eingeblendet`);
}

/* ---------- Was passiert mit dem Ding? ---------- */
function lootTableName(lt) {
    if (lt.mode === 'library') { const t = tableById(lt.value); return t ? tableId(t) : tr('noch keine Loot-Table'); }
    return lt.value || tr('noch keine Loot-Table');
}
const wannText = w => (w.wann === 'zeit' ? tr`nach ${fmtUhr(w.zeit)}` : LOOT_WANN.find(x => x[0] === w.wann)?.[1] || '');
function wirkungText(w) {
    if (w.art === 'loot') return `${lootTableName(w.lootTable)}, ${wannText(w)}`;
    if (w.art === 'deko') return tr('nichts, nur Deko');
    if (w.art === 'mob') return MOB_ENTSCHEIDUNGEN.find(x => x[0] === w.was)?.[1] || w.was;
    return '';
}
function folgeText(d) {
    if (d.obj.ausgeblendet === true) return tr('nichts, ausgeblendet');
    if (d.k === 'mob' && mobArt(d.obj)) return mobEntscheidText(mobEntscheid(d.obj.uuid));
    const f = dingFolge(d.key), x = d.k === 'mob' ? f.mob : f.loot || f.deko;
    return x ? wirkungText(x.wirkung) : d.k === 'mob' ? tr('bleibt, wie er ist') : tr('noch nichts');
}

// Kopf des Eigenschaften-Fensters: Tags mit × und „+ Tag“. l = Dinge
function tagLeiste(l) {
    const n = new Map();
    for (const d of l) for (const x of dingTags(d.key)) { const e = n.get(x.tag) || { n: 0, weg: x }; e.n++; n.set(x.tag, e); }
    return h('div', { class: 'tags' }, [...n].map(([t, e]) => {
        const s = schild(t, () => dingeTaggen(l.filter(d => dingTags(d.key).some(x => x.tag === t)), t, false), e.n < l.length ? `${t.name} ${nf(e.n)}/${nf(l.length)}` : '');
        if (l.length === 1) s.title = `${t.name} · ${TAG_WEG[e.weg.weg]}${e.weg.ort ? ` (${e.weg.ort.name})` : ''}`;
        s.classList.add('klick');
        s.querySelector('b').addEventListener('click', () => oeffneTag(t.id));
        return s;
    }), h('button', { type: 'button', class: 'dazu', onclick: ev => menueAn(ev.currentTarget, tagWahl(t => dingeTaggen(l, t, true), { ohne: [...n].filter(([, e]) => e.n === l.length).map(([t]) => t.id) })) }, tr('+ Tag')));
}
const folgeZeile = (k, v, klein) => h('div', null, h('span', null, k), h('span', null, v, klein ? h('small', null, klein) : null));
function dingFolgeBlock(d) {
    const w = dingWirkungen(d), g = w.find(x => x.gilt), hand = d.k === 'mob' && mobArt(d.obj);
    const orte = tagStand().orte.liste.filter(o => o.dim === d.dim && o.enthaelt(d.x, d.y, d.z)).sort((a, b) => b.groesse - a.groesse);
    return h('div', { class: 'folge' },
        folgeZeile(d.k === 'mob' ? tr('Verhalten') : tr('Bekommt'), folgeText(d), hand ? tr('von Hand entschieden') : g ? [tr('durch Tag '), h('button', { class: 'link-btn', onclick: () => oeffneTag(g.tag.id) }, g.tag.name), g.ort ? ` · ${g.ort.name}` : ''] : null),
        w.some(x => !x.gilt || hand) ? folgeZeile(tr('Überstimmt'), w.filter(x => !x.gilt || hand).map(x => `${x.tag.name}: ${wirkungText(x.wirkung)}`).join(' · '), tr('Von Hand geht vor Ort, der innere Ort vor dem äußeren, dann zählt die Reihenfolge der Tags.')) : null,
        orte.length ? folgeZeile(tr('Liegt in'), orte.map((o, i) => [i ? ' › ' : '', h('button', { class: 'link-btn', onclick: () => ortZeigen(o.key) }, o.name)])) : null);
}

/* ---------- Kontextmenü ---------- */
function dingMenue(X, Y, l = wahlDinge()) {
    if (!l.length) return;
    const ein = l.length === 1 ? l[0] : null, d0 = l[0], arten = [...new Set(l.map(d => d.art))], a = arten[0];
    const st = tagStand(), sichtbar = st.dinge.filter(d => d.dim === d0.dim && (!dingVersteckt(d) || mapUI.sel.has(d.key)));
    const tags = [...new Set(l.flatMap(d => dingTags(d.key).map(x => x.tag)))];
    const ort = st.orte.liste.filter(o => o.dim === d0.dim && o.enthaelt(d0.x, d0.y, d0.z)).sort((p, q) => p.groesse - q.groesse)[0];
    const waehle = (text, pred) => { const m = sichtbar.filter(pred); return { text, rechts: nf(m.length), tun: () => karteWaehlen(m.map(d => d.key), false) }; };
    const loot = l.filter(d => d.k === 'loot'), mobs = l.filter(d => d.k === 'mob');
    const versteckt = l.some(d => (d.k === 'mob' ? mobVersteckt(d.obj) : d.obj.ausgeblendet === true));
    menue(X, Y, [
        { text: tr('Tag geben'), unter: () => tagWahl(t => dingeTaggen(l, t, true)) },
        tags.length ? { text: tr('Tag entfernen'), unter: tags.map(t => ({ el: schild(t), tun: () => dingeTaggen(l.filter(d => dingTags(d.key).some(x => x.tag === t)), t, false) })) } : null,
        arten.length === 1 ? { text: tr('Gleiche auswählen'), unter: [
            waehle(tr`Alle: ${artLabel(a)}`, d => d.art === a),
            d0.k === 'mob' && ein ? waehle(tr`Alle: ${mobTypName(d0.obj.typ)}`, d => d.k === 'mob' && d.obj.typ === d0.obj.typ) : null,
            ort ? waehle(tr`Nur in ${ort.name}`, d => d.art === a && ort.enthaelt(d.x, d.y, d.z)) : null,
            waehle(tr('Im Umkreis von 30'), d => d.art === a && Math.hypot(d.x - d0.x, d.z - d0.z) <= 30),
            waehle(tr('Ohne Tag'), d => d.art === a && !dingTags(d.key).length)] }
            : { text: tr('Nur eine Art behalten'), unter: arten.map(x => { const m = l.filter(d => d.art === x); return { text: artLabel(x), rechts: nf(m.length), tun: () => karteWaehlen(m.map(d => d.key), false) }; }) },
        '-',
        mobs.length ? { text: tr('Mob: was passiert?'), unter: MOB_ENTSCHEIDUNGEN.filter(([k]) => k !== 'ersetzen').map(([k, t]) => ({ text: t, haken: mobs.every(d => mobArt(d.obj) === k), tun: () => mapEdit(() => mobs.forEach(d => { if (k !== 'neu' || d.obj.snbt) setMobEntscheid(d.obj, k); })) }))
            .concat([{ text: tr('ersetzen durch …'), tun: () => { karteWaehlen(mobs.map(d => d.key), false); mapEdit(() => mobs.forEach(d => setMobEntscheid(d.obj, 'ersetzen', { mob: state.mobs[0]?.id || '', vanilla: '', variante: '' }))); } }]) } : null,
        { text: tr('Hinzoomen'), tun: () => karteHinZu(l) },
        ein ? { text: tr('Koordinaten kopieren'), rechts: `${ein.x} ${ein.y} ${ein.z}`, tun: () => copyText(`${ein.x} ${ein.y} ${ein.z}`) } : null,
        ein ? { text: tr('Regel hier anlegen'), tun: () => { showView('map'); regelAmOrt({ art: 'punkt', dimension: ein.dim, punkt: { x: ein.x, y: ein.y, z: ein.z }, radius: 8 }, dingName(ein)); } } : null,
        versteckt ? { text: tr('Wieder einblenden'), tun: () => dingeAusblenden(l, false) } : { text: tr('Ausblenden'), tun: () => dingeAusblenden(l, true) },
        loot.some(d => d.obj.manuell) ? { text: tr('Löschen'), rot: true, rechts: tr('Entf'), tun: deleteSelection } : null,
        '-',
        { text: tr('Auswahl aufheben'), rechts: 'Esc', aus: !mapUI.sel.size, tun: () => karteWaehlen([], false) }
    ], [h('b', null, ein ? dingName(ein) : tr`${nf(l.length)} Dinge`), ein ? `${ein.x} / ${ein.y} / ${ein.z} · ${folgeText(ein)}` : arten.map(artLabel).slice(0, 4).join(', ')]);
}

// Rechtsklick ins Leere
function kartenMenue(X, Y, p) {
    const biom = biomBei(Math.floor(p.x), Math.floor(p.z));
    const x = Math.floor(p.x), z = Math.floor(p.z), orte = orteBei(x, z), y = punktY(x, z);
    const nah = tagStand().dinge.filter(d => d.dim === mapUI.dim && inY(d.y) && !dingVersteckt(d) && Math.hypot(d.x - x, d.z - z) <= 30);
    const setz = (als, extra) => () => { Object.assign(mapUI, { punktAls: als, ...extra }); const alt = mapUI.tool; mapUI.tool = 'punkt'; toolClick(p); mapUI.tool = alt; renderMapMain(); };
    const werk = t => () => { const alt = mapUI.tool; mapUI.tool = t; toolClick(p); mapUI.tool = alt; renderMapMain(); };
    menue(X, Y, [
        { text: tr('Hier einfügen'), unter: () => [
            { text: tr('Loot-Stelle'), unter: Object.entries(LOOT_ARTS).filter(([k]) => ART_BLOCK[k]).map(([k, a]) => ({ el: h('span', { class: 'm-text item-cell' }, icon(a.icon), a.label), tun: setz('loot', { lootArt: k }) })) },
            { text: tr('Mob'), tun: werk('mob'), rechts: mapUI.mobNeu.vanilla ? mobTypName(mapUI.mobNeu.vanilla) : mobEntryById(mapUI.mobNeu.mob) ? mobEntryLabel(mobEntryById(mapUI.mobNeu.mob)) : '' },
            ...punktZiele('spawn').map(g => ({ text: tr`Spawnpunkt für ${g.name || g.id}`, tun: setz('spawn', { punktZiel: g.id }) })),
            { text: tr('Startplattform'), tun: setz('plattform') },
            state.spiel?.lobby?.an ? { text: tr('Lobby-Punkt'), tun: setz('lobby') } : null,
            { text: tr('Notiz'), tun: werk('notiz') }] },
        { text: tr('Regel hier anlegen'), unter: REGEL_WERKZEUG_WENN.map(([k, l]) => ({ text: l, tun: () => { mapUI.regelWenn = k; regelKlick({ x, y, z }); } })) },
        { text: tr('Ort zeichnen'), rechts: 'R', tun: () => { mapUI.als = 'zone'; setMapTool('rechteck'); } },
        hatWelt() ? { text: tr('Raum hier erkennen'), tun: () => raumKlick({ x, y, z }) } : null,
        biom ? { text: tr`Biom „${biomName(biom)}“ als Ort`, tun: () => biomAlsOrt([biom]) } : { text: tr('Biom als Ort'), unter: () => biomWahl(b => biomAlsOrt([b]), { dim: mapUI.dim }) },
        '-',
        ...orte.map(o => ({ el: h('span', { class: 'm-text item-cell' }, h('span', { class: 'farbe', style: `--c:${o.farbe}` }), o.name), unter: () => ortPunkte(o) })), orte.length ? '-' : null,
        { text: tr('Alles im Umkreis von 30 wählen'), rechts: nf(nah.length), aus: !nah.length, tun: () => karteWaehlen(nah.map(d => d.key), false) },
        { text: tr('Alles Sichtbare wählen'), rechts: TASTE + 'A', tun: selectAllVisible },
        { text: tr('Mit Lasso wählen'), haken: mapUI.form === 'lasso', tun: () => { mapUI.form = mapUI.form === 'lasso' ? 'rechteck' : 'lasso'; setMapTool('auswahl'); } },
        '-',
        { text: tr('Koordinaten kopieren'), rechts: `${x} ${y} ${z}`, tun: () => copyText(`${x} ${y} ${z}`) },
        { text: tr('Alles zeigen'), rechts: '0', tun: () => { mapUI.vb = null; drawMap(); } }
    ], [h('b', null, `${x} / ${z}`), orte.length ? orte.map(o => o.name).join(' in ') : tr('kein Ort')]);
}
const punktZiele = als => (als === 'spawn' ? state.welt.gebiete.filter(g => g.art === 'punkte' && !g.vorlage) : state.bausteine.filter(b => b.typ === 'plattformen'));
// Baustein für Startplattformen – wird beim ersten Setzen angelegt
function plattformZiel() {
    let b = blockById(mapUI.punktZiel);
    if (b?.typ !== 'plattformen') b = blockById(state.spiel?.start?.plattformen) || punktZiele('plattform')[0];
    if (!b) {
        b = newBlock('plattformen');
        b.id = uniqueId(state.bausteine, b.name);
        state.bausteine.push(b);
        if (state.spiel?.start && !state.spiel.start.plattformen) state.spiel.start.plattformen = b.id;
    }
    mapUI.punktZiel = b.id;
    return b;
}

/* ---------- Liste statt Karte ---------- */
function renderListe() {
    const el = $('#map-liste');
    if (!el) return;
    el.hidden = !mapUI.liste;
    $('#map-main').classList.toggle('als-liste', !!mapUI.liste);
    if (!mapUI.liste) { el.replaceChildren(); return; }
    const w = state.welt, l = kartenDinge().hell, sel = mapUI.sel;
    const sortierung = { name: d => dingName(d).toLowerCase(), folge: folgeText, y: d => d.y, tags: d => dingTags(d.key).map(x => x.tag.name).join() };
    const [sk, sr] = mapUI.listeSort || ['name', 1], wert = sortierung[sk], werte = new Map(l.map(d => [d, wert(d)]));
    l.sort((a, b) => { const p = werte.get(a), q = werte.get(b); return (p < q ? -1 : p > q ? 1 : 0) * sr || a.x - b.x; });
    const zeigen = l.slice(0, mapUI.listeBis || 200);
    const status = s => w.lootStellen.filter(x => x.status === s).length, neu = status('neu'), weg = status('weg');
    const spalte = (k, t) => h('th', null, h('button', { onclick: () => { mapUI.listeSort = [k, sk === k ? -sr : 1]; renderListe(); } }, t, sk === k ? (sr > 0 ? ' ↑' : ' ↓') : ''));
    const alle = l.length > 0 && l.every(d => sel.has(d.key));
    const rollt = el.scrollTop;
    el.replaceChildren(
        h('div', { class: 'row liste-kopf' }, h('b', { class: 'zahl' }, tr`${nf(l.length)} Dinge`), sel.size ? h('span', { class: 'muted' }, tr`${nf(sel.size)} ausgewählt`) : null, h('span', { class: 'spacer' }),
            neu ? h('button', { class: 'btn btn-small', onclick: () => mapEdit(() => w.lootStellen.forEach(s => { if (s.status === 'neu') s.status = ''; })) }, tr`„neu“-Markierung entfernen (${neu})`) : null,
            weg ? h('button', { class: 'btn btn-small btn-danger', onclick: () => {
                if (!confirm(tr`${weg} verschwundene Loot-Stellen aus der Liste entfernen?`)) return;
                mapEdit(() => { w.lootStellen = w.lootStellen.filter(s => s.status !== 'weg'); });
            } }, tr`Verschwundene entfernen (${weg})`) : null),
        h('table', { class: 'stats' },
            h('thead', null, h('tr', null, h('th', null, h('input', { type: 'checkbox', checked: alle, 'aria-label': tr('Alle wählen'), onchange: () => karteWaehlen(alle ? [] : l.map(d => d.key), false) })),
                spalte('name', tr('Ding')), spalte('tags', tr('Tags')), spalte('folge', tr('Was passiert')), spalte('y', tr('Position')), h('th', null, ''))),
            h('tbody', null, zeigen.map(d => {
                const s = d.obj, um = () => { sel.has(d.key) ? sel.delete(d.key) : sel.add(d.key); renderListe(); renderMapInspector(); };
                return h('tr', { class: (sel.has(d.key) ? 'gewaehlt ' : '') + (s.status ? 'st-' + s.status : '') + (dingVersteckt(d) ? ' st-aus' : ''), onclick: ev => { if (!ev.target.closest('button,input')) { if (!ev.shiftKey && !ev.metaKey && !ev.ctrlKey) sel.clear(); um(); } },
                    ...kontext((X, Y) => { if (!sel.has(d.key)) { mapUI.sel = new Set([d.key]); renderListe(); renderMapInspector(); } dingMenue(X, Y); }) },
                    h('td', null, h('input', { type: 'checkbox', checked: sel.has(d.key), 'aria-label': tr('Auswählen'), onchange: um })),
                    h('td', null, h('div', { class: 'item-cell' }, icon(dingIcon(d)), dingName(d), d.k === 'loot' && spotArtGuessed(s) ? h('span', { class: 'muted', title: tr('Ohne Gruppe in der CSV – aus dem Block abgeleitet') }, '*') : null)),
                    h('td', null, h('div', { class: 'tags eng' }, dingTags(d.key).map(x => schild(x.tag)))),
                    h('td', { class: 'muted' }, folgeText(d)),
                    h('td', { class: 'zahl' }, `${d.x} / ${d.y} / ${d.z}`),
                    h('td', { class: 'nowrap' }, s.status === 'neu' ? h('span', { class: 'badge green' }, tr('neu')) : d.k === 'loot' && s.fehlt ? h('span', { class: 'badge' }, tr('wird aufgestellt')) : s.status === 'weg' || s.fehlt ? h('span', { class: 'badge' }, tr('verschwunden')) : null));
            }))),
        l.length > zeigen.length ? h('button', { class: 'btn btn-small', style: 'margin:10px', onclick: () => { mapUI.listeBis = (mapUI.listeBis || 200) + 500; renderListe(); } }, tr`${nf(l.length - zeigen.length)} weitere zeigen`) : null,
        !l.length ? h('div', { class: 'empty-note', style: 'padding:14px' }, tr('Nichts passt zu Filter und Ebenen.')) : null);
    el.scrollTop = rollt;
}
