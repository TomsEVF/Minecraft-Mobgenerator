/* =====================================================================
 * Die App ohne Browser laden – für die Tests und den MCP-Server
 *
 * Lädt alle Skripte aus index.html (in derselben Reihenfolge, ohne main.js) in einen eigenen
 * JavaScript-Kontext. Der Browser ist nur so weit nachgebaut, dass die Skripte laden:
 * document, location usw. sind Attrappen, die jeden Zugriff schlucken. Die Oberfläche läuft
 * also nicht – benutzt wird das, was ohne Oberfläche geht (Projekt, CSV, Loot-Tables, Datapack, Api).
 *
 *   const app = ladeApp({ sprache: 'en' });
 *   app.run('Csv.parse("a;b")')            Code im Kontext der App ausführen
 *   app.call(fn, 1, 2)                       Funktion im Kontext der App ausführen (Argumente als JSON)
 *
 *   const p = kopflos();                     ein Projekt ohne Browser (siehe unten)
 *
 * Jeder Aufruf von ladeApp() liefert einen frischen Zustand (eigener localStorage).
 * ===================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Skripte in der Reihenfolge aus index.html
export const SKRIPTE = [...fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/<script src="([^"]+)"/g)]
    .map(m => m[1]).filter(s => !s.endsWith('main.js'));
const QUELLEN = new Map(SKRIPTE.map(s => [s, fs.readFileSync(path.join(ROOT, s), 'utf8')]));

// Attrappe: jedes Feld, jeder Aufruf und jedes „new“ liefert wieder eine Attrappe
function attrappe() {
    const f = function () {};
    return new Proxy(f, {
        get(_, k) {
            if (k === Symbol.toPrimitive) return () => '';
            if (k === 'then') return undefined;              // kein Promise
            if (k === Symbol.iterator) return function* () {};
            return attrappe();
        },
        apply: () => attrappe(),
        construct: () => attrappe(),
        set: () => true
    });
}

// echt: mit Blob, DecompressionStream usw. aus Node – dann lassen sich auch Welt-Exporte lesen (für den MCP-Server)
export function ladeApp({ sprache = 'de', echt = false, konsole = console } = {}) {
    const speicher = new Map();
    const leer = class { observe() {} disconnect() {} };
    const ctx = {
        console: konsole, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, structuredClone,
        URL, TextEncoder, TextDecoder, Blob: class {}, atob, btoa,
        ...(echt ? { Blob, Response, DecompressionStream } : {}),
        localStorage: {
            getItem: k => (speicher.has(k) ? speicher.get(k) : null),
            setItem: (k, v) => speicher.set(k, String(v)),
            removeItem: k => speicher.delete(k)
        },
        navigator: { language: sprache },
        document: attrappe(), location: attrappe(),
        matchMedia: () => ({ matches: false, addEventListener() {} }),
        addEventListener() {}, removeEventListener() {}, requestAnimationFrame: () => 0,
        ResizeObserver: leer, IntersectionObserver: leer, MutationObserver: leer,
        Element: class {}, HTMLElement: class {}, Node: class {}, Event: class {}, CustomEvent: class {}, Image: class {},
        NodeFilter: {}
    };
    ctx.window = ctx.globalThis = ctx.self = ctx;
    vm.createContext(ctx);
    for (const [datei, code] of QUELLEN) vm.runInContext(code, ctx, { filename: datei });

    // Ergebnisse als Kopie zurückgeben: Objekte aus dem Kontext haben eigene Prototypen (Array, Object),
    // daran scheitern assert.deepStrictEqual und instanceof. Funktionen u. Ä. bleiben, wie sie sind.
    const run = code => {
        const wert = vm.runInContext(code, ctx);
        if (wert === null || typeof wert !== 'object') return wert;
        try { return structuredClone(wert); } catch { return wert; }
    };
    const app = {
        ctx, run,
        call: (fn, ...args) => run(`(${fn})(...${JSON.stringify(args)})`)
    };
    run('loadState()');
    return app;
}

/* ---------- Ein Projekt ohne Browser (MCP-Server, Modus „datei“) ---------- */
export function kopflos({ sprache = 'de', konsole = console } = {}) {
    const app = ladeApp({ sprache, echt: true, konsole });
    // Gezeichnet wird nichts, Hinweise verschluckt; das Laden des Weltmodells lässt sich abwarten
    app.run(`{
        renderAllViews = () => {}; toast = () => {}; weltDaNeuZeichnen = () => {}; syncVersionSelect = () => {};
        const laden = wmAusDatei;
        wmAusDatei = b => (globalThis.__welt = laden(b));
        saveState = () => { verlaufPunkt(); };
        WeltStore.set = async () => {};
    }`);
    const rufen = async (name, args = {}) => {
        // als JSON hinein und heraus: Objekte aus einem anderen Kontext hätten fremde Prototypen
        app.ctx.__aufruf = JSON.stringify([name, args]);
        const r = JSON.parse(await app.run('Api.rufenJson(...JSON.parse(__aufruf))'));
        if (!r.ok) throw new Error(r.fehler);
        return r.ergebnis;
    };
    return {
        app, rufen,
        werkzeuge: () => app.run('Api.werkzeuge()'),
        neu: () => app.run(`{ applyProject({ format: PROJECT_FORMAT, version: VERSIONS[VERSIONS.length - 1].id, lootTables: [] }, false); true }`),
        // Projektdatei (Format 2, mit eingebetteter Welt) oder eine alte mit nur Loot-Tables
        async oeffnen(text) {
            let json;
            try { json = JSON.parse(text); } catch { throw new Error('Das ist keine Projektdatei (kein gültiges JSON).'); }
            app.ctx.__json = JSON.stringify(json);
            const ok = app.run(`(() => { const j = JSON.parse(__json); __json = ''; if (!isFormat2(j)) return false; applyProject(j, false); return true; })()`);
            if (!ok) throw new Error('Das ist keine Projektdatei des Generators (*.datapack.json). Ältere Dateien (*.lootproject.json) einmal im Generator öffnen und neu speichern.');
            await app.ctx.__welt;
            app.run('tagsNeu(); verlaufLeeren();');
        }
    };
}
