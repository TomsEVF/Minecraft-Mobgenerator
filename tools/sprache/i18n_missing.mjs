#!/usr/bin/env node
// Listet deutsche Texte (tr('…') und tr`…`), für die es in js/sprache/*.js keine Übersetzung gibt.
// Aufruf: node tools/sprache/i18n_missing.mjs [datei.js …]   (ohne Angabe: alle Skripte unter js/ außer sprache/ und daten/)
//        node tools/sprache/i18n_missing.mjs --unbenutzt       Übersetzungen, deren deutscher Text nirgends mehr vorkommt
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'js');
const ctx = { window: {} };
vm.createContext(ctx);
for (const f of ['en.js', 'en-datapack.js']) {
    vm.runInContext(fs.readFileSync(path.join(dir, 'sprache', f), 'utf8'), ctx);
}
const dict = ctx.window.I18N_EN || {};

// Template-Literal ab Position i (nach dem `) lesen; ${…} → {n}
function readTemplate(src, i) {
    let key = '', n = 0;
    while (i < src.length) {
        const c = src[i];
        if (c === '\\') { const e = src[i + 1]; key += e === 'n' ? '\n' : e === 't' ? '\t' : e; i += 2; continue; }
        if (c === '`') return [key, i + 1];
        if (c === '$' && src[i + 1] === '{') {
            let depth = 1; i += 2;
            while (i < src.length && depth) {
                if (src[i] === '{') depth++;
                else if (src[i] === '}') depth--;
                else if (src[i] === '`') { const [, j] = readTemplate(src, i + 1); i = j; continue; }
                else if (src[i] === "'" || src[i] === '"') { const q = src[i]; i++; while (i < src.length && src[i] !== q) { if (src[i] === '\\') i++; i++; } }
                i++;
            }
            key += `{${n++}}`;
            continue;
        }
        key += c; i++;
    }
    return [key, i];
}

const unused = process.argv.includes('--unbenutzt');
const args = process.argv.slice(2).filter(a => a !== '--unbenutzt');
const files = args.length ? args
    : fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.js') && !/^(sprache|daten)\//.test(f) && f !== 'kern/i18n.js').map(f => path.join(dir, f));
const missing = new Map();
const used = new Set();
for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const re = /\btr(\(\s*'|`)/g;
    let m;
    while ((m = re.exec(src))) {
        let key, end;
        if (m[1] === '`') [key, end] = readTemplate(src, m.index + 3);
        else {
            let i = re.lastIndex, s = '';
            while (i < src.length && src[i] !== "'") { if (src[i] === '\\') { s += src[i + 1] === 'n' ? '\n' : src[i + 1]; i += 2; continue; } s += src[i++]; }
            key = s; end = i;
        }
        used.add(key);
        if (!(key in dict) && !missing.has(key)) missing.set(key, path.relative(dir, f));
    }
}
if (unused) {
    // Feste Texte der Seite (index.html) werden ohne tr() übersetzt – die zählen auch
    const html = fs.readFileSync(path.join(dir, '..', 'index.html'), 'utf8');
    const out = Object.keys(dict).filter(k => !used.has(k) && !html.includes(k));
    process.stdout.write(JSON.stringify(out, null, 1) + '\n');
    console.error(`${out.length} unbenutzte Übersetzungen`);
    process.exit(0);
}
const out = {};
for (const [k] of missing) out[k] = '';
process.stdout.write(JSON.stringify(out, null, 1) + '\n');
console.error(`${missing.size} fehlende Übersetzungen`);
