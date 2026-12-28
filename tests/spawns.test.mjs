/* Biome als Orte (welt/biome.js) und Mob-Spawning (datapack/spawns.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladeApp, kopflos, aufrufe, funktionen } from './app.mjs';
import { kleineWelt } from './kleinewelt.mjs';

// Wüste und Ebene als Biom-Orte, ein Bereich „Hof“ und ein stiller Bereich
function app(version = '26.1.2') {
    const a = ladeApp();
    a.call(v => {
        setVersion(v);
        state.datapack.namespace = 'test';
        globalThis.WACHE = addMobEntry(newMobState('zombie'), true, 'Wache').id;
        const zone = (id, text, x1, z1, x2, z2) => ({ id, typ: 'zone', form: 'rechteck', text, farbe: '#fff', dim: 'minecraft:overworld', x1, z1, x2, z2, yVon: '', yBis: '', plaetze: [] });
        state.welt.planung = [zone('hof', 'Hof', 20, 20, 40, 40), zone('still', 'Still', 100, 100, 120, 120)];
        biomAnlegen(['desert', 'minecraft:badlands'], { name: 'Trocken' });
        biomAnlegen(['nether_wastes']);
        globalThis.spawnTag = (name, orte, w) => tagAnlegen(name, { orte, tut: [{ ...newWirkung('spawn'), ...w }] });
        globalThis.mobV = (vanilla, x = {}) => newSpawnMob({ vanilla, ...x });
        globalThis.datei = (r, p) => r.files.find(f => f[0] === `data/test/function/${p}.mcfunction`)?.[1];
        tagsNeu();
    }, version);
    return a;
}
const fehler = p => p.filter(x => x[0] === 'err').map(x => x[1]);
const fehlend = files => { const da = funktionen(files); return aufrufe(files).filter(([f]) => f.startsWith('test:') && !da.has(f)).map(x => x.join(' ← ')); };

test('Biom als Ort: Kürzel, Dimension und Name kommen von selbst', () => {
    const a = app();
    assert.deepEqual(a.run('state.welt.biome.map(b => [b.id, b.dim, b.biome])'), [['trocken', 'minecraft:overworld', ['desert', 'badlands']], ['nether_odland', 'minecraft:the_nether', ['nether_wastes']]]
        .map((x, i) => (i ? [a.run('state.welt.biome[1].id'), ...x.slice(1)] : x)));
    assert.deepEqual(a.run(`tagStand(true).orte.liste.filter(o => o.art === 'biom').map(o => o.key)`).sort(), a.run(`state.welt.biome.map(b => 'b~' + b.id)`).sort());
    // Beim Speichern und Laden bleibt alles, Kaputtes fällt weg
    assert.deepEqual(a.run(`hydrateBiome(JSON.parse(JSON.stringify(state.welt.biome))).map(b => b.biome)`), [['desert', 'badlands'], ['nether_wastes']]);
});

test('Biom-Daten aus dem Welt-Export: nach Ort und Höhe', async () => {
    const p = kopflos();
    p.neu();
    const r = await p.rufen('_welt', { name: 'welt_klein.zip', zip: kleineWelt(p.app) });
    assert.equal(r.biome, true);
    assert.deepEqual(p.app.run('[[2, 70, 2], [20, 70, 2], [2, 31, 2], [2, 32, 2], [31, 127, 31], [32, 70, 2], [-1, 70, 2]].map(q => biomDaten().an(...q))'), ['desert', 'plains', 'deep_dark', 'desert', 'plains', '', '']);
    assert.deepEqual(p.app.run('[...biomDaten().flaechen()].map(([id, f]) => [id, f.n, f.x1, f.x2])'), [['desert', 32, 0, 15], ['plains', 32, 16, 31]]);
    // Loot in der Wüste bekommt den Tag des Bioms
    p.app.run(`{ const b = biomAnlegen(['desert']); tagAnlegen('Beute', { orte: ['b~' + b.id], tut: [newWirkung('loot')] }); tagsNeu(); }`);
    assert.equal((await p.rufen('dinge_suchen', { tag: 'Beute' })).treffer, 1);
});

test('Welt-Export ohne Biome lädt wie bisher', async () => {
    const p = kopflos();
    p.neu();
    assert.equal((await p.rufen('_welt', { name: 'x.zip', zip: kleineWelt(p.app, { biome: false }) })).biome, false);
    assert.equal(p.app.run('biomDaten()'), null);
});

test('Mob-Spawning im Datapack: Biom, Bereich, „immer“ und „nur in der Runde“, jede Version', () => {
    for (const v of ['1.21.5', '1.21.11', '26.1.2', '26.3']) {
        const a = app(v);
        const r = a.run(`spawnTag('Trocken', ['b~trocken'], { mobs: [mobV('husk', { gewicht: 3, von: 1, bis: 2 }), newSpawnMob({ mob: WACHE, gewicht: 1 })], max: 6, je: 'spieler', wann: 'immer', licht: 'dunkel', zeit: 'nacht' });
            spawnTag('Hof', ['n~hof'], { mobs: [mobV('skeleton')], max: 3 });
            tagsNeu(); buildDatapack()`);
        assert.deepEqual(fehler(r.problems), [], v);
        assert.deepEqual(fehlend(r.files), [], v);
        const alles = new Map(r.files), f = p => alles.get(`data/test/function/${p}.mcfunction`);
        const ordner = [...new Set([...alles.keys()].map(p => p.match(/function\/spawn\/([^/]+)\//)?.[1]).filter(Boolean))].sort();
        assert.deepEqual(ordner, ['hof_hof', 'trocken_trocken'], v);
        assert.deepEqual(JSON.parse(alles.get('data/test/tags/worldgen/biome/ort_trocken.json')).values, ['minecraft:desert', 'minecraft:badlands']);
        const im = p => [...alles].filter(([k]) => k.startsWith(`data/test/function/spawn/${p}/`)).map(x => x[1]).join('\n');
        assert.match(im('trocken_trocken'), /if biome ~ ~ ~ #test:ort_trocken/);
        assert.match(f('spawn/trocken_trocken/hier'), /random value 1\.\.4/);
        assert.match(f('spawn/trocken_trocken/pruefen'), /matches 13000\.\.23000/);
        // „immer“ überlebt das Aufräumen am Rundenende: der Tag des Datapacks wird wieder abgenommen
        assert.match(f('spawn/trocken_trocken/hier'), /remove test_mob/);
        assert.doesNotMatch(f('spawn/hof_hof/hier'), /remove test_mob/);
        // ab 26.3 heißt das Feld „type“, mit „condition“ startet der Server nicht
        const dunkel = JSON.parse(alles.get('data/test/predicate/spawn/dunkel.json'));
        assert.equal(Object.keys(dunkel)[0], v === '26.3' ? 'type' : 'condition', v);
    }
});

test('Der genauere Ort geht vor, eine leere Liste hält frei', () => {
    const a = app();
    a.run(`spawnTag('Trocken', ['b~trocken'], { mobs: [mobV('husk')] }); spawnTag('Hof', ['n~hof'], { mobs: [mobV('pig')] }); spawnTag('Ruhe', ['n~still'], { mobs: [] }); tagsNeu(); buildDatapack()`);
    const r = a.run('buildDatapack()');
    assert.deepEqual(fehler(r.problems), []);
    const im = p => r.files.filter(([k]) => k.startsWith(`data/test/function/spawn/${p}/`)).map(x => x[1]).join('\n');
    for (const b of ['20..40', '100..120']) assert.match(im('trocken_trocken'), new RegExp(`matches ${b.replaceAll('.', '\\.')} .* run return 0`), b);
    assert.equal(im('ruhe_still'), '');                       // nichts zu spawnen, also keine Funktionen
    assert.doesNotMatch(im('hof_hof'), /ort_trocken/);
});

test('Ohne Mob-Spawning kommt nichts davon ins Datapack', () => {
    const r = app().run('buildDatapack()');
    assert.deepEqual(r.files.map(f => f[0]).filter(p => /spawn\/|worldgen/.test(p)), []);
});

test('Die Prüfung meldet unmögliche Einstellungen', () => {
    const a = app('1.21.5');
    const meldung = w => fehler(a.call(x => { state.welt.tags = []; spawnTag('T', ['b~trocken'], x); tagsNeu(); return buildDatapack().problems; }, w)).length;
    const mob = { mob: '', vanilla: 'husk', variante: '', gewicht: 1, von: 1, bis: 1 };
    assert.equal(meldung({ mobs: [mob] }), 0);
    assert.ok(meldung({ mobs: [{ ...mob, vanilla: 'gibtsnicht' }] }));
    assert.ok(meldung({ mobs: [{ ...mob, vanilla: '', mob: '' }] }));
    assert.ok(meldung({ mobs: [{ ...mob, gewicht: 0 }] }));
    assert.ok(meldung({ mobs: [{ ...mob, von: 3, bis: 1 }] }));
    assert.ok(meldung({ mobs: [mob], max: 0 }));
    assert.ok(meldung({ mobs: [mob], abstand: 40, weit: 20 }));
    assert.ok(a.run(`biomAnlegen([]); fehlerListe = buildDatapack().problems.filter(p => p[0] === 'err').length`) > 0, 'Biom-Ort ohne Biom');
});

test('Vorlage umbenennen und löschen zieht das Mob-Spawning mit', () => {
    const a = app();
    a.run(`spawnTag('T', ['b~trocken'], { mobs: [newSpawnMob({ mob: WACHE }), mobV('husk')] })`);
    assert.equal(a.run('mobUsage(WACHE).length'), 1);
    const neu = a.run(`renameMobId(mobEntryById(WACHE), 'torwache')`);
    assert.equal(a.run(`state.welt.tags.find(t => t.name === 'T').tut[0].mobs[0].mob`), neu);
});

test('Regel in einem Biom: betreten und verlassen', () => {
    const a = app();
    const r = a.run(`regelAnlegen({ ort: { ...newRegel().ort, art: 'biom', biom: 'trocken' }, wenn: { ...newRegel().wenn, art: 'betritt' }, dann: [{ ...newDann('mobs'), vanilla: 'cow', anzahl: 2 }] }, 'Kuehe'); buildDatapack()`);
    assert.deepEqual(fehler(r.problems), []);
    assert.deepEqual(fehlend(r.files), []);
    assert.ok(r.files.some(([p, t]) => p.includes('/regeln/kuehe/') && t.includes('#test:ort_trocken')));
});
