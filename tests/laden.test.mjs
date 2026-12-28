/* Grundlagen: alle Skripte laden, Übersetzungen vollständig, Daten passen zusammen */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ladeApp, ROOT, SKRIPTE } from './app.mjs';

test('alle Skripte aus index.html gibt es und sie laden ohne Fehler (Deutsch und Englisch)', () => {
    for (const s of SKRIPTE) assert.ok(fs.existsSync(path.join(ROOT, s)), s);
    for (const sprache of ['de', 'en']) {
        const app = ladeApp({ sprache });
        assert.equal(app.run('LANG'), sprache);
        assert.equal(app.run('typeof buildDatapack'), 'function');
    }
});

test('jede Datei unter js/ wird in index.html geladen', () => {
    const alle = fs.readdirSync(path.join(ROOT, 'js'), { recursive: true }).filter(f => f.endsWith('.js')).map(f => 'js/' + f.split(path.sep).join('/'));
    const geladen = new Set([...SKRIPTE, 'js/main.js']);
    assert.deepEqual(alle.filter(f => !geladen.has(f)), []);
});

test('Englisch: Oberfläche übersetzt, Minecraft-Namen englisch', () => {
    const en = ladeApp({ sprache: 'en' });
    assert.equal(en.run(`tr('Natürliches Mob-Spawnen')`), 'Natural mob spawning');
    assert.equal(en.run(`MOB_BY_ID.get('zombie').de`), 'Zombie');
    const de = ladeApp({ sprache: 'de' });
    assert.equal(de.run(`tr('Natürliches Mob-Spawnen')`), 'Natürliches Mob-Spawnen');
    assert.equal(de.run('tr`Pool ${3} hat keine Einträge.`'), 'Pool 3 hat keine Einträge.');
});

test('keine fehlenden und keine unbenutzten Übersetzungen', () => {
    // Das Skript schreibt die Liste als JSON auf stdout (die Zusammenfassung auf stderr)
    const skript = path.join(ROOT, 'tools/sprache/i18n_missing.mjs');
    const liste = (...args) => JSON.parse(execFileSync(process.execPath, [skript, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    const fehlend = Object.keys(liste());
    assert.deepEqual(fehlend, [], 'fehlende Übersetzungen – eintragen mit tools/sprache/i18n_merge.py');
    assert.deepEqual(liste('--unbenutzt'), [], 'unbenutzte Übersetzungen – entfernen mit tools/sprache/i18n_prune.py');
});

test('Versionen: aufsteigend, jede mit Loot-Format und pack_format', () => {
    const app = ladeApp();
    const versionen = app.run('VERSIONS');
    assert.ok(versionen.length > 0);
    for (const v of versionen) {
        assert.ok(['v1_21_0', 'legacy', 'v26_1', 'v26_2', 'modern'].includes(v.loot), `${v.id}: Loot-Format ${v.loot}`);
        assert.ok(Number.isInteger(v.pack) && v.pack > 0, `${v.id}: pack_format`);
    }
    for (let i = 1; i < versionen.length; i++) {
        assert.ok(versionen[i].pack >= versionen[i - 1].pack, `${versionen[i].id} hat ein kleineres pack_format als ${versionen[i - 1].id}`);
    }
    assert.ok(versionen.some(v => v.id === app.run('DP_MIN_VERSION')), 'DP_MIN_VERSION gibt es in VERSIONS');
});
