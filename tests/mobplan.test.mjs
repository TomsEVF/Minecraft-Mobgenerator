/* Mob-Scan und Mob-Plan: Liste, SNBT, Entscheidungen, Projektdatei (welt/mobs.js) und Datapack (datapack/mobplan.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladeApp } from './app.mjs';
import { beispielProjekt } from './beispielprojekt.mjs';

const U = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const SCAN = [
    { uuid: U(1), typ: 'minecraft:zombie', x: 10.5, y: 64, z: 10.5, yaw: 90, pitch: 0, name: 'Bob, der Zombie', tags: ['wache'],
        snbt: '{Health:20.0f,UUID:[I;0,0,0,1],Pos:[10.5d,64.0d,10.5d],Motion:[0.0d,0.0d,0.0d],Tags:["wache"],id:"minecraft:zombie",CustomName:"Bob, der Zombie",Passengers:[{id:"minecraft:chicken",UUID:[I;5,6,7,8]}]}' },
    { uuid: U(2), typ: 'minecraft:cow', x: 12.5, y: 64, z: 10.5, yaw: 0, pitch: 0, name: '', tags: [], snbt: '{id:"minecraft:cow"}' },
    { uuid: U(3), typ: 'minecraft:villager', x: 40.5, y: 64, z: 40.5, yaw: 0, pitch: 0, name: '', tags: [], snbt: '{}' },
    { uuid: U(4), typ: 'minecraft:armor_stand', x: 41.5, y: 64, z: 40.5, yaw: 0, pitch: 0, name: '', tags: [], snbt: '{}' },
    { uuid: U(5), typ: 'minecraft:skeleton', x: 300.5, y: 70, z: 300.5, yaw: 0, pitch: 0, name: '', tags: [], snbt: '{}' },
    // nicht in der Liste: eigene Event-Mobs, Items, Geschosse
    { uuid: U(6), typ: 'minecraft:zombie', x: 1, y: 64, z: 1, tags: ['testpack', 'testpack_mob'], snbt: '{}' },
    { uuid: U(7), typ: 'minecraft:item', x: 1, y: 64, z: 1, tags: [], snbt: '{}' },
    { uuid: U(8), typ: 'minecraft:arrow', x: 1, y: 64, z: 1, tags: [], snbt: '{}' }
];

function app() {
    const a = ladeApp();
    a.call(beispielProjekt, '26.1.2', 'de');
    a.run(`weltEntities = ${JSON.stringify(SCAN)};`);
    return a;
}

test('Scan: eigene Event-Mobs, Items und Geschosse fehlen; Gruppen', () => {
    const a = app();
    assert.deepEqual(a.run('scanMobs().map(e => e.uuid)'), [U(1), U(2), U(3), U(4), U(5)]);
    assert.deepEqual(a.run('scanMobs().map(e => mobGruppe(e.typ))'), ['monster', 'tier', 'dorf', 'sonstiges', 'monster']);
    assert.equal(a.run('mobHoehe("minecraft:enderman")'), 3);
    assert.equal(a.run('mobHoehe("minecraft:chicken")'), 1);
    assert.equal(a.run('mobHoehe("minecraft:zombie")'), 2);
});

test('SNBT: oberste Ebene zerlegen, UUIDs entfernen, Kopie mit Event-Tags', () => {
    const a = app();
    const teile = a.run(`snbtTeile(${JSON.stringify(SCAN[0].snbt)}).map(t => t[0])`);
    assert.deepEqual(teile, ['Health', 'UUID', 'Pos', 'Motion', 'Tags', 'id', 'CustomName', 'Passengers']);
    assert.deepEqual(a.run(`snbtTeile('{a:"x,}y",b:[1,{c:2}],"d e":3b}')`), [['a', '"x,}y"'], ['b', '[1,{c:2}]'], ['d e', '3b']]);
    assert.equal(a.run(`snbtTeile('kein compound')`), null);
    const kopie = a.run(`mobKopieNbt(${JSON.stringify(SCAN[0].snbt)}, ['testpack', 'testpack_plan'])`);
    assert.doesNotMatch(kopie, /UUID|Pos:|Motion/);
    assert.match(kopie, /CustomName:"Bob, der Zombie"/);
    assert.match(kopie, /Passengers:\[\{id:"minecraft:chicken"\}\]/);
    assert.match(kopie, /Tags:\["testpack","testpack_plan","wache"\]/);
    assert.match(kopie, /PersistenceRequired:1b\}$/);
    assert.equal(a.run(`snbtTeile(mobKopieNbt('{}', ['t'])).length`), 2);
});

test('Entscheidungen, Ausblenden und Projektdatei', () => {
    const a = app();
    a.run(`const l = mobEintraege();
        setMobEntscheid(l[0], 'neu'); setMobEntscheid(l[1], 'ersetzen', { vanilla: 'pig' }); setMobEntscheid(l[2], 'bleibt', { zurueck: true });
        setMobEntscheid(l[4], 'entfernen'); setMobVersteckt(l[3], true); mobplan().aus.gruppen.push('tier');`);
    assert.equal(a.run('mobArt(mobEintrag("' + U(1) + '"))'), 'neu');
    assert.equal(a.run('mobEntscheid("' + U(1) + '").snbt.length > 10'), true);
    assert.equal(a.run('mobEntscheid("' + U(2) + '").snbt'), undefined);
    assert.deepEqual(a.run('mobEintraege().filter(mobVersteckt).map(e => e.uuid)'), [U(2), U(4)]);
    // „unverändert“ löscht die Entscheidung
    a.run(`setMobEntscheid(mobEintrag("${U(4)}"), 'bleibt'); setMobEntscheid(mobEintrag("${U(4)}"), '')`);
    assert.equal(a.run(`mobEntscheid("${U(4)}")`), null);
    // neuer Scan ohne die entfernten Mobs: sie bleiben als „fehlt“ in der Liste
    a.run(`weltEntities = weltEntities.filter(e => e.uuid !== "${U(1)}" && e.uuid !== "${U(5)}");`);
    assert.deepEqual(a.run('mobEintraege().filter(e => e.fehlt).map(e => e.uuid)'), [U(1), U(5)]);
    // Projektdatei
    const json = a.run('JSON.stringify(projectJson())');
    const b = ladeApp();
    b.run(`hydrateProject(state, ${json})`);
    assert.equal(b.run('Object.keys(state.welt.mobplan.entscheid).length'), 4);
    assert.equal(b.run(`state.welt.mobplan.entscheid["${U(3)}"].zurueck`), true);
    assert.deepEqual(b.run('state.welt.mobplan.aus.gruppen'), ['tier']);
    assert.deepEqual(b.run('state.welt.mobplan.versteckt'), [U(4)]);
    // kaputte Einträge fallen beim Laden weg
    assert.equal(b.run(`Object.keys(hydrateMobplan({ entscheid: { x: { art: 'bla', x: 1, y: 1, z: 1 }, y: { art: 'bleibt' } }, wunsch: [{ x: 'a' }] }).entscheid).length`), 0);
});

test('Datapack: einmalige Änderungen, Mobs jeder Runde, Wunsch-Mobs, Panel-Knopf', () => {
    const a = app();
    a.run(`const l = mobEintraege();
        setMobEntscheid(l[0], 'neu'); setMobEntscheid(l[1], 'ersetzen', { mob: 'wache', variante: 'boss' }); setMobEntscheid(l[2], 'bleibt', { zurueck: true });
        setMobEntscheid(l[4], 'entfernen');
        mobplan().wunsch.push(...hydrateMobplan({ wunsch: [
            { id: 'torwache', vanilla: 'skeleton', x: 5, y: 64, z: 5, yaw: 180, wann: 'runde' },
            { id: 'haendler', vanilla: 'wandering_trader', x: 20, y: 64, z: 20, wann: 'einmal' }] }).wunsch);`);
    const r = a.run('buildDatapack()');
    assert.deepEqual(r.problems.filter(p => p[0] === 'err'), []);
    const f = new Map(r.files);
    const ns = 'testpack', fn = p => f.get(`data/${ns}/function/${p}.mcfunction`);
    const welt = fn('mobplan/welt_jetzt');
    // entfernen, neu und ersetzen: Original (mit Reitern) ohne Beute weg
    for (const n of [1, 2, 5]) assert.match(welt, new RegExp(`execute as ${U(n)} at @s run tp @s ~ -1000 ~\\nkill ${U(n)}`));
    assert.match(welt, new RegExp(`execute as ${U(1)} on passengers run kill @s`));
    assert.match(welt, new RegExp(`execute as ${U(3)} run data merge entity @s \\{PersistenceRequired:1b\\}`));
    assert.doesNotMatch(welt, new RegExp(`kill ${U(3)}`));
    // Wunsch-Mob „einmal“: alte Fassung weg, neu beschwören, ohne Event-Tags
    assert.match(welt, /kill @e\[tag=testpack_w_haendler\][^]*function testpack:mobs\/vanilla\/wandering_trader[^]*tag @e\[tag=testpack_neu\] remove testpack\n[^]*add testpack_welt/);
    assert.match(welt, /scoreboard players set #mobplan\.v testpack \d+/);
    // Chunks: geladen und wieder freigegeben
    assert.match(fn('mobplan/welt'), /forceload add 0 0[^]*forceload add 288 288[^]*schedule function testpack:mobplan\/welt_jetzt 40t/);
    assert.match(welt, /forceload remove 288 288/);
    // jede Runde
    const runde = fn('mobplan/runde_jetzt');
    assert.match(runde, /^kill @e\[tag=testpack_plan\]$/m);
    assert.match(runde, /execute in minecraft:overworld run summon minecraft:zombie 10\.5 64 10\.5 \{[^\n]*Tags:\["testpack","testpack_plan","wache"\]/);
    assert.doesNotMatch(runde, /UUID/);
    assert.match(runde, /positioned 12\.5 64 10\.5 run function testpack:mobs\/wache\/boss/);
    assert.match(runde, new RegExp(`tp ${U(3)} 40\\.5 64 40\\.5 0 0`));
    assert.match(runde, /positioned 5\.5 64 5\.5 run function testpack:mobs\/vanilla\/skeleton\nexecute as @e\[tag=testpack_neu\] run rotate @s 180 0/);
    assert.match(runde, /tag @e\[tag=testpack_neu\] remove testpack_mob\ntag @e\[tag=testpack_neu\] add testpack_plan/);
    // Start: einmalig nur nach Änderungen, jede Runde immer; Stop räumt auch entfernte Chunks
    const start = fn('start');
    assert.match(start, /execute unless score #mobplan\.v testpack matches \d+ run function testpack:mobplan\/welt/);
    assert.match(start, /function testpack:mobplan\/runde$/m);
    assert.doesNotMatch(fn('mobplan/runde'), /schedule/);
    // erst nach dem Aufräumen in intern/los beschwören
    const los = fn('intern/los');
    assert.ok(los.indexOf('function testpack:mobplan/runde_jetzt') > los.indexOf('kill @e[tag=testpack,type=!player]'));
    assert.match(fn('intern/aufraeumen'), /forceload remove 0 0[^]*function testpack:mobplan\/weg/);
    assert.match(fn('intern/aufraeumen'), /function testpack:mobplan\/weg/);
    assert.ok(fn('mobs/vanilla/skeleton') && fn('mobs/vanilla/wandering_trader'));
    assert.ok(JSON.parse(f.get('panel.json')).aktionen.some(k => k.funktion === 'testpack:mobplan/welt'));
});

test('Datapack: Prüfung des Mob-Plans', () => {
    const a = app();
    a.run(`const l = mobEintraege(); setMobEntscheid(l[1], 'ersetzen', {}); setMobEntscheid(l[0], 'neu'); mobplan().entscheid["${U(1)}"].snbt = '';
        mobplan().wunsch.push(newWunschMob({ id: 'Böse ID', vanilla: '', mob: 'gibtsnicht', x: 1, y: 64, z: 1 }));`);
    const err = a.run('buildDatapack()').problems.filter(p => p[0] === 'err').map(p => p[1]).join('\n');
    assert.match(err, /Ersetzen – kein Mob gewählt/);
    assert.match(err, /„Jede Runde neu“ braucht die Daten aus dem Scan/);
    assert.match(err, /Die ID „Böse ID“ darf nur/);
    assert.match(err, /Den gewählten Mob gibt es nicht/);
    // ohne Plan kein Mob-Plan im Datapack
    const b = app();
    assert.ok(!b.run('buildDatapack()').files.some(([k]) => k.includes('mobplan')));
});
