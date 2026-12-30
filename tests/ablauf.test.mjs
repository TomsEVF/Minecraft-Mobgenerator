/* Tode nach Ursache, Kits, Regeln, Bosse, Teams, Schaden, Bücher, Ortsnamen, Spawnplätze und die Befehlsprüfung */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladeApp } from './app.mjs';
import { beispielProjekt } from './beispielprojekt.mjs';

function projekt(version = '26.1.2', aendern = '') {
    const a = ladeApp();
    a.call(beispielProjekt, version, 'de');
    if (aendern) a.run(aendern);
    const r = a.run('buildDatapack()'), files = new Map(r.files);
    const fn = p => files.get(`data/testpack/function/${p}.mcfunction`);
    return { a, files, fn, fehler: r.problems.filter(p => p[0] === 'err').map(p => p[1]), hinweise: r.problems.map(p => p[1]) };
}

/* ---------- Ablauf ---------- */
test('Tod durch Spieler: sofort raus, alles andere kostet ein Leben, Kampf-Frist in Ticks', () => {
    const { files, fn } = projekt();
    assert.match(fn('spiel/sieg/tod'), /scores?|durch matches 1 run return run function testpack:spiel\/sieg\/raus[^]*players remove @s testpack\.leben 1/);
    assert.match(fn('tode/ursache'), /durchspieler matches 1\.\. run return run scoreboard players set @s testpack\.durch 1/);
    assert.ok(files.has('data/testpack/advancement/treffer.json'));
    const ohne = projekt('26.1.2', `state.spiel.sieg.spielerTod = 'leben'; state.regeln = []`);
    assert.doesNotMatch(ohne.fn('spiel/sieg/tod'), /durch matches/);
    assert.ok(!ohne.files.has('data/testpack/advancement/treffer.json'), 'nur, wenn es jemand braucht');
});

test('Kits: „nur nach dem Respawn“ gibt es nicht zum Start, alte Projekte behalten ihren Haken', () => {
    const { a } = projekt();
    assert.deepEqual(a.run(`[{ beiRespawn: true }, { beiRespawn: false }, { wann: 'respawn' }, {}].map(k => hydrateKit(k).wann)`), ['beides', 'start', 'respawn', 'start']);
    assert.deepEqual(a.run(`['start', 'beides', 'respawn'].map(wann => [kitZumStart({ wann }), kitZumRespawn({ wann })])`), [[true, false], [true, true], [false, true]]);
});

test('Kitwahl: Fenster ab 1.21.6, davor nur der Chat', () => {
    assert.match(projekt('1.21.8').fn('lobby/kitfenster'), /^dialog show @s \{type:"minecraft:multi_action"/m);
    assert.equal(projekt('1.21.5').fn('lobby/kitfenster'), undefined);
});

test('Kitwahl per Item: nur in der Lobby, beim Start wieder weg, abschaltbar', () => {
    const { fn } = projekt();
    assert.match(fn('lobby/kititem_geben'), /hotbar\.4 with minecraft:warped_fungus_on_a_stick\[/);
    assert.match(fn('lobby/kititem'), /run function testpack:lobby\/kitfenster/);
    assert.match(fn('lobby/schliessen'), /schedule clear testpack:lobby\/kititem\nclear @a \*\[minecraft:custom_data~/);
    assert.match(projekt('1.21.5').fn('lobby/kititem'), /run function testpack:lobby\/menue/);
    const ohne = projekt('26.1.2', `state.spiel.lobby.kitItem = false`);
    assert.equal(ohne.fn('lobby/kititem'), undefined);
    assert.doesNotMatch(ohne.fn('lobby/takt') + ohne.fn('lobby/schliessen'), /kitwahl:1b/);
});

test('Lobby: eigener Spawnpunkt statt Weltspawn, alte Etiketten zählen nicht', () => {
    const { fn } = projekt();
    assert.match(fn('lobby/takt'), /run spawnpoint @a\[tag=testpack_lobby\] 0 100 0/);
    assert.match(fn('lobby/takt'), /unless score @s testpack\.lobby_nr = #lobby_nr testpack run tag @s remove testpack_lobby/);
});

test('Tageszeit nur beim Start: Uhr stellen, Tag läuft weiter', () => {
    const text = [...projekt('26.1.2', `state.spiel.regeln.tageszeit = 'start'; state.spiel.regeln.zeit = 1000`).files.values()].join('\n');
    assert.match(text, /time set 1000/);
    assert.match(text, /gamerule (minecraft:)?advance_time true/);
    assert.match([...projekt('26.1.2', `state.spiel.regeln.tageszeit = 'fest'`).files.values()].join('\n'), /gamerule (minecraft:)?advance_time false/);
});

test('Regeln: Leben ändern braucht die Siegbedingung, Auslöser ohne Auslöser ist ein Fehler oder Hinweis', () => {
    const regel = (wenn, dann) => `state.regeln = [hydrateRegel({ id: 'x', name: 'X', wenn: ${JSON.stringify(wenn)}, dann: [{ ...newDann('leben'), ...${JSON.stringify(dann)} }] })]`;
    assert.ok(!projekt('26.1.2', regel({ art: 'zeit', zeit: 3600 }, { leben: 1 })).hinweise.some(p => /„X“|X:/.test(p)));
    assert.ok(projekt('26.1.2', regel({ art: 'zeit', zeit: 3600 }, { leben: 1 }) + '; state.spiel.sieg.an = false').hinweise.some(p => /Siegbedingung/.test(p)));
    assert.ok(projekt('26.1.2', regel({ art: 'zeit', zeit: 3600 }, { leben: 1, wer: 'ausloeser' })).hinweise.some(p => /keinen Auslöser/.test(p)));
});

test('Regel beim Rundenende läuft vor dem Aufräumen, bei „stop“ und nach einem Sieg', () => {
    const { fn, files } = projekt();
    assert.match(fn('intern/ende'), /regeln\/r32/);
    const rufer = [...files].filter(([p, t]) => p.endsWith('.mcfunction') && /function testpack:intern\/ende\b/.test(t)).map(([p]) => p);
    assert.ok(rufer.length, 'jemand ruft intern/ende auf');
});

/* ---------- Mobs und Items ---------- */
test('Gesamtschaden: Waffe wird abgezogen', () => {
    const { a } = projekt();
    const boss = a.run(`waffenSchaden(state.mobs[0].mob)`);
    assert.equal(boss, 7);
    const nbt = projekt().fn('mobs/wache');
    assert.match(nbt, /attack_damage"?,base:-2/);
});

test('Boss: Leiste mit Leben, Schwellen als Ereignis, Team im NBT', () => {
    const { fn } = projekt();
    assert.match(fn('bosse/wache/takt'), /store result bossbar testpack:boss_wache value/);
    assert.match(fn('bosse/wache/messen'), /matches \.\.50 unless entity @s\[tag=testpack_p50\]/);
    assert.match(fn('mobs/wache'), /Team:"testpack\.m\.burg"/);
    assert.equal(projekt('26.1.2', `state.mobs[0].varianten[0].boss = ''; state.regeln = []`).fn('bosse/wache/takt'), undefined);
});

test('Eigenes NBT: äußere Klammern weg, innere bleiben, Tags werden zusammengeführt', () => {
    const { a } = projekt();
    const inhalt = t => a.call(x => { const n = nbtInhalt(x); return n.fehler ? 'Fehler' : n.text; }, t);
    assert.equal(inhalt('{Silent:1b}'), 'Silent:1b');
    assert.equal(inhalt('Brain:{memories:{}}'), 'Brain:{memories:{}}');
    assert.equal(inhalt('{Brain:{memories:{}}}'), 'Brain:{memories:{}}');
    assert.equal(inhalt('{a:1},b:{}'), 'Fehler');
    assert.equal(inhalt('Brain:{memories:{}'), 'Fehler');
    const zeile = projekt('26.1.2', `state.mobs[0].mob.extra = 'Tags:["eigen"],Brain:{memories:{}}'`).fn('mobs/wache').split('\n').find(l => l.includes('summon'));
    assert.equal((zeile.match(/[{,]Tags:/g) || []).length, 1);
    assert.match(zeile, /Tags:\[[^\]]*"eigen"/);
    const kaputt = projekt('26.1.2', `state.mobs[0].mob.extra = 'Brain:{memories:{}'`);
    assert.ok(kaputt.fehler.length, 'fehlende Klammer blockiert den Export');
});

test('Tränke und Bücher als Item, je Version', () => {
    for (const v of ['1.21.5', '26.3']) {
        const { a } = projekt(v);
        assert.match(a.run(`itemComponents({ ...newItem('potion'), potion: 'healing' }).join()`), /potion_contents":\{potion:"minecraft:healing"\}/);
        assert.match(a.run(`itemComponents({ ...newItem('written_book'), title: 'Chronik', author: 'Mönch', pages: ['Eins', 'Zwei'] }).join()`), /written_book_content"?:\{[^]*Chronik[^]*Eins[^]*Zwei/);
    }
});

test('Buch im Loot: exportieren und wieder einlesen', () => {
    for (const v of ['1.21.5', '26.1.2', '26.3']) {
        const { a } = projekt(v);
        const zurueck = a.run(`(() => {
            const t = hydrate({ path: 'test', type: 'chest', pools: [{ entries: [{ ...newEntry('item', 'written_book'), title: 'Chronik', author: 'Mönch', pages: ['Eins "zitiert"', 'Zwei'] }] }] });
            const json = tableJson(t), neu = importLootTable(JSON.parse(json));
            const e = (neu.table || neu).pools[0].entries[0];
            return { json, buch: [e.title, e.author, e.pages] };
        })()`);
        assert.match(zurueck.json, /written_book_content/);
        assert.deepEqual(zurueck.buch, ['Chronik', 'Mönch', ['Eins "zitiert"', 'Zwei']], v);
    }
});

/* ---------- Orte ---------- */
test('Ortsname: kleinster Ort zuerst, Gefahr als Farbe, Stufe oder Totenköpfe, Orte ausnehmen', () => {
    const { a, fn } = projekt();
    const zeilen = fn('ortsname/zeigen').split('\n').filter(l => l.startsWith('execute'));
    assert.equal(zeilen.length, 3, 'Teich, Hof und Wald – Spawn-Gebiete nur auf Wunsch');
    assert.match(zeilen[0], /Teich",color:"white"[^]*Stufe 5",color:"dark_red"/);
    assert.match(zeilen[2], /Wald/);
    assert.match(fn('ortsname/suchen'), /distance=\.\.6\.5\] run return run/);
    assert.match(fn('ortsname/suchen'), /if biome ~ ~ ~ #testpack:ort_wald/);
    assert.deepEqual(a.run(`['stufe', 'schaedel', 'farbe'].map(f => ortsnameTeile('Riss', 3, f).map(t => t[0]).join(''))`), ['Riss · Stufe 3', 'Riss ☠☠☠', 'Riss']);
    assert.match(projekt('26.1.2', `state.welt.planung.find(n => n.text === 'Hof').ohneName = true; state.welt.ortsname.form = 'schaedel'`).fn('ortsname/zeigen'), /^(?![^]*Hof)[^]*☠☠☠☠☠/);
    assert.equal(projekt('26.1.2', 'state.welt.ortsname.an = false').fn('ortsname/suchen'), undefined);
});

test('Ortsname mit Räumen: Raum geht vor, keine doppelte Anzeige', () => {
    const { fn, fehler } = projekt('26.1.2', `state.welt.raeume = [hydrateRaum({ id: 'keller', name: 'Keller', gefahr: 4, quader: [{ x1: 0, y1: 40, z1: 0, x2: 9, y2: 42, z2: 9 }] })]; state.welt.raumAnzeige = true`);
    assert.deepEqual(fehler, []);
    assert.match(fn('ortsname/suchen').split('\n').find(l => l.startsWith('execute')), /if score @s testpack\.raum matches 1 run/);
    assert.equal(fn('raeume/name'), undefined);
});

test('Spawnplätze: je größer, desto mehr, oder von Hand', () => {
    const { a } = projekt();
    assert.deepEqual(a.run('[10, 4000, 1e6].map(n => raumPlaetzeZahl(n))'), [32, 100, 256]);
    assert.deepEqual(a.run(`[12, '80', 9999, '', 0].map(w => raumPlaetzeZahl(4000, w))`), [12, 80, 500, 100, 100]);
});

/* ---------- Befehlsprüfung ---------- */
test('Befehlsprüfung: richtige Befehle gehen durch, kaputte nicht', () => {
    const gut = ['say hallo', 'give @a diamond_sword[enchantments={sharpness:5}] 1', 'execute as @a[scores={testpack=1..}] at @s if block ~ ~-1 ~ stone run tp @s ~ ~5 ~',
        'summon zombie 0 64 0 {Tags:["a"],Health:5f}', 'effect give @a speed 10 1 true', 'title @a title {"text":"Hallo"}', '$say $(name)', 'item replace entity @s weapon.mainhand with stone',
        'setblock 0 64 0 water', 'execute if biome ~ ~ ~ #is_forest run say x', 'particle dust{color:[1.0,0.0,0.0],scale:1.0} ~ ~ ~', 'damage @s 5 player_attack'];
    const schlecht = ['sag hallo', 'give @a gibtsnicht', 'summon zombie 0 64 0 {Tags:["a"', 'execute as @a run', 'effect give @a speed zehn', 'tp @a[distance=5..1] 0 0 0', 'say', '$say ohne',
        'summon zombie 0 64', 'scoreboard players set @a', 'title @a titel {"text":"x"}', 'give @x stone', 'op @a',
        'setblock 0 64 0 stein', 'execute if biome ~ ~ ~ wald run say x', 'particle flamme ~ ~ ~', 'damage @s 5 generisch', 'item replace entity @s weapon.hand with stone'];
    for (const v of ['1.21.5', '1.21.11', '26.1.2', '26.3']) {
        const { a } = projekt(v);
        for (const b of gut) assert.equal(a.call(x => befehlPruefen(x), b), null, `${v}: ${b}`);
        for (const b of schlecht) assert.ok(a.call(x => befehlPruefen(x), b), `${v}: ${b}`);
    }
    const { fehler } = projekt('26.1.2', `state.regeln.push(hydrateRegel({ id: 'kaputt', name: 'Kaputt', wenn: { art: 'knopf' }, dann: [{ ...newDann('befehl'), befehl: 'give @a gibtsnicht' }] }))`);
    assert.ok(fehler.some(f => /gibtsnicht/.test(f)), 'eigener Befehl blockiert den Export');
});
