/* Karte: Prüfung mit Ort (welt/pruefung.js) und Seitenansicht (welt/schnitt.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladeApp } from './app.mjs';

/* Testwelt X/Z 0 … 31, Y -64 … 320: Stein bis Y 63, darauf
 *   Höhle   x 2–12, z 2–12: Luft Y 40–41 (genau 2 hoch, Boden Y 39)
 *   Lava    (20, 63, 20) · Teppich (22, 64, 20) · Hebel (24, 64, 20)
 *   Dach    x 16–26, z 2–10: Stein auf Y 70 */
function baueModell() {
    const palette = [
        { id: 'minecraft:air', klasse: 'luft', farbe: [0, 0, 0] },
        { id: 'minecraft:stone', klasse: 'fest', farbe: [100, 110, 120] },
        { id: 'minecraft:lava', klasse: 'fluessig', farbe: [255, 90, 0] },
        { id: 'minecraft:white_carpet', klasse: 'halb', farbe: [240, 240, 240] },
        { id: 'minecraft:lever', klasse: 'deko', farbe: [120, 90, 60] }
    ];
    const block = (x, y, z) => {
        if (x === 20 && z === 20 && y === 63) return 2;
        if (x === 22 && z === 20 && y === 64) return 3;
        if (x === 24 && z === 20 && y === 64) return 4;
        if (y <= 63) return x >= 2 && x <= 12 && z >= 2 && z <= 12 && (y === 40 || y === 41) ? 0 : 1;
        return y === 70 && x >= 16 && x <= 26 && z >= 2 && z <= 10 ? 1 : 0;
    };
    const teile = [];
    for (let z = 0; z < 128; z++) for (let x = 0; x < 128; x++) {
        if (x >= 32 || z >= 32) { teile.push(0); continue; }
        const runs = [];
        for (let y = -64; y < 320; y++) {
            const p = block(x, y, z);
            if (runs.length && runs[runs.length - 1][1] === p) runs[runs.length - 1][0]++; else runs.push([1, p]);
        }
        teile.push(runs.length, ...runs.flat());
    }
    const info = { art: 'weltmodell', format: 1, x1: 0, z1: 0, x2: 32, z2: 32, y_min: -64, y_max: 320, kachel: 128, kacheln: ['0_0'], erstellt: 1 };
    return new Weltmodell(info, palette, new Map([['0_0', wmKachel(new Uint8Array(new Uint16Array(teile).buffer))]]));
}
function app(mitWelt = true) {
    const a = ladeApp();
    a.run(`globalThis.baueModell = ${baueModell}; globalThis.M = baueModell(); ${mitWelt ? 'weltModell = M;' : ''}`);
    return a;
}
const texte = l => l.map(e => e.text);

test('Platz prüfen: Wand, Kopfhöhe, Lava, Luft, Teppich', () => {
    const a = app();
    const p = (...x) => a.call((...y) => platzPruefen(M, ...y), ...x);
    assert.equal(p(28, 64, 28), null, 'steht auf dem Boden');
    assert.deepEqual(p(28, 60, 28), { art: 'wand' });
    assert.equal(p(5, 40, 5, 2), null, 'zwei Blöcke reichen');
    assert.deepEqual(p(5, 40, 5, 3), { art: 'kopf', frei: 2 }, 'Enderman passt nicht');
    assert.deepEqual(p(20, 64, 20), { art: 'lava' });
    assert.equal(p(22, 64, 20), null, 'Teppich stört nicht');
    assert.equal(p(28, 67, 28), null, 'drei Blöcke tief fallen ist erlaubt');
    assert.deepEqual(p(28, 68, 28), { art: 'luft', boden: 63 });
    assert.equal(p(28, 90, 28, 2, true), null, 'Fliegende Mobs dürfen schweben');
    assert.equal(p(500, 64, 500), null, 'außerhalb der Weltdaten: keine Aussage');
});

test('Prüfung: Spawnpunkte, Räume, Schalter, Mob-Plan, Loot – je mit Ort und Verweis', () => {
    const a = app();
    a.run(`(() => {
        const g = newGebiet({ id: 'g1', name: 'Tor', art: 'punkte' });
        Object.assign(g, { id: 'g1', name: 'Tor', art: 'punkte', punkte: [{ x: 28, y: 64, z: 28 }, { x: 28, y: 60, z: 28 }, { x: 5, y: 40, z: 5 }] });
        g.wellen[0].mobs = [{ ...g.wellen[0].mobs[0], mob: '', vanilla: 'enderman', anzahl: 1 }];
        const h = newGebiet({});
        Object.assign(h, { id: 'g2', name: 'Krypta', art: 'raum', raum: 'r1' });
        h.wellen[0].mobs = [{ ...h.wellen[0].mobs[0], mob: '', vanilla: 'enderman', anzahl: 1 }];
        const k = structuredClone(h); Object.assign(k, { id: 'g3', name: 'Leer', raum: 'r2' });
        state.welt.gebiete = [g, h, k];
        const q = { x1: 2, y1: 40, z1: 2, x2: 12, y2: 40, z2: 12 };
        state.welt.raeume = [hydrateRaum({ id: 'r1', name: 'Krypta', quader: [q], plaetze: [[4, 40, 4], [8, 40, 8]] }),
            hydrateRaum({ id: 'r2', name: 'Keller', quader: [{ ...q, x1: 14, x2: 15 }], plaetze: [] })];
        const r = hydrateRegel(newRegel({}));
        Object.assign(r, { id: 'r1', name: 'Hebel' });
        Object.assign(r.ort, { art: 'punkt', punkt: { x: 24, y: 64, z: 20 }, radius: 3 });
        Object.assign(r.wenn, { art: 'schalter', pos: { x: 24, y: 64, z: 20 } });
        r.dann = [{ ...newDann('befehl'), befehl: 'say hi' }];
        const f = structuredClone(r); Object.assign(f, { id: 'r2', name: 'Falsch' }); f.wenn.pos = { x: 25, y: 64, z: 20 };
        state.regeln = [r, f];
        state.welt.kategorien = [{ ...newKategorie('Burg'), id: 'burg' }];
        const s = (x, y, extra) => ({ dimension: 'minecraft:overworld', x, y, z: 1, block: 'minecraft:chest', gruppe: 'behaelter', plaetze: 27, inhalt: '', name: '', uuid: '', kategorie: 'burg', status: '', ...extra });
        state.welt.lootStellen = [s(1, 64, {}), s(2, 64, { kategorie: '' }), s(3, 64, { status: 'weg' }), s(4, 64, { manuell: true })];
        mobplan().wunsch.push(...hydrateMobplan({ wunsch: [{ id: 'w1', vanilla: 'zombie', x: 28, y: 80, z: 28, wann: 'runde' }, { id: 'w2', vanilla: 'ghast', x: 28, y: 80, z: 28, wann: 'runde' }] }).wunsch);
        globalThis.P = kartenPruefung();
    })()`);
    const P = a.run('P');
    const zu = ref => texte(P.filter(e => e.ref === ref));
    assert.deepEqual(zu('sp~g1~0'), [], 'guter Spawnpunkt');
    assert.match(zu('sp~g1~1')[0], /steckt in einem Block/);
    assert.match(zu('sp~g1~2')[0], /braucht 3 Blöcke Platz, frei sind nur 2/);
    assert.ok(zu('r~r1').some(t => /2 von 2 Spawnplätzen passen nicht/.test(t)), zu('r~r1').join());
    assert.ok(zu('r~r2').some(t => /keine Spawnplätze/.test(t)), zu('r~r2').join());
    assert.ok(!zu('e~r1').some(t => /kein Knopf/.test(t)), 'Hebel ist da');
    assert.ok(zu('e~r2').some(t => /kein Knopf/.test(t)), 'an der falschen Stelle');
    assert.match(zu('mw~w1')[0], /schwebt in der Luft – der Boden ist erst auf Y 63/);
    assert.deepEqual(zu('mw~w2'), [], 'Ghast fliegt');
    const loot = P.filter(e => e.ref?.startsWith('l~'));
    assert.deepEqual(loot.map(e => [e.x, e.stufe]).sort((p, q) => p[0] - q[0]), [[2.5, 'info'], [3.5, 'warn'], [4.5, 'warn']]);
    assert.ok(P.every(e => Number.isFinite(e.x) && Number.isFinite(e.z) && e.text), 'jede Meldung hat Ort und Text');
    const rang = { err: 0, warn: 1, info: 2 };
    assert.ok(P.every((e, i) => !i || rang[P[i - 1].stufe] <= rang[e.stufe]), 'Schwerstes zuerst');
    assert.deepEqual(a.run(`kartenPruefung('minecraft:the_nether')`), [], 'andere Dimension: nichts davon');
});

test('Regel mit zu großem Bereich: dieselbe Meldung wie im Export, mit Ort', () => {
    const a = app(false);
    a.run(`(() => {
        const r = hydrateRegel(newRegel({}));
        Object.assign(r, { id: 'r1', name: 'Riesig' });
        Object.assign(r.ort, { art: 'punkt', punkt: { x: 0, y: 64, z: 0 }, radius: 400 });
        Object.assign(r.wenn, { art: 'betritt' });
        r.dann = [{ ...newDann('mobs'), vanilla: 'zombie', anzahl: 1 }];
        state.regeln = [r];
    })()`);
    const karte = a.run('kartenPruefung()').filter(e => e.ref === 'e~r1');
    const exp = a.run('(() => { const l = []; checkRegel(state.regeln[0], l); return l; })()');
    assert.deepEqual(karte.map(e => [e.stufe, e.text]).sort(), exp.sort());
    assert.ok(karte.some(e => /Chunks/.test(e.text)), JSON.stringify(karte));
    assert.deepEqual([karte[0].x, karte[0].z], [0.5, 0.5]);
});

test('Seitenansicht: Farben, Höhle dunkel, Himmel durchsichtig, Räume und Punkte an der Linie', () => {
    const a = app();
    a.run('globalThis.S = wmSeite(M, { x: 0, z: 5.5 }, { x: 30, z: 5.5 })');
    const s = a.run('({ n: S.n, H: S.H, yHigh: S.yHigh, yLow: S.yLow, xs: [...S.xs] })');
    assert.equal(s.n, 30); assert.equal(s.H, 384);
    assert.deepEqual(s.xs, [...Array(30).keys()]);
    assert.equal(s.yHigh, 70, 'höchster Block: Dach'); assert.equal(s.yLow, 40, 'tiefste Höhle');
    const px = (i, y) => a.call((i, y) => { const q = ((M.yMax - 1 - y) * S.n + i) * 4; return [...S.px.slice(q, q + 4)]; }, i, y);
    assert.deepEqual(px(28, 63), [100, 110, 120, 255], 'Oberfläche in Blockfarbe');
    assert.equal(px(28, 65)[3], 0, 'Himmel');
    assert.equal(px(5, 41)[3], 255); assert.ok(px(5, 41)[0] < 30, 'Höhle dunkel');
    assert.deepEqual(px(5, 39), [100, 110, 120, 255], 'Höhlenboden');
    assert.ok(px(18, 66)[0] < 30 && px(18, 66)[3] === 255, 'unter dem Dach dunkel');
    // schräge Linie: etwa ein Block je Spalte
    assert.equal(a.run('wmSeite(M, { x: 0, z: 0 }, { x: 30, z: 30 }).n'), 42);
    // außerhalb der Daten
    assert.equal(a.run('wmSeite(M, { x: 900, z: 0 }, { x: 950, z: 0 }).yHigh'), null);
    const r = a.run(`schnittRaeume(S, [{ id: 'a', quader: [{ x1: 2, y1: 40, z1: 2, x2: 12, y2: 40, z2: 12 }] }, { id: 'b', quader: [{ x1: 2, y1: 40, z1: 20, x2: 12, y2: 40, z2: 22 }] }]).map(q => [q.raum.id, q.s1, q.s2, q.y1, q.y2])`);
    assert.deepEqual(r, [['a', 2, 13, 40, 40]]);
    assert.deepEqual(a.run('schnittPunkt({ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 4, z: -3 })'), { s: 4, abstand: 3 });
    assert.equal(a.run('schnittPunkt({ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 14, z: 0 })'), null);
});
