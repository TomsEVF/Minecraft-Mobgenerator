/* =====================================================================
 * Hilfen für die Tests: die App ohne Browser laden (siehe tools/mcp/kopflos.mjs) und ein
 * erzeugtes Datapack auswerten
 * ===================================================================== */
export { ROOT, SKRIPTE, ladeApp, kopflos } from '../tools/mcp/kopflos.mjs';

/* ---------- Auswertung eines erzeugten Datapacks ---------- */

// Alle Funktionen, die eine Datei aufruft: „function ns:pfad“, „schedule function ns:pfad“,
// „"function": "ns:pfad"“ (Advancement-Belohnung), „"funktion": "ns:pfad"“ (panel.json), load.json
export function aufrufe(dateien) {
    const out = [];
    for (const [pfad, inhalt] of dateien) {
        for (const m of inhalt.matchAll(/\bfunction (#?[a-z0-9_.-]+:[a-z0-9_./-]+)/g)) out.push([m[1], pfad]);
        for (const m of inhalt.matchAll(/"funk?tion"\s*:\s*"([^"]+)"/g)) out.push([m[1], pfad]);
        if (/\/tags\/function\//.test(pfad)) for (const v of JSON.parse(inhalt).values || []) out.push([typeof v === 'string' ? v : v.id, pfad]);
    }
    return out;
}

// „data/ns/function/a/b.mcfunction“ → „ns:a/b“
export function funktionen(dateien) {
    return new Set(dateien.map(([p]) => p.match(/^data\/([^/]+)\/function\/(.+)\.mcfunction$/)).filter(Boolean).map(m => `${m[1]}:${m[2]}`));
}
