'use strict';

/* =====================================================================
 * Karte: Kartenbild
 *
 * Ein Bild der Welt (z. B. Export aus Xaero's World Map) wird über zwei Punkte mit bekannten
 * Koordinaten eingepasst (gilt für die Oberwelt). Das Bild liegt in IndexedDB (zu groß für den
 * Browser-Speicher) und kommt beim Speichern in die Projektdatei. Der Planer steht in karte/karte.js.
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

// Bild verkleinern, bis es (als WebP/JPEG) höchstens etwa 2 MB groß ist
async function shrinkImage(file) {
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
        if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/jpeg', 0.85);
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

// Kartenbild wählen (Knopf auf der Karte und im Einstellungsfenster)
function pickMapImage() {
    const fileIn = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async ev => {
        const f = ev.target.files[0];
        fileIn.remove();
        if (!f) return;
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
            saveState();
            showView('map');
            toast(r.scale < 1 ? tr`Kartenbild geladen (verkleinert auf ${r.w} × ${r.h} Pixel)` : tr('Kartenbild geladen'));
        } catch {
            toast(tr('Das Bild ließ sich nicht laden.'));
        }
    } });
    document.body.append(fileIn);
    fileIn.click();
}

/* ---------- Laden ---------- */
async function initWorldMap() {
    karteBild = await MapStore.get('karte');
    if (karteBild && currentView() === 'map') renderMapView();
}
