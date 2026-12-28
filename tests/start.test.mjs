/* Startpaket: Plattformen, Countdown, einmaliger Gleiter, Landung, Kit, PvP (datapack/spiel.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladeApp, aufrufe, funktionen } from './app.mjs';
import { beispielProjekt } from './beispielprojekt.mjs';

const neueste = ladeApp().run('VERSIONS[VERSIONS.length - 1].id');

function mitStart(version = neueste, extra = '') {
    const a = ladeApp();
    a.call(beispielProjekt, version, 'de');
    a.run(`Object.assign(state.spiel.start, { an: true, plattformen: 'plat' }); state.spiel.schutzzeit.an = false; state.regeln.forEach(r => { r.dann = r.dann.filter(d => d.baustein !== 'plat'); }); ${extra}`);
    const r = a.run('buildDatapack()');
    return { app: a, ...r, datei: p => (r.files.find(([x]) => x === p) || [])[1] };
}
const fehler = probleme => probleme.filter(([art]) => art === 'err').map(([, text]) => text);

test('Startpaket: keine Fehler, alle Aufrufe da, Prädikate gültig', () => {
    const { files, problems, datei } = mitStart();
    assert.deepEqual(fehler(problems), []);
    assert.ok(!problems.some(([, t]) => /Startpaket/.test(t)), problems.map(p => p[1]).join('\n'));
    const vorhanden = funktionen(files);
    assert.deepEqual(aufrufe(files).filter(([f]) => !f.startsWith('#') && !vorhanden.has(f)), []);
    const gel = JSON.parse(datei('data/testpack/predicate/start/gelandet.json'));
    assert.deepEqual(gel.terms.map(t => Object.keys(t.predicate.flags)[0]), ['is_on_ground', 'is_in_water']);
    assert.equal(Object.keys(JSON.parse(datei('data/testpack/predicate/start/gleitet.json')).predicate.flags)[0], 'is_fall_flying');
});

test('Startpaket: Start-Ablauf, Gleiter ohne Haltbarkeit, Kit erst bei der Landung', () => {
    const { datei } = mitStart();
    const los = datei('data/testpack/function/intern/los.mcfunction');
    assert.match(los, /function testpack:spiel\/start\n/);
    assert.doesNotMatch(los, /spiel\/kit_1\n/, 'kein Kit beim Rundenstart');
    const start = datei('data/testpack/function/spiel/start.mcfunction');
    assert.match(start, /function testpack:bausteine\/plat\n/);
    assert.match(start, /gamerule pvp false/);
    assert.match(start, /effect give .* minecraft:resistance infinite 4 true/);
    const abflug = datei('data/testpack/function/spiel/start/abflug.mcfunction');
    assert.match(abflug, /item replace entity @s armor\.chest with minecraft:feather\[/);
    assert.match(abflug, /minecraft:glider=\{\}/);
    assert.match(abflug, /minecraft:equippable=\{slot:"chest"\}/);
    assert.match(abflug, /binding_curse/);
    assert.doesNotMatch(abflug, /max_damage|asset_id/, 'ohne Haltbarkeit und unsichtbar');
    const landen = datei('data/testpack/function/spiel/start/landen.mcfunction');
    assert.match(landen, /clear @s \*\[minecraft:custom_data~\{"testpack":\{gleiter:1b\}\}\]/);
    assert.match(landen, /spiel\/kit_1\/geben/);
    assert.match(landen, /effect give @s minecraft:resistance 5 4 true/);
    assert.match(landen, /intern\/ereignis\/start_gelandet/);
    const pvp = datei('data/testpack/function/spiel/start/pvp.mcfunction');
    assert.match(pvp, /gamerule pvp true/);
    const stop = datei('data/testpack/function/intern/aufraeumen.mcfunction');
    assert.match(stop, /clear @a \*\[minecraft:custom_data/);
});

test('Startpaket: Plattformen laufen ohne Regel, Ereignisse für Regeln wählbar', () => {
    const { problems, app } = mitStart(neueste, `regelAnlegen({ wenn: { ...newRegel().wenn, art: 'ereignis', ereignis: 'start_alle_gelandet' }, dann: [newDann('loot')] }, 'Gelandet');`);
    assert.ok(!problems.some(([, t]) => /Plattformen|in keiner Regel/.test(t) && /Start/.test(t)), problems.map(p => p[1]).join('\n'));
    const events = app.run('regelEvents().map(e => e[0])');
    assert.ok(events.includes('start_alle_gelandet') && events.includes('start_pvp'));
    const { files } = app.run('buildDatapack()');
    const e = files.find(([p]) => p === 'data/testpack/function/intern/ereignis/start_alle_gelandet.mcfunction')[1];
    assert.match(e, /regeln\/gelandet\/ausloesen/);
});

test('Startpaket: Prüfung', () => {
    assert.ok(fehler(mitStart(neueste, `state.spiel.start.plattformen = ''`).problems).some(t => /Startplattformen/.test(t)));
    assert.ok(fehler(mitStart('1.21.10').problems).some(t => /1\.21\.11/.test(t)));
    assert.ok(mitStart(neueste, 'state.spiel.schutzzeit.an = true').problems.some(([a, t]) => a === 'warn' && /Schutzzeit/.test(t)));
    assert.ok(mitStart(neueste, `regelAnlegen({ wenn: { ...newRegel().wenn, art: 'start' }, dann: [{ ...newDann('baustein'), baustein: 'plat' }] }, 'Plat')`).problems.some(([a, t]) => a === 'warn' && /zweimal/.test(t)));
});
