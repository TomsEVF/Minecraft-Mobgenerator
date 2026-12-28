/* Weltmodell: Welt-Export des Panels lesen, Boden suchen, Höhenschnitt zeichnen, Projektdatei (welt/modell.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladeApp } from './app.mjs';

/* Kleine Welt (Y -64 … 320), Bereich X 0 … 4, Z 0 … 2:
 *   (0, 0) Stein bis 63, darüber Luft – Gelände
 *   (1, 0) Stein bis 63, Luft 64–69, Stein 70–79 (Dach), Luft – Höhle unter einem Berg
 *   (2, 0) Stein bis 63, Tür auf 64, Luft
 *   (3, 0) Stein bis 59, Wasser 60–63, Luft
 *   Z = 1: keine Daten (Chunk fehlt) */
function baueWelt() {
    const palette = [
        { id: 'minecraft:air', klasse: 'luft', farbe: [0, 0, 0] },
        { id: 'minecraft:stone', klasse: 'fest', farbe: [112, 112, 112] },
        { id: 'minecraft:oak_door', klasse: 'tuer', farbe: [143, 119, 72], zustand: { facing: 'north', half: 'lower', open: 'false' } },
        { id: 'minecraft:water', klasse: 'fluessig', farbe: [64, 64, 255] }
    ];
    const saeulen = {
        '0_0': [[128, 1], [256, 0]],
        '1_0': [[128, 1], [6, 0], [10, 1], [240, 0]],
        '2_0': [[128, 1], [1, 2], [255, 0]],
        '3_0': [[124, 1], [4, 3], [256, 0]]
    };
    const T = 128, teile = [];
    for (let z = 0; z < T; z++) for (let x = 0; x < T; x++) {
        const runs = saeulen[`${x}_${z}`] || [];
        teile.push(runs.length, ...runs.flat());
    }
    const kachel = new Uint8Array(new Uint16Array(teile).buffer);
    const info = { app: 'minecraft-server-panel', format: 1, art: 'weltmodell', welt: 'Testwelt', dimension: 'minecraft:overworld',
        x1: 0, z1: 0, x2: 4, z2: 2, y_min: -64, y_max: 320, kachel: 128, kacheln: ['0_0'], chunks: 1, fehlend: 1, loot: 1, entities: 1, erstellt: 1700000000 };
    const entities = [{ uuid: 'u1', typ: 'minecraft:zombie', x: 1.5, y: 64, z: 0.5, persistent: true, snbt: '{id:"minecraft:zombie"}' }];
    const loot = 'dimension;x;y;z;block;gruppe;plaetze;inhalt_jetzt;name;uuid;facing\nminecraft:overworld;1;64;0;minecraft:chest;behaelter;27;0;;;north\n';
    return Zip.bytes([['modell.json', JSON.stringify(info)], ['palette.json', JSON.stringify(palette)], ['kacheln/0_0.bin', kachel],
        ['loot.csv', loot], ['entities.json', JSON.stringify(entities)]]);
}

async function geladen() {
    const app = ladeApp();
    app.run(`globalThis.baueWelt = ${baueWelt}`);
    await app.run(`(async () => { const b = baueWelt(); globalThis.welt = await wmLesen(b); globalThis.weltBytes = b; })()`);
    return app;
}

test('Welt-Export lesen: Bereich, Palette, Säulen, Entities', async () => {
    const app = await geladen();
    assert.equal(app.run('welt.modell.W'), 4);
    assert.equal(app.run('welt.modell.H'), 2);
    assert.equal(app.run('welt.modell.block(0, 63, 0)'), 1);
    assert.equal(app.run('welt.modell.block(0, 64, 0)'), 0);
    assert.equal(app.run('welt.modell.block(2, 64, 2)'), -1, 'außerhalb');
    assert.equal(app.run('welt.modell.block(0, 10, 1)'), -1, 'fehlender Chunk');
    assert.equal(app.run('welt.modell.palette[welt.modell.block(2, 64, 0)].zustand.facing'), 'north');
    assert.equal(app.run('welt.entities[0].typ'), 'minecraft:zombie');
    assert.match(app.run('welt.lootCsv'), /minecraft:chest/);
});

test('Boden suchen: Gelände, Höhle unter dem Dach, Tür ist frei, Kopffreiheit', async () => {
    const app = await geladen();
    assert.equal(app.run('wmBoden(welt.modell, 0, 0, 200).y'), 63);
    assert.equal(app.run('wmGelaende(welt.modell, 1, 0)'), 79, 'Gelände ist das Dach');
    assert.equal(app.run('wmBoden(welt.modell, 1, 0, 68).y'), 63, 'unter dem Dach: Höhlenboden');
    assert.equal(app.run('wmStehY(welt.modell, 1, 0, null)'), 80, 'Oberfläche: auf dem Dach');
    assert.equal(app.run('wmStehY(welt.modell, 1, 0, 68)'), 64, 'Schnitt in der Höhle: auf dem Höhlenboden');
    assert.equal(app.run('wmBoden(welt.modell, 2, 0, 200).y'), 63, 'die Tür ist kein Boden');
    assert.equal(app.run('wmBoden(welt.modell, 0, 1, 200)'), null);
    // Schnitt im Dach: zwei Blöcke Kopffreiheit gibt es erst unter dem Dach
    assert.equal(app.run('wmStehY(welt.modell, 1, 0, 75)'), 64);
    assert.equal(app.run('wmInfo(welt.modell, 1, 0, 75).fels'), true);
    assert.equal(app.run('wmInfo(welt.modell, 1, 0, 75).block'), 'minecraft:stone');
});

test('Höhenschnitt: Himmel hell, Höhle dunkler, zu tief ist Fels, ohne Daten durchsichtig', async () => {
    const app = await geladen();
    const px = (schnitt, tiefe, x, z) => app.run(`(() => { const b = wmBild(welt.modell, { schnitt: ${schnitt}, tiefe: ${tiefe} }); const i = (${z} * b.W + ${x}) * 4; return [...b.px.slice(i, i + 4)]; })()`);
    const ober = px('null', 16, 0, 0);
    assert.equal(ober[3], 255);
    assert.ok(Math.abs(ober[0] - 112) <= 1, 'Oberfläche: Farbe des Steins');
    assert.equal(px('null', 16, 0, 1)[3], 0, 'kein Chunk: durchsichtig');
    const offen = px(68, 16, 0, 0), hoehle = px(68, 16, 1, 0);
    assert.ok(hoehle[0] < offen[0], `Höhle dunkler (${hoehle[0]} < ${offen[0]})`);
    const fels = px(75, 8, 1, 0), tief = px(75, 16, 1, 0);
    assert.ok(fels[0] < 40, 'Höhlenboden 12 Blöcke unter dem Schnitt, Tiefe 8: Fels');
    assert.ok(tief[0] > fels[0], 'mit Tiefe 16 sieht man den Höhlenboden');
    const wasser = px(68, 16, 3, 0);
    assert.ok(wasser[2] > wasser[0], 'Wasser über dem Boden färbt blau');
});

test('Lava sieht nicht aus wie Wasser: von oben, in der Höhle und in der Seitenansicht', async () => {
    const app = await geladen();
    // (0, 0) Lavasee, (1, 0) Lava in der Höhle, (2, 0) Wasser auf Lava, (3, 0) Wasser
    app.run(`(() => {
        const palette = [['air', 'luft'], ['stone', 'fest'], ['lava', 'fluessig'], ['water', 'fluessig']].map(([id, klasse]) => ({ id: 'minecraft:' + id, klasse, farbe: id === 'lava' ? [255, 0, 0] : [112, 112, 112] }));
        const s = [[[100, 1], [28, 2], [256, 0]], [[120, 1], [8, 2], [6, 0], [10, 1], [240, 0]], [[120, 1], [4, 2], [4, 3], [256, 0]], [[124, 1], [4, 3], [256, 0]]], teile = [];
        for (let z = 0; z < 128; z++) for (let x = 0; x < 128; x++) { const r = z ? [] : s[x] || []; teile.push(r.length, ...r.flat()); }
        globalThis.lavaWelt = new Weltmodell(welt.modell.info, palette, new Map([['0_0', wmKachel(new Uint8Array(new Uint16Array(teile).buffer))]]));
    })()`);
    const px = (schnitt, x) => app.run(`(() => { const b = wmBild(lavaWelt, { schnitt: ${schnitt}, tiefe: 16 }); return [...(${schnitt} == null ? b.px : wmHoehenTon(b, ${schnitt})).slice(${x} * 4, ${x} * 4 + 3)]; })()`);
    const heiss = p => p[0] > 150 && p[0] > p[1] && p[1] > p[2], blau = p => p[2] > p[0];
    assert.ok(heiss(px('null', 0)), 'Lavasee von oben');
    assert.ok(heiss(px(66, 0)), 'Lavasee im Schnitt, auch wenn der Grund tiefer liegt als die Tiefe');
    assert.ok(heiss(px(66, 1)), 'Lava in der Höhle leuchtet');
    assert.ok(blau(px('null', 2)) && blau(px('null', 3)), 'Wasser bleibt blau, auch über Lava');
    const seite = (x, y) => app.run(`(() => { const s = wmSeite(lavaWelt, { x: 0, z: 0.5 }, { x: 4, z: 0.5 }); const q = ((lavaWelt.yMax - 1 - ${y}) * s.n + ${x}) * 4; return [...s.px.slice(q, q + 3)]; })()`);
    assert.ok(heiss(seite(0, 50)) && heiss(seite(2, 58)) && blau(seite(2, 62)), 'Seitenansicht');
});

test('Übernehmen und Projektdatei: Loot-Stellen abgeglichen, ZIP eingebettet und wieder gelesen', async () => {
    const app = await geladen();
    app.run(`wmUebernehmen(weltBytes, welt, 'welt_test.zip')`);
    assert.equal(app.run('state.welt.modell.welt'), 'Testwelt');
    assert.equal(app.run('state.welt.lootStellen.length'), 1);
    assert.equal(app.run('state.welt.lootStellen[0].facing'), 'north');
    const datei = app.run('JSON.stringify(projectJson())');
    assert.ok(JSON.parse(datei).welt.modellZip.length > 100);

    const b = ladeApp();
    await b.run(`(async () => { applyProject(JSON.parse(${JSON.stringify(datei)}), false); for (let i = 0; i < 50 && !weltModell; i++) await new Promise(r => setTimeout(r, 5)); })()`);
    assert.equal(b.run('weltModell && weltModell.W'), 4);
    assert.equal(b.run('weltEntities.length'), 1);
    assert.equal(b.run('state.welt.modell.chunks'), 1);
    assert.equal(b.run('"modellZip" in state.welt'), false, 'die ZIP liegt nicht im Browser-Speicher');
    // Projekt ohne Welt: Modell weg
    await b.run(`(async () => { applyProject({ format: 2, lootTables: [] }, false); await new Promise(r => setTimeout(r, 5)); })()`);
    assert.equal(b.run('weltModell'), null);
});
