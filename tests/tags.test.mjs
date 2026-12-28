/* Tags, Orte in Orten, Höhengrenzen, Filter und die Übersetzung ins Datapack (welt/tags.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladeApp, aufrufe, funktionen } from './app.mjs';
import { beispielProjekt } from './beispielprojekt.mjs';

// Kleine Welt: Burg (ganze Höhe), darin ein Keller (Y 10–30) und ein Turm (Y 80–120), Truhen auf verschiedenen Höhen
function welt() {
    const a = ladeApp();
    a.call(() => {
        setVersion('26.1.2');
        state.datapack.namespace = 'test';
        const t = newTable(); t.type = 'chest'; t.path = 'chests/a'; t.pools[0] ||= newPool(); t.pools[0].entries = [{ ...newEntry('item'), name: 'bread' }];
        const u = clone(t); u.id = uid(); u.path = 'chests/b';
        state.tables = [t, u]; state.current = t.id;
        if (!state.mobs.length) addMobEntry(newMobState(), false);
        globalThis.TA = t.id; globalThis.TB = u.id;
        const zone = (id, text, x1, z1, x2, z2, extra = {}) => ({ id, typ: 'zone', form: 'rechteck', text, farbe: '#fff', dim: 'minecraft:overworld', x1, z1, x2, z2, yVon: '', yBis: '', plaetze: [], ...extra });
        state.welt.planung = [
            zone('burg', 'Burg', 0, 0, 100, 100), zone('keller', 'Keller', 10, 10, 40, 40, { yVon: 10, yBis: 30 }), zone('turm', 'Turm', 10, 10, 40, 40, { yVon: 80, yBis: 120 })
        ];
        const s = (x, y, z, extra = {}) => ({ dimension: 'minecraft:overworld', x, y, z, block: 'minecraft:chest', gruppe: 'behaelter', plaetze: 27, inhalt: '3', name: '', uuid: '', kategorie: '', status: '', ...extra });
        state.welt.lootStellen = [s(20, 20, 20), s(20, 90, 20), s(20, 60, 20), s(300, 60, 300), s(30, 20, 30, { block: 'minecraft:oak_shelf', gruppe: 'regal', plaetze: 3, inhalt: '0' })];
        globalThis.K = (x, y, z) => `l~minecraft:overworld|${x}|${y}|${z}|`;
        globalThis.lootTag = (name, table, extra = {}, w = {}) => tagAnlegen(name, { ...extra, tut: [{ ...newWirkung('loot'), lootTable: { mode: 'library', value: table }, ...w }] });
        tagsNeu();
    });
    return a;
}
const fehler = r => r.problems.filter(p => p[0] === 'err').map(p => p[1]);
// Jede aufgerufene eigene Funktion muss es geben
function heil(files) {
    const da = funktionen(files);
    return aufrufe(files).filter(([f]) => f.startsWith('test:') && !da.has(f)).map(([f, p]) => `${p} → ${f}`);
}

test('Orte liegen ineinander und übereinander', () => {
    const a = welt();
    const o = a.run('tagStand(true).orte.liste.map(o => [o.key, o.eltern, o.tiefe])');
    assert.deepEqual(o, [['n~burg', null, 0], ['n~keller', 'n~burg', 1], ['n~turm', 'n~burg', 1]]);
    assert.deepEqual(a.run(`['n~keller', 'n~turm'].map(k => tagStand().dinge.filter(d => tagStand().orte.idx.get(k).enthaelt(d.x, d.y, d.z)).map(d => d.y))`), [[20, 20], [90]]);
});

test('Ein Bereich in einem Raum liegt im Raum, nicht nur in der Burg', () => {
    const a = welt();
    a.run(`state.welt.raeume = [hydrateRaum({ id: 'saal', name: 'Saal', quader: [{ x1: 50, y1: 60, z1: 50, x2: 70, y2: 65, z2: 70 }] })];
        state.welt.planung.push({ id: 'ecke', typ: 'zone', form: 'kreis', text: 'Thron', dim: 'minecraft:overworld', x: 60, z: 60, r: 4, yVon: 60, yBis: 64, plaetze: [] }); tagsNeu();`);
    assert.deepEqual(a.run(`tagStand().orte.liste.filter(o => o.key === 'n~ecke' || o.key === 'r~saal').map(o => [o.key, o.eltern])`), [['n~ecke', 'r~saal'], ['r~saal', 'n~burg']]);
});

test('Das Genauere gewinnt: von Hand, innerer Ort, äußerer Ort, automatisch', () => {
    const a = welt();
    a.run(`lootTag('Rest', TA, { auto: [newFilter({ arten: ['loot'] })] }); lootTag('Burg', TA, { orte: ['n~burg'] }); lootTag('Keller', TB, { orte: ['n~keller'] }); lootTag('Hand', TB);
        dingTagSetzen(tagStand(true).idx.get(K(20, 90, 20)), 'hand'); tagsNeu();
        globalThis.gilt = (x, y, z) => { const f = dingFolge(K(x, y, z)); return f.loot && [f.loot.tag.id, f.loot.weg]; };`);
    assert.deepEqual(a.run('gilt(20, 20, 20)'), ['keller', 'ort']);
    assert.deepEqual(a.run('gilt(20, 90, 20)'), ['hand', 'hand']);
    assert.deepEqual(a.run('gilt(20, 60, 20)'), ['burg', 'ort']);
    assert.deepEqual(a.run('gilt(300, 60, 300)'), ['rest', 'auto']);
    const w = a.run('dingWirkungen(tagStand().idx.get(K(20, 20, 20))).map(x => [x.tag.id, x.gilt, x.von.id])');
    assert.deepEqual(w, [['keller', true, 'keller'], ['burg', false, 'keller'], ['rest', false, 'keller']]);
});

test('Einen Tag wegnehmen, der über den Ort kommt, und wieder geben', () => {
    const a = welt();
    a.run(`lootTag('Burg', TA, { orte: ['n~burg'] }); globalThis.ding = () => tagStand(true).idx.get(K(20, 60, 20)); dingTagSetzen(ding(), 'burg', false);`);
    assert.deepEqual(a.run('[ding().obj.tags, ding().obj.ohneTags, dingTags(ding().key).length]'), [undefined, ['burg'], 0]);
    a.run(`dingTagSetzen(ding(), 'burg', true);`);
    assert.deepEqual(a.run('[ding().obj.tags, ding().obj.ohneTags, dingTags(ding().key)[0].weg]'), [['burg'], undefined, 'hand']);
});

test('Umbenennen und Löschen ziehen alle Verweise nach', () => {
    const a = welt();
    a.run(`const t = lootTag('Burg', TA); dingTagSetzen(tagStand().dinge[0], 'burg'); regelAnlegen({ dann: [{ ...newDann('loot'), kategorie: 'burg' }, newDann('stop')] }, 'R');
        tagUmbenennen(t, 'Große Burg');`);
    assert.deepEqual(a.run('[state.welt.tags[0].id, state.welt.lootStellen[0].tags, state.regeln[0].dann[0].kategorie]'), ['grosse_burg', ['grosse_burg'], 'grosse_burg']);
    a.run('tagLoeschen(state.welt.tags[0])');
    assert.deepEqual(a.run('[state.welt.lootStellen[0].tags, state.regeln[0].dann.map(d => d.art)]'), [undefined, ['stop']]);
});

test('Filter: Merkmale einzeln und zusammen', () => {
    const a = welt();
    a.run(`lootTag('Burg', TA, { orte: ['n~burg'] }); tagsNeu();
        globalThis.f = x => { const st = tagStand(); return st.dinge.filter(d => filterPasst(d, newFilter(x), { orte: st.orte.idx, tags: d => dingTags(d.key).map(t => t.tag.id), vb: { x: 250, z: 250, w: 100, h: 100 } })).map(d => [d.x, d.y]); };`);
    assert.equal(a.run('f({}).length'), 5);
    assert.deepEqual(a.run(`f({ arten: ['regal'] })`), [[30, 20]]);
    assert.equal(a.run(`f({ arten: ['regal', 'behaelter'] }).length`), 5);
    assert.deepEqual(a.run(`f({ scan: 'leer' })`), [[30, 20]]);
    assert.deepEqual(a.run(`f({ yVon: 50, yBis: 70 })`), [[20, 60], [300, 60]]);
    assert.deepEqual(a.run(`f({ orte: ['n~keller'], arten: ['behaelter'] })`), [[20, 20]]);
    assert.deepEqual(a.run(`f({ ohneTag: true })`), [[300, 60]]);
    assert.equal(a.run(`f({ tags: ['burg'] }).length`), 4);
    assert.deepEqual(a.run(`f({ text: 'truhe 300' })`), [[300, 60]]);
    assert.deepEqual(a.run(`f({ ausschnitt: true })`), [[300, 60]]);
    assert.equal(a.run(`filterLeer(newFilter())`), true);
});

test('Datapack: Loot zum Start, nur Deko, je Ort beim Betreten', () => {
    const a = welt();
    a.run(`lootTag('Burg', TA, { orte: ['n~burg'] }); state.welt.tags[0].tut.push(hydrateWirkung({ art: 'deko', arten: ['regal'] }));
        lootTag('Verlies', TB, { orte: ['n~keller', 'n~turm'] }, { wann: 'betritt' });`);
    const r = a.run('buildDatapack()');
    const f = new Map(r.files);
    assert.deepEqual(fehler(r), []);
    assert.deepEqual(heil(r.files), []);
    // Burg: nur die Truhe auf Y 60; Keller und Turm haben ihren eigenen Loot
    assert.match(f.get('data/test/function/loot/kategorie/burg/jetzt.mcfunction'), /20 60 20/);
    assert.doesNotMatch(f.get('data/test/function/loot/kategorie/burg/jetzt.mcfunction'), /20 20 20|20 90 20/);
    assert.match(f.get('data/test/function/loot/kategorie/verlies_1/jetzt.mcfunction'), /20 20 20/);
    assert.match(f.get('data/test/function/loot/kategorie/verlies_2/jetzt.mcfunction'), /20 90 20/);
    // Regal im Keller: „Verlies“ (innerer Ort) hat Loot für alle Arten und geht vor „nur Deko“ der Burg
    assert.match(f.get('data/test/function/loot/kategorie/verlies_1/jetzt.mcfunction'), /30 20 30/);
    assert.match(f.get('data/test/function/regeln/loot_rundenstart/dann.mcfunction'), /loot\/kategorie\/burg$/m);
    assert.match(f.get('data/test/function/regeln/loot_verlies_1/pruefen.mcfunction'), /y=10.*dy=20|y=10,z=10,dx=30,dy=20/);
    assert.match(f.get('data/test/function/loot/kategorie/verlies.mcfunction'), /verlies_1[\s\S]*verlies_2/);
});

test('Datapack: Regel und Wellen an jedem Ort mit dem Tag', () => {
    const a = welt();
    a.run(`const v = newGebiet('Skelette'); v.id = 'skelette'; v.vorlage = true; v.wellen[0].mobs = [{ mob: '', vanilla: 'skeleton', variante: '', anzahl: 3 }]; state.welt.gebiete.push(v);
        state.welt.planung[1].plaetze = [[12, 11, 12], [13, 11, 13]];
        tagAnlegen('Gefahr', { orte: ['n~keller', 'n~turm'], tut: [
            { ...newWirkung('wellen'), gebiet: 'skelette' },
            { ...newWirkung('regel'), name: 'Gruß', dann: [{ ...newDann('nachricht'), text: { de: 'Hallo', en: 'Hi' }, wer: 'ort' }] },
            { ...newWirkung('regel'), name: 'Danach', wenn: { ...newRegel().wenn, art: 'ereignis', ereignis: '#fertig' }, dann: [{ ...newDann('ton'), wer: 'ort' }] },
            { ...newWirkung('regel'), name: 'Einmal', wenn: { ...newRegel().wenn, art: 'start' }, dann: [newDann('ton')] }
        ] });`);
    const r = a.run('buildDatapack()');
    const namen = r.files.map(x => x[0]).join('\n');
    const f = new Map(r.files);
    assert.deepEqual(fehler(r), []);
    assert.deepEqual(heil(r.files), []);
    for (const id of ['gebiete/gefahr_keller/starten', 'gebiete/gefahr_turm/starten', 'regeln/gefahr_2_keller/dann', 'regeln/gefahr_2_turm/dann', 'regeln/gefahr_w1_keller/dann', 'regeln/gefahr_4/dann']) {
        assert.ok(namen.includes(`function/${id}.mcfunction`), id);
    }
    assert.ok(!namen.includes('gebiete/skelette/'), 'die Vorlage selbst erscheint nicht');
    // Keller hat Spawnplätze unter der Erde, der Turm nicht (Warnung)
    assert.match(f.get('data/test/function/gebiete/gefahr_keller/r_platz.mcfunction'), /storage test:raeume g_gefahr_keller\[/);
    assert.ok([...f.values()].some(t => t.includes('raeume g_gefahr_keller set value [{x:12,y:11,z:12}')));
    assert.ok(r.problems.some(p => p[0] === 'warn' && /gefahr|Turm/.test(p[1]) && /Spawnplätze/.test(p[1])));
    // der Zustand des Projekts bleibt unberührt
    assert.deepEqual(a.run('[state.welt.gebiete.length, state.regeln.length, state.welt.kategorien.length]'), [1, 0, 0]);
});

test('Datapack: Mobs mit Tag; von Hand entschieden geht vor; nach dem Export gemerkt', () => {
    const a = welt();
    const scan = [1, 2, 3].map(n => ({ uuid: `0000000${n}-0000-0000-0000-000000000000`, typ: 'minecraft:zombie', x: 20.5, y: 20, z: 20.5 + n, yaw: 0, pitch: 0, name: '', tags: [], snbt: '{Health:20.0f}' }));
    a.run(`weltEntities = ${JSON.stringify(scan)}; tagAnlegen('Wachen', { orte: ['n~keller'], tut: [{ ...newWirkung('mob'), was: 'ersetzen', vanilla: 'husk' }] });
        setMobEntscheid(mobEintraege()[0], 'entfernen');`);
    const u = a.run('Object.values(tagsUebersetzen().welt.mobplan.entscheid).map(e => [e.art, e.vanilla || ""])');
    assert.deepEqual(u, [['entfernen', ''], ['ersetzen', 'husk'], ['ersetzen', 'husk']]);
    const vorher = a.run('buildDatapack().files');
    assert.deepEqual(fehler(a.run('buildDatapack()')), []);
    // neuer Scan: Die ersetzten Mobs sind weg, der Plan gilt weiter
    a.run('mobsMerken(); weltEntities = []; tagsNeu();');
    assert.equal(a.run('mobEintraege().length'), 3);
    assert.deepEqual(a.run('buildDatapack().files'), vorher);
});

test('Prüfung auf der Karte: Regeln aus Tags zeigen auf ihren Ort', () => {
    const a = welt();
    a.run(`tagAnlegen('Leer', { orte: ['n~keller'], tut: [newWirkung('regel')] });`);
    const p = a.run('kartenPruefung()').filter(e => e.stufe === 'warn');
    assert.deepEqual(p.map(e => e.ref), ['n~keller']);
});

test('Ältere Projekte: Kategorien, Vorgabe je Art und Ausblenden ergeben dasselbe Datapack', () => {
    const alt = welt();
    alt.run(`const s = state.welt.lootStellen; s[0].kategorie = 'burg'; s[1].kategorie = 'mine'; s[2].kategorie = 'burg'; s[4].kategorie = 'burg';
        s.push({ ...s[4], x: 31, ausgeblendet: false, kategorie: 'mine' }, { ...s[4], x: 32, kategorie: '' });
        state.welt.kategorien = [{ ...newKategorie('Burg'), id: 'burg', lootTable: { mode: 'library', value: TA }, nachfuellen: { an: true, nach: 60, wiederholen: true } }, { ...newKategorie('Mine'), id: 'mine', befuellung: 'sofort', lootTable: { mode: 'library', value: TB } }];
        state.welt.gruppenVorgabe = { behaelter: 'burg' }; state.welt.ausblenden = { arten: [], leer: ['regal'] };
        regelAnlegen({ wenn: { ...newRegel().wenn, art: 'start' }, dann: [newDann('loot'), { ...newDann('loot'), kategorie: 'mine', modus: 'leeren' }] }, 'Loot');`);
    const files = alt.run('buildDatapack().files'), json = alt.run('JSON.stringify(projectJson())');
    const neu = ladeApp();
    neu.call(t => applyProject(JSON.parse(t), false), json);
    assert.deepEqual(neu.run('state.welt.tags.map(t => t.id)'), ['burg', 'mine', 'nur_deko']);
    assert.deepEqual(neu.run('state.welt.kategorien'), []);
    assert.deepEqual(neu.run('buildDatapack().files'), files);
    // und noch einmal gespeichert und geöffnet
    const drei = ladeApp();
    drei.call(t => applyProject(JSON.parse(t), false), neu.run('JSON.stringify(projectJson())'));
    assert.deepEqual(drei.run('buildDatapack().files'), files);
});

test('Beispielprojekt: Umstellung auf Tags ändert keine Datei', () => {
    const a = ladeApp();
    a.call(beispielProjekt, '26.1.2', 'de');
    const n = a.run('state.welt.kategorien.length + state.welt.tags.length');
    assert.ok(n > 0);
    const vorher = a.run('buildDatapack().files');
    a.run('kategorienZuTags(state.welt); tagsNeu();');
    assert.deepEqual(a.run('buildDatapack().files'), vorher);
});

test('CSV-Abgleich behält Tags', () => {
    const a = welt();
    a.run(`lootTag('Burg', TA); state.welt.lootStellen[0].tags = ['burg']; state.welt.lootStellen[1].ohneTags = ['burg'];`);
    const r = a.run(`Csv.merge(state.welt.lootStellen, state.welt.lootStellen.map(({ tags, ohneTags, ...s }) => s)).stellen.map(s => [s.tags, s.ohneTags])`);
    assert.deepEqual(r.slice(0, 2), [[['burg'], undefined], [undefined, ['burg']]]);
});

test('Höhe beim Zeichnen: Boden bis Decke, ein Loch im Boden zählt nicht, Stockwerke schließen aneinander an', () => {
    const a = welt();
    a.run(`weltModell = { x1: -200, x2: 200, z1: -200, z2: 200, yMin: -64, yMax: 320 };
        mapStufen = () => [{ schnitt: null, ebene: 'oberflaeche', y_oben: 320, y_unten: -64 }, { schnitt: 70, ebene: 'schicht', y_oben: 70, y_unten: 55 }];
        globalThis.R = { x1: 195, x2: 205, z1: 195, z2: 205 };
        wmStehY = (m, x, z) => (x === 196 && z === 196 ? 58 : 65); mapUI.stufe = 0;`);
    assert.deepEqual(a.run('raumHoeheVorschlag(weltModell, R, 70, 16)'), [65, 67]);
    assert.deepEqual(a.run('zoneHoeheVorschlag(R)'), ['', ''], 'an der Oberfläche gilt die ganze Höhe');
    // breite Treppe nach unten (Y 60), darunter liegt schon ein Gewölbe bis Y 62
    a.run(`mapUI.stufe = 1; wmStehY = (m, x) => (x < 198 ? 60 : 65);
        state.welt.planung.push({ ...clone(state.welt.planung[1]), id: 'gewoelbe', ...R, yVon: 55, yBis: 62 }); tagsNeu();`);
    assert.deepEqual(a.run('zoneHoeheVorschlag(R)'), [63, 67]);
    a.run('weltModell = null;');
});

test('Anleitung: jeder Schritt lässt sich zeichnen, jeder Bereich beginnt beim passenden Schritt', () => {
    const a = ladeApp();
    assert.ok(a.run('GUIDE_STEPS.every(s => Array.isArray(s.body()) && s.body().every(x => !Array.isArray(x)))'));
    for (const v of ['loot', 'mob', 'blocks', 'events', 'map', 'tags', 'assembly']) assert.ok(a.run(`guideStartFor('${v}')`) > 0, v);
    assert.equal(a.run(`guideStartFor('library')`), 0);
});
