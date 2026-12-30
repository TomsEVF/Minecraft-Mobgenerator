/* Rahmen, Rüstungsständer und Fahrzeuge, die in einer neuen Welt-Datei fehlen: Rückfrage und Wieder-Aufstellen (zusammenbau/fehlend.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladeApp, kopflos } from './app.mjs';
import { kleineWelt } from './kleinewelt.mjs';

const U = n => `0000000${n}-0000-0002-8000-00030000000${n}`;
const s = (n, block, gruppe, x, extra = {}) => ({ dimension: 'minecraft:overworld', x, y: 64, z: 5, block: 'minecraft:' + block, gruppe, plaetze: '', inhalt: '', name: '', uuid: U(n), facing: '', kategorie: '', status: '', ...extra });
const STAND = (x = 5, n = 1, extra) => s(n, 'armor_stand', 'ruestungsstaender', x, extra);
const app = ladeApp();
const abgleich = (alt, neu, drin = true) => app.call((a, b, d) => Csv.merge(a, b, () => '', () => d), alt, neu, drin);

test('Abgleich: verschobene und am selben Platz ersetzte Entities fehlen nicht', () => {
    const lore = x => s(2, 'chest_minecart', 'fahrzeug', x);
    const r = abgleich([STAND(5, 1, { tags: ['burg'] }), { ...lore(8), tags: ['mine'] }], [STAND(5, 3), lore(20)]);
    assert.deepEqual([r.bekannt, r.neu, r.weg, r.verschoben, r.fragen.length], [2, 0, 0, 1, 0]);
    assert.deepEqual(r.stellen.map(x => [x.uuid, x.x, x.tags[0]]), [[U(3), 5, 'burg'], [U(2), 20, 'mine']]);
    // Rahmen am selben Block, aber an einer anderen Seite, ist ein anderer
    const rahmen = (n, facing) => s(n, 'item_frame', 'rahmen', 5, { facing });
    assert.equal(abgleich([rahmen(1, 'north')], [rahmen(2, 'south')]).fragen.length, 1);
});

test('Abgleich: außerhalb des Exports fehlt nichts, „wieder aufstellen“ bleibt und fragt nur einmal', () => {
    assert.deepEqual([abgleich([STAND()], [], false).weg, abgleich([STAND()], [], false).stellen[0].status], [0, '']);
    const auf = STAND(5, 1, { aufstellen: true, fehlt: true, lage: { x: 1 } });
    let r = abgleich([auf], []);
    assert.deepEqual([r.weg, r.fragen.length, r.stellen[0].fehlt, r.stellen[0].status], [0, 0, true, '']);
    r = abgleich([auf], [STAND()]);
    assert.deepEqual([r.stellen[0].aufstellen, r.stellen[0].fehlt, r.stellen[0].lage.x], [true, undefined, 1], 'wieder da');
    r = abgleich(r.stellen, []);
    assert.deepEqual([r.fragen.length, r.stellen[0].fehlt], [1, true], 'noch einmal weg: wieder fragen');
});

// Projekt mit zwei Ständern und einer Lore, dann eine Welt ohne sie laden
async function fehlt() {
    const p = kopflos();
    p.neu();
    p.app.call((l, e) => { state.welt.lootStellen = l; weltEntities = e; state.datapack.namespace = 'testpack'; tagsNeu(); },
        [STAND(5, 1, { tags: ['x'] }), STAND(7, 2, { facing: 'west' }), s(3, 'chest_minecart', 'fahrzeug', 9), STAND(900, 4), s(5, 'chest', 'behaelter', 11, { uuid: '' })],
        [{ uuid: U(1), typ: 'minecraft:armor_stand', x: 5.5, y: 64, z: 5.25, yaw: 45, pitch: 0, tags: [], snbt: '{ShowArms:1b,Tags:["held"],Pos:[1d,2d,3d],id:"minecraft:armor_stand"}' }]);
    return { p, r: await p.rufen('_welt', { name: 'welt_klein.zip', zip: kleineWelt(p.app) }) };
}
const datei = (p, name) => p.app.run(`Object.fromEntries(buildDatapack().files)['data/testpack/function/${name}.mcfunction']`);

test('Welt laden: fehlende Dinge werden gemeldet, die Truhe und der Ständer außerhalb nicht', async () => {
    const { p, r } = await fehlt();
    assert.equal(r.fehlende_dinge.anzahl, 3);
    assert.match(r.fehlende_dinge.frage, /gewollt/);
    assert.deepEqual(r.fehlende_dinge.liste.map(x => x.x), [5, 7, 9]);
    assert.equal(p.app.run('state.welt.lootStellen[1].lage.yaw ?? state.welt.lootStellen.find(s => s.x === 5 && s.uuid).lage.yaw'), 45, 'Lage aus dem alten Scan');
    assert.equal(datei(p, 'aufstellen/jetzt'), undefined, 'noch nichts entschieden');
});

test('gewollt: Stelle weg · nicht beabsichtigt: beim Rundenstart mit derselben UUID wieder aufgestellt', async () => {
    const { p, r } = await fehlt();
    const [a, b, c] = r.fehlende_dinge.liste.map(x => x.id);
    await p.rufen('schreiben', { aenderungen: [{ art: 'loot_stelle', id: a, daten: { aufstellen: true } }, { art: 'loot_stelle', id: b, daten: { aufstellen: true } }] });
    await p.rufen('loeschen', { objekte: [{ art: 'loot_stelle', id: c }] });
    assert.equal(p.app.run(`state.welt.lootStellen.some(s => s.x === 9)`), false);
    const f = datei(p, 'aufstellen/jetzt');
    assert.match(f, /unless entity 00000001-0000-0002-8000-000300000001 run summon minecraft:armor_stand 5\.5 64 5\.25 \{UUID:\[I;1,2,-2147483645,1\],Rotation:\[45f,0f\],ShowArms:1b,Tags:\["held"\]\}/);
    assert.match(f, /summon minecraft:armor_stand 7\.5 64 5\.5 \{UUID:\[I;2,2,-2147483645,2\],Rotation:\[90f,0f\]\}/, 'ohne alten Scan: Richtung aus der CSV');
    assert.doesNotMatch(f, /chest_minecart/);
    assert.match(p.app.run(`aufstellenBefehl({ ...state.welt.lootStellen.find(s => s.aufstellen), gruppe: 'rahmen', block: 'minecraft:item_frame', facing: 'north', x: 5, y: 64, z: 5, lage: undefined })[0]`),
        /summon minecraft:item_frame 5\.5 64\.5 5\.5 \{UUID:\[I;[-\d,]+\],Pos:\[5\.5d,64\.5d,5\.5d\],block_pos:\[I;5,64,5\],Facing:2b\}/, 'Rahmen: Block und Position stehen in den Daten');
    const start = datei(p, 'start'), los = datei(p, 'intern/los');
    assert.match(start, /function testpack:aufstellen\n/);
    assert.match(los, /function testpack:aufstellen\/jetzt/);
    // überlebt Speichern und Öffnen
    assert.equal(p.app.run(`(() => { const j = JSON.parse(JSON.stringify(projectJson())); return j.welt.lootStellen.filter(s => s.aufstellen && s.lage || s.aufstellen).length; })()`), 2);
    await assert.rejects(p.rufen('schreiben', { aenderungen: [{ art: 'loot_stelle', id: 'minecraft:overworld|900|64|5|' + U(4), daten: { aufstellen: true } }] }), /nur bei einem Rahmen/);
});

test('Mob-Plan entfernt die Entity ohnehin: keine Rückfrage', async () => {
    const { p } = await fehlt();
    assert.deepEqual(p.app.run(`setMobEntscheid({ uuid: ${JSON.stringify(U(1))}, typ: 'minecraft:armor_stand', x: 5, y: 64, z: 5 }, 'entfernen'); tagsNeu(); fehlendeOffen().map(s => s.x)`), [7, 9]);
});

test('Jede Runde wieder aufstellen: alles mit Loot-Tag, auch wenn es beim Import da war', () => {
    const a = ladeApp();
    const bau = an => a.call((l, e, an) => {
        state.welt.lootStellen = l; weltEntities = e; state.datapack.namespace = 'testpack'; state.welt.aufstellenImmer = an; tagsNeu();
        return { liste: aufstellListe().map(s => s.x), befehle: aufstellListe().flatMap(aufstellenBefehl) };
    }, [STAND(5, 1, { kategorie: 'x' }), STAND(7, 2), s(3, 'chest_minecart', 'fahrzeug', 9, { kategorie: 'x' }), s(3, 'chest_minecart', 'fahrzeug', 12, { kategorie: 'x' }),
        STAND(20, 4, { kategorie: 'x', status: 'weg' }), STAND(22, 5, { kategorie: 'x', ausgeblendet: true }), STAND(30, 6, { aufstellen: true, fehlt: true })],
    [{ uuid: U(1), typ: 'minecraft:armor_stand', x: 5.5, y: 64, z: 5.5, yaw: 90, pitch: 0, tags: [], snbt: '{ShowArms:1b,equipment:{head:{id:"minecraft:iron_helmet",count:1}}}' },
        { uuid: U(3), typ: 'minecraft:chest_minecart', x: 9.5, y: 64.0625, z: 5.5, yaw: 0, pitch: 0, tags: [], snbt: '{Items:[]}' }], an);
    assert.deepEqual(bau(false).liste, [30], 'ohne Haken nur, was nicht beabsichtigt fehlt');
    const { liste, befehle } = bau(true);
    assert.deepEqual(liste, [5, 9, 30], 'ohne Tag, ausgeblendet, unentschieden und doppelt: nicht');
    assert.match(befehle[0], /positioned 5\.5 64\.0 5\.5 unless entity @e\[type=minecraft:armor_stand,distance=\.\.0\.7\] unless entity 00000001-\S+ run summon minecraft:armor_stand 5\.5 64 5\.5 \{[^{]*ShowArms:1b\}$/, 'ohne Inhalt, den bringt der Tag');
    assert.match(befehle.join('\n'), /as 00000003-\S+ unless entity @s\[distance=\.\.1\.5\] run tp @s 9\.5 64\.06 5\.5 0 0/, 'weggerollte Lore zurück');
    assert.equal(befehle.filter(b => / run tp /.test(b)).length, 1, 'Ständer werden nicht verschoben');
});

test('Jede Runde wieder aufstellen: Standen dort schon mehrere, zählt nur die UUID; der Haken bleibt gespeichert', async () => {
    const p = kopflos();
    p.neu();
    const b = p.app.call((l, e) => { state.welt.lootStellen = l; weltEntities = e; state.welt.aufstellenImmer = true; tagsNeu(); return aufstellListe().flatMap(aufstellenBefehl); },
        [STAND(5, 1, { kategorie: 'x' })], [1, 2].map(n => ({ uuid: U(n), typ: 'minecraft:armor_stand', x: 5.5, y: 64 + n / 10, z: 5.5, yaw: 0, pitch: 0, tags: [], snbt: '{}' })));
    assert.doesNotMatch(b[0], /@e\[/);
    assert.equal(p.app.run('JSON.parse(JSON.stringify(projectJson())).welt.aufstellenImmer'), true);
    await p.rufen('schreiben', { aenderungen: [{ art: 'karte', daten: { aufstellenImmer: false } }] });
    assert.equal(p.app.run('state.welt.aufstellenImmer'), false);
});
