/* Loot-Tables: JSON für jede Version (loot/export.js) und Prüfung, was in einen Platz passt */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladeApp } from './app.mjs';

const app = ladeApp();
const VERSIONEN = app.run('VERSIONS.map(v => v.id)');
const BEDINGUNGEN = app.run('COND_DEFS.map(d => d.type)');

// Loot-Table mit Funktionen (Menge, Verzauberung, Haltbarkeit) und Bedingungen an Eintrag und Pool, als JSON-Objekt
function lootJson(version, bedingungen = ['random_chance', 'weather']) {
    return JSON.parse(app.call((v, conds) => {
        setVersion(v);
        const e = { ...newEntry('item', 'diamond_sword'), count: { min: 1, max: 3 }, ench: { ...newEntry().ench, mode: 'levels' }, damage: { on: true, min: 50, max: 90 } };
        e.conditions = conds.map(type => hydrateCond({ type }));
        return tableJson(hydrate({ path: 'test', type: 'chest', pools: [{ entries: [e], conditions: [hydrateCond({ type: 'weather' })] }] }));
    }, version, bedingungen));
}

// alle Schlüssel eines JSON-Objekts (rekursiv)
function schluessel(o, out = new Set()) {
    if (Array.isArray(o)) o.forEach(x => schluessel(x, out));
    else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { out.add(k); schluessel(v, out); }
    return out;
}
const formatVon = v => app.run(`VERSIONS.find(x => x.id === ${JSON.stringify(v)}).loot`);

test('jede Version erzeugt gültiges JSON, auch mit jeder Bedingung', () => {
    for (const v of VERSIONEN) for (const c of BEDINGUNGEN) {
        const json = lootJson(v, [c]);
        assert.equal(json.type, 'minecraft:chest', `${v} / ${c}`);
        assert.doesNotMatch(JSON.stringify(json), /undefined|NaN|null/, `${v} / ${c}`);
    }
});

test('ab 26.3: „modifier“ und „condition“ mit „type“, mehrere Bedingungen in all_of', () => {
    const json = lootJson('26.3');
    const k = schluessel(json);
    for (const alt of ['functions', 'conditions', 'function']) assert.ok(!k.has(alt), `„${alt}“ gibt es ab 26.3 nicht mehr`);
    const eintrag = json.pools[0].entries[0];
    assert.equal(eintrag.modifier[0].type, 'minecraft:set_count');
    assert.equal(eintrag.condition.type, 'minecraft:all_of');
    assert.equal(eintrag.condition.terms.length, 2);
    assert.equal(json.pools[0].condition.type, 'minecraft:weather_check', 'eine einzelne Bedingung ohne all_of');
});

test('bis 26.2: Listen „functions“ und „conditions“', () => {
    for (const v of VERSIONEN.filter(v => formatVon(v) !== 'modern')) {
        const json = lootJson(v);
        assert.ok(!schluessel(json).has('modifier'), `„modifier“ gibt es erst ab 26.3 (${v})`);
        const eintrag = json.pools[0].entries[0];
        assert.equal(eintrag.functions[0].function, 'minecraft:set_count', v);
        assert.equal(eintrag.conditions.length, 2, v);
        assert.equal(eintrag.conditions[0].condition, 'minecraft:random_chance', v);
    }
});

test('Tageszeit: „clock“ erst ab 26.1', () => {
    const zeit = v => lootJson(v, ['time']).pools[0].entries[0];
    const finde = e => (e.conditions || [e.condition]).find(c => (c.condition || c.type) === 'minecraft:time_check');
    assert.equal(finde(zeit('1.21.11')).clock, undefined);
    assert.ok(finde(zeit('26.1')).clock);
    assert.ok(finde(zeit('26.3')).clock);
});

test('Mengen: gleiche Zahl bleibt eine Zahl, sonst gleichverteilter Bereich', () => {
    const menge = (min, max) => app.call((a, b) => {
        setVersion('26.3');
        const e = { ...newEntry('item', 'stone'), count: { min: a, max: b } };
        return JSON.parse(tableJson(hydrate({ path: 'x', type: 'chest', pools: [{ entries: [e] }] }))).pools[0].entries[0].modifier;
    }, min, max);
    assert.equal(menge(1, 1), undefined, 'Menge 1 braucht keine Funktion');
    // ein einzelner Modifier steht ab 26.3 ohne Liste
    assert.equal(menge(4, 4).count, 4);
    assert.deepEqual(menge(5, 2).count, { type: 'minecraft:uniform', min: 2, max: 5 }, 'vertauschte Grenzen');
});

test('pack.mcmeta: min_format/max_format erst ab 1.21.9', () => {
    const pack = v => JSON.parse(app.call(x => { setVersion(x); return packMcmeta('t'); }, v)).pack;
    assert.equal(pack('1.21.8').min_format, undefined);
    assert.ok(Array.isArray(pack('1.21.9').min_format));
    assert.ok(Array.isArray(pack('26.3').max_format));
});
