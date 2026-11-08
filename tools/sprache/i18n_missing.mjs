#!/usr/bin/env node
// Listet deutsche Texte (tr('…') und tr`…`), für die es in js/sprache/*.js keine Übersetzung gibt.
// Aufruf: node tools/sprache/i18n_missing.mjs [datei.js …]   (ohne Angabe: alle Skripte unter js/ außer sprache/ und daten/)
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

const files = process.argv.slice(2).length ? process.argv.slice(2)
    : fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.js') && !/^(sprache|daten)\//.test(f) && f !== 'kern/i18n.js').map(f => path.join(dir, f));
const missing = new Map();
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
        if (!(key in dict) && !missing.has(key)) missing.set(key, path.relative(dir, f));
    }
}
const out = {};
for (const [k] of missing) out[k] = '';
process.stdout.write(JSON.stringify(out, null, 1) + '\n');
console.error(`${missing.size} fehlende Übersetzungen`);
