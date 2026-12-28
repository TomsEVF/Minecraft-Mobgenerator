/* Test-Hilfen im Datapack (datapack/test.js): Protokoll, Regeln von Hand auslösen, Knöpfe im Panel */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladeApp, aufrufe, funktionen } from './app.mjs';
import { beispielProjekt } from './beispielprojekt.mjs';

function erzeuge(an, version = '26.1.2', sprache = 'de') {
    const a = ladeApp();
    a.call(beispielProjekt, version, sprache);
    a.run(`state.datapack.testhilfen = ${an}`);
    const r = a.run('buildDatapack()');
    const fn = p => r.files.find(([q]) => q === `data/testpack/function/${p}.mcfunction`)?.[1];
    return { a, fn, ...r };
}

test('ausgeschaltet: nichts davon im Datapack', () => {
    const { files } = erzeuge(false);
    assert.deepEqual(files.filter(([p, i]) => /\/test\//.test(p) || i.includes('testpack_debug')).map(([p]) => p), []);
});

for (const version of ['1.21.5', '1.21.11', '26.1.2', '26.3']) for (const sprache of ['de', 'en']) {
    test(`eingeschaltet, ${version} (${sprache}): alle Aufrufe vorhanden, keine Fehler`, () => {
        const { files, problems } = erzeuge(true, version, sprache);
        assert.deepEqual(problems.filter(p => p[0] === 'err'), []);
        const da = funktionen(files);
        assert.deepEqual(aufrufe(files).filter(([f]) => !f.startsWith('#') && !da.has(f)), []);
    });
}

test('Regel: Protokoll nach den Bedingungen, vor den Aktionen; von Hand ohne Bedingungen', () => {
    const { fn } = erzeuge(true);
    const z = fn('regeln/r13/ausloesen').split('\n');
    const i = t => z.findIndex(l => l.includes(t));
    const abgelehnt = z.filter(l => l.includes('nicht ausgelöst – nur wenn'));
    assert.equal(abgelehnt.length, 2, 'je Bedingung eine Zeile');
    assert.match(abgelehnt[0], /^execute unless score .+ run tellraw @a\[tag=testpack_debug\]/);
    // die Meldung steht direkt vor dem Abbruch mit derselben Bedingung
    abgelehnt.forEach(l => assert.equal(z[z.indexOf(l) + 1], l.split(' run tellraw')[0] + ' run return 0'));
    assert.ok(i('“ ausgelöst') > z.indexOf(abgelehnt[1]) && i('“ ausgelöst') < i('regeln/r13/dann'));
    const hand = fn('test/regel/r13');
    assert.ok(!/random value/.test(hand), 'keine Bedingungen');
    assert.match(hand, /scoreboard players add #r\.r13\.n testpack 1/);
    assert.match(hand, /function testpack:regeln\/r13\/dann/);
    assert.match(fn('test/regel/r12'), /ereignis/, 'weckt auch Regeln, die darauf hören');
});

test('Bedingungen ohne Test-Hilfen unverändert: nur der Abbruch', () => {
    const { fn } = erzeuge(false);
    const z = fn('regeln/r13/ausloesen');
    assert.ok(!z.includes('tellraw'));
    assert.equal((z.match(/run return 0/g) || []).length, 4, 'läuft, einmal, zwei Bedingungen');
});

test('panel.json: Knöpfe in Gruppen, Test-Knöpfe zuletzt, einzeln abwählbar, höchstens 200', () => {
    const lesen = a => { const r = a.run('buildDatapack()'); return { ...r, panel: JSON.parse(r.files.find(([p]) => p === 'panel.json')[1]).aktionen }; };
    const { a } = erzeuge(true);
    const { panel, knoepfe } = lesen(a);
    assert.equal(panel[0].funktion, 'testpack:start');
    assert.equal(panel[0].gruppe, 'Runde');
    const gruppen = [...new Set(panel.map(k => k.gruppe))];
    assert.equal(gruppen.at(-1), 'Test');
    const regeln = a.run(`state.regeln.filter(r => r.an && r.wenn.art !== 'knopf').length`);
    assert.equal(panel.filter(k => k.funktion.startsWith('testpack:test/regel/')).length, regeln);
    // abgewählt: kein Knopf, aber die Funktion bleibt
    a.run(`state.datapack.panelOhne = ['stop', 'test/an']`);
    const ohne = lesen(a);
    assert.equal(ohne.panel.length, panel.length - 2);
    assert.equal(ohne.knoepfe.length, knoepfe.length);
    assert.ok(!ohne.panel.some(k => k.funktion === 'testpack:stop') && ohne.files.some(([p]) => p.endsWith('/function/stop.mcfunction')));
    // Grenze
    a.run(`state.regeln.push(...Array.from({ length: 220 }, (_, i) => hydrateRegel({ id: 'k' + i, name: 'Knopf ' + i, wenn: { art: 'knopf' }, dann: [newDann('ton')] })))`);
    const voll = lesen(a);
    assert.equal(voll.panel.length, 200);
    assert.ok(voll.problems.some(p => p[0] === 'warn' && /höchstens 200 Knöpfe/.test(p[1])));
});
