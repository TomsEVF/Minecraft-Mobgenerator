/* Geschichte: im Projekt, nicht im Datapack; Antworten eines Modells → Ideen → Entwürfe → Projekt (geschichte/geschichte.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kopflos, ladeApp } from './app.mjs';

const TEXT = 'Das Kloster schweigt seit dem Brand.';
function projekt() {
    const p = kopflos(), { app } = p;
    p.neu();
    app.call(text => {
        state.datapack.sprache = 'de';
        state.geschichte.text = text;
        state.welt.planung.push({ id: 'halle', typ: 'zone', form: 'rechteck', x1: 0, z1: 0, x2: 20, z2: 20, yVon: 60, yBis: 70, text: 'Bereich 1', farbe: '#ffffff', dim: 'minecraft:overworld' });
        state.welt.lootStellen = [{ dimension: 'minecraft:overworld', x: 5, y: 64, z: 5, block: 'minecraft:chest', gruppe: 'behaelter', plaetze: 27 }];
        saveState();
        tagsNeu();
    }, TEXT);
    return p;
}
// Entwurf aus der Antwort eines Modells an eine Idee hängen
const LESEN = `(id, antwort) => { const i = ideeById(id); i.entwurf = entwurfLesen(i, JSON.stringify(antwort), geschKontext()); i.stand = 'entwurf'; return i.entwurf; }`;
const ideen = (app, liste) => app.call(l => { state.geschichte.ideen = l.map(newIdee); return state.geschichte.ideen.map(i => i.id); }, liste);
const MOB = { mob: 'zombie', name: 'Abt Corvin', farbe: 'gold', leben: 120, schaden: 8, tempo: 120, groesse: 150,
    ausruestung: [{ platz: 'mainhand', item: 'iron_sword', verzauberungen: [{ id: 'sharpness', stufe: 99 }, { id: 'power', stufe: 1 }], eigenname: 'Aschenklinge', lore: ['Noch warm.'] }, { platz: 'mainhand', item: 'iron_helmet' }, { platz: 'offhand', item: 'laserschwert' }],
    effekte: [{ id: 'speed', stufe: 1 }, { id: 'quatsch', stufe: 1 }], beute: 'L1', begruendung: 'Passt zu O1.' };
const LOOT = { name: 'Asche', begruendung: '', pools: [{ wuerfe_min: 1, wuerfe_max: 2, eintraege: [{ item: 'iron_ingot', gewicht: 3, anzahl_min: 1, anzahl_max: 3 }, { item: 'gold_ingot', gewicht: 1, anzahl_min: 1, anzahl_max: 1, eigenname: 'Kelchrest', lore: ['Geschmolzen', ''] }] }] };

test('Geschichte: im Projekt gespeichert, nicht im Datapack, auch für „Rückgängig“', () => {
    const { app } = projekt();
    ideen(app, [{ art: 'mob', name: 'Abt' }]);
    const datei = app.run('JSON.stringify(projectJson())');
    const b = ladeApp();
    b.call(t => applyProject(JSON.parse(t), false), datei);
    assert.equal(b.run('state.geschichte.text'), TEXT);
    assert.equal(b.run('state.geschichte.ideen[0].name'), 'Abt');
    assert.doesNotMatch(JSON.stringify(app.run('buildDatapack().files')), /Kloster schweigt/);
    app.run('verlaufPunkt(); state.geschichte.text = "neu"; saveState(); verlaufZurueck()');
    assert.equal(app.run('state.geschichte.text'), TEXT);
    // Ältere Projekte ohne Geschichte, und Unsinn aus einer Datei
    assert.deepEqual(app.run('hydrateGeschichte(undefined)'), app.run('newGeschichte()'));
    const h = app.run('hydrateGeschichte({ text: 5, menge: "x", arten: ["mob", "?"], ideen: [null, { art: "?" }, { art: "mob", name: "A", stand: "entwurf", entwurf: { mob: {} } }, { art: "ereignis", name: "B", entwurf: { wellen: "x" } }] })');
    assert.deepEqual([h.text, h.menge, h.arten, h.ideen.map(i => [i.name, i.stand])], ['5', 'mittel', ['mob'], [['A', 'idee'], ['B', 'entwurf']]]);
});

test('Ideen: nur gewünschte Arten, echte Orte und nichts doppelt', () => {
    const { app } = projekt();
    ideen(app, [{ art: 'mob', name: 'Abt' }]);
    const lesen = l => app.call(x => { const c = geschKontext(); return ideenLesen(JSON.stringify({ ideen: x }), c).map(i => [i.art, i.name, i.text, i.ort]); }, l);
    assert.deepEqual(lesen([
        { art: 'ort', name: 'Kapitelsaal', text: 'Hier (O1) brannte es.', ort: 'O1', fuer: '' }, { art: 'ort', name: 'Zweiter Name', text: '', ort: 'O1' }, { art: 'ort', name: 'Erfunden', text: '', ort: 'O99' },
        { art: 'mob', name: 'abt', text: '' }, { art: 'quatsch', name: 'x', text: '' }, { art: 'ereignis', name: 'Brand', text: 'In O1.', ort: 'Bereich 1' }
    ]), [['ort', 'Kapitelsaal', 'Hier brannte es.', 'n~halle'], ['ereignis', 'Brand', 'In Bereich 1.', 'n~halle']]);
    assert.throws(() => lesen([]), /keine brauchbaren neuen Ideen/);
    app.run('state.geschichte.arten = ["loot"]');
    assert.throws(() => lesen([{ art: 'mob', name: 'Neu', text: '' }]), /keine brauchbaren/);
});

test('Fragen: Geschichte und Projekt sind dabei, IDs nur aus der Version', () => {
    const { app } = projekt();
    app.run('setVersion("1.21.5")');
    const f = app.run('ideenFrage()');
    assert.match(f.system, /Das Kloster schweigt/);
    assert.match(f.system, /O1 „Bereich 1“ \(Bereich, 21×21, Y 60–70\)/);
    const [mob, ev, loot, ort] = ideen(app, [{ art: 'mob', name: 'Abt' }, { art: 'ereignis', name: 'Brand' }, { art: 'loot', name: 'Asche' }, { art: 'ort', name: 'Saal', ort: 'n~halle' }]);
    const frage = id => app.call(x => entwurfFrage(ideeById(x)), id);
    assert.doesNotMatch(frage(mob).system, /copper_sword|copper_golem/);
    assert.match(frage(ev).system, /M\d+ „Abt“/, 'das Ereignis darf den angehakten Mob nennen');
    assert.match(frage(loot).frage + frage(loot).system, /Kloster schweigt[^]*eigenname/);
    assert.match(frage(ort).system, /soll künftig „Saal“ heißen/);
    // Sehr lange Geschichten werden gekürzt
    app.run('state.geschichte.text = "x".repeat(50000)');
    assert.ok(app.run('ideenFrage().system.length') < 20000);
});

test('Mob-Entwurf: Ungültiges fällt weg und wird genannt, Rüstung kommt an ihren Platz', () => {
    const { app } = projekt();
    const [id] = ideen(app, [{ art: 'mob', name: 'Abt' }]);
    const e = app.run(`(${LESEN})(${JSON.stringify(id)}, ${JSON.stringify({ ...MOB, beute: 'L77' })})`);
    assert.equal(e.mob.health, 120);
    assert.equal(e.mob.equip.head.id, 'iron_helmet');
    assert.deepEqual(e.mob.equip.mainhand.ench, [{ id: 'sharpness', lvl: 5 }]);
    assert.equal(e.mob.equip.mainhand.name.text, 'Aschenklinge');
    assert.deepEqual(e.mob.effects.map(x => x.id), ['speed']);
    assert.equal(e.warum, 'Passt zu Bereich 1.');
    for (const w of [/laserschwert/, /quatsch/, /L77/, /Stärke|Kraft/]) assert.ok(e.weg.some(x => w.test(x)), String(w));
    assert.throws(() => app.run(`(${LESEN})(${JSON.stringify(id)}, { mob: 'drache9' })`), /drache9/);
});

test('Übernehmen: alles hängt zusammen, das Datapack ist fehlerfrei, ein Schritt für „Rückgängig“', () => {
    const { app } = projekt();
    const [ort, loot, mob, wellen, regel, truhe] = ideen(app, [
        { art: 'ort', name: 'Kapitelsaal', ort: 'n~halle' }, { art: 'loot', name: 'Asche', fuer: 'mob' }, { art: 'mob', name: 'Abt Corvin' },
        { art: 'ereignis', name: 'Nachtgebet', ort: 'n~halle' }, { art: 'ereignis', name: 'Ankunft' }, { art: 'loot', name: 'Opferstock', ort: 'n~halle' }]);
    const lies = (id, a) => app.run(`(${LESEN})(${JSON.stringify(id)}, ${JSON.stringify(a)})`);
    lies(ort, { name: 'Kapitelsaal', beschreibung: 'Hier begann der Brand.' });
    lies(loot, LOOT);
    const l = app.run('[...geschKontext().loot].find(x => x[1].name === "Asche")[0]'), m = app.run('[...geschKontext().mobs].find(x => x[1].name === "Abt Corvin")[0]');
    lies(mob, { ...MOB, beute: l });
    const w = lies(wellen, { name: 'Nachtgebet', wenn: 'betritt', sekunden: 0, ort: 'O1', einmal: true, texte: [{ text: 'Die Glocke schlägt', form: 'titel', wer: 'ort' }], ton: 'block.bell.use', mobs: [],
        wellen: [{ titel: 'Die Mönche', mobs: [{ mob: 'skeleton', anzahl: 3 }, { mob: 'einhorn', anzahl: 1 }] }, { titel: 'Der Abt', mobs: [{ mob: m, anzahl: 1 }] }] });
    assert.equal(w.wellen[0].titel, '', 'zwei Titel im selben Moment würden sich überdecken');
    assert.ok(w.texte.some(t => t.text === 'Die Mönche' && t.form === 'chat'));
    lies(regel, { name: 'Ankunft', wenn: 'start', sekunden: 0, ort: '', einmal: true, texte: [{ text: 'Bleibt zusammen', form: 'actionbar', wer: 'alle' }], ton: '', mobs: [], wellen: [] });
    assert.equal(lies(truhe, LOOT).fuellen, true, 'die Truhe am Ort bekommt bisher nichts');

    app.run('verlaufPunkt(); saveState = () => tagsNeu()');     // im Browser speichert saveState verzögert, also erst nach dem ganzen Schritt
    const vorher = app.run('JSON.stringify([state.tables, state.mobs, state.regeln, state.welt])');
    // Das Ereignis allein nimmt den Abt mit, der Abt seine Beute
    assert.deepEqual(app.call(id => geschUebernehmen([id]).map(i => i.name).sort(), wellen), ['Abt Corvin', 'Asche', 'Nachtgebet']);
    app.call(ids => geschUebernehmen(ids), [ort, regel, truhe]);
    assert.deepEqual(app.run('state.geschichte.ideen.map(i => [i.stand, !!i.ziel])'), Array(6).fill(['drin', true]));
    assert.deepEqual(app.run('[ortVon("n~halle").name, ortVon("n~halle").obj.info]'), ['Kapitelsaal', 'Hier begann der Brand.']);
    assert.equal(app.run('tableById(state.mobs.find(m => mobEntryLabel(m) === "Abt Corvin").mob.loot.value).type'), 'entity');
    assert.equal(app.run('dingFolge(tagStand().dinge[0].key).loot.tag.name'), 'Opferstock');
    const { files, problems } = app.run('(() => { const b = buildDatapack(); return { files: JSON.stringify(b.files instanceof Map ? [...b.files] : b.files), problems: b.problems }; })()');
    assert.deepEqual(problems.filter(p => p[0] === 'err'), []);
    for (const s of ['Abt Corvin', 'Aschenklinge', 'Kelchrest', 'Die Glocke schlägt', 'Bleibt zusammen']) assert.ok(files.includes(s), s);
    assert.ok(!files.includes('Hier begann der Brand'), 'Beschreibungen bleiben im Projekt');
    app.run('verlaufZurueck(); verlaufZurueck()');
    assert.ok(app.run('JSON.stringify([state.tables, state.mobs, state.regeln, state.welt])') === vorher, 'zweimal übernommen, zweimal rückgängig');
    assert.equal(app.run('state.geschichte.ideen.every(i => i.stand === "entwurf")'), true);
});

test('Ereignis ohne Ort wird ein Tag zum späteren Ankleben; ein Ort-Entwurf braucht einen Ort', () => {
    const { app } = projekt();
    const [ev, ort, mob, ev2] = ideen(app, [{ art: 'ereignis', name: 'Hinterhalt' }, { art: 'ort', name: 'Nirgends' }, { art: 'mob', name: 'Offen' }, { art: 'ereignis', name: 'Wartet' }]);
    const lies = (id, a) => app.run(`(${LESEN})(${JSON.stringify(id)}, ${JSON.stringify(a)})`);
    const leer = { sekunden: 0, ort: '', einmal: false, texte: [], ton: '', wellen: [] };
    lies(ev, { ...leer, name: 'Hinterhalt', wenn: 'betritt', mobs: [{ mob: 'zombie', anzahl: 2 }] });
    lies(ort, { name: 'Nirgends', beschreibung: '' });
    lies(ev2, { ...leer, name: 'Wartet', wenn: 'start', mobs: [{ mob: 'Offen', anzahl: 1 }] });
    assert.match(app.call(id => entwurfFehlt(ideeById(id)), ort), /Wähl den Ort/);
    assert.match(app.call(id => entwurfFehlt(ideeById(id)), ev2), /Offen/, 'der Mob ist noch nicht ausgearbeitet');
    assert.deepEqual(app.call(ids => geschUebernehmen(ids).map(i => i.name), [ev, ort, ev2]), ['Hinterhalt']);
    assert.deepEqual(app.run('state.welt.tags.map(t => [t.name, t.orte, t.tut.map(w => w.art)])'), [['Hinterhalt', [], ['regel']]]);
    assert.throws(() => lies(ev2, { ...leer, name: 'x', wenn: 'start', mobs: [] }), /passiert nichts/);
    assert.ok(mob);
});

test('Sprachmodell über MCP: Geschichte lesen und schreiben', async () => {
    const p = projekt();
    assert.equal((await p.rufen('uebersicht')).geschichte, TEXT);
    await p.rufen('schreiben', { aenderungen: [{ art: 'geschichte', daten: { text: 'Neu erzählt.', ideen: [{ art: 'mob', name: 'Wächterin' }] } }] });
    assert.deepEqual(p.app.run('[state.geschichte.text, state.geschichte.ideen.length, state.geschichte.ideen[0].stand, !!state.geschichte.ideen[0].id]'), ['Neu erzählt.', 1, 'idee', true]);
});
