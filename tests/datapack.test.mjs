/* Datapack: das Beispielprojekt für jede unterstützte Version und beide Sprachen der Ansagen erzeugen
 * und prüfen, ob das Ergebnis in sich stimmig ist. Ob Minecraft die Befehle annimmt, prüft
 * tools/test_datapack.py auf echten Servern – hier geht es um das, was ohne Server geht. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladeApp, aufrufe, funktionen } from './app.mjs';
import { beispielProjekt } from './beispielprojekt.mjs';

const app = ladeApp();
const VERSIONEN = app.run(`VERSIONS.map(v => v.id)`);
const DP_VERSIONEN = VERSIONEN.slice(VERSIONEN.indexOf(app.run('DP_MIN_VERSION')));

function erzeuge(version, sprache = 'de') {
    const a = ladeApp();
    a.call(beispielProjekt, version, sprache);
    return { app: a, ...a.run('buildDatapack()') };
}
const fehler = probleme => probleme.filter(([art]) => art === 'err').map(([, text]) => text);

for (const version of DP_VERSIONEN) for (const sprache of ['de', 'en']) {
    test(`Beispielprojekt ${version} (${sprache})`, async t => {
        const { files, problems } = erzeuge(version, sprache);
        const pfade = files.map(([p]) => p);

        await t.test('keine Fehler und keine Hinweise in der Prüfung', () => {
            assert.deepEqual(problems, []);
        });

        await t.test('jede Datei nur einmal', () => {
            assert.equal(new Set(pfade).size, pfade.length);
        });

        await t.test('alle JSON-Dateien sind gültig', () => {
            for (const [p, inhalt] of files) if (p.endsWith('.json') || p.endsWith('.mcmeta')) {
                assert.doesNotThrow(() => JSON.parse(inhalt), `${p} ist kein gültiges JSON`);
            }
        });

        await t.test('pack.mcmeta passt zur Version', () => {
            const pack = JSON.parse(files.find(([p]) => p === 'pack.mcmeta')[1]).pack;
            const v = app.run(`VERSIONS.find(v => v.id === ${JSON.stringify(version)})`);
            assert.equal(pack.pack_format, v.pack);
            if (v.minor != null) assert.deepEqual(pack.min_format, [v.pack, v.minor]);
            else assert.equal(pack.min_format, undefined);
        });

        await t.test('jede aufgerufene Funktion gibt es im Datapack', () => {
            const vorhanden = funktionen(files);
            const fehlend = aufrufe(files).filter(([f]) => !f.startsWith('#') && !vorhanden.has(f));
            assert.deepEqual(fehlend, [], 'Aufrufe ohne Funktion: ' + fehlend.map(([f, p]) => `${f} (in ${p})`).join(', '));
        });

        await t.test('Grundfunktionen und load-Tag sind da', () => {
            for (const f of ['start', 'stop', 'takt', 'intern/load', 'intern/aufraeumen']) {
                assert.ok(pfade.includes(`data/testpack/function/${f}.mcfunction`), `${f} fehlt`);
            }
            const load = JSON.parse(files.find(([p]) => p === 'data/minecraft/tags/function/load.json')[1]);
            assert.deepEqual(load.values, ['testpack:intern/load']);
        });

        await t.test('keine Werte wie undefined, NaN oder [object Object] in den Dateien', () => {
            // „#null“ ist ein Scoreboard-Name und erlaubt
            const verdaechtig = /(^|[^#\w])(undefined|NaN|null)(?!\w)|\[object Object\]/m;
            for (const [p, inhalt] of files) {
                const text = p.endsWith('.json') ? inhalt.replace(/:\s*null\b/g, '') : inhalt;
                const zeile = text.split('\n').find(l => verdaechtig.test(l));
                assert.equal(zeile, undefined, `${p}: ${zeile}`);
            }
        });

        await t.test('keine leeren Funktionen und keine Zeilen mit Leerzeichen am Ende', () => {
            for (const [p, inhalt] of files) if (p.endsWith('.mcfunction')) {
                const befehle = inhalt.split('\n').filter(l => l.trim() && !l.trim().startsWith('#'));
                // Ereignisse (z. B. „Welle besiegt“) entstehen auch, wenn im Ablauf nichts darauf reagiert – leer ist dort erlaubt
                if (!p.includes('/function/intern/ereignis/')) assert.ok(befehle.length > 0, `${p} enthält keinen Befehl`);
                const zeile = inhalt.split('\n').find(l => /\s$/.test(l));
                assert.equal(zeile, undefined, `${p}: Leerzeichen am Zeilenende: „${zeile}“`);
            }
        });

        await t.test('panel.json: Knöpfe rufen vorhandene Funktionen auf', () => {
            const panel = JSON.parse(files.find(([p]) => p === 'panel.json')[1]);
            assert.ok(Array.isArray(panel.aktionen) && panel.aktionen.length >= 2);
            assert.ok(panel.aktionen.length <= app.run('PANEL_MAX'));
            for (const a of panel.aktionen) assert.ok(a.name && a.funktion, JSON.stringify(a));
        });
    });
}

test('Ansagen in der Sprache der Datapack-Einstellungen', () => {
    const text = sprache => erzeuge('26.3', sprache).files.filter(([p]) => p.endsWith('.mcfunction')).map(([, c]) => c).join('\n');
    const de = text('de'), en = text('en');
    assert.match(de, /Burgwache erwacht/);
    assert.doesNotMatch(de, /castle guard awakens/);
    assert.match(en, /castle guard awakens/);
    assert.doesNotMatch(en, /Burgwache erwacht/);
});

test('Spielregeln heißen je nach Version anders', () => {
    const regel = (version, key) => { const a = ladeApp(); a.run(`setVersion(${JSON.stringify(version)})`); return a.run(`DP_VERSION.gamerule(${JSON.stringify(key)})`); };
    assert.equal(regel('1.21.10', 'mobSpawn'), 'doMobSpawning');
    assert.equal(regel('1.21.11', 'mobSpawn'), 'spawn_mobs');
    assert.equal(regel('26.3', 'raids'), 'raids');
    assert.equal(regel('1.21.8', 'pvp'), null, 'die Regel pvp gibt es erst ab 1.21.9');
    assert.equal(regel('1.21.9', 'pvp'), 'pvp');
});

test('Zeiten der Weltgrenze: Sekunden bis 1.21.10, ab 1.21.11 mit „s“', () => {
    const zeit = version => { const a = ladeApp(); a.run(`setVersion(${JSON.stringify(version)})`); return a.run('DP_VERSION.wbZeit(30)'); };
    assert.equal(zeit('1.21.10'), '30');
    assert.equal(zeit('1.21.11'), '30s');
});

test('die Prüfung blockiert ungültige Projekte', async t => {
    const mit = (code, version = '26.3') => {
        const a = ladeApp();
        a.call(beispielProjekt, version, 'de');
        a.run(code);
        return fehler(a.run('buildDatapack()').problems);
    };
    await t.test('Namespace „minecraft“', () => assert.equal(mit(`state.datapack.namespace = 'minecraft'`).length, 1));
    await t.test('Namespace mit Großbuchstaben', () => assert.equal(mit(`state.datapack.namespace = 'Mein Pack'`).length, 1));
    await t.test('Version vor 1.21.5', () => assert.ok(mit('', '1.21.4').length >= 1));
    await t.test('zwei Loot-Tables mit gleichem Pfad', () => {
        assert.ok(mit(`state.tables.push(hydrate({ ...clone(state.tables[0]), id: 'zwei' }))`).some(f => f.includes('chests/burg')));
    });
    await t.test('Welle mit einem Mob, den es nicht gibt', () => {
        assert.ok(mit(`state.welt.gebiete[0].wellen[0].mobs.push({ mob: 'gibtsnicht', vanilla: '', variante: '', anzahl: 1 })`).length >= 1);
    });
    await t.test('Lobby ohne Lobby-Punkt', () => assert.ok(mit(`state.spiel.lobby.punkt = null`).length >= 1));
});
