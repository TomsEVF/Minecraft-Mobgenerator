'use strict';

/* =====================================================================
 * Karte: Biome als Orte (Modell: welt/biome.js)
 *
 * Auswahl eines Bioms, Färbung auf der Karte (nur mit Biom-Daten aus dem Welt-Export), Eigenschaften und „Mobs hier
 * spawnen lassen“ (für alle Orte). Ref auf der Karte: 'b~<id>'.
 * ===================================================================== */

/* ---------- Auswählen ---------- */
// Suchfeld und Liste der Biome für ein Menü: fn(biom). Was in der geladenen Welt vorkommt, steht oben (mit Anteil).
function biomWahl(fn, { ohne = [], dim = '' } = {}) {
    const box = h('div');
    const ein = h('input', { type: 'text', placeholder: tr('Biom suchen'), 'aria-label': tr('Biom suchen'), spellcheck: 'false' });
    const fertig = b => { menueZu(); fn(b); };
    const fl = biomDaten()?.flaechen() || new Map(), alle = [...fl.values()].reduce((a, e) => a + e.n, 0);
    const liste = [...new Set([...fl.keys(), ...[...BIOMES.keys()].filter(b => availIn('biomes', b))])].filter(b => !ohne.includes(b) && (!dim || biomDim(b) === dim));
    const zeile = b => h('button', { type: 'button', class: 'm', role: 'menuitem', title: b, onclick: () => fertig(b) }, h('span', { class: 'm-text' }, biomName(b)),
        h('span', { class: 'rechts' }, fl.has(b) ? `${Math.max(1, Math.round(fl.get(b).n / alle * 100))} %` : biomDim(b) === 'minecraft:the_nether' ? 'Nether' : biomDim(b) === 'minecraft:the_end' ? tr('Ende') : ''));
    const malen = () => {
        const q = ein.value.trim().toLowerCase();
        const l = liste.filter(b => !q || biomName(b).toLowerCase().includes(q) || b.includes(q));
        const da = l.filter(b => fl.has(b)).sort((a, b) => fl.get(b).n - fl.get(a).n), rest = l.filter(b => !fl.has(b)).sort((a, b) => biomName(a).localeCompare(biomName(b)));
        box.replaceChildren(...(da.length ? [h('div', { class: 'm-hinweis' }, tr('In deiner Welt'))] : []), ...da.map(zeile), ...(da.length && rest.length ? [h('div', { class: 'm-hinweis' }, tr('Alle anderen'))] : []), ...rest.map(zeile),
            q && !l.length && BIOM_RE.test(q) ? h('button', { type: 'button', class: 'm', role: 'menuitem', onclick: () => fertig(biomKurz(q)) }, tr`„${q}“ übernehmen (Biom aus einem anderen Datapack)`) : '');
    };
    ein.addEventListener('input', malen);
    ein.addEventListener('keydown', ev => { if (ev.key === 'Enter') box.querySelector('button')?.click(); });
    malen();
    return [ein, h('div', { class: 'm-rollt' }, box)];
}
// Ein Biom als Ort: das vorhandene, wenn es genau dieses schon gibt
function biomAlsOrt(biome, extra = {}) {
    const da = (state.welt.biome || []).find(b => !extra.alle && !b.alle && b.biome.length === biome.length && biome.every(x => b.biome.includes(x)));
    let b = da;
    if (!da) mapEdit(() => { b = biomAnlegen(biome, extra); });
    showView('map');
    ortZeigen('b' + SEP + b.id);
    if (!da) melde(tr`Biom „${biomOrtName(b)}“ ist jetzt ein Ort: Du kannst ihm Tags, Regeln und Mob-Spawning geben.`);
    return b;
}
// Menü „Ort anlegen“ (+ in der Übersicht)
function ortNeuMenue(el) {
    menueAn(el, [
        { text: tr('Bereich zeichnen'), rechts: 'R', tun: () => { showView('map'); mapUI.als = 'zone'; mapUI.liste = false; setMapTool('rechteck'); } },
        hatWelt() ? { text: tr('Raum erkennen'), tun: () => { showView('map'); mapUI.liste = false; setMapTool('raum'); } } : null,
        '-',
        { text: tr('Biom als Ort'), unter: () => biomWahl(b => biomAlsOrt([b])) },
        { text: tr('Ganze Dimension als Ort'), unter: DIMENSIONS.map(([dim, l]) => ({ text: l, tun: () => biomAlsOrt([], { alle: true, dim, name: l }) })) }
    ]);
}

/* ---------- Färben ---------- */
const biomBilder = new Map();
// Bild der Zellen eines Biom-Orts an der Oberfläche oder unter dem Schnitt (1 Pixel je Zelle)
function biomBild(b, schnitt = null) {
    const d = biomDaten(b.dim);
    if (!d || b.alle) return null;
    const key = `${d.m.info.erstellt}|${b.biome.join()}|${b.farbe}|${b.yVon}|${b.yBis}|${schnitt}`, alt = biomBilder.get(b.id);
    if (alt?.key === key && alt.d === d) return alt.c;
    const C = d.C, x0 = Math.ceil(d.m.x1 / C) * C, z0 = Math.ceil(d.m.z1 / C) * C, W = Math.ceil((d.m.x2 - x0) / C), H = Math.ceil((d.m.z2 - z0) / C);
    const px = new Uint8ClampedArray(W * H * 4), [r, g, bl] = [1, 3, 5].map(i => parseInt(b.farbe.slice(i, i + 2), 16)), set = new Set(b.biome), hoehe = biomHoehe(b);
    d.zellen(schnitt, (x, z, i) => {
        if (!set.has(d.palette[i])) return;
        const y = schnitt ?? d.oben(x, z);
        if (y < hoehe.y1 || y > hoehe.y2) return;
        const o = ((z - z0) / C * W + (x - x0) / C) * 4;
        px[o] = r; px[o + 1] = g; px[o + 2] = bl; px[o + 3] = 255;
    });
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    c.getContext('2d').putImageData(new ImageData(px, W, H), 0, 0);
    Object.assign(c, { x0, z0, C });
    biomBilder.set(b.id, { key, d, c });
    return c;
}
// Auf eine Zeichenfläche malen, deren Einheit ein Block ist
function biomMalen(g, b, alpha, schnitt = null) {
    const c = biomBild(b, schnitt);
    if (!c) return;
    g.save();
    g.imageSmoothingEnabled = false;
    g.globalAlpha = alpha;
    g.drawImage(c, c.x0, c.z0, c.width * c.C, c.height * c.C);
    g.restore();
}
// Alle Biom-Orte der Karte, die kleinen (genaueren) zuletzt; der gewählte kräftig
function biomeMalen(g) {
    if (!mapUI.layers.biome) return;
    const st = aktStufe(), schnitt = st.ebene === 'schicht' && st.schnitt != null ? st.schnitt : null;
    const l = ortListe().filter(o => o.art === 'biom' && !o.obj.alle), wahl = l.some(o => mapUI.sel.has(o.key)), licht = mapUI.licht && mapUI.licht !== '-' ? tagById(mapUI.licht) : null;
    for (const o of l.sort((a, b) => b.groesse - a.groesse)) biomMalen(g, o.obj, mapUI.sel.has(o.key) || licht?.orte.includes(o.key) ? 0.5 : wahl || licht ? 0.1 : 0.24, schnitt);
}
// Biom an einer Stelle der Karte ('' ohne Daten)
function biomBei(x, z) {
    const d = biomDaten(mapUI.dim);
    return d ? d.an(x, punktY(x, z), z) : '';
}

/* ---------- Mobs hier spawnen lassen ---------- */
// Fertige Mischungen: [Name, Mobs als [Art, Häufigkeit, von, bis]]
const SPAWN_MISCHUNGEN = [
    [tr('Monster wie im Spiel'), [['zombie', 10, 1, 3], ['skeleton', 10, 1, 3], ['spider', 10, 1, 2], ['creeper', 10, 1, 1], ['enderman', 1, 1, 1], ['witch', 1, 1, 1]]],
    [tr('Wüste'), [['husk', 20, 1, 3], ['skeleton', 6, 1, 2], ['spider', 6, 1, 1], ['creeper', 6, 1, 1]]],
    [tr('Schnee'), [['stray', 20, 1, 3], ['zombie', 8, 1, 2], ['creeper', 6, 1, 1]]],
    [tr('Sumpf'), [['bogged', 10, 1, 2], ['slime', 8, 1, 2], ['witch', 4, 1, 1], ['zombie', 8, 1, 2]]],
    [tr('Überfall'), [['pillager', 14, 2, 4], ['vindicator', 6, 1, 2], ['witch', 3, 1, 1], ['ravager', 1, 1, 1]]],
    [tr('Nether'), [['zombified_piglin', 12, 1, 3], ['piglin', 8, 1, 3], ['magma_cube', 4, 1, 2], ['blaze', 3, 1, 2], ['wither_skeleton', 3, 1, 2]]],
    [tr('Tiere'), [['cow', 8, 2, 3], ['sheep', 10, 2, 3], ['pig', 8, 2, 3], ['chicken', 8, 2, 3]]]
];
const spawnMischung = l => l.filter(([m]) => MOB_BY_ID.has(m) && mobAvailable(MOB_BY_ID.get(m))).map(([vanilla, gewicht, von, bis]) => newSpawnMob({ vanilla, gewicht, von, bis }));
// Tag mit Mob-Spawning an einem Ort: den vorhandenen öffnen, sonst einen anlegen
function ortSpawnen(o) {
    let t = ortTags(o.key).find(x => x.tut.some(w => w.art === 'spawn'));
    if (!t) mapEdit(() => {
        t = tagAnlegen(tr`Mobs: ${o.name}`, { orte: [o.key] });
        t.tut.push({ ...newWirkung('spawn'), je: o.art === 'biom' ? 'spieler' : 'ort' });
    });
    oeffneTag(t.id);
}
// Wellen nur für diesen Ort: eine Vorlage und ein Tag dazu
function ortWellenNeu(o) {
    mapEdit(() => {
        const g = newGebietNamed(tr`Wellen ${o.name}`);
        g.vorlage = true;
        state.welt.gebiete.push(g);
        const t = tagAnlegen(g.name, { orte: [o.key] });
        t.tut.push({ ...newWirkung('wellen'), gebiet: g.id });
        offenerTag = t.id;
    });
    showView('tags');
}

/* ---------- Eigenschaften ---------- */
function biomInspector(it, head) {
    const b = it.obj, key = 'b' + SEP + b.id, d = biomDaten(b.dim), o = ortVon(key);
    const neu = () => { mapPushUndo(false); b.biome.length || b.alle || (b.name ||= ''); mapCommit(); };
    const anteil = d && !b.alle ? b.biome.reduce((a, x) => a + (d.flaechen().get(x)?.n || 0), 0) / ([...d.flaechen().values()].reduce((a, e) => a + e.n, 0) || 1) : 0;
    const lage = () => { mapPushUndo(false); inspChange(); };
    return [
        head(biomOrtName(b), [b.alle ? tr('Dimension') : tr('Biom'), anteil ? tr`${Math.max(1, Math.round(anteil * 100))} % der Karte` : ''].filter(Boolean).join(' · '), h('span', { class: 'farbe', style: `--c:${b.farbe};margin-top:4px` })),
        ortTeil(key),
        !d && !b.alle ? h('p', { class: 'hint' }, tr('Auf der Karte ist das Biom nicht zu sehen: Der Welt-Export enthält keine Biome. Im Spiel erkennt das Datapack es trotzdem. Mobs, Regeln und Wellen wirken also, nur Loot-Tags am Biom treffen keine Truhen.'))
            : o?.weit && !b.alle ? h('p', { class: 'hint' }, tr('In der geladenen Welt kommt das Biom an der Oberfläche nicht vor.')) : null,
        h('details', { open: true }, h('summary', null, b.alle ? tr('Name und Höhe') : tr('Welche Biome?')),
            b.alle ? null : field(tr('Biome'), h('div', { class: 'tags' }, b.biome.map((x, i) => h('span', { class: 'chip', title: x }, biomName(x), h('button', { type: 'button', title: tr('Entfernen'), 'aria-label': tr`${biomName(x)} entfernen`, onclick: () => mapEdit(() => { b.biome.splice(i, 1); }) }, '×'))),
                h('button', { type: 'button', class: 'dazu', onclick: ev => menueAn(ev.currentTarget, biomWahl(x => mapEdit(() => { if (!b.biome.length) b.dim = biomDim(x); b.biome.push(x); }), { ohne: b.biome, dim: b.biome.length ? b.dim : '' })) }, tr('+ Biom'))), tr('Mehrere Biome gelten zusammen als ein Ort, zum Beispiel alle Wälder.')),
            field(tr('Name'), h('div', { class: 'row', style: 'gap:6px' }, textInput(b, 'name', { ch: () => { inspChange(); const t = $('#map-inspector h2'); if (t) t.textContent = biomOrtName(b); } }),
                h('input', { type: 'color', class: 'color-input', value: b.farbe, 'aria-label': tr('Farbe'), oninput: ev => { b.farbe = ev.target.value; inspChange(); } }))),
            ortInfoFeld(b),
            ortsnameFeld(b, inspChange),
            field(tr('Höhe'), h('div', { class: 'range-input' }, numInput(b, 'yVon', { step: 1, width: 74, ch: lage, placeholder: tr('unten') }), h('span', null, tr('bis')), numInput(b, 'yBis', { step: 1, width: 74, ch: lage, placeholder: tr('oben') })), tr('Leer heißt: vom tiefsten bis zum höchsten Block. So lässt sich zum Beispiel nur der Untergrund eines Bioms nehmen.')),
            field(tr('Dimension'), selectInput(b, 'dim', DIMENSIONS, { ch: () => {}, after: neu, style: 'width:auto' })),
            h('div', { class: 'hint' }, `ID ${b.id}`)),
        h('div', { class: 'knoepfe' },
            h('button', { class: 'btn btn-small', onclick: () => ortSpawnen(ortVon(key)) }, tr('Mobs hier spawnen lassen')),
            h('button', { class: 'btn btn-small', onclick: () => regelAmOrt({ art: 'biom', biom: b.id, dimension: b.dim }, biomOrtName(b)) }, tr('Regel hier')),
            delBtn())
    ];
}
