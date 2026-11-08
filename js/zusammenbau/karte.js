'use strict';

/* =====================================================================
 * Karte (Zusammenbau)
 *
 * Ein Bild der Welt (z. B. Export aus Xaero's World Map) wird über zwei Punkte mit bekannten
 * Koordinaten eingepasst. Darauf erscheinen Loot-Stellen (Punkte in Kategorie-Farbe),
 * Spawn-Gebiete (Flächen), Startplattformen (Fähnchen) und die Weltgrenze (Rahmen).
 * Zoomen (Mausrad), Verschieben (ziehen), Antippen zum Bearbeiten, Bereich aufziehen (Umschalt + ziehen)
 * markiert alle Loot-Stellen darin. Ohne Bild zeigt die Karte ein Koordinatengitter.
 *
 * Gezeichnet wird ein SVG in Weltkoordinaten (x nach rechts, z nach unten = Süden).
 * Das Bild liegt in IndexedDB (zu groß für den Browser-Speicher) und kommt beim Speichern in die Projektdatei.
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

/* ---------- Ansicht ---------- */
const mapView = { vb: null, mode: 'auswahl', ziel: '', y: 64, fitStep: 0, fitPx: null, sel: null };

function mapContentBounds() {
    const w = state.welt;
    const pts = [];
    visibleSpots().forEach(s => pts.push([s.x, s.z]));
    w.gebiete.forEach(g => { const b = spawnBox(g); if (b) pts.push([b.x1, b.z1], [b.x2, b.z2]); });
    state.bausteine.forEach(b => {
        if (b.typ === 'plattformen') b.punkte.forEach(p => isNum(p.x) && pts.push([N(p.x), N(p.z)]));
        if (b.typ === 'weltgrenze' && isNum(b.start)) pts.push([N(b.mitte.x) - N(b.start) / 2, N(b.mitte.z) - N(b.start) / 2], [N(b.mitte.x) + N(b.start) / 2, N(b.mitte.z) + N(b.start) / 2]);
    });
    const fit = mapFit(w.karte);
    if (fit && karteBild) pts.push([fit.x, fit.z], [fit.x + fit.w, fit.z + fit.h]);
    if (!pts.length) return { x: -128, z: -128, w: 256, h: 256 };
    const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
    const x1 = Math.min(...xs), x2 = Math.max(...xs), z1 = Math.min(...zs), z2 = Math.max(...zs);
    const pad = Math.max(16, (x2 - x1 + z2 - z1) * 0.06);
    return { x: x1 - pad, z: z1 - pad, w: Math.max(32, x2 - x1 + 2 * pad), h: Math.max(32, z2 - z1 + 2 * pad) };
}

const SVGNS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, ...kids) {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) {
        if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v); else el.setAttribute(k, v);
    }
    kids.flat(Infinity).forEach(c => c != null && c !== false && el.append(c instanceof Node ? c : document.createTextNode(String(c))));
    return el;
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
            mapView.vb = null;
            mapView.fitStep = state.welt.karte.punktA && state.welt.karte.punktB ? 0 : 1;
            saveState();
            showMapView();
            toast(r.scale < 1 ? tr`Kartenbild geladen (verkleinert auf ${r.w} × ${r.h} Pixel)` : tr('Kartenbild geladen'));
        } catch {
            toast(tr('Das Bild ließ sich nicht laden.'));
        }
    } });
    document.body.append(fileIn);
    fileIn.click();
}
// Karte zeigen (bis zum eigenen Tab: Abschnitt im Zusammenbau)
function showMapView() {
    if (currentView() !== 'assembly') showView('assembly');
    asmOpen.add('karte');
    renderAsmMain();
}

function renderMapSection() {
    const k = state.welt.karte || {};
    const fit = mapFit(k);
    const fitting = !fit && karteBild;     // Bild da, aber noch nicht eingepasst
    const wrap = h('div', { class: 'map-wrap' });
    const toolbar = h('div', { class: 'map-toolbar' },
        h('button', { class: 'btn btn-small', onclick: pickMapImage }, karteBild ? tr('Anderes Bild …') : tr('Kartenbild laden …')),
        karteBild ? h('button', { class: 'btn btn-small', onclick: () => { mapView.fitStep = 1; mapView.fitPx = null; mapView.vb = null; renderAsmMain(); } }, tr('Neu einpassen')) : null,
        karteBild ? h('button', { class: 'btn btn-small btn-ghost', onclick: async () => {
            if (!confirm(tr('Kartenbild entfernen? Loot-Stellen, Gebiete und Plattformen bleiben erhalten.'))) return;
            karteBild = null; await MapStore.del('karte'); state.welt.karte = null; saveState(); renderAsmMain();
        } }, tr('Bild entfernen')) : null,
        h('span', { class: 'spacer' }),
        !fitting && mapView.fitStep === 0 ? mapModeBar() : null,
        h('button', { class: 'btn btn-small btn-ghost', title: tr('Alles zeigen'), onclick: () => { mapView.vb = null; drawMap(wrap); } }, '⤢'));
    const body = h('div', null,
        explain(tr('Lade ein Bild deiner Welt (z. B. einen Export aus Xaero’s World Map) und pass es über zwei Punkte mit bekannten Koordinaten ein. Die Karte ist eine Hilfe – alles geht auch über die Listen.')),
        toolbar,
        (fitting || mapView.fitStep) && karteBild ? fitBar() : null,
        wrap,
        h('div', { class: 'hint map-help' }, tr('Mausrad: zoomen · Ziehen: verschieben · Umschalt + Ziehen: Bereich markieren · Punkt antippen: bearbeiten')));
    requestAnimationFrame(() => drawMap(wrap));
    return asmSection('karte', tr('Karte'), fit ? tr('eingepasst') : karteBild ? tr('noch nicht eingepasst') : null, body, HELP_DP.karte);
}

function mapModeBar() {
    const plats = state.bausteine.filter(b => b.typ === 'plattformen');
    const geb = state.welt.gebiete.filter(g => g.art === 'punkte');
    const targets = [...geb.map(g => [`g:${g.id}`, tr`Spawnpunkt: ${g.name || g.id}`]), ...plats.map(b => [`p:${b.id}`, tr`Plattform: ${b.name}`])];
    if (mapView.mode === 'setzen' && !targets.some(t => t[0] === mapView.ziel)) mapView.ziel = targets[0]?.[0] || '';
    return h('span', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
        seg(mapView, 'mode', [['auswahl', tr('Auswählen')], ['setzen', tr('Punkt setzen')]], { ch: () => {}, after: () => renderAsmMain() }),
        mapView.mode === 'setzen' ? [
            targets.length ? selectInput(mapView, 'ziel', targets, { ch: () => {}, style: 'width:auto' }) : h('span', { class: 'hint' }, tr('Erst ein Gebiet mit festen Spawnpunkten oder Startplattformen anlegen')),
            h('span', { class: 'range-input' }, h('span', null, 'Y'), numInput(mapView, 'y', { step: 1, width: 70, ch: () => {} }))
        ] : null);
}

function fitBar() {
    const k = state.welt.karte;
    const step = mapView.fitStep || 1;
    const P = step === 1 ? 'punktA' : 'punktB';
    const inp = { x: k[P]?.x ?? '', z: k[P]?.z ?? '' };
    return h('div', { class: 'fit-bar' },
        h('b', null, tr`Einpassen, Schritt ${step} von 2: `),
        mapView.fitPx
            ? h('span', { class: 'row', style: 'gap:6px;flex-wrap:wrap;display:inline-flex' },
                tr`Pixel ${Math.round(mapView.fitPx.px)}, ${Math.round(mapView.fitPx.py)} – Weltkoordinaten dieser Stelle:`,
                h('span', { class: 'range-input' }, h('span', null, 'X'), numInput(inp, 'x', { step: 1, width: 90, ch: () => {} }), h('span', null, 'Z'), numInput(inp, 'z', { step: 1, width: 90, ch: () => {} })),
                h('button', { class: 'btn btn-small btn-primary', onclick: () => {
                    if (!isNum(inp.x) || !isNum(inp.z)) { toast(tr('Bitte X und Z eingeben.')); return; }
                    k[P] = { px: mapView.fitPx.px, py: mapView.fitPx.py, x: N(inp.x), z: N(inp.z) };
                    mapView.fitPx = null;
                    if (step === 1) mapView.fitStep = 2;
                    else {
                        if (!mapFit(k)) { toast(tr('Die zwei Punkte passen nicht zusammen – sie müssen weiter auseinander liegen (und die Karte nach Norden zeigen).')); k.punktB = null; saveState(); renderAsmMain(); return; }
                        mapView.fitStep = 0;
                        mapView.vb = null;
                        toast(tr('Karte eingepasst'));
                    }
                    saveState();
                    renderAsmMain();
                } }, tr('Übernehmen')))
            : h('span', null, step === 1 ? tr('Klick auf eine Stelle im Bild, deren Koordinaten du kennst (z. B. Spawn, eine Burg-Ecke).') : tr('Klick auf eine zweite Stelle, möglichst weit weg von der ersten.')),
        h('button', { class: 'btn btn-small btn-ghost', onclick: () => { mapView.fitStep = 0; mapView.fitPx = null; renderAsmMain(); } }, tr('Abbrechen')));
}

/* ---------- Zeichnen ---------- */
function drawMap(wrap) {
    if (!wrap.isConnected) return;
    const k = state.welt.karte || {};
    const fitMode = karteBild && (mapView.fitStep || !mapFit(k));
    const fit = mapFit(k);
    // im Einpass-Modus: Bildkoordinaten (Pixel) statt Welt
    const content = fitMode ? { x: 0, z: 0, w: k.w, h: k.h } : mapContentBounds();
    if (!mapView.vb || mapView.vbFit !== !!fitMode) { mapView.vb = { ...content }; mapView.vbFit = !!fitMode; }
    const vb = mapView.vb;
    const W = wrap.clientWidth || 800, H = Math.round(Math.min(620, Math.max(360, W * 0.62)));
    // Seitenverhältnis des Fensters übernehmen
    const ratio = W / H;
    if (vb.w / vb.h > ratio) { const nh = vb.w / ratio; vb.z -= (nh - vb.h) / 2; vb.h = nh; } else { const nw = vb.h * ratio; vb.x -= (nw - vb.w) / 2; vb.w = nw; }
    const u = vb.w / W;           // Welt-Einheiten pro Bildschirm-Pixel
    const root = svg('svg', { class: 'map-svg', width: W, height: H, viewBox: `${vb.x} ${vb.z} ${vb.w} ${vb.h}`, preserveAspectRatio: 'none' });
    const layers = [];
    if (fitMode) {
        layers.push(svg('image', { href: karteBild, x: 0, y: 0, width: k.w, height: k.h, preserveAspectRatio: 'none', style: 'image-rendering:pixelated' }));
        for (const P of ['punktA', 'punktB']) if (k[P]) layers.push(svg('circle', { cx: k[P].px, cy: k[P].py, r: 6 * u, class: 'fit-pt' }));
        if (mapView.fitPx) layers.push(svg('circle', { cx: mapView.fitPx.px, cy: mapView.fitPx.py, r: 7 * u, class: 'fit-pt new' }));
    } else {
        if (fit && karteBild) layers.push(svg('image', { href: karteBild, x: fit.x, y: fit.z, width: fit.w, height: fit.h, preserveAspectRatio: 'none', style: 'image-rendering:pixelated' }));
        else layers.push(gridLayer(vb, u));
        layers.push(...overlayLayers(u));
    }
    root.append(...layers);
    // Auswahlrechteck
    const band = svg('rect', { class: 'map-band', x: 0, y: 0, width: 0, height: 0, visibility: 'hidden' });
    root.append(band);
    wrap.replaceChildren(root, h('div', { class: 'map-coords' }));
    attachMapEvents(wrap, root, band, fitMode);
}

function gridLayer(vb, u) {
    const g = svg('g', { class: 'map-grid' });
    const target = vb.w / 8;
    const step = [16, 32, 64, 128, 256, 512, 1024, 2048, 4096].find(s => s >= target) || 8192;
    for (let x = Math.floor(vb.x / step) * step; x < vb.x + vb.w; x += step) {
        g.append(svg('line', { x1: x, y1: vb.z, x2: x, y2: vb.z + vb.h, class: x === 0 ? 'axis' : '' }));
        g.append(svg('text', { x: x + 3 * u, y: vb.z + 12 * u, 'font-size': 10 * u }, String(x)));
    }
    for (let z = Math.floor(vb.z / step) * step; z < vb.z + vb.h; z += step) {
        g.append(svg('line', { x1: vb.x, y1: z, x2: vb.x + vb.w, y2: z, class: z === 0 ? 'axis' : '' }));
        g.append(svg('text', { x: vb.x + 3 * u, y: z - 3 * u, 'font-size': 10 * u }, String(z)));
    }
    return g;
}

function overlayLayers(u) {
    const w = state.welt;
    const out = [];
    // Weltgrenze(n)
    state.bausteine.filter(b => b.typ === 'weltgrenze').forEach(b => {
        const s = N(b.start), cx = N(b.mitte.x), cz = N(b.mitte.z);
        if (![s, cx, cz].every(Number.isFinite)) return;
        out.push(svg('rect', { x: cx - s / 2, y: cz - s / 2, width: s, height: s, class: 'map-border' }, svg('title', null, tr`Weltgrenze „${b.name}“: ${s} Blöcke`)));
        b.phasen.forEach(p => { const ps = N(p.groesse); if (Number.isFinite(ps)) out.push(svg('rect', { x: cx - ps / 2, y: cz - ps / 2, width: ps, height: ps, class: 'map-border phase' })); });
    });
    // Spawn-Gebiete
    w.gebiete.forEach(g => {
        const tb = triggerBox(g);
        const onclick = () => { gebOpen.add(g.id); asmOpen.add('gebiete'); renderAsmMain(); document.querySelector('.gebiet[open]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
        const title = svg('title', null, `${g.name || g.id} – ${gebietSummary(g)}`);
        const grp = svg('g', { class: 'map-area', style: `--c:${g.farbe}`, onclick });
        if (tb) grp.append(svg('rect', { x: tb.x1, y: tb.z1, width: tb.x2 - tb.x1 + 1, height: tb.z2 - tb.z1 + 1, class: 'trigger' }));
        if (g.art === 'kreis' && isNum(g.kreis.x) && isNum(g.kreis.r)) grp.append(svg('circle', { cx: N(g.kreis.x) + 0.5, cy: N(g.kreis.z) + 0.5, r: N(g.kreis.r), class: 'spawn' }));
        else if (g.art === 'rechteck') { const b = spawnBox(g); if (b) grp.append(svg('rect', { x: b.x1, y: b.z1, width: b.x2 - b.x1 + 1, height: b.z2 - b.z1 + 1, class: 'spawn' })); }
        else g.punkte.filter(p => isNum(p.x) && isNum(p.z)).forEach(p => grp.append(svg('rect', { x: N(p.x) + 0.5 - 3 * u, y: N(p.z) + 0.5 - 3 * u, width: 6 * u, height: 6 * u, class: 'spawn-pt' })));
        const c = gebietCenter(g);
        if (c) grp.append(svg('text', { x: c.x, y: (tb ? tb.z1 : c.z) - 4 * u, 'font-size': 12 * u, 'text-anchor': 'middle', class: 'map-label' }, g.name || g.id));
        grp.append(title);
        out.push(grp);
    });
    // Startplattformen
    state.bausteine.filter(b => b.typ === 'plattformen').forEach(b => b.punkte.forEach((p, i) => {
        if (!isNum(p.x) || !isNum(p.z)) return;
        const x = N(p.x) + 0.5, z = N(p.z) + 0.5;
        out.push(svg('g', { class: 'map-flag', onclick: () => { state.currentBlock = b.id; showView('blocks'); } },
            svg('line', { x1: x, y1: z, x2: x, y2: z - 14 * u }),
            svg('path', { d: `M${x} ${z - 14 * u} L${x + 9 * u} ${z - 11 * u} L${x} ${z - 8 * u} Z`, fill: COLOR_HEX[p.team] || '#f2c14e' }),
            svg('title', null, tr`${b.name} – Plattform ${i + 1} (${p.x} ${p.y} ${p.z})`)));
    }));
    // Loot-Stellen
    const kat = new Map(w.kategorien.map(k => [k.id, k]));
    const sel = lootView.sel;
    const r = Math.max(2.5 * u, 0.5);
    const lg = svg('g', { class: 'map-loot' });
    for (const s of w.lootStellen) {
        if (spotHidden(s) && !lootView.zeigeAus) continue;
        const k = kat.get(s.kategorie);
        const on = sel.has(Csv.key(s));
        lg.append(svg('circle', {
            cx: s.x + 0.5, cy: s.z + 0.5, r: on ? r * 1.6 : r, class: (k ? '' : 'none ') + (on ? 'sel ' : '') + (s.status === 'weg' ? 'weg' : ''),
            fill: k ? k.farbe : '#888', 'data-key': Csv.key(s)
        }, svg('title', null, `${spotLabel(s)}${k ? ' – ' + k.name : ''}`)));
    }
    out.push(lg);
    return out;
}

/* ---------- Bedienung ---------- */
function attachMapEvents(wrap, root, band, fitMode) {
    const vb = mapView.vb;
    const coords = wrap.querySelector('.map-coords');
    const toWorld = ev => {
        const r = root.getBoundingClientRect();
        return { x: vb.x + (ev.clientX - r.left) / r.width * vb.w, z: vb.z + (ev.clientY - r.top) / r.height * vb.h };
    };
    const setVB = () => root.setAttribute('viewBox', `${vb.x} ${vb.z} ${vb.w} ${vb.h}`);
    root.addEventListener('wheel', ev => {
        ev.preventDefault();
        const p = toWorld(ev);
        const f = Math.exp(ev.deltaY * 0.0015);
        vb.x = p.x - (p.x - vb.x) * f; vb.z = p.z - (p.z - vb.z) * f; vb.w *= f; vb.h *= f;
        setVB();
        clearTimeout(attachMapEvents.t);
        attachMapEvents.t = setTimeout(() => drawMap(wrap), 120);   // Größen der Punkte anpassen
    }, { passive: false });
    let drag = null;
    root.addEventListener('pointerdown', ev => {
        if (ev.button !== 0) return;
        const p = toWorld(ev);
        drag = { start: p, sx: ev.clientX, sy: ev.clientY, band: ev.shiftKey && !fitMode, moved: false, vb0: { ...vb } };
        root.setPointerCapture(ev.pointerId);
    });
    root.addEventListener('pointermove', ev => {
        const p = toWorld(ev);
        coords.textContent = fitMode ? tr`Pixel ${Math.round(p.x)}, ${Math.round(p.z)}` : `X ${Math.floor(p.x)} · Z ${Math.floor(p.z)}`;
        if (!drag) return;
        if (Math.abs(ev.clientX - drag.sx) + Math.abs(ev.clientY - drag.sy) > 4) drag.moved = true;
        if (drag.band) {
            const x = Math.min(drag.start.x, p.x), z = Math.min(drag.start.z, p.z);
            Object.entries({ x, y: z, width: Math.abs(p.x - drag.start.x), height: Math.abs(p.z - drag.start.z), visibility: 'visible' }).forEach(([k, v]) => band.setAttribute(k, v));
        } else if (drag.moved) {
            const r = root.getBoundingClientRect();
            vb.x = drag.vb0.x - (ev.clientX - drag.sx) / r.width * vb.w;
            vb.z = drag.vb0.z - (ev.clientY - drag.sy) / r.height * vb.h;
            setVB();
        }
    });
    root.addEventListener('pointerup', ev => {
        if (!drag) return;
        const d = drag;
        drag = null;
        const p = toWorld(ev);
        if (d.band) {
            band.setAttribute('visibility', 'hidden');
            const x1 = Math.min(d.start.x, p.x), x2 = Math.max(d.start.x, p.x), z1 = Math.min(d.start.z, p.z), z2 = Math.max(d.start.z, p.z);
            const inside = visibleSpots().filter(s => s.x + 0.5 >= x1 && s.x + 0.5 <= x2 && s.z + 0.5 >= z1 && s.z + 0.5 <= z2);
            if (!ev.ctrlKey && !ev.metaKey) lootView.sel.clear();
            inside.forEach(s => lootView.sel.add(Csv.key(s)));
            asmOpen.add('loot');
            toast(tr`${inside.length} Loot-Stellen markiert – unten unter „Zuordnen“ einer Kategorie zuweisen`);
            renderAsmMain();
            return;
        }
        if (d.moved) return;
        // Klick
        if (fitMode) { mapView.fitPx = { px: p.x, py: p.z }; mapView.fitStep = mapView.fitStep || 1; renderAsmMain(); return; }
        if (mapView.mode === 'setzen' && mapView.ziel) {
            const pt = { x: Math.floor(p.x), y: Math.round(num(mapView.y, 64)), z: Math.floor(p.z) };
            const [t, id] = mapView.ziel.split(':');
            if (t === 'g') { const g = gebietById(id); if (g) { g.punkte.push(pt); toast(tr`Spawnpunkt ${pt.x} ${pt.y} ${pt.z} zu „${g.name}“ hinzugefügt`); } }
            if (t === 'p') { const b = blockById(id); if (b) { b.punkte.push({ ...pt, team: '' }); toast(tr`Plattform ${pt.x} ${pt.y} ${pt.z} zu „${b.name}“ hinzugefügt`); } }
            saveState(); renderAsmMain(); renderAsmOutput();
            return;
        }
        const key = ev.target?.getAttribute?.('data-key');
        if (key) spotPopover(ev, key);
    });
}

// Kleine Auswahl der Kategorie direkt an der Loot-Stelle
function spotPopover(ev, key) {
    const s = state.welt.lootStellen.find(x => Csv.key(x) === key);
    if (!s) return;
    closePop();
    const sel = h('select', { value: s.kategorie, onchange: e => { s.kategorie = e.target.value; saveState(); closePop(); renderAsmMain(); renderAsmOutput(); } },
        h('option', { value: '' }, tr('– keine Kategorie –')), state.welt.kategorien.map(k => h('option', { value: k.id }, k.name)));
    popEl = h('div', { class: 'popover', role: 'dialog' }, h('div', { class: 'pop-title' }, spotLabel(s)), s.name ? h('div', { class: 'hint' }, s.name) : null, sel);
    popAnchor = ev.target;
    document.body.append(popEl);
    popEl.style.left = Math.min(ev.clientX + 8, window.innerWidth - popEl.offsetWidth - 8) + 'px';
    popEl.style.top = Math.min(ev.clientY + 8, window.innerHeight - popEl.offsetHeight - 8) + 'px';
}

/* ---------- Laden / Speichern ---------- */
async function initWorldMap() {
    karteBild = await MapStore.get('karte');
    if (karteBild && currentView() === 'assembly') renderAsmMain();
}

ASSEMBLY_SECTIONS.push({ key: 'karte', order: 0, render: renderMapSection });
