/* Projekt: Helfer, Projektdatei speichern und wieder öffnen, alte Speicherstände (kern/projekt.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladeApp } from './app.mjs';
import { beispielProjekt } from './beispielprojekt.mjs';

const app = ladeApp();

test('slugify: Umlaute, ß, Akzente, Sonderzeichen', () => {
    const slug = (...args) => app.call((...a) => slugify(...a), ...args);   // ohne Ersatzwert: Standard „x“
    assert.equal(slug('Große Burg'), 'grosse_burg');
    assert.equal(slug('Café – Süd!'), 'cafe_sud');
    assert.equal(slug('  __a__  '), 'a');
    assert.equal(slug('!!!', 'ersatz'), 'ersatz');
    assert.equal(slug(null), 'x');
});

test('uniqueId: hängt _2, _3 … an und ignoriert das Element selbst', () => {
    assert.equal(app.call(() => uniqueId([{ id: 'burg' }, { id: 'burg_2' }], 'Burg')), 'burg_3');
    assert.equal(app.call(() => { const self = { id: 'burg' }; return uniqueId([self], 'burg', self); }), 'burg');
});

test('withDefaults: füllt fehlende Felder, behält vorhandene und Listen', () => {
    const r = app.call(() => withDefaults({ a: 1, b: { c: 2, d: 3 }, l: [1] }, { b: { c: 9 }, l: [], extra: true }));
    assert.deepEqual(r, { a: 1, b: { c: 9, d: 3 }, l: [], extra: true });
});

test('Projektdatei: speichern und wieder öffnen ergibt dasselbe Projekt', () => {
    const a = ladeApp();
    a.call(beispielProjekt, '26.3', 'en');
    const datei = a.run('JSON.stringify(projectJson())');
    const datapackA = a.run('buildDatapack().files');

    const b = ladeApp();
    b.call(text => applyProject(JSON.parse(text), false), datei);
    assert.deepEqual(JSON.parse(b.run('JSON.stringify(projectJson())')), JSON.parse(datei));
    assert.deepEqual(b.run('buildDatapack().files'), datapackA, 'das Datapack ist nach dem Öffnen gleich');
});

test('Browser-Speicher: Zustand übersteht einen Neustart', () => {
    const a = ladeApp();
    a.call(beispielProjekt, '1.21.11', 'de');
    a.run('localStorage.setItem("lootbuilder.state", JSON.stringify(state))');   // wie saveState(), ohne Verzögerung
    const gespeichert = a.run('localStorage.getItem("lootbuilder.state")');

    const b = ladeApp();
    b.call(s => { localStorage.setItem('lootbuilder.state', s); loadState(); }, gespeichert);
    assert.equal(b.run('state.version'), '1.21.11');
    assert.equal(b.run('state.datapack.namespace'), 'testpack');
    assert.equal(b.run('state.welt.gebiete.length'), 4);
    assert.deepEqual(b.run('buildDatapack().problems'), []);
});

test('kaputter Speicherstand: die App startet mit einem leeren Projekt', () => {
    const b = ladeApp();
    b.run('localStorage.setItem("lootbuilder.state", "{kaputt"); loadState()');
    assert.equal(b.run('state.tables.length'), 1);
    assert.equal(b.run('state.datapack.namespace'), 'pvp_event');
});

test('Projektdatei mit Lücken: fehlende Felder bekommen Standardwerte, doppelte IDs werden repariert', () => {
    const b = ladeApp();
    b.call(() => applyProject({
        format: PROJECT_FORMAT, version: '26.3',
        lootTables: [{ path: 'a' }],
        datapack: { namespace: 'luecken' },
        mobs: [{ id: 'm', mob: { id: 'zombie' } }, { id: 'm', mob: { id: 'skeleton' } }, { mob: {} }],
        welt: { gebiete: [{ id: 'g', name: 'G', wellen: [{ mobs: [{ vanilla: 'zombie' }] }] }], lootStellen: [{ x: 'kaputt' }] }
    }, false));
    assert.deepEqual(b.run('state.mobs.map(e => e.id)'), ['m', 'm_2'], 'Mob ohne Typ fällt weg, doppelte ID wird umbenannt');
    assert.equal(b.run('state.welt.lootStellen.length'), 0, 'Loot-Stelle ohne Koordinaten fällt weg');
    assert.equal(b.run('state.welt.gebiete[0].wellen[0].mobs[0].anzahl'), 1);
    assert.equal(b.run('typeof state.spiel.lobby'), 'object');
    assert.equal(b.run('state.tables[0].type'), 'chest');
});

test('alte Spiel-Bausteine werden zu Spiel-Einstellungen', () => {
    const b = ladeApp();
    b.call(() => {
        const regeln = { ...newBlock('regeln'), id: 'r', werte: { mobSpawn: 'aus', pvp: 'an' } };
        applyProject({
            format: PROJECT_FORMAT, version: '26.3', lootTables: [], datapack: { namespace: 'alt' },
            bausteine: [regeln, { ...newBlock('countdown'), id: 'cd' }],
            ablauf: [{ aktion: 'baustein', wann: 'zeit', bei: 0, baustein: 'r' }, { aktion: 'baustein', wann: 'zeit', bei: 0, baustein: 'cd' }]
        }, false);
    });
    assert.deepEqual(b.run('state.bausteine.map(x => x.typ)'), ['countdown'], 'nur der Countdown bleibt Baustein');
    assert.equal(b.run('state.spiel.regeln.werte.pvp'), 'an');
    assert.deepEqual(b.run('state.regeln.map(r => r.dann.map(d => d.baustein))'), [['cd']], 'aus dem Ablauf wird eine Regel mit dem Countdown');
    assert.equal(b.run('state.regeln[0].wenn.art'), 'start');
    assert.equal(b.run('state.ablauf'), undefined);
});

test('Neu laden: Loot-Liste zeichnen, bevor der Mob-Bereich startet, leert die offene Mob-Vorlage nicht', () => {
    const a = ladeApp();
    a.run(`state.mobs = []; addMobEntry({ ...newMobState('piglin_brute'), health: 160 }, true, 'Boss'); linkedMobLabel(state.tables[0])`);
    assert.deepEqual(a.run('[state.mobs[0].mob.id, state.mobs[0].mob.health]'), ['piglin_brute', 160]);
    a.run(`loadMobState(); mob = newMobState('husk'); syncMobEntry()`);
    assert.equal(a.run('state.mobs[0].mob.id'), 'husk', 'danach wird wieder zurückgeschrieben');
});
