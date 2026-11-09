'use strict';

/* =====================================================================
 * Karte: Kartenbilder
 *
 * 1. Karten-Export des Panels (Reiter Export → Karte mit Ebenen, siehe docs/PANEL-SCHNITTSTELLE.md):
 *    ZIP mit karte.json, 00_oberflaeche.png und gleich dicken Schichten NN_y<oben>_bis_y<unten>.png.
 *    Jedes PNG trägt seine Koordinaten im iTXt-Block „minecraft-bounds“ – Einpassen entfällt, auch ein
 *    einzelnes PNG aus der ZIP landet richtig.
 *    state.welt.kartenExport = { <dimension>: { x1, z1, x2, z2, ppb, hoehe?, ebenen: [{ datei, name, ebene, y_oben, y_unten,
 *    transparent?, boden? }] } } (x2/z2 ausschließlich). Neuere Exporte: Schichten als RGBA („transparent“ – Alpha 0 = über
 *    dem Gelände), dazu Höhenkarten (hoehe.png = Geländehöhe, NN_…_boden.png = Boden-Y der Schicht; 1 Pixel je Block,
 *    Y = R·256 + G − 2048, Blau = Art). Höhenkarten werden unverändert gespeichert (verkleinern/glätten verfälscht die Werte).
 *    Alle Bilder liegen in IndexedDB („ebene:<dim>|<datei>“) und in der Projektdatei.
 * 2. Ein anderes Bild ohne Koordinaten (z. B. aus Xaero's World Map) wird über zwei Punkte eingepasst
 *    (Oberwelt, state.welt.karte, Bild in karteBild).
 * Der Planer steht in karte/karte.js.
 * ===================================================================== */

/* ---------- Bild speichern (IndexedDB) ---------- */
const MapStore = (() => {
    let dbp = null;
    const db = () => dbp || (dbp = new Promise((res, rej) => {
        const r = indexedDB.open('mctools-karte', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('bilder');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
    }));
    const tx = async (mode, fn) => {
        const d = await db();
        return new Promise((res, rej) => {
            const t = d.transaction('bilder', mode);
            const req = fn(t.objectStore('bilder'));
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
let karteBild = null;            // data:-URL des Kartenbilds (nur im Speicher und in IndexedDB)
const MAP_MAX_BYTES = 2 * 1024 * 1024;

// Bild verkleinern, bis es (als WebP/JPEG) höchstens etwa 2 MB groß ist; alpha: Transparenz behalten (PNG statt JPEG)
async function shrinkImage(file, alpha = false) {
    try { const r = await shrinkPngFast(file, alpha); if (r) return r; } catch { /* langsamer Weg */ }
    return shrinkImageSlow(file, alpha);
}
// Schneller Weg für PNGs (Karten-Export): Dekodieren und Verkleinern in einem Schritt außerhalb des Hauptthreads
async function shrinkPngFast(file, alpha) {
    if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function') return null;
    const head = new Uint8Array(await file.slice(0, 24).arrayBuffer());
    if (head[0] !== 0x89 || head[1] !== 0x50) return null;
    const dv = new DataView(head.buffer);
    const W = dv.getUint32(16), H = dv.getUint32(20);
    let scale = Math.min(1, 4096 / Math.max(W, H));
    for (let tries = 0; tries < 8; tries++) {
        const w = Math.max(1, Math.round(W * scale)), h = Math.max(1, Math.round(H * scale));
        const bmp = await createImageBitmap(file, scale < 1 ? { resizeWidth: w, resizeHeight: h, resizeQuality: 'pixelated' } : {});
        const c = new OffscreenCanvas(w, h);
        c.getContext('2d').drawImage(bmp, 0, 0);
        bmp.close?.();
        let blob = await c.convertToBlob({ type: 'image/webp', quality: 0.85 });
        if (blob.type !== 'image/webp') blob = alpha ? await c.convertToBlob({ type: 'image/png' }) : await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
        if (blob.size <= MAP_MAX_BYTES) {
            const data = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
            return { data, w, h, scale };
        }
        scale *= 0.75;
    }
    throw new Error('zu groß');
}
async function shrinkImageSlow(file, alpha = false) {
    const url = URL.createObjectURL(file);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    URL.revokeObjectURL(url);
    let scale = Math.min(1, 4096 / Math.max(img.naturalWidth, img.naturalHeight));
    for (let tries = 0; tries < 8; tries++) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const g = c.getContext('2d');
        g.imageSmoothingEnabled = scale < 1;
        g.drawImage(img, 0, 0, c.width, c.height);
        let data = c.toDataURL('image/webp', 0.85);
        if (!data.startsWith('data:image/webp')) data = alpha ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.85);
        if (data.length * 0.75 <= MAP_MAX_BYTES) return { data, w: c.width, h: c.height, scale };
        scale *= 0.75;
    }
    throw new Error('zu groß');
}

/* ---------- Umrechnung Bild ↔ Welt ---------- */
// karte = { w, h, punktA: { px, py, x, z }, punktB: { … } } → Welt-Rechteck des Bildes oder null
function mapFit(k) {
    if (!k || !k.punktA || !k.punktB) return null;
    const A = k.punktA, B = k.punktB;
    let ax = (B.px - A.px) !== 0 && (B.x - A.x) !== 0 ? (B.px - A.px) / (B.x - A.x) : null;   // Pixel je Block
    let az = (B.py - A.py) !== 0 && (B.z - A.z) !== 0 ? (B.py - A.py) / (B.z - A.z) : null;
    if (ax == null && az == null) return null;
    if (ax == null) ax = az;
    if (az == null) az = ax;
    if (ax <= 0 || az <= 0) return null;   // Karten sind nach Norden ausgerichtet
    const x0 = A.x - A.px / ax, z0 = A.z - A.py / az;
    return { x: x0, z: z0, w: k.w / ax, h: k.h / az, ax, az };
}

// Bild ohne Koordinaten: als Oberwelt-Bild übernehmen und über zwei Punkte einpassen
async function importLegacyImage(f) {
    try {
        const r = await shrinkImage(f);
        karteBild = r.data;
        await MapStore.set('karte', r.data);
        const old = state.welt.karte;
        // Wurde dasselbe Bild nur neu geladen (gleiche Größe), bleiben die Passpunkte
        state.welt.karte = old && old.w === r.w && old.h === r.h ? { ...old, hatBild: true } : { w: r.w, h: r.h, punktA: null, punktB: null, hatBild: true };
        mapUI.vb = null;
        mapUI.fitStep = state.welt.karte.punktA && state.welt.karte.punktB ? 0 : 1;
        mapUI.dim = 'minecraft:overworld';
        mapUI.stufe = 0;
        saveState();
        showView('map');
        toast(r.scale < 1 ? tr`Kartenbild geladen (verkleinert auf ${r.w} × ${r.h} Pixel)` : tr('Kartenbild geladen'));
    } catch {
        toast(tr('Das Bild ließ sich nicht laden.'));
    }
}

/* ---------- Karten-Export des Panels ---------- */
const ebenenBilder = new Map();   // „<dim>|<datei>“ → data:-URL

/* Schicht über der Oberfläche: Pixel „kein Boden in der Schicht“ (14, 14, 20, siehe docs/PANEL-SCHNITTSTELLE.md)
 * werden durchsichtig – dort sieht man die Oberfläche darunter. Fels (grau) und offene Räume (Höhlen, Keller,
 * Gebäude) bleiben. Einmal je Bild berechnet (Toleranz wegen der verlustbehafteten Verkleinerung), als Blob-URL gemerkt. */
const KEIN_BODEN = [14, 14, 20];
const schichtFrei = new Map();   // „<dim>|<datei>“ → { src, url }
function schichtDurchsichtig(dim, datei, src, fertig) {
    const key = `${dim}|${datei}`;
    const alt = schichtFrei.get(key);
    if (alt && alt.src === src) return alt.url;   // null, solange es noch rechnet
    if (alt?.url) URL.revokeObjectURL(alt.url);
    const eintrag = { src, url: null };
    schichtFrei.set(key, eintrag);
    const img = new Image();
    img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height);
        const p = d.data, [r0, g0, b0] = KEIN_BODEN;
        for (let i = 0; i < p.length; i += 4) {
            if (Math.abs(p[i] - r0) <= 6 && Math.abs(p[i + 1] - g0) <= 6 && Math.abs(p[i + 2] - b0) <= 6) p[i + 3] = 0;
        }
        g.putImageData(d, 0, 0);
        c.toBlob(b => {
            if (schichtFrei.get(key) !== eintrag || !b) return;
            eintrag.url = URL.createObjectURL(b);
            fertig();
        }, 'image/png');
    };
    img.src = src;
    return null;
}
const ebeneKey = (dim, datei) => `ebene:${dim}|${datei}`;
// Alle Dateien eines Exports (Bilder und Höhenkarten)
const exportDateien = d => [...(d.hoehe ? [d.hoehe] : []), ...d.ebenen.flatMap(e => [e.datei, ...(e.boden ? [e.boden] : [])])];
const bytesToDataUrl = bytes => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(new Blob([bytes], { type: 'image/png' })); });

/* Licht in einer Schicht (nur mit Höhenkarten): Liegt der Boden unter dem Gelände (etwas darüber) oder ist dort Fels
 * bzw. Höhlenluft, wird die Stelle abgedunkelt; unter freiem Himmel bleibt sie hell. Ergebnis: Maske mit 1 Pixel je
 * Block (schwarz, halb durchsichtig), als Blob-URL gemerkt. */
const SCHATTEN = 100;   // Deckkraft der Abdunkelung (0–255): etwa 40 % Schwarz
const schattenCache = new Map();   // „<dim>|<boden>“ → { src, url }
const ladeBild = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
function pixelDaten(img) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    return g.getImageData(0, 0, c.width, c.height);
}
/* Höhlenluft (Boden-Karte Blau 128: Luft ohne Boden, unter dem Gelände) zeigt sonst nur Schwarz. Stattdessen
 * schaut die Karte nach unten durch: je Block die nächste tiefere Schicht, die dort Boden oder Fels hat, und
 * übernimmt deren Pixel. Je Schicht einmal zusammengesetzt und als Blob-URL gemerkt. */
const durchblickCache = new Map();   // „<dim>|<datei>“ → { src, url }
function schichtDurchblick(dim, e, fertig) {
    const d = (state.welt.kartenExport || {})[dim];
    const src = ebenenBilder.get(`${dim}|${e.datei}`);
    if (!d || !src || !e.boden || !ebenenBilder.get(`${dim}|${e.boden}`)) return null;
    const key = `${dim}|${e.datei}`;
    const alt = durchblickCache.get(key);
    if (alt && alt.src === src) return alt.url;   // null: rechnet noch oder nichts zu tun (dann bleibt das Original)
    if (alt?.url) URL.revokeObjectURL(alt.url);
    const eintrag = { src, url: null };
    durchblickCache.set(key, eintrag);
    (async () => {
        const schichten = d.ebenen.filter(x => x.ebene === 'schicht');
        const tiefer = schichten.slice(schichten.findIndex(x => x.datei === e.datei));
        const boden = await pixelDaten(await ladeBild(ebenenBilder.get(`${dim}|${e.boden}`)));
        const bw = boden.width, bh = boden.height, n = bw * bh;
        // je Block die Schicht, aus der das Pixel kommt (0 = diese Schicht)
        const quelle = new Uint8Array(n);
        let offen = [];
        for (let k = 0; k < n; k++) if (boden.data[k * 4 + 2] === 128) offen.push(k);
        if (!offen.length) return;
        for (let t = 1; t < tiefer.length && offen.length && t < 255; t++) {
            const bsrc = tiefer[t].boden && ebenenBilder.get(`${dim}|${tiefer[t].boden}`);
            if (!bsrc || !ebenenBilder.get(`${dim}|${tiefer[t].datei}`)) break;
            const b = await pixelDaten(await ladeBild(bsrc));
            if (b.width !== bw || b.height !== bh) break;
            const weiter = [];
            for (const k of offen) {
                const art = b.data[k * 4 + 2];
                if (art === 128) weiter.push(k);              // auch hier nur Luft: noch tiefer schauen
                else if (art === 255 || art === 64) quelle[k] = t;   // Boden oder Fels gefunden
            }
            offen = weiter;
        }
        const benutzt = [...new Set(quelle)].filter(t => t > 0);
        if (!benutzt.length) return;
        const img = await ladeBild(src);
        const W = img.naturalWidth, H = img.naturalHeight;
        const c = document.createElement('canvas'); c.width = W; c.height = H;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H;
        const tg = tmp.getContext('2d');
        const maske = document.createElement('canvas'); maske.width = bw; maske.height = bh;
        const mg = maske.getContext('2d');
        for (const t of benutzt) {
            const md = mg.createImageData(bw, bh);
            for (let k = 0; k < n; k++) if (quelle[k] === t) md.data[k * 4 + 3] = 255;
            mg.putImageData(md, 0, 0);
            tg.globalCompositeOperation = 'source-over';
            tg.clearRect(0, 0, W, H);
            tg.drawImage(await ladeBild(ebenenBilder.get(`${dim}|${tiefer[t].datei}`)), 0, 0, W, H);
            tg.globalCompositeOperation = 'destination-in';
            tg.imageSmoothingEnabled = false;
            tg.drawImage(maske, 0, 0, W, H);
            g.drawImage(tmp, 0, 0);
        }
        c.toBlob(blob => {
            if (durchblickCache.get(key) !== eintrag || !blob) return;
            eintrag.url = URL.createObjectURL(blob);
            fertig();
        }, 'image/webp', 0.9);
    })().catch(() => {});
    return null;
}

/* Höhen ablesen (Höhenkarten aus dem Export, 1 Pixel je Block, Y = R·256 + G − 2048, Blau = Art) */
const hoehenDaten = new Map();   // „<dim>|<datei>“ → { src, data, p }
function hoehenKarte(dim, datei) {
    const src = datei && ebenenBilder.get(`${dim}|${datei}`);
    if (!src) return Promise.resolve(null);
    const key = `${dim}|${datei}`;
    let e = hoehenDaten.get(key);
    if (!e || e.src !== src) {
        e = { src, data: null };
        e.p = ladeBild(src).then(i => (e.data = pixelDaten(i))).catch(() => null);
        hoehenDaten.set(key, e);
    }
    return e.data ? Promise.resolve(e.data) : e.p;
}
function hoehenWert(img, d, x, z) {
    const px = Math.floor(x) - d.x1, pz = Math.floor(z) - d.z1;
    if (!img || px < 0 || pz < 0 || px >= img.width || pz >= img.height) return null;
    const i = (pz * img.width + px) * 4, p = img.data;
    return { art: p[i + 2], y: p[i + 2] === 255 ? p[i] * 256 + p[i + 1] - 2048 : null };
}
const hatHoehen = dim => !!(state.welt.kartenExport || {})[dim]?.hoehe;
// Gelände-Y an (x, z) und – in einer Schicht – das Y des Bodens, den man dort sieht (bei Höhlenluft der nächste tiefere,
// über dem Gelände das Gelände). fels: in der Schicht steht dort massiver Fels. null ohne Höhenkarten.
async function hoeheAn(dim, x, z, stufe) {
    const d = (state.welt.kartenExport || {})[dim];
    if (!d?.hoehe) return null;
    const gel = hoehenWert(await hoehenKarte(dim, d.hoehe), d, x, z);
    const out = { gelaende: gel?.y ?? null, boden: null, fels: false };
    if (stufe?.ebene !== 'schicht' || !stufe.datei) return out;
    const schichten = d.ebenen.filter(e => e.ebene === 'schicht');
    for (let i = schichten.findIndex(e => e.datei === stufe.datei); i >= 0 && i < schichten.length; i++) {
        const e = schichten[i];
        const w = e.boden && hoehenWert(await hoehenKarte(dim, e.boden), d, x, z);
        if (!w) break;
        if (w.art === 255) { out.boden = w.y; break; }
        if (w.art === 192) { out.boden = out.gelaende; break; }
        if (w.art === 64) { out.fels = true; break; }
        if (w.art !== 128) break;   // nicht erkundet
    }
    return out;
}

function schichtSchatten(dim, e, fertig) {
    const d = (state.welt.kartenExport || {})[dim];
    const bodenSrc = e.boden && ebenenBilder.get(`${dim}|${e.boden}`);
    const hoeheSrc = d?.hoehe && ebenenBilder.get(`${dim}|${d.hoehe}`);
    if (!bodenSrc || !hoeheSrc) return null;
    const key = `${dim}|${e.boden}`, src = bodenSrc + hoeheSrc.length;
    const alt = schattenCache.get(key);
    if (alt && alt.src === src) return alt.url;
    if (alt?.url) URL.revokeObjectURL(alt.url);
    const eintrag = { src, url: null };
    schattenCache.set(key, eintrag);
    Promise.all([ladeBild(bodenSrc), ladeBild(hoeheSrc)]).then(([bi, hi]) => {
        const b = pixelDaten(bi), hd = pixelDaten(hi).data;
        if (hi.naturalWidth !== bi.naturalWidth || hi.naturalHeight !== bi.naturalHeight) return;
        const p = b.data;
        for (let i = 0; i < p.length; i += 4) {
            const art = p[i + 2];
            let dunkel = art === 64 || art === 128;   // Fels bis zur Unterkante, Höhlenluft ohne Boden
            if (art === 255 && hd[i + 2] === 255) dunkel = p[i] * 256 + p[i + 1] < hd[i] * 256 + hd[i + 1];   // Boden unter dem Gelände
            p[i] = p[i + 1] = p[i + 2] = 0;
            p[i + 3] = dunkel ? SCHATTEN : 0;
        }
        const c = document.createElement('canvas');
        c.width = b.width; c.height = b.height;
        c.getContext('2d').putImageData(b, 0, 0);
        c.toBlob(blob => {
            if (schattenCache.get(key) !== eintrag || !blob) return;
            eintrag.url = URL.createObjectURL(blob);
            fertig();
        }, 'image/png');
    }).catch(() => {});
    return null;
}

// Koordinaten aus einem PNG lesen (iTXt oder tEXt mit Schlüssel „minecraft-bounds“), sonst null
function pngBounds(bytes) {
    if (bytes.length < 16 || bytes[0] !== 0x89 || bytes[1] !== 0x50) return null;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const dec = new TextDecoder();
    for (let p = 8; p + 12 <= bytes.length;) {
        const len = dv.getUint32(p), type = dec.decode(bytes.subarray(p + 4, p + 8));
        if (type === 'IDAT' || type === 'IEND') break;   // Textblöcke stehen beim Panel vor den Bilddaten
        if (type === 'iTXt' || type === 'tEXt') {
            const data = bytes.subarray(p + 8, p + 8 + len);
            const z = data.indexOf(0);
            if (dec.decode(data.subarray(0, z)) === 'minecraft-bounds') {
                let text;
                if (type === 'tEXt') text = data.subarray(z + 1);
                else {
                    // Schlüssel \0 Komprimiert Methode Sprache \0 Übersetzt \0 Text (Panel: unkomprimiert)
                    let q = z + 3;
                    q = data.indexOf(0, q) + 1;
                    q = data.indexOf(0, q) + 1;
                    if (data[z + 1]) return null;
                    text = data.subarray(q);
                }
                try { return JSON.parse(dec.decode(text)); } catch { return null; }
            }
        }
        p += 12 + len;
    }
    return null;
}

const layerFromMeta = (datei, m) => ({
    datei, ebene: m.ebene === 'schicht' ? 'schicht' : 'oberflaeche',
    name: m.name || (m.ebene === 'schicht' ? `Y ${m.y_oben} … ${m.y_unten}` : tr('Oberfläche||Karte')),
    ...(m.ebene === 'schicht' ? { y_oben: Math.max(+m.y_oben, +m.y_unten), y_unten: Math.min(+m.y_oben, +m.y_unten) } : {}),
    ...(m.ebene === 'schicht' && m.transparent === true ? { transparent: true } : {})
});

// Dateien wählen: ZIP des Exports, einzelne PNGs mit Koordinaten oder ein anderes Bild (wird eingepasst)
function pickMapImage() {
    const fileIn = h('input', { type: 'file', multiple: true, accept: 'image/*,.zip,application/zip,.json', hidden: true, onchange: async ev => {
        const files = [...ev.target.files];
        fileIn.remove();
        if (files.length) await importKarte(files);
    } });
    document.body.append(fileIn);
    fileIn.click();
}

async function importKarte(files) {
    const items = [];
    for (const f of files) {
        if (/\.zip$/i.test(f.name)) {
            try { for (const z of await Zip.read(f)) items.push({ name: z.name.split('/').pop(), bytes: z.bytes }); }
            catch { toast(tr`${f.name} ließ sich nicht entpacken.`); return; }
        } else items.push({ name: f.name, bytes: async () => new Uint8Array(await f.arrayBuffer()), file: f });
    }
    const json = items.find(i => /(^|\/)karte\.json$/i.test(i.name));
    let info = null;
    if (json) { try { info = JSON.parse(new TextDecoder().decode(await json.bytes())); } catch { info = null; } }
    // Ebenen mit Koordinaten sammeln: aus karte.json oder aus den PNGs selbst
    const found = [];   // { meta (Bereich), layer, bytes }
    for (const it of items.filter(i => /\.png$/i.test(i.name))) {
        const bytes = await it.bytes();
        const meta = pngBounds(bytes) || (info && { ...info, ...(info.ebenen || []).find(e => e.datei === it.name) });
        if (!meta || !Number.isFinite(+meta.x1) || !Number.isFinite(+meta.x2)) continue;
        found.push({ meta, layer: layerFromMeta(it.name, meta), bytes });
    }
    if (!found.length) {
        const img = items.find(i => i.file && /^image\//.test(i.file.type));
        if (img) return importLegacyImage(img.file);
        toast(tr('Keine Kartenbilder gefunden – wähle die ZIP aus dem Karten-Export oder Bilder daraus.'));
        return;
    }
    const exp = state.welt.kartenExport || (state.welt.kartenExport = {});
    // Höhenkarten (Gelände, Boden je Schicht) gehören zu den Bildern, sind aber keine eigenen Ebenen
    const isHoehe = f => f.meta.ebene === 'hoehe' || info?.hoehe === f.layer.datei;
    const isBoden = f => f.meta.ebene === 'boden' || (info?.ebenen || []).some(e => e.boden === f.layer.datei);
    const bilder = found.filter(f => !isHoehe(f) && !isBoden(f));
    const karten = found.filter(f => isHoehe(f) || isBoden(f));
    let n = 0;
    for (const f of bilder) {
        const m = f.meta, dim = m.dimension || 'minecraft:overworld';
        const area = { x1: +m.x1, z1: +m.z1, x2: +m.x2, z2: +m.z2, ppb: +m.pixel_pro_block || 1 };
        const cur = exp[dim];
        // anderer Bereich oder neue ZIP mit karte.json: Ebenen dieser Dimension ersetzen
        if (!cur || cur.x1 !== area.x1 || cur.z1 !== area.z1 || cur.x2 !== area.x2 || cur.z2 !== area.z2 || (info && !cur._neu)) {
            exp[dim] = { ...area, ebenen: [], _neu: true };
        }
        exp[dim].ebenen = [...exp[dim].ebenen.filter(e => e.datei !== f.layer.datei), f.layer];
    }
    // Bilder verkleinern – drei gleichzeitig (große Exporte: Dutzende Bilder mit 8000 × 8000 Pixeln)
    const queue = [...bilder];
    const worker = async () => {
        for (let f; (f = queue.shift());) {
            const dim = f.meta.dimension || 'minecraft:overworld';
            const r = await shrinkImage(new Blob([f.bytes], { type: 'image/png' }), !!f.layer.transparent);
            ebenenBilder.set(`${dim}|${f.layer.datei}`, r.data);
            await MapStore.set(ebeneKey(dim, f.layer.datei), r.data);
            n++;
            if (bilder.length > 3 && (n % 5 === 0 || n === bilder.length)) toast(tr`Karte wird geladen … ${n} von ${bilder.length}`);
        }
    };
    await Promise.all([worker(), worker(), worker()]);
    // Höhenkarten unverändert ablegen und zuordnen: Gelände an die Dimension, Boden an die Schicht mit gleicher Höhe
    for (const f of karten) {
        const m = f.meta, d = exp[m.dimension || 'minecraft:overworld'];
        if (!d || d.x1 !== +m.x1 || d.z1 !== +m.z1 || d.x2 !== +m.x2 || d.z2 !== +m.z2) continue;
        const dim = m.dimension || 'minecraft:overworld';
        const url = await bytesToDataUrl(f.bytes);
        ebenenBilder.set(`${dim}|${f.layer.datei}`, url);
        await MapStore.set(ebeneKey(dim, f.layer.datei), url);
        if (isHoehe(f)) { d.hoehe = f.layer.datei; continue; }
        const lo = Math.min(+m.y_oben, +m.y_unten), hi = Math.max(+m.y_oben, +m.y_unten);
        const e = d.ebenen.find(x => (info?.ebenen || []).some(i => i.datei === x.datei && i.boden === f.layer.datei))
            || d.ebenen.find(x => x.ebene === 'schicht' && x.y_unten === lo && x.y_oben === hi);
        if (e) e.boden = f.layer.datei;
    }
    for (const d of Object.values(exp)) {
        delete d._neu;
        d.ebenen.sort((a, b) => (a.ebene === 'oberflaeche' ? -1 : b.ebene === 'oberflaeche' ? 1 : b.y_oben - a.y_oben));
    }
    saveState();
    mapUI.dim = found[0].meta.dimension || 'minecraft:overworld';
    mapUI.stufe = 0;
    mapUI.vb = null;
    mapUI.fitStep = 0;
    showView('map');
    toast(tr`Karte geladen: ${n} Ebenen, X ${found[0].meta.x1} … ${found[0].meta.x2}, Z ${found[0].meta.z1} … ${found[0].meta.z2}`);
}

// Projektdatei: Bilder einbetten bzw. beim Laden in IndexedDB ablegen
function kartenExportForFile() {
    const out = {};
    for (const [dim, d] of Object.entries(state.welt.kartenExport || {})) {
        const bild = datei => (datei && ebenenBilder.get(`${dim}|${datei}`)) || undefined;
        out[dim] = { ...d, hoeheBild: bild(d.hoehe), ebenen: d.ebenen.map(e => ({ ...e, bild: bild(e.datei), bodenBild: bild(e.boden) })) };
    }
    return out;
}
function kartenExportFromFile(src) {
    const out = {};
    for (const [dim, d] of Object.entries(src && typeof src === 'object' && !Array.isArray(src) ? src : {})) {
        if (!d || !Number.isFinite(+d.x1) || !Array.isArray(d.ebenen)) continue;
        const merke = (datei, bild) => { if (datei && bild) { ebenenBilder.set(`${dim}|${datei}`, bild); MapStore.set(ebeneKey(dim, datei), bild); } };
        merke(d.hoehe, d.hoeheBild);
        out[dim] = { x1: +d.x1, z1: +d.z1, x2: +d.x2, z2: +d.z2, ppb: +d.ppb || 1, ...(d.hoehe ? { hoehe: String(d.hoehe) } : {}), ebenen: d.ebenen.map(e => {
            const { bild, bodenBild, ...rest } = e;
            merke(e.datei, bild);
            merke(e.boden, bodenBild);
            return rest;
        }) };
    }
    return out;
}

/* ---------- Laden ---------- */
async function initWorldMap() {
    karteBild = await MapStore.get('karte');
    for (const [dim, d] of Object.entries(state.welt.kartenExport || {})) for (const datei of exportDateien(d)) {
        const key = `${dim}|${datei}`;
        if (!ebenenBilder.has(key)) { const url = await MapStore.get(ebeneKey(dim, datei)); if (url) ebenenBilder.set(key, url); }
    }
    if (currentView() === 'map') renderMapView();
}
