'use strict';

/* =====================================================================
 * Weltmodell: die Welt blockgenau aus dem Welt-Export des Panels
 *
 * Das Panel (Export → Welt für den Datapack-Generator) schreibt eine ZIP welt_<Welt>_<Zeit>.zip:
 *   modell.json          art „weltmodell“, Bereich x1 z1 x2 z2 (x2/z2 ausschließlich), y_min, y_max, kachel (128), kacheln
 *   palette.json         [{ id, klasse, farbe: [r, g, b], zustand? }] – Eintrag 0 ist Luft
 *   kacheln/<tx>_<tz>.bin 128 × 128 Säulen (Zeile für Zeile: z, dann x). Je Säule uint16 Anzahl Läufe, dann je Lauf
 *                        uint16 Länge und uint16 Palette-Index, von y_min aufwärts, little-endian. Anzahl 0 = keine Daten.
 *   loot.csv             Loot-Stellen (wie der CSV-Export)
 *   entities.json        alle Entities mit SNBT (für den Mob-Plan)
 *   biome.json, biome/…  Biome in Zellen von 4 Blöcken (optional, siehe welt/biome.js)
 * Genaue Beschreibung: docs/PANEL-SCHNITTSTELLE.md.
 *
 * Im Speicher bleibt jede Kachel als Uint16Array mit einem Verzeichnis der Säulenanfänge. Die ZIP selbst liegt in
 * IndexedDB und – Base64 – in der Projektdatei, damit Mitspieler alles in einer Datei bekommen.
 *
 * Höhenschnitt (wie der Höhlenmodus von Kartenmods): Ab der Schnitthöhe nach unten wird der erste Boden gesucht –
 * ein Block, auf dem man stehen kann, mit einem freien Block darüber. Was überdacht ist (Höhlen, Räume), wird etwas
 * dunkler; Boden, der tiefer als „Tiefe“ unter dem Schnitt liegt, verschwindet im Dunkeln (Fels).
 * ===================================================================== */

const WM_KLASSEN = ['luft', 'fest', 'fluessig', 'laub', 'glas', 'deko', 'halb', 'hoch', 'tuer', 'leiter'];
const WK = Object.fromEntries(WM_KLASSEN.map((k, i) => [k, i]));
// frei: man kann hindurchgehen (Luft, Gras, Türen, Leitern, Wasser) · fest: man kann darauf stehen
const WM_FREI = Uint8Array.from(WM_KLASSEN, k => (['luft', 'fluessig', 'deko', 'tuer', 'leiter'].includes(k) ? 1 : 0));
const WM_WASSER = [50, 80, 210], WM_LAVA = [214, 96, 24];   // Farben der Flüssigkeiten auf der Karte

let weltModell = null;          // Weltmodell im Speicher (oder null)
let weltModellBytes = null;     // die ZIP (Uint8Array) – für Projektdatei und IndexedDB
let weltEntities = [];          // entities.json
let wmLaedt = false;            // beim Start: Welt gehört zum Projekt, ist aber noch nicht gelesen

class Weltmodell {
    constructor(info, palette, kacheln) {
        this.info = info;
        this.x1 = +info.x1; this.z1 = +info.z1; this.x2 = +info.x2; this.z2 = +info.z2;
        this.yMin = +info.y_min; this.yMax = +info.y_max;
        this.W = this.x2 - this.x1; this.H = this.z2 - this.z1;
        this.T = +info.kachel || 128;
        this.palette = palette;
        this.palK = Uint8Array.from(palette, p => Math.max(0, WM_KLASSEN.indexOf(p.klasse)));
        this.palLava = Uint8Array.from(palette, p => (p.id === 'minecraft:lava' ? 1 : 0));   // gleiche Klasse wie Wasser
        this.palRGB = new Uint8Array(palette.length * 3);
        palette.forEach((p, i) => { const f = Array.isArray(p.farbe) ? p.farbe : [128, 128, 128]; this.palRGB.set([f[0] | 0, f[1] | 0, f[2] | 0], i * 3); });
        this.kacheln = kacheln;   // Map „tx_tz“ → { d: Uint16Array, off: Uint32Array }
        this.cache = new Map();
        this.biome = null;        // BiomDaten (welt/biome.js), wenn der Export sie enthält
    }
    // Säule an (x, z): [Daten, Anfang] oder null
    saeule(x, z) {
        x = Math.floor(x); z = Math.floor(z);
        if (x < this.x1 || z < this.z1 || x >= this.x2 || z >= this.z2) return null;
        const tx = Math.floor(x / this.T), tz = Math.floor(z / this.T);
        const k = this.kacheln.get(`${tx}_${tz}`);
        if (!k) return null;
        const o = k.off[(z - tz * this.T) * this.T + (x - tx * this.T)];
        return k.d[o] ? [k.d, o] : null;
    }
    // Palette-Index des Blocks (x, y, z); -1 ohne Daten
    block(x, y, z) {
        const s = this.saeule(x, z);
        if (!s) return -1;
        const [d, o] = s;
        let yy = this.yMin;
        for (let r = 0, n = d[o]; r < n; r++) {
            yy += d[o + 1 + 2 * r];
            if (y < yy) return d[o + 2 + 2 * r];
        }
        return 0;
    }
    klasse(i) { return i < 0 ? -1 : this.palK[i]; }
    frei(i) { return i <= 0 || WM_FREI[this.palK[i]] === 1; }
}

/* ---------- Kachel lesen ---------- */
function wmKachel(bytes, T = 128) {
    // ausgerichtete Kopie, falls die Bytes mitten in einem Puffer beginnen
    const buf = bytes.byteOffset % 2 ? bytes.slice() : bytes;
    const d = new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength >> 1);
    if (new Uint8Array(new Uint16Array([1]).buffer)[0] !== 1) for (let i = 0; i < d.length; i++) d[i] = (d[i] >> 8) | ((d[i] & 255) << 8);
    const off = new Uint32Array(T * T);
    let p = 0;
    for (let i = 0; i < T * T; i++) {
        if (p >= d.length) throw new Error('Kachel zu kurz');
        off[i] = p;
        p += 1 + 2 * d[p];
    }
    return { d, off };
}

/* ---------- ZIP lesen ---------- */
// bytes: Uint8Array der ZIP → { modell, entities, lootCsv }
async function wmLesen(bytes) {
    const files = await Zip.read({ arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
    const byName = new Map(files.map(f => [f.name, f]));
    const text = async n => (byName.has(n) ? new TextDecoder().decode(await byName.get(n).bytes()) : null);
    const info = JSON.parse(await text('modell.json') || 'null');
    if (!info || info.art !== 'weltmodell') throw new Error(tr('Das ist kein Welt-Export des Panels (modell.json fehlt).'));
    if (+info.format !== 1) throw new Error(tr`Unbekanntes Format ${info.format} – Generator aktualisieren.`);
    const palette = JSON.parse(await text('palette.json') || '[]');
    const kacheln = new Map();
    for (const k of info.kacheln || []) {
        const f = byName.get(`kacheln/${k}.bin`);
        if (f) kacheln.set(k, wmKachel(await f.bytes(), +info.kachel || 128));
    }
    let entities = [];
    try { entities = JSON.parse(await text('entities.json') || '[]'); } catch { entities = []; }
    const modell = new Weltmodell(info, palette, kacheln);
    modell.biome = await biomDatenLesen(modell, byName);
    return { modell, entities: Array.isArray(entities) ? entities : [], lootCsv: await text('loot.csv') };
}

// Kurzinfo fürs Projekt (state.welt.modell) – die Daten selbst liegen in IndexedDB bzw. der Projektdatei
const wmMeta = (info, datei = '') => ({
    datei, welt: info.welt || '', x1: +info.x1, z1: +info.z1, x2: +info.x2, z2: +info.z2, y_min: +info.y_min, y_max: +info.y_max,
    chunks: +info.chunks || 0, fehlend: +info.fehlend || 0, loot: +info.loot || 0, entities: +info.entities || 0,
    erstellt: +info.erstellt || 0, weltgrenze: info.weltgrenze || null
});

/* ---------- Base64 (Projektdatei) ---------- */
function wmBase64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
}
function wmVonBase64(text) {
    const s = atob(text);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
}

/* ---------- Boden suchen ---------- */
/* Säule als Läufe von oben nach unten durchgehen. Gibt den obersten Boden y ≤ von zurück (Block, auf dem man steht,
 * darüber kopf freie Blöcke), höchstens bis bis. -Infinity: keiner. */
function wmBoden(m, x, z, von, bis = -Infinity, kopf = 1) {
    const s = m.saeule(x, z);
    if (!s) return null;
    const [d, o] = s;
    const n = d[o];
    // Läufe sammeln (von unten)
    const st = new Int32Array(n), ln = new Uint16Array(n), pi = new Uint16Array(n);
    let y = m.yMin;
    for (let r = 0; r < n; r++) { st[r] = y; ln[r] = d[o + 1 + 2 * r]; pi[r] = d[o + 2 + 2 * r]; y += ln[r]; }
    const top = y;
    // freie Blöcke über dem aktuellen Block (über dem Datenbereich ist alles frei)
    let frei = von + 1 >= top ? kopf : 0;
    if (!frei) { for (let k = 1; k <= kopf; k++) { const b = m.block(x, von + k, z); if (b <= 0 || m.frei(b)) frei++; else break; } }
    for (let r = n - 1; r >= 0; r--) {
        const r1 = st[r], r2 = st[r] + ln[r] - 1;
        if (r1 > von) continue;
        const oben = Math.min(r2, von);
        if (oben < bis) break;
        if (m.frei(pi[r])) { frei += oben - r1 + 1; continue; }
        if (frei >= kopf) return { y: oben, block: pi[r] };
        frei = 0;
    }
    return { y: -Infinity, block: 0 };
}

// Gelände: oberster Block, auf dem man stehen kann
const wmGelaende = (m, x, z) => { const b = wmBoden(m, x, z, m.yMax - 1); return b && b.y > -Infinity ? b.y : null; };

// Für Punkte auf der Karte: Y zum Draufstellen (Boden + 1) mit zwei freien Blöcken darüber, ab der Schnitthöhe abwärts
function wmStehY(m, x, z, schnitt = null) {
    const von = schnitt == null ? m.yMax - 1 : schnitt;
    const b = wmBoden(m, x, z, von, m.yMin, 2);
    return b && b.y > -Infinity ? b.y + 1 : null;
}

/* ---------- Bild eines Höhenschnitts ---------- */
const WM_OHNE = -32768;   // bodenY: hier ist kein Boden zu sehen (Fels, zu tief oder keine Daten)
/* opts: { schnitt: Y oder null (Oberfläche), tiefe: Blöcke }. Ergebnis: RGBA, 1 Pixel je Block (W × H), Alpha 0 ohne Daten;
 * dazu bodenY: Höhe des Bodenblocks je Pixel, innen: 1 = darüber ist ein Dach oder Fels, lava: 1 = Lava (undurchsichtig, leuchtet).
 * Läuft in einem Durchgang über alle Säulen der Kacheln; etwa 30–80 ms für 1000 × 1000 Blöcke. */
function wmBild(m, opts = {}) {
    const ober = opts.schnitt == null;
    const c = ober ? m.yMax - 1 : Math.max(m.yMin, Math.min(m.yMax - 1, opts.schnitt | 0));
    const tiefe = ober ? 1e9 : Math.max(1, opts.tiefe || 16);
    const W = m.W, H = m.H, T = m.T;
    const px = new Uint8ClampedArray(W * H * 4);
    const bodenY = new Int16Array(W * H).fill(WM_OHNE), innen = new Uint8Array(W * H), lava = new Uint8Array(W * H);
    const st = new Int32Array(1024), ln = new Uint16Array(1024), pi = new Uint16Array(1024);
    const K = m.palK, RGB = m.palRGB, FREI = WM_FREI, LAVA = m.palLava;
    const FLUESSIG = WK.fluessig, DEKO = WK.deko, NIX = -1e9, yMin = m.yMin, x1 = m.x1, z1 = m.z1, x2 = m.x2, z2 = m.z2;
    for (const [key, k] of m.kacheln) {
        const [tx, tz] = key.split('_').map(Number);
        const d = k.d;
        for (let lz = 0; lz < T; lz++) {
            const z = tz * T + lz;
            if (z < z1 || z >= z2) continue;
            for (let lx = 0; lx < T; lx++) {
                const x = tx * T + lx;
                if (x < x1 || x >= x2) continue;
                const o = k.off[lz * T + lx];
                const n = d[o];
                if (!n) continue;
                let y = yMin;
                for (let r = 0; r < n; r++) { st[r] = y; ln[r] = d[o + 1 + 2 * r]; pi[r] = d[o + 2 + 2 * r]; y += ln[r]; }
                // oberster Block, der nicht frei ist (darüber Himmel)
                let dach = NIX;
                for (let r = n - 1; r >= 0; r--) if (pi[r] && !FREI[K[pi[r]]]) { dach = st[r] + ln[r] - 1; break; }
                // Boden ab c abwärts
                let frei = c + 1 >= y ? 1 : 0, boden = NIX, bp = 0, wasser = 0, spiegel = NIX, istLava = 0, deko = 0, fels = 0;
                if (!frei) for (let r = 0; r < n; r++) if (c + 1 >= st[r] && c + 1 < st[r] + ln[r]) { frei = !pi[r] || FREI[K[pi[r]]] ? 1 : 0; break; }
                for (let r = n - 1; r >= 0; r--) {
                    const r1 = st[r];
                    if (r1 > c) continue;
                    const r2 = r1 + ln[r] - 1, oben = r2 < c ? r2 : c;
                    const p = pi[r];
                    if (!p || FREI[K[p]]) {
                        if (p && K[p] === FLUESSIG) {
                            if (spiegel === NIX) { spiegel = oben; istLava = LAVA[p]; }   // die oberste Flüssigkeit sieht man
                            wasser += oben - r1 + 1;
                        }
                        deko = p && K[p] === DEKO ? p : 0;   // der letzte freie Lauf liegt direkt auf dem Boden
                        frei = 1;
                        continue;
                    }
                    if (oben === c && !frei) fels = p;
                    if (frei) { boden = oben; bp = p; break; }
                }
                const i = (z - z1) * W + (x - x1), q = i * 4;
                const offen = boden >= dach;   // nichts über dem Boden: Himmel
                if (istLava && (ober || spiegel >= dach || c - spiegel <= tiefe)) {
                    // Lava: Man sieht nur ihre Oberfläche, und sie leuchtet auch in Höhlen
                    const f = ober ? 1 : 1 - 0.2 * Math.min(1, (c - spiegel) / tiefe);
                    px[q] = WM_LAVA[0] * f; px[q + 1] = WM_LAVA[1] * f; px[q + 2] = WM_LAVA[2] * f; px[q + 3] = 255;
                    lava[i] = 1;
                    innen[i] = spiegel >= dach ? 0 : 1;
                    if (boden !== NIX && (offen || c - boden <= tiefe)) bodenY[i] = boden;
                    continue;
                }
                if (boden === NIX || (!offen && c - boden > tiefe)) {
                    // kein Boden in Reichweite: Fels (dunkelgrau – zusammengefasste Läufe tragen nur die Farbe ihres obersten Blocks) oder tiefe Luft
                    if (fels) { px[q] = 34; px[q + 1] = 33; px[q + 2] = 37; }
                    else { px[q] = 9; px[q + 1] = 9; px[q + 2] = 14; }
                    px[q + 3] = 255;
                    continue;
                }
                bodenY[i] = boden;
                innen[i] = offen ? 0 : 1;
                let R = RGB[bp * 3], G = RGB[bp * 3 + 1], B = RGB[bp * 3 + 2];
                if (deko) { R = R * 0.6 + RGB[deko * 3] * 0.4; G = G * 0.6 + RGB[deko * 3 + 1] * 0.4; B = B * 0.6 + RGB[deko * 3 + 2] * 0.4; }
                if (wasser) { const a = Math.min(0.75, 0.35 + wasser * 0.06); R = R * (1 - a) + WM_WASSER[0] * a; G = G * (1 - a) + WM_WASSER[1] * a; B = B * (1 - a) + WM_WASSER[2] * a; }
                let f = 1;
                if (!ober) {
                    const tief = Math.max(0, c - boden - 1);
                    f = offen ? (tief > 28.8 ? 0.55 : 1 - tief / 64) : 0.96 * (1 - 0.5 * (tief > tiefe ? 1 : tief / tiefe));
                }
                px[q] = R * f; px[q + 1] = G * f; px[q + 2] = B * f; px[q + 3] = 255;
            }
        }
    }
    // Relief wie auf Karten im Spiel: höher als der Nachbar im Norden heller, tiefer dunkler
    for (let zz = 1; zz < H; zz++) for (let xx = 0; xx < W; xx++) {
        const i = zz * W + xx, a = bodenY[i], b = bodenY[i - W];
        if (a === WM_OHNE || b === WM_OHNE || a === b || lava[i]) continue;
        const f = a > b ? 1.1 : 0.86, q = i * 4;
        px[q] *= f; px[q + 1] *= f; px[q + 2] *= f;
    }
    return { px, W, H, x1: m.x1, z1: m.z1, bodenY, innen, lava };
}

// Gemerktes Bild je Schnitt (die letzten paar)
function wmBildCache(m, schnitt, tiefe) {
    const key = schnitt == null ? 'ober' : `${schnitt}|${tiefe}`;
    let b = m.cache.get(key);
    if (b) { m.cache.delete(key); m.cache.set(key, b); return b; }
    b = wmBild(m, { schnitt, tiefe });
    m.cache.set(key, b);
    while (m.cache.size > 6) m.cache.delete(m.cache.keys().next().value);
    return b;
}

/* ---------- Was ist an (x, z)? (für die Anzeige unter der Maus) ---------- */
function wmInfo(m, x, z, schnitt = null) {
    const s = m.saeule(x, z);
    if (!s) return null;
    const gel = wmGelaende(m, x, z);
    const out = { gelaende: gel, boden: null, block: '', fels: false };
    const c = schnitt == null ? m.yMax - 1 : schnitt;
    const hier = m.block(x, c, z);
    const ueber = m.block(x, c + 1, z);
    if (schnitt != null && hier > 0 && !m.frei(hier) && ueber > 0 && !m.frei(ueber)) out.fels = true;
    const b = wmBoden(m, x, z, c, m.yMin, 1);
    if (b && b.y > -Infinity) { out.boden = b.y; out.block = m.palette[b.block]?.id || ''; }
    return out;
}

/* ---------- Speicher (IndexedDB) ---------- */
const WeltStore = (() => {
    let dbp = null;
    const db = () => dbp || (dbp = new Promise((res, rej) => {
        const r = indexedDB.open('mctools-welt', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('daten');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
    }));
    const tx = async (mode, fn) => {
        const d = await db();
        return new Promise((res, rej) => {
            const t = d.transaction('daten', mode);
            const req = fn(t.objectStore('daten'));
            t.oncomplete = () => res(req?.result);
            t.onerror = () => rej(t.error);
        });
    };
    return {
        get: k => tx('readonly', s => s.get(k)).catch(() => null),
        set: (k, v) => tx('readwrite', s => s.put(v, k)).catch(() => null),
        del: k => tx('readwrite', s => s.delete(k)).catch(() => null)
    };
})();

/* ---------- Übernehmen ---------- */
// Gelesene ZIP ins Projekt übernehmen: Modell, Entities und – abgeglichen – die Loot-Stellen
function wmUebernehmen(bytes, gelesen, datei = '') {
    const vorher = weltEntities;
    weltModell = gelesen.modell;
    weltModellBytes = bytes;
    weltEntities = gelesen.entities;
    const w = state.welt;
    w.modell = wmMeta(gelesen.modell.info, datei);
    let loot = null;
    if (gelesen.lootCsv) {
        const { stellen } = Csv.lootStellen(gelesen.lootCsv);
        // Der Export enthält nur die Oberwelt in seinem Bereich: Was außerhalb steht, fehlt nicht
        const m = gelesen.modell, drin = s => s.dimension === 'minecraft:overworld' && !!m.saeule(s.x, s.z);
        loot = Csv.merge(w.lootStellen, stellen, s => (w.gruppenVorgabe || {})[spotArt(s)] || '', drin);
        w.lootStellen = loot.stellen;
        lageMerken(vorher);
    }
    return loot;
}

// Datei wählen (welt_*.zip aus dem Panel)
function pickWeltExport() {
    const fileIn = h('input', { type: 'file', accept: '.zip,application/zip', hidden: true, onchange: async ev => {
        const f = ev.target.files[0];
        fileIn.remove();
        if (f) await importWeltExport(f);
    } });
    document.body.append(fileIn);
    fileIn.click();
}

async function importWeltExport(file) {
    let bytes, gelesen;
    try {
        bytes = new Uint8Array(await file.arrayBuffer());
        gelesen = await wmLesen(bytes);
    } catch (e) {
        toast(tr`${file.name} ließ sich nicht lesen: ${e.message || e}`);
        return;
    }
    const loot = wmUebernehmen(bytes, gelesen, file.name);
    await WeltStore.set('zip', bytes);
    if (typeof zonenPlaetzeAlle === 'function') zonenPlaetzeAlle(true);
    saveState();
    if (typeof mapUI !== 'undefined') Object.assign(mapUI, { vb: null, stufe: 0, dim: 'minecraft:overworld' });
    showView('map');
    const m = state.welt.modell;
    toast(tr`Welt geladen: X ${m.x1} … ${m.x2}, Z ${m.z1} … ${m.z2}, ${m.chunks} Chunks, ${weltEntities.length} Entities`
        + (loot ? ' · ' + tr`Loot-Stellen: ${loot.bekannt} bekannt, ${loot.neu} neu, ${loot.weg} verschwunden` : ''));
    if (loot) fehlendeNachImport(loot);
}

// Welt aus dem Projekt entfernen
async function wmEntfernen() {
    weltModell = null; weltModellBytes = null; weltEntities = [];
    state.welt.modell = null;
    await WeltStore.del('zip');
}

// Das Modell kommt nach dem Seitenaufbau an: was Mobs zählt oder die Welt zeigt, neu zeichnen
function weltDaNeuZeichnen() {
    if (typeof currentView !== 'function') return;
    if (typeof mapUI !== 'undefined') mapUI.vb = null;   // der Ausschnitt war noch ohne Welt berechnet
    if (['map', 'tags', 'assembly'].includes(currentView())) viewRenderers[currentView()]?.();
    renderKopf();
}

// Beim Start: Modell aus IndexedDB laden
async function initWeltModell() {
    if (!state.welt.modell) return;
    wmLaedt = true;
    try {
        const bytes = await WeltStore.get('zip');
        if (!bytes) return;
        const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        const g = await wmLesen(u8);
        weltModell = g.modell; weltModellBytes = u8; weltEntities = g.entities;
    } catch { weltModell = null; } finally { wmLaedt = false; }
    weltDaNeuZeichnen();
}

// Projektdatei: ZIP einbetten bzw. beim Öffnen übernehmen
const wmFuerDatei = () => (weltModellBytes ? wmBase64(weltModellBytes) : undefined);
async function wmAusDatei(base64) {
    if (!base64) { await wmEntfernen(); return; }
    try {
        const bytes = wmVonBase64(base64);
        const g = await wmLesen(bytes);
        weltModell = g.modell; weltModellBytes = bytes; weltEntities = g.entities;
        await WeltStore.set('zip', bytes);
        if (typeof zonenPlaetzeAlle === 'function') zonenPlaetzeAlle();
    } catch { weltModell = null; }
    weltDaNeuZeichnen();
}
