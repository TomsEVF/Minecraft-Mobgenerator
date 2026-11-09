'use strict';

/* =====================================================================
 * Karte: Höhlen aus dem Karten-Export des Panels
 *
 * Der Export liefert eine CSV (…_hoehlen.csv) mit einer Zeile je Höhle:
 *   nr;dimension;x_min;x_max;z_min;z_max;y_min;y_max;mitte_x;mitte_y;mitte_z;volumen;flaeche;bilder
 * und je Höhle ein Bild pro Ebene (Draufsicht), z. B. hoehle_01_ebene2_y124_bis_y95.png – der Höhenbereich
 * steht im Dateinamen. Ein Bild deckt den Rahmen x_min … x_max, z_min … z_max der Höhle ab.
 *
 * Importiert wird die CSV zusammen mit den Bildern (mehrere Dateien wählen) oder der ganze Export als ZIP.
 * state.welt.hoehlen = [{ nr, dim, x1, x2, z1, z2, y1, y2, mitte, volumen, flaeche, aus, ebenen: [{ datei, y1, y2, nr }] }]
 * Die Bilder liegen wie das Kartenbild in IndexedDB (Schlüssel „hoehle:<datei>“) und kommen beim Speichern
 * in die Projektdatei. Gezeichnet wird in karte/karte.js (Ebene „Höhlen“, Höhen-Ansicht).
 * ===================================================================== */

const hoehlenBilder = new Map();   // Dateiname → data:-URL (im Speicher)
const HOEHLE_MAX_BYTES = 1024 * 1024;
const hoehleKey = datei => 'hoehle:' + datei;

// Höhenbereich und Ebene aus dem Dateinamen: …_ebene2_y124_bis_y95.png → { nr: 2, y1: 95, y2: 124 }
function ebeneAusDatei(datei) {
    const m = /y(-?\d+)_bis_y(-?\d+)/.exec(datei);
    if (!m) return null;
    const a = +m[1], b = +m[2];
    const e = /ebene(\d+)/.exec(datei);
    return { datei, y1: Math.min(a, b), y2: Math.max(a, b), nr: e ? +e[1] : 1 };
}

// CSV → Höhlen (gleiche Regeln wie die Loot-CSV: ; oder , und BOM)
function parseHoehlen(text) {
    const { rows } = Csv.parse(text);
    if (!rows.length) return { hoehlen: [], fehler: tr('Die Datei ist leer.') };
    const head = rows[0].map(c => c.trim().toLowerCase().replace(/^﻿/, ''));
    const col = name => head.indexOf(name);
    const need = ['x_min', 'x_max', 'z_min', 'z_max', 'y_min', 'y_max'];
    if (need.some(n => col(n) < 0)) return { hoehlen: [], fehler: tr('Das ist keine Höhlen-CSV – es fehlen die Spalten x_min … y_max.') };
    const get = (r, n) => (col(n) >= 0 ? String(r[col(n)] ?? '').trim() : '');
    const int = (r, n) => Math.round(Number(get(r, n)));
    const hoehlen = [];
    for (const r of rows.slice(1)) {
        const h = {
            nr: int(r, 'nr') || hoehlen.length + 1,
            dim: get(r, 'dimension') || 'minecraft:overworld',
            x1: int(r, 'x_min'), x2: int(r, 'x_max'), z1: int(r, 'z_min'), z2: int(r, 'z_max'), y1: int(r, 'y_min'), y2: int(r, 'y_max'),
            mitte: { x: int(r, 'mitte_x'), y: int(r, 'mitte_y'), z: int(r, 'mitte_z') },
            volumen: int(r, 'volumen') || 0, flaeche: int(r, 'flaeche') || 0,
            aus: false,
            ebenen: get(r, 'bilder').split(/\s+/).filter(Boolean).map(ebeneAusDatei).filter(Boolean).sort((a, b) => b.y2 - a.y2)
        };
        if ([h.x1, h.x2, h.z1, h.z2, h.y1, h.y2].every(Number.isFinite)) hoehlen.push(h);
    }
    return { hoehlen, fehler: hoehlen.length ? null : tr('Keine Höhle mit gültigen Koordinaten gefunden.') };
}

const readAsDataUrl = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

// Großes Bild verkleinern (PNG bleibt PNG, damit Transparenz erhalten bleibt)
async function hoehleBildUrl(blob) {
    if (blob.size <= HOEHLE_MAX_BYTES) return readAsDataUrl(blob);
    const url = URL.createObjectURL(blob);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    URL.revokeObjectURL(url);
    let scale = Math.sqrt(HOEHLE_MAX_BYTES / blob.size);
    for (let n = 0; n < 6; n++, scale *= 0.75) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const data = c.toDataURL('image/png');
        if (data.length * 0.75 <= HOEHLE_MAX_BYTES) return data;
    }
    return null;
}

// Dateien wählen: CSV + Bilder oder ZIP
function pickHoehlen() {
    const fileIn = h('input', { type: 'file', multiple: true, accept: '.csv,.png,.zip,text/csv,image/png,application/zip', hidden: true, onchange: async ev => {
        const files = [...ev.target.files];
        fileIn.remove();
        if (files.length) await importHoehlen(files);
    } });
    document.body.append(fileIn);
    fileIn.click();
}

async function importHoehlen(files) {
    // alles einsammeln: { name, text?: () => string, blob?: () => Blob }
    const items = [];
    for (const f of files) {
        if (/\.zip$/i.test(f.name)) {
            try {
                for (const z of await Zip.read(f)) {
                    const base = z.name.split('/').pop();
                    items.push({ name: base, bytes: z.bytes });
                }
            } catch { toast(tr`${f.name} ließ sich nicht entpacken.`); return; }
        } else items.push({ name: f.name, bytes: async () => new Uint8Array(await f.arrayBuffer()) });
    }
    const csvs = items.filter(i => /\.csv$/i.test(i.name));
    const csv = csvs.find(i => /hoehle/i.test(i.name)) || csvs[0];
    if (!csv) { toast(tr('Keine Höhlen-CSV dabei – wähle die …_hoehlen.csv zusammen mit den Bildern aus.')); return; }
    const { hoehlen, fehler } = parseHoehlen(new TextDecoder().decode(await csv.bytes()));
    if (fehler) { toast(fehler); return; }
    // Bilder zuordnen
    const pngs = new Map(items.filter(i => /\.png$/i.test(i.name)).map(i => [i.name, i]));
    const wanted = hoehlen.flatMap(hh => hh.ebenen.map(e => e.datei));
    let found = 0;
    for (const datei of wanted) {
        const it = pngs.get(datei);
        if (!it) continue;
        const url = await hoehleBildUrl(new Blob([await it.bytes()], { type: 'image/png' }));
        if (!url) continue;
        hoehlenBilder.set(datei, url);
        await MapStore.set(hoehleKey(datei), url);
        found++;
    }
    // Ausgeblendete Höhlen bleiben ausgeblendet (gleiche Nummer und gleicher Rahmen)
    const alt = state.welt.hoehlen || [];
    const same = (a, b) => a.nr === b.nr && a.x1 === b.x1 && a.z1 === b.z1 && a.dim === b.dim;
    for (const hh of hoehlen) hh.aus = !!alt.find(a => same(a, hh))?.aus;
    // Höhlen anderer Dimensionen behalten, diese ersetzen
    const dims = new Set(hoehlen.map(hh => hh.dim));
    state.welt.hoehlen = [...alt.filter(a => !dims.has(a.dim)), ...hoehlen];
    saveState();
    mapUI.layers.hoehlen = true;
    mapUI.dim = hoehlen[0].dim;
    mapUI.vb = null;
    showView('map');
    toast(tr`${hoehlen.length} Höhlen importiert – ${found} von ${wanted.length} Bildern` + (found < wanted.length ? tr(' (fehlende Bilder: zusammen mit der CSV auswählen)') : ''));
}

// Beim Start: Bilder aus IndexedDB holen
async function loadHoehlenBilder() {
    for (const hh of state.welt.hoehlen || []) for (const e of hh.ebenen) {
        if (hoehlenBilder.has(e.datei)) continue;
        const url = await MapStore.get(hoehleKey(e.datei));
        if (url) hoehlenBilder.set(e.datei, url);
    }
    if (currentView() === 'map') drawMap();
}

// Projektdatei: Bilder einbetten bzw. beim Laden in IndexedDB ablegen
function hoehlenForFile() {
    return (state.welt.hoehlen || []).map(hh => ({ ...hh, ebenen: hh.ebenen.map(e => ({ ...e, bild: hoehlenBilder.get(e.datei) || undefined })) }));
}
function hoehlenFromFile(list) {
    return (Array.isArray(list) ? list : []).filter(hh => hh && Number.isFinite(+hh.x1)).map(hh => ({
        ...hh, aus: !!hh.aus,
        ebenen: (Array.isArray(hh.ebenen) ? hh.ebenen : []).map(e => {
            if (e.bild) { hoehlenBilder.set(e.datei, e.bild); MapStore.set(hoehleKey(e.datei), e.bild); }
            const { bild, ...rest } = e;
            return rest;
        })
    }));
}

// Ebene, die am besten zum Y-Bereich passt (größte Überdeckung), oder null
function bestEbene(hh, y1, y2) {
    let best = null, bestN = 0;
    for (const e of hh.ebenen) {
        const n = Math.min(e.y2, y2) - Math.max(e.y1, y1) + 1;
        if (n > bestN) { best = e; bestN = n; }
    }
    return best;
}
const yOverlap = (a1, a2, b1, b2) => Math.min(a2, b2) >= Math.max(a1, b1);
