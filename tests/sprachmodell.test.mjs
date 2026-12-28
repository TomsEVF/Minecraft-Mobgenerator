/* Bedienung durch ein Sprachmodell: Werkzeuge (js/kern/api.js) und MCP-Server (tools/mcp/server.mjs) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { ROOT, kopflos, ladeApp } from './app.mjs';
import { kleineWelt } from './kleinewelt.mjs';

const WUESTE = [
    { art: 'biom', daten: { name: 'Wüste', biome: ['desert'] } },
    { art: 'loot_table', daten: { path: 'chests/beute', pools: [{ entries: [{ kind: 'item', name: 'diamond' }] }] } },
    { art: 'mob', daten: { typ: 'husk', name: 'Wächter', mob: { health: 40, equip: { mainhand: { id: 'iron_sword' } } } } },
    { art: 'tag', daten: { name: 'Mobs: Wüste', orte: ['Wüste'], tut: [{ art: 'spawn', mobs: [{ vanilla: 'husk', gewicht: 3 }, { mob: 'Wächter' }], wann: 'immer' }] } }
];
function projekt() {
    const p = kopflos();
    p.neu();
    return p;
}

test('jede Art hat eine Vorlage, und jedes Werkzeug eine Beschreibung', async () => {
    const p = projekt();
    for (const w of p.werkzeuge()) {
        assert.match(w.name, /^[a-z_]{1,64}$/);
        assert.ok(w.beschreibung.length > 20, w.name);
        assert.equal(w.eingabe.type, 'object', w.name);
    }
    const arten = p.werkzeuge().find(w => w.name === 'vorlage').eingabe.properties.art.enum;
    assert.ok(arten.length >= 15);
    for (const art of arten) assert.ok(await p.rufen('vorlage', { art }), art);
});

test('anlegen mit Namen als Verweis, prüfen, exportieren', async () => {
    const p = projekt();
    await p.rufen('schreiben', { aenderungen: WUESTE });
    const w = p.app.run(`state.welt.tags.find(t => t.name === 'Mobs: Wüste')`);
    assert.deepEqual(w.orte, ['b~' + p.app.run('state.welt.biome[0].id')]);
    assert.equal(w.tut[0].mobs[1].mob, p.app.run(`state.mobs.find(m => m.typ === 'husk' || mobEntryLabel(m).includes('Wächter')).id`));
    const d = await p.rufen('_datapack');
    assert.equal(Buffer.from(d.zip, 'base64').subarray(0, 2).toString(), 'PK');
});

test('eine falsche Änderung nimmt alle desselben Aufrufs zurück', async () => {
    const p = projekt(), vorher = (await p.rufen('_projekt')).json;
    for (const falsch of [{ art: 'tag', id: 'gibtsnicht', daten: {} }, { art: 'tag', daten: { name: 'X', tut: [{ art: 'quatsch' }] } }, { art: 'tag', daten: { name: 'X', tut: 'kein Feld' } }, { art: 'unbekannt', daten: {} }]) {
        await assert.rejects(p.rufen('schreiben', { aenderungen: [...WUESTE, falsch] }), JSON.stringify(falsch));
        const ohneZeit = t => t.replace(/"(gespeichert|erstellt|stand)[^,\n]*/g, '');
        assert.equal(ohneZeit((await p.rufen('_projekt')).json), ohneZeit(vorher));
    }
});

test('Rückgängig nimmt einen ganzen Aufruf zurück', async () => {
    const p = projekt();
    await p.rufen('schreiben', { aenderungen: WUESTE });
    await p.rufen('rueckgaengig');
    assert.deepEqual(p.app.run('[state.welt.biome.length, state.welt.tags.length]'), [0, 0]);
    await p.rufen('rueckgaengig', { wiederholen: true });
    assert.deepEqual(p.app.run('[state.welt.biome.length, state.welt.tags.length]'), [1, 1]);
});

test('Löschen warnt, wenn etwas noch verwendet wird', async () => {
    const p = projekt();
    await p.rufen('schreiben', { aenderungen: WUESTE });
    await assert.rejects(p.rufen('loeschen', { objekte: [{ art: 'biom', id: 'Wüste' }] }));
    assert.equal(p.app.run('state.welt.biome.length'), 1);
    await p.rufen('loeschen', { objekte: [{ art: 'biom', id: 'Wüste' }], trotzdem: true });
    assert.equal(p.app.run('state.welt.biome.length'), 0);
});

test('Projektdatei samt Welt speichern und wieder öffnen', async () => {
    const p = projekt();
    await p.rufen('_welt', { name: 'welt_klein.zip', zip: kleineWelt(p.app) });
    await p.rufen('schreiben', { aenderungen: WUESTE });
    const q = kopflos();
    await q.oeffnen((await p.rufen('_projekt')).json);
    assert.equal(q.app.run('biomDaten().an(2, 70, 2)'), 'desert');
    assert.equal(q.app.run('state.welt.biome[0].name'), 'Wüste');
    const bild = (await q.rufen('karte_bild')).bild;
    assert.equal(Buffer.from(bild.rgb, 'base64').length, bild.W * bild.H * 3);
    await assert.rejects(q.oeffnen('{}'), /keine Projektdatei/);
});

/* ---------- MCP-Server ---------- */
const freierPort = () => new Promise(ja => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ja(port)); }); });
function starte(port, ordner) {
    const p = spawn(process.execPath, [path.join(ROOT, 'tools/mcp/server.mjs')], { env: { ...process.env, MOBGENERATOR_PORT: String(port), MOBGENERATOR_ORDNER: ordner }, stdio: ['pipe', 'pipe', 'ignore'] });
    let n = 0;
    const offen = new Map();
    readline.createInterface({ input: p.stdout }).on('line', l => { const m = JSON.parse(l); offen.get(m.id)?.(m); });
    const req = (method, params) => new Promise(f => { const id = ++n; offen.set(id, f); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
    const ruf = async (name, args = {}) => {
        const { result: r } = await req('tools/call', { name, arguments: args });
        const text = r.content.find(c => c.type === 'text').text;
        return r.isError ? { fehler: text } : { ...JSON.parse(text), bild: r.content.find(c => c.type === 'image') };
    };
    return { req, ruf, aus: () => new Promise(f => { p.on('exit', f); p.stdin.end(); }) };
}
// fetch setzt den Host-Kopf selbst, deshalb von Hand
const hole = (port, pfad, { method = 'GET', headers = {}, body } = {}) => new Promise((ja, nein) => {
    const r = http.request({ host: '127.0.0.1', port, path: pfad, method, headers }, res => { let t = ''; res.on('data', d => { t += d; }).on('end', () => ja({ status: res.statusCode, text: t })); });
    r.on('error', nein);
    r.end(body);
});
async function mitServer(t, n = 1) {
    const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'mobgen-')), port = await freierPort(), server = [];
    for (let i = 0; i < n; i++) { server.push(starte(port, ordner)); await server[i].req('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } }); }
    t.after(async () => { await Promise.all(server.map(s => s.aus())); fs.rmSync(ordner, { recursive: true, force: true }); });
    return { ordner, port, server, code: fs.readFileSync(path.join(ordner, 'schluessel'), 'utf8').trim() };
}
// Ein Generator im Browser, nachgestellt: holt Aufrufe ab und antwortet mit seinem Namen
function browser(port, code, tab, name) {
    let an = true;
    const post = (pfad, b) => hole(port, '/bruecke/' + pfad, { method: 'POST', headers: { 'X-Code': code }, body: JSON.stringify(b) });
    const lauf = (async () => {
        while (an) {
            const r = await post('holen', { tab, name, aktiv: 1 });
            if (r.status !== 200) continue;
            const a = JSON.parse(r.text);
            await post('antwort', { id: a.id, antwort: { ok: true, ergebnis: { von: name, werkzeug: a.name } } });
        }
    })();
    return { zu: async () => { an = false; await post('ende', { tab }); await lauf; } };
}

test('MCP: Protokoll und Arbeit mit Projektdateien', async t => {
    const { ordner, server: [s] } = await mitServer(t);
    const { result } = await s.req('initialize', { protocolVersion: '1999-01-01' });
    assert.match(result.protocolVersion, /^20\d\d-\d\d-\d\d$/);
    assert.equal((await s.req('gibts/nicht')).error.code, -32601);
    const namen = (await s.req('tools/list')).result.tools.map(x => x.name);
    for (const n of ['verbindung', 'projekt_oeffnen', 'uebersicht', 'schreiben', 'datapack_exportieren']) assert.ok(namen.includes(n), n);
    assert.ok(!namen.some(n => n.startsWith('_')), 'Internes steht nicht in der Liste');

    await s.ruf('projekt_oeffnen', { neu: true });
    assert.ok((await s.ruf('schreiben', { aenderungen: WUESTE })).speichern);
    assert.match((await s.ruf('projekt_oeffnen', { neu: true })).fehler, /ungespeicherte/);
    const datei = path.join(ordner, 'p.datapack.json'), zip = path.join(ordner, 'aus.zip');
    assert.equal((await s.ruf('projekt_speichern', { datei })).gespeichert, datei);
    assert.equal((await s.ruf('datapack_exportieren', { ziel: zip })).geschrieben, zip);
    assert.match((await s.ruf('datapack_exportieren', { ziel: zip })).fehler, /gibt es schon/);
    assert.match((await s.ruf('datapack_exportieren', { ziel: 'aus.zip' })).fehler, /ganzen Pfad/);
    assert.equal((await s.ruf('projekt_oeffnen', { datei })).datei, datei);
    assert.deepEqual(fs.readdirSync(ordner).sort(), ['aus.zip', 'p.datapack.json', 'schluessel']);
});

test('MCP: ohne Code und von fremden Adressen geht nichts', async t => {
    const { port, code, ordner } = await mitServer(t);
    assert.equal(fs.statSync(path.join(ordner, 'schluessel')).mode & 0o077, 0);
    const post = (headers, pfad = '/bruecke/holen') => hole(port, pfad, { method: 'POST', headers, body: '{"tab":"x","sofort":true}' }).then(r => r.status);
    assert.equal(await post({}), 401);
    assert.equal(await post({ 'X-Code': 'AAAAAAAAAAAA' }), 401);
    assert.equal(await post({ 'X-Code': code, Host: 'boese.example' }), 403);
    assert.equal(await post({ 'X-Code': code }), 204);
    assert.equal((await hole(port, '/')).status, 200);
    assert.equal((await hole(port, '/js/kern/api.js')).status, 200);
    for (const p of ['/README.md', '/package.json', '/.git/config', '/tools/mcp/server.mjs', '/js/../package.json', '/js/%2e%2e/package.json', '/js/..%2f..%2fpackage.json']) assert.equal((await hole(port, p)).status, 404, p);
});

test('MCP: live im Browser, fest an einem Tab, auch über einen zweiten Server', async t => {
    const { port, code, server: [a, b] } = await mitServer(t, 2);
    const eins = browser(port, code, 't1', 'Eins');
    for (const s of [a, b]) assert.equal((await s.ruf('uebersicht')).von, 'Eins');
    const zwei = browser(port, code, 't2', 'Zwei');
    while ((await a.ruf('verbindung')).browser.verbunden.length < 2);
    assert.equal((await a.ruf('uebersicht')).von, 'Eins');          // springt nicht zum neuen Tab
    await a.ruf('verbindung', { tab: 2 });
    assert.equal((await a.ruf('uebersicht')).von, 'Zwei');
    assert.equal((await b.ruf('uebersicht')).von, 'Eins');          // jedes Sprachmodell für sich
    await eins.zu(); await zwei.zu();
});

/* ---------- Loot-Vorschläge ---------- */
test('Vorschlag: aus der Antwort wird eine gültige Loot-Table, Erfundenes fällt weg', () => {
    const a = ladeApp({ echt: true });
    const v = { name: 'Schmiede Mitte!', begruendung: 'Eisen', pools: [
        { wuerfe_min: 4, wuerfe_max: 2, eintraege: [
            { item: 'minecraft:iron_ingot', gewicht: 10, anzahl_min: 2, anzahl_max: 200 }, { item: 'iron_sword', gewicht: 0, anzahl_min: 3, anzahl_max: 5, verzauberungen: [{ id: 'sharpness', stufe: 99 }, { id: 'protection', stufe: 1 }] },
            { item: 'super_sword', gewicht: 1, anzahl_min: 1, anzahl_max: 1 }, { item: 'potion', gewicht: 1, anzahl_min: 1, anzahl_max: 1, trank: 'erfunden' }, { item: 'splash_potion', gewicht: 2, anzahl_min: 1, anzahl_max: 1, trank: 'healing' },
            { item: 'book', gewicht: 1, anzahl_min: 1, anzahl_max: 1, zufaellig_verzaubert: true }, { item: 'nichts', gewicht: 5, anzahl_min: 1, anzahl_max: 1 }] },
        { wuerfe_min: 1, wuerfe_max: 1, eintraege: [{ item: 'nichts', gewicht: 1, anzahl_min: 1, anzahl_max: 1 }] }] };
    const text = 'Gern:\n```json\n' + JSON.stringify(v) + '\n```';
    const r = JSON.parse(a.run('t => { const r = vorsTable(vorsLesen(t)); state.tables = [r.table]; return JSON.stringify({ ...r, meldungen: validate(r.table), json: tableJson(r.table) }); }')(text));
    assert.equal(r.table.path, 'chests/schmiede_mitte');
    assert.equal(r.table.pools.length, 1, 'ein Pool nur mit „nichts“ fällt weg');
    assert.deepEqual(r.table.pools[0].rolls, { min: 2, max: 4 });
    const e = Object.fromEntries(r.table.pools[0].entries.map(x => [x.name || '-', x]));
    assert.deepEqual(Object.keys(e), ['iron_ingot', 'iron_sword', 'splash_potion', 'enchanted_book', '-']);
    assert.deepEqual(e.iron_ingot.count, { min: 2, max: 64 });
    assert.deepEqual([e.iron_sword.count, e.iron_sword.weight, e.iron_sword.ench.list], [{ min: 1, max: 1 }, 1, [{ id: 'sharpness', min: 5, max: 5 }]]);
    assert.equal(e.enchanted_book.ench.mode, 'random');
    assert.equal(r.weg.length, 3, r.weg.join());
    assert.deepEqual(r.meldungen.filter(m => m[0] === 'err'), []);
    assert.throws(() => a.run('vorsLesen("Das kann ich nicht.")'), /keine brauchbare/);
    assert.throws(() => a.run('vorsTable({ pools: [{ eintraege: [{ item: "quatsch" }] }] })'), /kein Item/);
});

test('Vorschlag: die Frage nennt nur Items der Version und nichts aus dem Projekt', () => {
    const a = ladeApp({ echt: true });
    const f = a.run('(() => { setVersion("1.21.5"); state.datapack.name = "GeheimesProjekt"; state.tables[0].path = "chests/geheim"; return vorsFrage("Schmiede", "chest"); })()');
    assert.match(f.system, /Java 1\.21\.5/);
    assert.match(f.system, / iron_ingot /);
    assert.doesNotMatch(f.system, /copper_sword|spawn_egg|command_block/);
    assert.doesNotMatch(JSON.stringify(f), /geheim/i);
});

test('Brücke allein: Vorschläge über ein Programm und ein lokales Modell, sonst nichts', async t => {
    const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'mobgen-')), port = await freierPort();
    const skript = path.join(ordner, 'prog.mjs');
    fs.writeFileSync(skript, 'let s = ""; for await (const d of process.stdin) s += d; console.log(JSON.stringify({ pools: [], gelesen: s.includes("Schmiede"), args: process.argv.slice(2) }));');
    const modell = http.createServer((q, r) => { r.end(JSON.stringify({ models: [{ name: 'test' }], pfad: q.url })); });
    await new Promise(ja => modell.listen(0, '127.0.0.1', ja));
    const p = spawn(process.execPath, [path.join(ROOT, 'tools/mcp/server.mjs'), '--bruecke'], { env: { ...process.env, MOBGENERATOR_PORT: String(port), MOBGENERATOR_ORDNER: ordner, MOBGENERATOR_CLI: `"${process.execPath}" "${skript}" fest` }, stdio: ['ignore', 'ignore', 'pipe'] });
    t.after(async () => { modell.close(); await new Promise(f => { p.on('exit', f); p.kill(); }); fs.rmSync(ordner, { recursive: true, force: true }); });
    const start = await new Promise(ja => { let s = ''; p.stderr.on('data', d => { s += d; if (/Vorschläge über/.test(s)) ja(s); }); });
    const code = fs.readFileSync(path.join(ordner, 'schluessel'), 'utf8').trim();
    assert.ok(start.replace(/-/g, '').includes(code));
    const post = async (pfad, b, k = code) => { const r = await hole(port, '/bruecke/' + pfad, { method: 'POST', headers: { 'X-Code': k }, body: JSON.stringify(b) }); return { status: r.status, ...JSON.parse(r.text) }; };
    for (const x of ['programme', 'cli', 'lokal']) assert.equal((await post(x, {}, 'FALSCH')).status, 401, x);
    // Der Befehl steht nur hier fest: was die Seite mitschickt, ändert daran nichts
    const c = await post('cli', { system: 'S', frage: 'Schmiede', schema: {}, prog: '/bin/echo', args: ['x'] });
    assert.deepEqual(JSON.parse(c.ergebnis.text), { pools: [], gelesen: true, args: ['fest'] });
    assert.equal((await post('cli', { frage: 'x', modell: '--gefaehrlich' })).ok, false);
    const url = `http://127.0.0.1:${modell.address().port}`;
    assert.equal((await post('lokal', { url, pfad: '/api/tags' })).ergebnis.models[0].name, 'test');
    for (const b of [{ url, pfad: '/api/delete' }, { url: 'http://192.168.1.1', pfad: '/api/tags' }, { url: 'http://127.0.0.1.example.org', pfad: '/api/tags' }, { url: 'file:///etc/passwd', pfad: '/api/tags' }, { url: 'x', pfad: '/api/tags' }]) assert.equal((await post('lokal', b)).ok, false, JSON.stringify(b));
});

test('Runde: alle Spielregeln lassen sich setzen, falsche Werte nicht', async () => {
    const p = kopflos();
    p.neu();
    const r = await p.rufen('schreiben', { aenderungen: [{ art: 'spiel', daten: { regeln: { werte: { ortungsleiste: 'aus' }, tageszeit: 'start' }, sieg: { spielerTod: 'raus', kampfSek: 15 } } }] });
    assert.equal(r.unbekannte_felder, undefined);
    assert.equal(p.app.run('state.spiel.regeln.werte.ortungsleiste'), 'aus');
    await assert.rejects(async () => p.rufen('schreiben', { aenderungen: [{ art: 'spiel', daten: { regeln: { werte: { ortungsleiste: 'vielleicht' } } } }] }), /gibt es nicht/);
    await p.rufen('schreiben', { aenderungen: [{ art: 'karte', daten: { ortsname: { an: true, form: 'schaedel' } } }] });
    assert.deepEqual(p.app.run('state.welt.ortsname'), { an: true, form: 'schaedel' });
});

test('Tränke: nachschlagen und falsche Namen ablehnen', async () => {
    const p = kopflos();
    p.neu();
    assert.ok((await p.rufen('nachschlagen', { was: 'traenke', text: 'swift' })).liste.some(z => z.startsWith('long_swiftness')));
    const kit = potion => p.rufen('schreiben', { aenderungen: [{ art: 'spiel', daten: { kits: [{ items: [{ id: 'potion', potion }] }] } }] });
    await kit('minecraft:swiftness');
    assert.equal(p.app.run('state.spiel.kits[0].items[0].item.potion'), 'swiftness');
    await assert.rejects(async () => kit('quatsch'), /Den Trank „quatsch“ gibt es nicht/);
    await assert.rejects(async () => p.rufen('schreiben', { aenderungen: [{ art: 'loot_table', daten: { path: 'x/y', pools: [{ entries: [{ kind: 'item', name: 'potion', potion: 'quatsch' }] }] } }] }), /gibt es nicht/);
    await assert.rejects(async () => p.rufen('schreiben', { aenderungen: [{ art: 'mob', daten: { typ: 'villager', name: 'H', mob: { trades: [{ sell: { id: 'potion', potion: 'quatsch' } }] } } }] }), /gibt es nicht/);
});
