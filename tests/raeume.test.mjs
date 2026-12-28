/* Räume: erkennen, Engstellen, Quader, Spawnplätze (welt/raeume.js) und Raum-Erkennung im Datapack (datapack/raeume.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladeApp } from './app.mjs';
import { beispielProjekt } from './beispielprojekt.mjs';

/* Testwelt X 0 … 47, Z 0 … 31 (Y -64 … 320), Boden: Stein bis Y 63
 *   Haus: Außenwände x 0 und 14, z 0 und 7, Innenwand x 7 mit Tür bei (7, 3); Wände Y 64–66, Dach Y 67
 *         → Raum A (x 1–6, z 1–6) und Raum B (x 8–13, z 1–6), je 36 Zellen mit Füßen auf Y 64
 *   Höhle: Luft Y 40–43 (Boden Y 39): Kammer 1 x 2–10, z 18–26, Gang x 11–20, z 21–22 (2 breit), Kammer 2 x 21–29, z 18–26
 *   sonst Gelände unter freiem Himmel */
function baueModell() {
    const palette = [
        { id: 'minecraft:air', klasse: 'luft', farbe: [0, 0, 0] },
        { id: 'minecraft:stone', klasse: 'fest', farbe: [112, 112, 112] },
        { id: 'minecraft:oak_door', klasse: 'tuer', farbe: [143, 119, 72], zustand: { half: 'lower' } },
        { id: 'minecraft:oak_door', klasse: 'tuer', farbe: [143, 119, 72], zustand: { half: 'upper' } }
    ];
    const hoehle = (x, z) => (x >= 2 && x <= 10 && z >= 18 && z <= 26) || (x >= 11 && x <= 20 && z >= 21 && z <= 22) || (x >= 21 && x <= 29 && z >= 18 && z <= 26);
    const block = (x, y, z) => {
        if (y <= 63) return y >= 40 && y <= 43 && hoehle(x, z) ? 0 : 1;
        if (x <= 14 && z <= 7) {
            if (y === 67) return 1;
            if (y > 67) return 0;
            const wand = x === 0 || x === 14 || z === 0 || z === 7 || x === 7;
            if (x === 7 && z === 3 && y <= 65) return y === 64 ? 2 : 3;
            return wand ? 1 : 0;
        }
        return 0;
    };
    const T = 128, teile = [];
    for (let z = 0; z < T; z++) for (let x = 0; x < T; x++) {
        if (x >= 48 || z >= 32) { teile.push(0); continue; }
        const runs = [];
        for (let y = -64; y < 320; y++) {
            const p = block(x, y, z);
            if (runs.length && runs[runs.length - 1][1] === p) runs[runs.length - 1][0]++;
            else runs.push([1, p]);
        }
        teile.push(runs.length, ...runs.flat());
    }
    const bytes = new Uint8Array(new Uint16Array(teile).buffer);
    const info = { art: 'weltmodell', format: 1, x1: 0, z1: 0, x2: 48, z2: 32, y_min: -64, y_max: 320, kachel: 128, kacheln: ['0_0'], erstellt: 1 };
    return new Weltmodell(info, palette, new Map([['0_0', wmKachel(bytes)]]));
}

function app() {
    const a = ladeApp();
    a.run(`globalThis.baueModell = ${baueModell}; globalThis.M = baueModell();`);
    return a;
}

test('Zellen: Boden mit zwei Blöcken Platz, Tür, innen und außen', () => {
    const a = app();
    a.run('globalThis.Z = new RaumZellen(M, { x1: 0, z1: 0, x2: 47, z2: 31 })');
    // Raum A: eine Zelle mit Füßen auf 64, innen
    assert.deepEqual(a.run('(() => { const i = Z.zelleUnter(3, 3, 66); return [Z.fuss(i), !!(Z.flag[i] & RZ_INNEN), !!(Z.flag[i] & RZ_TUER)]; })()'), [64, true, false]);
    assert.equal(a.run('!!(Z.flag[Z.zelleUnter(7, 3, 66)] & RZ_TUER)'), true, 'Tür');
    assert.equal(a.run('!!(Z.flag[Z.zelleUnter(30, 10)] & RZ_INNEN)'), false, 'Gelände ist außen');
    assert.equal(a.run('Z.fuss(Z.zelleUnter(5, 20, 42))'), 40, 'Höhlenboden');
    assert.equal(a.run('Z.fuss(Z.zelleUnter(3, 3))'), 68, 'auf dem Dach');
});

test('Räume im Bereich: Tür trennt, Engstelle teilt die Höhle, Gelände bleibt außen vor', () => {
    const a = app();
    a.run('globalThis.E = raeumeImBereich(M, { x1: 0, z1: 0, x2: 47, z2: 31 })');
    const raeume = a.run('E.raeume.map(t => ({ n: t.length, x: t.map(i => E.Z.x(i)), y: [...new Set(t.map(i => E.Z.fuss(i)))] }))');
    assert.equal(raeume.length, 4, JSON.stringify(raeume.map(r => r.n)));
    const haus = raeume.filter(r => r.y[0] === 64), hoehle = raeume.filter(r => r.y[0] === 40);
    assert.deepEqual(haus.map(r => r.n), [36, 36]);
    assert.deepEqual(haus.map(r => [Math.min(...r.x), Math.max(...r.x)]).sort((p, q) => p[0] - q[0]), [[1, 6], [8, 13]]);
    assert.equal(hoehle.length, 2);
    assert.equal(hoehle[0].n + hoehle[1].n, 81 + 81 + 20, 'alle Höhlenzellen verteilt');
    // der Gang wird in der Mitte geteilt
    const grenze = hoehle.map(r => (Math.min(...r.x) < 15 ? Math.max(...r.x) : Math.min(...r.x)));
    assert.ok(Math.abs(grenze[0] - grenze[1]) === 1 && grenze.every(g => g >= 13 && g <= 18), JSON.stringify(grenze));
});

test('Klick füllt einen Raum; außen und Tür geben einen Hinweis', () => {
    const a = app();
    assert.equal(a.run('raumFuellen(M, 3, 3, 66).zellen.length'), 36);
    assert.equal(a.run('raumFuellen(M, 10, 3, 66).zellen.length'), 36);
    assert.match(a.run('raumFuellen(M, 30, 10, null).fehler'), /freiem Himmel/);
    assert.match(a.run('raumFuellen(M, 7, 3, 66).fehler'), /Tür/);
    // ohne Teilen: die ganze Höhle
    assert.equal(a.run('raumFuellen(M, 5, 20, 42, { teilen: false }).zellen.length'), 182);
    assert.ok(a.run('raumFuellen(M, 5, 20, 42).zellen.length') < 182);
});

/* Turm X 0 … 11, Z 0 … 23, massiv bis auf: Saal unten (Füße Y 40, 10 × 10, Teppichstufe in einer Ecke auf 41), Treppe
 * nach Süden (z 11–16, je Block eine Stufe, 3 breit), Saal oben (Füße Y 47, 10 × 6); dazu ein Gang: 2 breit, 24 lang */
function baueTurm() {
    const palette = [{ id: 'minecraft:air', klasse: 'luft', farbe: [0, 0, 0] }, { id: 'minecraft:stone_bricks', klasse: 'fest', farbe: [112, 112, 112] }];
    const frei = (x, y, z) => {
        if (x >= 1 && x <= 10 && z >= 1 && z <= 10) return y >= (x <= 2 && z <= 2 ? 41 : 40) && y <= 43;
        if (x >= 4 && x <= 6 && z >= 11 && z <= 16) return y >= 41 + z - 11 && y <= 45 + z - 11;
        if (x >= 1 && x <= 10 && z >= 17 && z <= 22) return y >= 47 && y <= 50;
        return x >= 11 && x <= 34 && z >= 4 && z <= 5 && y >= 40 && y <= 42;
    };
    const T = 128, teile = [];
    for (let z = 0; z < T; z++) for (let x = 0; x < T; x++) {
        if (x >= 48 || z >= 32) { teile.push(0); continue; }
        const runs = [];
        for (let y = -64; y < 320; y++) {
            const p = y > 63 || frei(x, y, z) ? 0 : 1;
            if (runs.length && runs[runs.length - 1][1] === p) runs[runs.length - 1][0]++;
            else runs.push([1, p]);
        }
        teile.push(runs.length, ...runs.flat());
    }
    const info = { art: 'weltmodell', format: 1, x1: 0, z1: 0, x2: 48, z2: 32, y_min: -64, y_max: 320, kachel: 128, kacheln: ['0_0'], erstellt: 1 };
    return new Weltmodell(info, palette, new Map([['0_0', wmKachel(new Uint8Array(new Uint16Array(teile).buffer))]]));
}
function turm() {
    const a = ladeApp();
    a.run(`globalThis.M = (${baueTurm})(); globalThis.hoehen = l => [...new Set(l.zellen.map(i => l.Z.fuss(i)))].sort();`);
    return a;
}

test('Räume bleiben auf einer Etage: Treppe und anderes Stockwerk gehören nie dazu', () => {
    const a = turm();
    for (const teilen of [true, false]) {
        assert.deepEqual(a.run(`hoehen(raumFuellen(M, 5, 5, 41, { teilen: ${teilen} }))`), [40, 41], 'unten, eine Stufe darf sein');
        assert.deepEqual(a.run(`hoehen(raumFuellen(M, 5, 20, 48, { teilen: ${teilen} }))`).filter(y => y < 46 || y > 48), [], 'oben');
        const r = a.run(`(() => { const E = raeumeImBereich(M, { x1: 0, z1: 0, x2: 47, z2: 31 }, { teilen: ${teilen} }); return E.raeume.map(t => { const y = t.map(i => E.Z.fuss(i)); return [Math.min(...y), Math.max(...y), t.y]; }); })()`);
        assert.ok(r.length >= 2 && r.every(([lo, hi, y]) => y - lo <= 1 && hi - y <= 1), JSON.stringify(r));
    }
    assert.match(a.run('raumFuellen(M, 5, 13, 44).fehler || ""'), /Treppe/);
});

test('Klick auf ein Möbelstück meint den Raum daneben, nicht die Höhle darunter', () => {
    const a = turm();
    // Säule 5/20 im oberen Saal: Höhle bei 36, Schrank bis 48, darüber ein Block Luft, dann Decke
    a.run('(() => { const alt = M.saeule.bind(M); M.saeule = (x, z) => x === 5 && z === 20 ? [[5, 100, 1, 3, 0, 10, 1, 1, 0, 14, 1], 0] : alt(x, z); })()');
    for (const y of [50, 48, 47]) assert.deepEqual(a.run(`(l => l.fehler || hoehen(l).at(-1))(raumFuellen(M, 5, 20, ${y}))`), 47, 'Schnitt ' + y);
});

test('ein langer schmaler Gang wird ein eigener Raum mit Verlauf', () => {
    const a = turm();
    const g = a.run('(() => { const linien = [], E = raeumeImBereich(M, { x1: 0, z1: 0, x2: 47, z2: 31 }, { linien }); return { gang: E.raeume.filter(t => t.art === "gang").map(t => [t.y, Math.max(...t.map(i => E.Z.x(i)))]), linien: linien.map(l => l.length) }; })()');
    assert.deepEqual(g.gang, [[40, 34]]);
    assert.ok(g.linien.length === 1 && g.linien[0] >= 20, JSON.stringify(g));
});

test('alter Raum über zwei Etagen lässt sich trennen, der größte Teil zuerst', () => {
    const a = turm();
    const r = a.run('raumNachEtagen(M, { art: "raum", quader: [{ x1: 1, y1: 40, z1: 1, x2: 10, y2: 47, z2: 22 }] }).map(t => { const b = raumBox(t); return [t.y, b.y1, b.y2, t.zellen]; })');
    assert.equal(r.length, 2, JSON.stringify(r));
    assert.ok(r[0][3] >= r[1][3] && r.every(([, a1, b1]) => b1 - a1 <= 2));
    assert.equal(a.run('raumNachEtagen(M, { quader: [{ x1: 1, y1: 47, z1: 17, x2: 10, y2: 47, z2: 22 }] })'), null);
});

test('Höhen-Regler: nur Etagen mit Räumen, nur im Ausschnitt', async () => {
    const a = turm();
    await a.run('hoehenBerechnen(M).then(D => { globalThis.HD = D; })');
    const y = b => a.run(`hoehenEtagen(HD, ${JSON.stringify(b)}).liste.map(e => [e.y, e.art])`);
    assert.deepEqual(y({ x1: 0, z1: 0, x2: 47, z2: 31 }), [[47, 'raum'], [40, 'raum']]);
    assert.deepEqual(y({ x1: 0, z1: 18, x2: 47, z2: 31 }), [[47, 'raum']]);
    assert.deepEqual(y({ x1: 20, z1: 0, x2: 47, z2: 10 }), [[40, 'gang']]);
    assert.deepEqual(y({ x1: 40, z1: 20, x2: 47, z2: 31 }), []);
    assert.equal(a.run('hoehenEtagen(HD, { x1: 0, z1: 0, x2: 47, z2: 31 }, 1).weitere'), 1);
});

test('Höhenfarben: gewählte Etage behält ihre Farbe, höher orange, tiefer blau, draußen nichts', () => {
    const a = turm();
    const r = a.run(`(() => { const an = (s, x, z) => { const b = wmBild(M, { schnitt: s, tiefe: 16 }), p = wmHoehenTon(b, s), q = (z * b.W + x) * 4; return [[...b.px.slice(q, q + 3)], [...p.slice(q, q + 3)]]; };
        return { gleich: an(48, 5, 20), tief: an(48, 5, 5), hoch: an(46, 5, 16), fels: an(48, 40, 25), draussen: an(80, 5, 5) }; })()`);
    const warm = ([, p]) => p[0] - p[2];
    assert.deepEqual(r.gleich[1], r.gleich[0]);
    assert.ok(warm(r.tief) < -5 && warm(r.hoch) > 5, JSON.stringify(r));
    assert.deepEqual(r.fels[1], r.fels[0]);
    assert.deepEqual(r.draussen[1], r.draussen[0]);
});

test('Quader: ein Rechteck je Hausraum, die Höhle ohne fremde Zellen, Spawnplätze im Raum', () => {
    const a = app();
    a.run(`globalThis.E = raeumeImBereich(M, { x1: 0, z1: 0, x2: 47, z2: 31 });
        globalThis.R = E.raeume.map((t, k) => raumAusZellen(E.Z, t, k + 1));`);
    const haus = a.run('R.filter(r => r.quader[0].y1 === 64).map(r => r.quader)');
    assert.deepEqual(haus.map(q => q.length), [1, 1]);
    assert.deepEqual(haus.map(q => q[0]).sort((p, q) => p.x1 - q.x1), [
        { x1: 1, y1: 64, z1: 1, x2: 6, y2: 64, z2: 6 }, { x1: 8, y1: 64, z1: 1, x2: 13, y2: 64, z2: 6 }]);
    // Jede Zelle liegt in genau den Quadern ihres Raums (mit Spielraum −1 … +1), in keinem fremden
    const falsch = a.run(`(() => {
        let f = 0;
        E.raeume.forEach((t, k) => t.forEach(i => {
            const x = E.Z.x(i), y = E.Z.fuss(i), z = E.Z.z(i);
            R.forEach((r, kk) => { if (raumEnthaelt(r, x, y, z) !== (kk === k)) f++; });
        }));
        return f;
    })()`);
    assert.equal(falsch, 0);
    const plaetze = a.run('R.map(r => r.plaetze.length)');
    assert.ok(plaetze.every(n => n > 0 && n <= 32), JSON.stringify(plaetze));
    assert.ok(a.run('R.every(r => r.plaetze.every(p => raumEnthaelt(r, p[0], p[1], p[2])))'));
    // Plätze weit auseinander: im 6 × 6-Raum liegen die ersten vier in verschiedenen Ecken
    const p = a.run('R.find(r => r.quader[0].x1 === 1 && r.quader[0].y1 === 64).plaetze.slice(1, 5)');
    assert.equal(new Set(p.map(([x, , z]) => `${x < 4}|${z < 4}`)).size, 4, JSON.stringify(p));
});

test('Teilen entlang einer Linie, Raum von Hand, Plätze neu', () => {
    const a = app();
    a.run(`globalThis.H = { quader: [{ x1: 1, y1: 64, z1: 1, x2: 13, y2: 64, z2: 6 }] };`);
    const teile = a.run('raumTeilenLinie(M, H, { x: 7.5, z: -5 }, { x: 7.5, z: 20 })');
    assert.equal(teile.length, 2);
    assert.deepEqual(teile.map(t => t.zellen).sort(), [36, 36]);
    const hand = a.run('raumVonHand(M, { x1: 20, z1: 0, x2: 29, z2: 9 }, 64, 66)');
    assert.equal(hand.zellen, 100);
    assert.ok(hand.plaetze.length === 32 && hand.plaetze.every(([x, y, z]) => x >= 20 && x <= 29 && z >= 0 && z <= 9 && y === 64));
    assert.deepEqual(a.run('raumHoeheVorschlag(M, { x1: 20, z1: 0, x2: 29, z2: 9 })'), [64, 66]);
    assert.equal(a.run('raumVonHand(null, { x1: 0, z1: 0, x2: 3, z2: 3 }, 70, 60).quader[0].y1'), 60);
});

/* ---------- Datapack ---------- */
// Entscheidungsbaum nachspielen: Funktionen raeume/b/<k> auswerten wie Minecraft
function baumSuchen(files, ns, x, y, z) {
    const sc = { rx: x, ry: y, rz: z };
    const passt = (v, r) => { const [lo, hi] = r.split('..'); return (lo === '' || v >= +lo) && (hi === undefined ? v === +lo : hi === '' || v <= +hi); };
    const lauf = path => {
        for (const line of files.get(`data/${ns}/function/${path}.mcfunction`).split('\n')) {
            if (!line.startsWith('execute')) continue;
            const conds = [...line.matchAll(/if score #(r[xyz]) \S+ matches (\S+)/g)];
            if (!conds.every(([, k, r]) => passt(sc[k], r))) continue;
            const f = line.match(/run function [^:]+:(\S+)$/);
            if (f) { const n = lauf(f[1]); if (n) return n; continue; }
            return +line.match(/set @s \S+ (\d+)$/)[1];
        }
        return 0;
    };
    return lauf('raeume/b/0');
}

test('Datapack: Entscheidungsbaum findet für jede Stelle den richtigen Raum', () => {
    const a = ladeApp();
    a.call(beispielProjekt, '26.1.2', 'de');
    // 60 Räume zu je 1–3 Quadern in einem Raster, dazu ein Raum über einem anderen
    const raeume = [];
    for (let i = 0; i < 60; i++) {
        const gx = (i % 10) * 20 - 100, gz = Math.floor(i / 10) * 20 - 60;
        const q = [{ x1: gx, y1: 64, z1: gz, x2: gx + 9, y2: 66, z2: gz + 9 }];
        if (i % 3 === 0) q.push({ x1: gx + 10, y1: 64, z1: gz, x2: gx + 14, y2: 64, z2: gz + 4 });
        raeume.push({ id: `r${i}`, name: `Raum ${i}`, quader: q, plaetze: [[gx + 1, 64, gz + 1]] });
    }
    raeume.push({ id: 'oben', name: 'Oben', quader: [{ x1: -100, y1: 70, z1: -60, x2: -91, y2: 72, z2: -51 }], plaetze: [] });
    a.run(`state.welt.raeume = ${JSON.stringify(raeume)}.map(hydrateRaum); state.welt.raumAnzeige = true; state.welt.ortsname.an = false;`);
    const r = a.run('buildDatapack()');
    assert.deepEqual(r.problems.filter(p => p[0] === 'err'), []);
    const files = new Map(r.files);
    const ns = 'testpack';
    assert.match(files.get(`data/${ns}/function/raeume/spieler.mcfunction`), /execute if dimension minecraft:overworld unless entity @s\[gamemode=spectator\] run function testpack:raeume\/suchen/);
    assert.match(files.get(`data/${ns}/function/takt.mcfunction`), /execute as @a at @s run function testpack:raeume\/spieler\n[^]*gebiete/);
    assert.match(files.get(`data/${ns}/function/raeume/name.mcfunction`), /matches 61 run return run title @s actionbar \{text:"Oben"/);
    const tiefe = [...files.keys()].filter(k => k.includes('/raeume/b/')).length;
    assert.ok(tiefe < 120, `${tiefe} Baum-Funktionen`);
    // Stichproben: Mitte, Ränder, Spielraum in der Höhe, außerhalb
    for (let i = 0; i < 60; i++) {
        const gx = (i % 10) * 20 - 100, gz = Math.floor(i / 10) * 20 - 60;
        assert.equal(baumSuchen(files, ns, gx + 5, 65, gz + 5), i + 1, `Raum ${i} Mitte`);
        assert.equal(baumSuchen(files, ns, gx + 9, 63, gz), i + 1, `Raum ${i} Ecke, Stufe`);
        assert.equal(baumSuchen(files, ns, gx + 5, 67, gz + 9), i + 1, `Raum ${i} gesprungen`);
        assert.equal(baumSuchen(files, ns, gx + 5, 68, gz + 5), i === 0 ? 0 : 0, `Raum ${i} zu hoch`);
        assert.equal(baumSuchen(files, ns, gx + 12, 64, gz + 2), i % 3 === 0 ? i + 1 : 0, `Raum ${i} Anbau`);
        assert.equal(baumSuchen(files, ns, gx + 17, 64, gz + 17), 0, `zwischen den Räumen`);
    }
    assert.equal(baumSuchen(files, ns, -95, 71, -55), 61, 'Raum darüber');
});

test('Datapack: Spawn-Gebiet im Raum spawnt auf den Spawnplätzen, Regeln am Raum', () => {
    const a = ladeApp();
    a.call(beispielProjekt, '26.1.2', 'de');
    a.run(`state.welt.raeume = [hydrateRaum({ id: 'krypta', name: 'Krypta', quader: [{ x1: 10, y1: 40, z1: 10, x2: 20, y2: 41, z2: 20 }], plaetze: [[11, 40, 12], [-3, 40, 19]] })];
        const g = state.welt.gebiete[0]; g.art = 'raum'; g.raum = 'krypta';
        regelAnlegen({ ort: { ...newRegel().ort, art: 'gebiet', gebiet: g.id }, wenn: { ...newRegel().wenn, art: 'glocke' }, dann: [{ ...newDann('wellen'), gebiet: g.id }] }, 'Glocke');
        regelAnlegen({ ort: { ...newRegel().ort, art: 'raum', raum: 'krypta' }, wenn: { ...newRegel().wenn, art: 'betritt' }, dann: [newDann('loot'), { ...newDann('mobs'), vanilla: 'zombie', anzahl: 2 }] }, 'Krypta');`);
    const r = a.run('buildDatapack()');
    assert.deepEqual(r.problems.filter(p => p[0] === 'err'), []);
    const files = new Map(r.files);
    const id = a.run('state.welt.gebiete[0].id');
    const fn = p => files.get(`data/testpack/function/${p}.mcfunction`) || '';
    assert.match(fn('regeln/glocke/pruefen'), /@a\[scores=\{testpack\.raum=1,testpack\.glocke=1\.\.\},gamemode=!spectator\]/);
    assert.match(fn(`gebiete/${id}/pruefen`), /store result score #g\.\S+\.da testpack if entity @a\[scores=\{testpack\.raum=1\},gamemode=!spectator\]/);
    assert.match(fn(`gebiete/${id}/r_versuch`), /random value 0\.\.1/);
    assert.match(fn(`gebiete/${id}/r_platz`), /^\$data modify storage testpack:tmp p set from storage testpack:raeume krypta\[\$\(i\)\]/m);
    assert.match(fn(`gebiete/${id}/r_hier`), /^\$execute in minecraft:overworld positioned \$\(x\) \$\(y\) \$\(z\) align xz positioned ~0\.5 ~ ~0\.5 unless entity/m);
    assert.match(fn('intern/los'), /data modify storage testpack:raeume krypta set value \[\{x:11,y:40,z:12\},\{x:-3,y:40,z:19\}\]/);
    // Regel „Krypta betreten“: Spieler im Raum zählen, Kante 0 → 1, Mobs auf den Spawnplätzen
    assert.match(fn('regeln/krypta/pruefen'), /store result score #r\.krypta\.da testpack if entity @a\[scores=\{testpack\.raum=1\},gamemode=!spectator\]/);
    assert.match(fn('regeln/krypta/pruefen'), /if score #r\.krypta\.da testpack matches 1\.\. if score #r\.krypta\.da0 testpack matches 0 run function testpack:regeln\/krypta\/ausloesen/);
    assert.match(fn('regeln/krypta/dann'), /function testpack:loot\/befuellen\nfunction testpack:regeln\/krypta\/m1/);
    assert.match(fn('regeln/krypta/r_platz'), /from storage testpack:raeume krypta\[\$\(i\)\]/);
    assert.match(fn('regeln/krypta/hier'), /if score #gw testpack matches 1 run function testpack:mobs\/vanilla\/zombie/);
    // Raum gelöscht: Fehler beim Gebiet
    a.run(`state.welt.raeume = []`);
    assert.ok(a.run('buildDatapack()').problems.some(p => p[0] === 'err' && /Kein Raum gewählt/.test(p[1])));
});

test('Projektdatei: Räume bleiben erhalten', () => {
    const a = ladeApp();
    a.run(`state.welt.raeume = [hydrateRaum({ id: 'a', name: 'A', quader: [{ x1: 5, y1: 3, z1: 1, x2: 1, y2: 1, z2: 2 }], plaetze: [[1, 2, 3], ['x']] })];`);
    a.run('applyProject(JSON.parse(JSON.stringify(projectJson())), false)');
    assert.deepEqual(a.run('state.welt.raeume[0].quader[0]'), { x1: 1, y1: 1, z1: 1, x2: 5, y2: 3, z2: 2 });
    assert.deepEqual(a.run('state.welt.raeume[0].plaetze'), [[1, 2, 3]]);
});
