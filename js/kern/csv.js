'use strict';

/* =====================================================================
 * CSV lesen und Loot-Stellen abgleichen
 *
 * Erwartete Spalten (Server-Panel oder tools/lootscan.py, Format: docs/PANEL-SCHNITTSTELLE.md):
 *   dimension, x, y, z, block, gruppe, plaetze, inhalt_jetzt, name, uuid
 * Trennzeichen ; oder , (wird an der Kopfzeile erkannt), mit oder ohne BOM, Felder dürfen in "…" stehen.
 * ===================================================================== */
const Csv = (() => {
    function parse(text) {
        text = String(text).replace(/^﻿/, '');
        const first = text.split(/\r?\n/, 1)[0] || '';
        const sep = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',';
        const rows = [];
        let row = [], cell = '', quoted = false;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (quoted) {
                if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
                else if (c === '"') quoted = false;
                else cell += c;
            } else if (c === '"') quoted = true;
            else if (c === sep) { row.push(cell); cell = ''; }
            else if (c === '\n' || c === '\r') {
                if (c === '\r' && text[i + 1] === '\n') i++;
                row.push(cell); cell = '';
                if (row.some(x => x.trim() !== '')) rows.push(row);
                row = [];
            } else cell += c;
        }
        row.push(cell);
        if (row.some(x => x.trim() !== '')) rows.push(row);
        return { sep, rows };
    }

    const COLS = ['dimension', 'x', 'y', 'z', 'block', 'gruppe', 'plaetze', 'inhalt_jetzt', 'name', 'uuid', 'facing'];
    // Blockzustand „facing“, bei der Werkzeugbank „orientation“ aus zwei Teilen (z. B. north_up, up_east)
    const FACING_RE = /^(north|south|east|west|up|down)(_(north|south|east|west|up|down))?$/;

    /** Text → { stellen: [...], fehler: string | null } */
    function lootStellen(text) {
        const { rows } = parse(text);
        if (!rows.length) return { stellen: [], fehler: tr('Die Datei ist leer.') };
        const head = rows[0].map(h => h.trim().toLowerCase().replace(/^﻿/, ''));
        const idx = Object.fromEntries(COLS.map(c => [c, head.indexOf(c)]));
        if (idx.x < 0 || idx.y < 0 || idx.z < 0) return { stellen: [], fehler: tr('In der Kopfzeile fehlen die Spalten x, y und z.') };
        const get = (r, c) => (idx[c] >= 0 ? String(r[idx[c]] ?? '').trim() : '');
        const stellen = [];
        for (const r of rows.slice(1)) {
            const x = Math.floor(Number(get(r, 'x'))), y = Math.floor(Number(get(r, 'y'))), z = Math.floor(Number(get(r, 'z')));
            if (![x, y, z].every(Number.isFinite)) continue;
            const dim = get(r, 'dimension') || 'minecraft:overworld';
            stellen.push({
                dimension: dim.includes(':') ? dim : 'minecraft:' + dim,
                x, y, z,
                block: nsId(get(r, 'block') || 'minecraft:chest'),
                gruppe: get(r, 'gruppe'),
                plaetze: get(r, 'plaetze') === '' ? '' : Math.max(0, Math.round(Number(get(r, 'plaetze')) || 0)),
                inhalt: get(r, 'inhalt_jetzt'),
                name: get(r, 'name'),
                uuid: get(r, 'uuid'),
                // Blickrichtung (seit Panel-Export 2026-11): north … down, sonst leer
                facing: FACING_RE.test(get(r, 'facing').toLowerCase()) ? get(r, 'facing').toLowerCase() : '',
                kategorie: '', status: ''
            });
        }
        return { stellen, fehler: stellen.length ? null : tr('Keine Zeile mit gültigen Koordinaten gefunden.') };
    }

    // Schlüssel zum Abgleich: Ort (bei Item-Rahmen zusätzlich die UUID)
    const key = s => `${s.dimension}|${s.x}|${s.y}|${s.z}|${s.uuid || ''}`;

    // Was von Hand an der Stelle hängt, bleibt: Kategorie, Tags, „ausgeblendet“ und „wieder aufstellen“
    function uebertragen(o, s) {
        const neu = { ...s, kategorie: o.kategorie, status: '' };
        for (const f of ['ausgeblendet', 'tags', 'ohneTags']) if (f in o) neu[f] = o[f];
        if (o.aufstellen) Object.assign(neu, { aufstellen: true }, o.lage ? { lage: o.lage } : {});
        return neu;
    }
    /** Neue Liste mit der alten abgleichen: Bekanntes behält Tags und Kategorie, Neues und Verschwundenes wird markiert.
     *  vorgabe(stelle) → Kategorie für neue Stellen (z. B. je Art)
     *  drin(stelle) → konnte die neue Datei diese Entity überhaupt enthalten? Sonst bleibt sie, wie sie ist.
     *  Entities (mit uuid) gelten auch als bekannt, wenn sie nur woanders stehen (weggerollte Lore) oder am selben Platz
     *  durch das gleiche Ding ersetzt sind. fragen = Entities, die seit diesem Import fehlen und zu denen der Mensch
     *  sagen soll, ob das gewollt ist (zusammenbau/fehlend.js). */
    function merge(alt, neu, vorgabe = () => '', drin = () => true) {
        const old = new Map(alt.map(s => [key(s), s]));
        const partner = new Map(), seen = new Set();
        const finden = suche => {
            for (const s of neu) {
                if (partner.has(s)) continue;
                const o = suche(s);
                if (o && !seen.has(o)) { partner.set(s, o); seen.add(o); }
            }
        };
        finden(s => old.get(key(s)));
        const vorher = seen.size;
        const uuids = new Map(alt.filter(o => o.uuid && !seen.has(o)).map(o => [o.uuid, o]));
        finden(s => s.uuid && uuids.get(s.uuid));
        const verschoben = seen.size - vorher;
        const platz = s => `${s.dimension}|${s.x}|${s.y}|${s.z}|${s.block}`;
        const plaetze = new Map();
        for (const o of alt) if (o.uuid && !seen.has(o)) plaetze.set(platz(o), [...(plaetze.get(platz(o)) || []), o]);
        finden(s => s.uuid && (plaetze.get(platz(s)) || []).find(o => !seen.has(o) && (!/item_frame$/.test(s.block) || !o.facing || !s.facing || o.facing === s.facing)));
        const out = [];
        let neuN = 0;
        for (const s of neu) {
            const o = partner.get(s);
            if (o) out.push(uebertragen(o, s));
            else { out.push({ ...s, kategorie: vorgabe(s), status: alt.length ? 'neu' : '' }); neuN++; }
        }
        let weg = 0;
        const fragen = [];
        for (const o of alt) {
            if (seen.has(o)) continue;
            // auf der Karte gesetzte Stellen stehen nicht in der CSV – sie bleiben, wie sie sind
            if (o.manuell || (o.uuid && !drin(o))) { out.push(o); continue; }
            const n = o.aufstellen ? { ...o, status: '', fehlt: true } : { ...o, status: 'weg' };
            out.push(n);
            if (!o.aufstellen) weg++;
            if (o.uuid && !o.fehlt) fragen.push(n);
        }
        return { stellen: out, neu: neuN, bekannt: seen.size, weg, verschoben, fragen };
    }

    return { parse, lootStellen, merge, key };
})();
