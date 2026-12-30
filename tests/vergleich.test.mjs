/* Vergleich: Maßstab, Stufen, feste Regeln (js/vergleich), Vorschläge eines Modells, MCP */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kopflos, ladeApp } from './app.mjs';

// Kleines Projekt: zwei gleiche Kits, Loot der Stufen 1 bis 3, ein leichter und ein schwerer Mob, Wellen
function projekt() {
    const p = kopflos(), { app } = p;
    p.neu();
    app.run(`{
        const K = (t, l) => { const k = newSpielKit(); k.titel = { de: t, en: t }; k.items = l.map(([slot, id, n]) => ({ slot, item: { ...newItem(id), count: n || 1 } })); return k; };
        state.spiel.kits = [K('Rot', [['hotbar.0', 'wooden_sword'], ['chest', 'leather_chestplate'], ['auto', 'bread', 3]]), K('Blau', [['hotbar.0', 'wooden_sword'], ['chest', 'leather_chestplate'], ['auto', 'bread', 3]])];
        const L = (path, ids, n = 2) => { const t = addTable(newTable(), false); t.path = path; t.type = 'chest'; const q = newPool(); q.rolls = { min: n, max: n }; q.entries = ids.map(id => newEntry('item', id)); t.pools = [q]; return t; };
        state.tables = [];
        L('chests/stufe_1', ['leather_helmet', 'leather_leggings', 'stone_sword', 'bread']);
        L('chests/stufe_2', ['chainmail_helmet', 'chainmail_chestplate', 'chainmail_leggings', 'iron_axe']);
        L('chests/stufe_3', ['iron_helmet', 'iron_chestplate', 'iron_leggings', 'iron_sword']);
        const M = (id, name, leben, schaden) => { const m = newMobState(id); m.name.text = name; m.health = leben; m.attrs = [{ id: 'attack_damage', base: schaden }]; return addMobEntry(m, true); };
        state.mobs = []; M('zombie', 'Knecht', 20, 3); M('zombie', 'Riese', 400, 14);
        const G = (name, wellen) => { const g = newGebietNamed(); g.name = name; g.id = name.toLowerCase(); g.vorlage = true; g.wellen = wellen.map(l => ({ ...newWelle(), mobs: l })); state.welt.gebiete.push(g); return g; };
        state.welt.gebiete = []; G('Leicht', [[{ mob: '', vanilla: 'zombie', variante: '', anzahl: 2 }]]); G('Schwer', [[{ mob: '', vanilla: 'zombie', variante: '', anzahl: 2 }], [{ mob: state.mobs[1].id, vanilla: '', variante: '', anzahl: 3 }]]);
        setMobFromEntry(); saveState(); tagsNeu(); }`);
    return p;
}
const punkte = (app, id, mehr = {}) => app.call((i, m) => vgItem({ ...newItem(i), ...m }).punkte, id, mehr);

test('Maßstab: bessere Ausrüstung gibt mehr Punkte, eigene Punkte gehen vor', () => {
    const { app } = projekt();
    for (const teil of ['helmet', 'chestplate', 'leggings', 'boots']) {
        const l = ['leather', 'iron', 'diamond', 'netherite'].map(s => punkte(app, `${s}_${teil}`));
        assert.deepEqual([...l].sort((a, b) => a - b), l, teil);
    }
    const s = ['wooden', 'stone', 'iron', 'diamond', 'netherite'].map(x => punkte(app, x + '_sword'));
    assert.ok(s.every((x, i) => !i || x > s[i - 1]), s.join());
    assert.ok(punkte(app, 'iron_sword', { ench: [{ id: 'sharpness', lvl: 3 }] }) > punkte(app, 'iron_sword'));
    assert.ok(punkte(app, 'potion', { potion: 'strong_healing' }) > punkte(app, 'potion', { potion: 'water' }));
    const vorher = app.run('vgRechnen().kits[0].aus.summe');
    app.run('state.vergleich.werte.bread = 40');
    assert.equal(punkte(app, 'bread'), 40);
    assert.ok(app.run('vgRechnen().kits[0].aus.summe') > vorher);
    // Bogen ohne Pfeile zählt nicht
    assert.equal(app.run('vgAusruestung([newItem("bow")]).summe'), app.run('vgAusruestung([]).summe'));
});

test('Stufen: aus dem Namen, von Hand und berechnet', () => {
    const { app } = projekt();
    const l = app.run('vgRechnen().loot.map(x => [x.name, x.soll?.n, x.ist])');
    assert.deepEqual(l, [['chests/stufe_1', 1, 1], ['chests/stufe_2', 2, 2], ['chests/stufe_3', 3, 3]]);
    const leiter = app.run('vgRechnen().leiter.map(x => x.aus.summe)');
    assert.ok(leiter.every((x, i) => !i || x > leiter[i - 1]), leiter.join());
    assert.equal(app.run('vgRechnen().mobs.find(m => m.name === "Knecht").ist'), 1);
    const w = app.run('vgRechnen().wellen.map(x => [x.name, x.ist, x.lasten])');
    assert.equal(w[0][1], 1);
    assert.equal(w[1][1], 5, 'drei Riesen schafft niemand');
    assert.ok(w[1][2].every((x, i) => !i || x <= w[1][2][i - 1]), 'bessere Ausrüstung macht es nie schwerer');
    // Namen: nur echte Stufen
    const aus = n => app.call(x => vgSoll('x', [x])?.n ?? null, n);
    assert.deepEqual(['Loot (Stufe 3)', 'tier-2', 'stufe_40', 'Raum 3', ''].map(aus), [3, 2, null, null, null]);
    app.run('state.vergleich.stufen["l~" + state.tables[0].id] = 4');
    assert.equal(app.run('vgRechnen().loot[0].stufe'), 4);
    assert.ok(app.run('vgRechnen().funde.some(f => f.regel === "loot" && f.name === "chests/stufe_1")'));
});

test('Regeln: ungleiche Kits, zu schwere Wellen, Drops; abschaltbar', () => {
    const { app } = projekt();
    const regeln = () => app.run('vgRechnen().funde.map(f => f.regel + ":" + f.name)');
    assert.ok(!regeln().some(x => x.startsWith('kits:')), 'gleiche Kits sind in Ordnung');
    assert.ok(regeln().includes('wellen:Schwer'));
    app.run('state.spiel.kits[1].items.push({ slot: "auto", item: { ...newItem("diamond_sword") } })');
    assert.ok(regeln().some(x => x.startsWith('kits:')));
    // Ein schwacher Mob, der Netherit fallen lässt
    app.run('{ const e = state.mobs[0]; e.mob.equip.chest = newItem("netherite_chestplate"); e.mob.drop.chest = { mode: "always" }; e.mob.loot = { mode: "empty", value: "" }; }');
    assert.ok(regeln().includes('drops:Knecht'));
    app.run('Object.assign(state.vergleich.regeln, { kits: false, loot: false, drops: false, wellen: false })');
    assert.deepEqual(regeln(), []);
});

test('Leeres Projekt und kaputte Verweise stürzen nicht ab', () => {
    const p = kopflos();
    p.neu();
    assert.ok(Array.isArray(p.app.run('state.tables = []; state.mobs = []; vgRechnen().funde')));
    const { app } = projekt();
    app.run('state.welt.gebiete[0].wellen[0].mobs = [{ mob: "weg", vanilla: "", variante: "", anzahl: 1 }]; state.mobs[0].mob.loot = { mode: "library", value: "weg" }; const a = state.tables[0]; a.pools[0].entries.push(newEntry("loot_table", tableId(a)))');
    assert.ok(app.run('vgRechnen().funde.length >= 0'));
});

test('Im Projekt gespeichert, geprüft, nicht im Datapack', () => {
    const { app } = projekt();
    app.run('state.vergleich.werte.bread = 7; state.vergleich.regeln.truhen = 3; saveState()');
    const b = ladeApp();
    b.call(t => applyProject(JSON.parse(t), false), app.run('JSON.stringify(projectJson())'));
    assert.equal(b.run('state.vergleich.werte.bread'), 7);
    assert.equal(b.run('state.vergleich.regeln.truhen'), 3);
    assert.deepEqual(app.run('hydrateVergleich(undefined)'), app.run('newVergleich()'));
    const k = app.run('hydrateVergleich({ werte: { a: "x", b: -5, c: null }, stufen: { l: 9 }, regeln: { kits: "nein", truhen: -1, gut: 99 } })');
    assert.deepEqual([k.werte, k.stufen, k.regeln.kits, k.regeln.truhen, k.regeln.gut], [{ b: 0 }, { l: 4 }, true, 1, 5]);
    app.run('verlaufPunkt(); state.vergleich.werte.bread = 1; saveState(); verlaufZurueck()');
    assert.equal(app.run('state.vergleich.werte.bread'), 7);
});

test('Sprachmodell: Vorschläge prüfen, Probe ändert nichts, übernehmen mit einem Schritt zurück', () => {
    const { app } = projekt();
    app.run('globalThis.ctx = vkKontext(["kits", "loot", "drops", "wellen"])');
    const nr = (art, name) => app.call((a, n) => [...ctx.nr].find(([, v]) => v.art === a && v.name === n)?.[0], art, name);
    const pool = nr('pool', 'chests/stufe_1'), welle = nr('welle', 'Schwer'), mob = nr('mob', 'Riese');
    app.call(a => { globalThis.erg = vkLesen('Hier: ' + JSON.stringify(a), ctx); }, { urteil: `${mob} ist zu stark.`, hinweise: [`Der Riese (${mob}) schlägt hart zu`, ''], aenderungen: [
        { art: 'kit_anzahl', ziel: 'K1.3', wert: 5, grund: 'mehr Brot' }, { art: 'kit_dazu', ziel: 'k2', item: 'Golden_Apple', wert: 1, grund: '' }, { art: 'kit_tausch', ziel: 'K1.2', item: 'iron_sword', grund: '' },
        { art: 'loot_dazu', ziel: pool, item: 'arrow', wert: 2, min: 4, max: 8, grund: '' }, { art: 'loot_weg', ziel: pool + '.1', grund: '' }, { art: 'loot_gewicht', ziel: pool + '.2', wert: 5, grund: '' }, { art: 'loot_wuerfe', ziel: pool, min: 3, max: 1, grund: '' },
        { art: 'mob_leben', ziel: mob, wert: 60, grund: '' }, { art: 'mob_schaden', ziel: mob, wert: 6, grund: '' }, { art: 'welle_anzahl', ziel: welle, wert: 1, grund: '' },
        { art: 'kit_dazu', ziel: 'K1', item: 'laserschwert', wert: 1, grund: '' }, { art: 'welle_anzahl', ziel: 'G99.1.1', wert: 1, grund: '' }, { art: 'loeschen', ziel: 'K1', grund: '' }] });
    assert.equal(app.run('erg.urteil'), '„Riese“ ist zu stark.');
    assert.deepEqual(app.run('erg.hinweise'), ['Der Riese schlägt hart zu']);
    assert.equal(app.run('erg.aenderungen.length'), 9, app.run('erg.aenderungen.map(a => a.text).join("\\n") + erg.weg.join("\\n")'));
    assert.equal(app.run('erg.weg.length'), 4, 'Schwert auf dem Brustplatz, unbekanntes Item, Ziel und Art');
    const vorher = app.run('JSON.stringify(projectJson())');
    app.run('vkProbe(erg.aenderungen)');
    assert.equal(app.run('JSON.stringify(projectJson())'), vorher);
    assert.equal(app.run('vkUebernehmen(erg.aenderungen)'), 9);
    assert.equal(app.run('state.spiel.kits[0].items[2].item.count'), 5);
    assert.equal(app.run('state.spiel.kits[1].items.at(-1).item.id'), 'golden_apple');
    const q = app.run('state.tables[0].pools[0]');
    assert.deepEqual([q.rolls.min, q.rolls.max, q.entries.length, q.entries[0].weight, q.entries.at(-1).name], [1, 3, 4, 5, 'arrow']);
    assert.deepEqual(app.run('[state.mobs[1].mob.health, state.mobs[1].mob.attrs[0].base]'), [60, 6]);
    // Noch einmal: Der Eintrag ist weg, das Brot hat sich geändert
    assert.equal(app.run('vkFinden(erg.aenderungen[0].v)'), null);
    app.run('verlaufZurueck()');
    assert.equal(app.run('JSON.stringify(projectJson().tables)'), JSON.stringify(JSON.parse(vorher).tables));
    assert.equal(app.run('state.mobs[1].mob.health'), 400);
    assert.throws(() => app.run('vkLesen("[]", ctx)'));
});

test('Sprachmodell: großer Umfang wird gekürzt und das steht dabei', () => {
    const { app } = projekt();
    app.run('for (let i = 0; i < 150; i++) { const t = addTable(newTable(), false); t.path = "chests/lager_" + i; const q = newPool(); q.entries = Array.from({ length: 20 }, () => newEntry("item", "cooked_beef")); t.pools = [q]; }');
    const c = app.run('(() => { const c = vkKontext(["kits", "loot"]); return { laenge: c.text.length, weg: c.ausgelassen, frage: vkFrage(["loot"], "", c).frage }; })()');
    assert.ok(c.laenge < 28000, String(c.laenge));
    assert.ok(c.weg > 0);
    assert.match(c.frage, /nur gekürzt/);
});

test('MCP: vergleichen lesen, Maßstab schreiben', async () => {
    const p = projekt();
    const r = await p.rufen('vergleichen', { was: ['kits', 'wellen'] });
    assert.equal(r.kits.length, 2);
    assert.equal(r.loot, undefined);
    assert.ok(r.auffaellig.some(f => f.name === 'Schwer' && f.wichtig));
    assert.doesNotThrow(() => JSON.stringify(r));
    await p.rufen('schreiben', { aenderungen: [{ art: 'vergleich', daten: { werte: { bread: 9 }, stufen: { 'w~schwer': 9 }, regeln: { toleranz: 40 } } }] });
    assert.deepEqual(p.app.run('[state.vergleich.werte.bread, state.vergleich.stufen["w~schwer"], state.vergleich.regeln.toleranz]'), [9, 4, 40]);
});
