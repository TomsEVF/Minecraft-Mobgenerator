'use strict';

/* =====================================================================
 * Karte: Seitenansicht (Werkzeug „Seitenansicht“, S)
 *
 * Eine Linie auf der Karte ziehen – darunter erscheint der senkrechte Schnitt von A nach B (welt/schnitt.js): Räume und
 * Höhlen übereinander, dazu Loot-Stellen, Mobs, Spawnpunkte, Plattformen und Regel-Punkte nahe der Linie.
 * Klick in den Schnitt stellt den Höhen-Regler auf diese Höhe, Klick auf ein Element wählt es. Mausrad zoomt, Ziehen
 * verschiebt. Orte stehen mit ihrer Höhe darin; beim gewählten Bereich lassen sich Ober- und Unterkante ziehen.
 * mapUI.schnitt = { a, b, breite, vb: { s, y, w, h }, pos } – nur zur Ansicht, nicht im Projekt.
 * Koordinaten im SVG: s = Blöcke ab A nach rechts, −Y nach unten.
 * ===================================================================== */

mapUI.schnittBreite = mapUI.schnittBreite || 3;
const SCHNITT_H = 280;       // Höhe des Bildes in Pixeln
let schnittBild = null;      // { key, seite, canvas }

const schnittToolHint = () => tr('Linie ziehen: Unter der Karte erscheint der senkrechte Schnitt – Räume und Höhlen übereinander. Klick in den Schnitt stellt die Höhe der Karte ein.');
function schnittToolOptions() {
    if (!hatWelt()) return [h('span', { class: 'hint' }, tr('Braucht den Welt-Export (im Projektmenü oben links).'))];
    return [h('span', { class: 'hint' }, tr('Elemente zeigen bis')),
        selectInput(mapUI, 'schnittBreite', [1, 3, 6, 12, 24].map(n => [n, tr`${n} Blöcke neben der Linie`]), { ch: () => {}, after: () => { mapUI.schnittBreite = +mapUI.schnittBreite; saveMapPrefs(); renderSchnitt(); }, style: 'width:auto' }),
        mapUI.schnitt ? h('button', { class: 'btn btn-small btn-ghost', onclick: schnittSchliessen }, tr('Seitenansicht schließen')) : null];
}
function schnittSchliessen() { mapUI.schnitt = null; renderMapMain(); }

// Linie fertig gezogen
function schnittLinie(a, b) {
    if (!hatWelt()) { toast(tr('Die Seitenansicht geht nur mit dem Welt-Export (im Projektmenü oben links).')); return; }
    if (Math.hypot(b.x - a.x, b.z - a.z) < 2) { toast(tr('Die Linie ist zu kurz.')); return; }
    if (Math.hypot(b.x - a.x, b.z - a.z) > SEITE_MAX) { toast(tr`Die Linie ist zu lang – höchstens ${SEITE_MAX} Blöcke.`); return; }
    mapUI.schnitt = { a: { ...a }, b: { ...b }, vb: null, pos: null };
    renderMapMain();
}

// Linie mit A und B auf der Karte
function schnittAufKarte(u) {
    const { a, b, pos } = mapUI.schnitt;
    const ende = (p, t) => svg('g', { class: 'map-cut-end' }, svg('circle', { cx: p.x, cy: p.z, r: 8 * u }), svg('text', { x: p.x, y: p.z + 4 * u, 'font-size': 11 * u, 'text-anchor': 'middle' }, t));
    const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return [svg('line', { x1: a.x, y1: a.z, x2: b.x, y2: b.z, class: 'map-cut' }), ende(a, 'A'), ende(b, 'B'),
        pos != null ? svg('circle', { cx: a.x + (b.x - a.x) * pos / L, cy: a.z + (b.z - a.z) * pos / L, r: 4 * u, class: 'map-cut-pos' }) : null].filter(Boolean);
}

/* ---------- Elemente nahe der Linie ---------- */
function schnittElemente() {
    const { a, b } = mapUI.schnitt, L = mapUI.layers, out = [];
    const dazu = (ref, x, y, z, farbe, form, titel) => {
        if (![x, y, z].every(isNum)) return;
        const p = schnittPunkt(a, b, { x: N(x), z: N(z) });
        if (p && p.abstand <= mapUI.schnittBreite + 0.5) out.push({ ref, s: p.s, y: N(y), farbe, form, titel });
    };
    const block = (ref, p, farbe, form, titel) => dazu(ref, N(p.x) + 0.5, isNum(p.y) ? N(p.y) + 0.5 : '', N(p.z) + 0.5, farbe, form, titel);
    if (L.loot) for (const d of tagStand().dinge) if (d.k === 'loot' && d.dim === mapUI.dim && (mapUI.zeigeAus || !dingVersteckt(d))) {
        block(d.key, d.obj, dingFarbe(d), SPOT_FORM[d.art] || 'kreis', spotLabel(d.obj));
    }
    if (L.gebiete) for (const g of state.welt.gebiete) if (!g.vorlage && g.art === 'punkte' && inDim(g.dimension)) {
        g.punkte.forEach((p, i) => block('sp' + SEP + g.id + SEP + i, p, g.farbe, 'quadrat', tr`Spawnpunkt ${i + 1} von „${g.name}“ (${p.x} ${p.y} ${p.z})`));
    }
    if (L.plattformen) for (const bl of mapPlatforms()) bl.punkte.forEach((p, i) => block('p' + SEP + bl.id + SEP + i, p, COLOR_HEX[p.team] || '#f2c14e', 'dreieck', tr`${bl.name} – Plattform ${i + 1} (${p.x} ${p.y} ${p.z})`));
    if (L.mobs) {
        for (const d of tagStand().dinge) if (d.k === 'mob' && (mapUI.zeigeAusMobs || !dingVersteckt(d))) dazu(d.key, d.obj.x, num(d.obj.y, 0) + 0.5, d.obj.z, dingFarbe(d), 'kreis', dingName(d));
        for (const w of mobplan().wunsch) block(wunschRef(w), w, '#e67e22', 'stern', wunschName(w));
    }
    if (L.regeln) for (const r of state.regeln) if (r.ort.art === 'punkt' && inDim(r.ort.dimension)) block('e' + SEP + r.id, r.ort.punkt, '#f2c14e', 'raute', regelName(r));
    return out;
}

// Bereiche und Spawn-Gebiete, die die Linie kreuzt: [{ o, s1, s2 }], die großen zuerst
function schnittOrte(seite) {
    const out = [];
    for (const o of ortListe().filter(x => x.art !== 'raum' && x.art !== 'biom' && mapUI.layers[x.art === 'gebiet' ? 'gebiete' : 'planung']).sort((a, b) => b.groesse - a.groesse)) {
        let von = -1;
        for (let i = 0; i <= seite.n; i++) {
            const drin = i < seite.n && o.enthaelt(seite.xs[i], o.box.y1, seite.zs[i]);
            if (drin && von < 0) von = i;
            if (!drin && von >= 0) { out.push({ o, s1: von * seite.L / seite.n, s2: i * seite.L / seite.n }); von = -1; }
        }
    }
    return out;
}

/* ---------- Bild ---------- */
function schnittSeite() {
    const { a, b } = mapUI.schnitt, m = weltModell;
    const key = [m.info.erstellt, m.x1, m.z1, a.x, a.z, b.x, b.z].join('|');
    if (schnittBild?.key === key && schnittBild.m === m) return schnittBild;
    const seite = wmSeite(m, a, b);
    const canvas = document.createElement('canvas');
    canvas.width = seite.n; canvas.height = seite.H;
    canvas.getContext('2d').putImageData(new ImageData(seite.px, seite.n, seite.H), 0, 0);
    schnittBild = { key, m, seite, canvas };
    return schnittBild;
}
// Startausschnitt: die ganze Linie und alles von der tiefsten Höhle bis zum höchsten Block
function schnittAusschnitt(seite, W) {
    const oben = seite.yHigh + 8, unten = seite.yLow - 4;
    const breit = Math.max(seite.L * 1.04, Math.max(24, oben - unten) * W / SCHNITT_H), hoch = breit * SCHNITT_H / W;
    return { s: (seite.L - breit) / 2, y: -((oben + unten) / 2 + hoch / 2), w: breit, h: hoch };
}

function renderSchnitt() {
    const el = $('#map-section');
    if (!el) return;
    if (!mapUI.schnitt || !hatWelt()) { el.replaceChildren(); return; }
    const { a, b } = mapUI.schnitt;
    const P = p => `${Math.floor(p.x)} / ${Math.floor(p.z)}`;
    el.replaceChildren(h('div', { class: 'cut-box' },
        h('div', { class: 'cut-head' },
            h('b', null, tr('Seitenansicht')), h('span', { class: 'hint' }, tr`A ${P(a)} → B ${P(b)} · ${Math.round(Math.hypot(b.x - a.x, b.z - a.z))} Blöcke`),
            h('span', { class: 'spacer' }), h('span', { class: 'hint mono', id: 'cut-coords' }),
            h('button', { class: 'btn btn-small', onclick: () => { mapUI.schnitt.vb = null; drawSchnitt(); } }, '⤢ ' + tr('Alles zeigen')),
            h('button', { class: 'btn btn-small', title: tr('Seitenansicht schließen'), onclick: schnittSchliessen }, '✕')),
        h('div', { class: 'map-wrap cut-wrap', id: 'cut-wrap', style: `height:${SCHNITT_H}px` }),
        h('div', { class: 'hint' }, tr('Klick: Karte auf diese Höhe stellen oder ein Element wählen · Ziehen: verschieben · Mausrad: zoomen'))));
    requestAnimationFrame(drawSchnitt);
}

function drawSchnitt() {
    const wrap = $('#cut-wrap');
    if (!wrap || !mapUI.schnitt || !hatWelt()) return;
    const S = mapUI.schnitt, W = wrap.clientWidth || 800, H = SCHNITT_H;
    const { seite, canvas: bild } = schnittSeite();
    if (seite.yHigh == null) { wrap.replaceChildren(h('div', { class: 'hint', style: 'padding:12px' }, tr('Unter dieser Linie gibt es keine Weltdaten.'))); return; }
    if (!S.vb) S.vb = schnittAusschnitt(seite, W);
    const vb = S.vb;
    vb.h = vb.w * H / W;
    const u = vb.w / W, yMax = weltModell.yMax, yMin = weltModell.yMin;

    const dpr = window.devicePixelRatio || 1;
    const cv = h('canvas', { class: 'map-canvas' });
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    const g = cv.getContext('2d');
    const k = cv.width / vb.w;
    g.setTransform(k, 0, 0, k, -vb.s * k, -vb.y * k);
    g.imageSmoothingEnabled = false;
    g.drawImage(bild, 0, -yMax, seite.L, yMax - yMin);

    const root = svg('svg', { class: 'map-svg cut-svg', width: W, height: H, viewBox: `${vb.s} ${vb.y} ${vb.w} ${vb.h}`, preserveAspectRatio: 'none' });
    // Höhenlinien
    const step = [4, 8, 16, 32, 64].find(s => s >= 28 * u) || 128;
    const gitter = svg('g', { class: 'map-grid' });
    for (let y = Math.ceil(-(vb.y + vb.h) / step) * step; y <= -vb.y; y += step) {
        gitter.append(svg('line', { x1: vb.s, x2: vb.s + vb.w, y1: -y, y2: -y }), svg('text', { x: vb.s + 4 * u, y: -y - 2 * u, 'font-size': 10 * u }, `Y ${y}`));
    }
    root.append(gitter);
    // Bereiche und Spawn-Gebiete mit ihrer Höhe
    for (const { o, s1, s2 } of schnittOrte(seite)) {
        const on = mapUI.sel.has(o.key), oben = -(o.box.y2 + 1), unten = -o.box.y1;
        root.append(svg('g', { class: 'cut-ort' + (on ? ' sel' : ''), style: `--c:${o.farbe}`, 'data-ref': o.key },
            svg('rect', { x: s1, y: oben, width: s2 - s1, height: unten - oben }),
            mapUI.layers.namen && s2 - s1 > 30 * u ? svg('text', { x: (s1 + s2) / 2, y: Math.min(unten - 4 * u, Math.max(oben, vb.y) + 14 * u), 'font-size': 11 * u, 'text-anchor': 'middle', class: 'map-label' }, o.name) : null,
            svg('title', null, [o.name, ortHoeheText(o) || tr('ganze Höhe')].join(' · '))));
        if (on && o.art === 'zone') for (const [k, y] of [['yBis', oben], ['yVon', unten]]) {
            root.append(svg('rect', { x: (s1 + s2) / 2 - 16 * u, y: Math.max(vb.y + 3 * u, Math.min(vb.y + vb.h - 11 * u, y - 4 * u)), width: 32 * u, height: 8 * u, rx: 4 * u, class: 'cut-griff', 'data-griff': k }, svg('title', null, k === 'yBis' ? tr('Oberkante ziehen') : tr('Unterkante ziehen'))));
        }
    }
    // Räume (Füße-Höhe y → Block y, oben noch der Kopf)
    if (mapUI.layers.raeume) {
        const beschriftet = new Set();
        for (const q of schnittRaeume(seite, state.welt.raeume)) {
            const ref = 'r' + SEP + q.raum.id, neu = !beschriftet.has(q.raum.id) && (q.s2 - q.s1) > 24 * u;
            if (neu) beschriftet.add(q.raum.id);
            root.append(svg('g', { class: 'map-room' + (mapUI.sel.has(ref) ? ' sel' : ''), style: `--c:${q.raum.farbe}`, 'data-ref': ref },
                svg('rect', { x: q.s1, y: -(q.y2 + 2), width: q.s2 - q.s1, height: q.y2 + 2 - q.y1 }),
                neu && mapUI.layers.namen ? svg('text', { x: (q.s1 + q.s2) / 2, y: -(q.y1 + (q.y2 + 2 - q.y1) / 2) + 4 * u, 'font-size': 11 * u, 'text-anchor': 'middle', class: 'map-label' }, q.raum.name) : null,
                svg('title', null, `${q.raum.name} – ${raumSummary(q.raum)}`)));
        }
    }
    // Schnitthöhe der Karte
    const st = aktStufe();
    if (st.schnitt != null) root.append(svg('line', { x1: vb.s, x2: vb.s + vb.w, y1: -(st.schnitt + 1), y2: -(st.schnitt + 1), class: 'cut-level' }),
        svg('text', { x: vb.s + vb.w - 4 * u, y: -(st.schnitt + 1) - 4 * u, 'font-size': 11 * u, 'text-anchor': 'end', class: 'map-label' }, tr`Karte: Y ${st.schnitt}`));
    // Enden
    for (const [s, t] of [[0, 'A'], [seite.L, 'B']]) root.append(svg('line', { x1: s, x2: s, y1: vb.y, y2: vb.y + vb.h, class: 'cut-end' }),
        svg('text', { x: s, y: vb.y + 14 * u, 'font-size': 12 * u, 'text-anchor': 'middle', class: 'map-label' }, t));
    // Elemente
    for (const e of schnittElemente()) {
        const on = mapUI.sel.has(e.ref);
        root.append(svg('path', { d: formPath(e.form, e.s, -e.y, (on ? 8 : 6) * u), 'fill-rule': 'evenodd', class: 'cut-item' + (on ? ' sel' : ''), fill: e.farbe, 'data-ref': e.ref }, svg('title', null, e.titel)));
    }
    wrap.replaceChildren(cv, root);
    schnittEvents(root, seite);
}

function schnittEvents(root, seite) {
    const vb = mapUI.schnitt.vb;
    const ort = ev => { const r = root.getBoundingClientRect(); return { s: vb.s + (ev.clientX - r.left) / r.width * vb.w, y: -(vb.y + (ev.clientY - r.top) / r.height * vb.h) }; };
    root.addEventListener('wheel', ev => {
        ev.preventDefault();
        const p = ort(ev), f = Math.max(12 / vb.w, Math.min(8000 / vb.w, Math.exp(ev.deltaY * 0.0015)));
        vb.s = p.s - (p.s - vb.s) * f; vb.y = -p.y - (-p.y - vb.y) * f; vb.w *= f; vb.h *= f;
        drawSchnitt();
    }, { passive: false });
    let drag = null;
    root.addEventListener('contextmenu', ev => {
        ev.preventDefault();
        const ref = ev.target.closest?.('[data-ref]')?.getAttribute('data-ref');
        if (!ref) return;
        if (!mapUI.sel.has(ref)) { mapUI.sel = new Set([ref]); drawMap(); drawSchnitt(); renderMapInspector(); }
        if (mapDing(ref)) dingMenue(ev.clientX, ev.clientY); else if (ortVon(ref)) ortMenue(ev.clientX, ev.clientY, ref); else elementMenue(ev.clientX, ev.clientY, resolveRef(ref));
    });
    root.addEventListener('pointerdown', ev => {
        if (ev.button === 2) return;
        const griff = ev.target.getAttribute?.('data-griff'), it = griff && selItems()[0];
        if (it?.t === 'n') {
            // Ober- oder Unterkante des Bereichs ziehen: auf dem Fenster weiterverfolgen, das Bild wird ständig neu gebaut
            const n = it.obj, r = root.getBoundingClientRect();
            mapPushUndo();
            const zieh = e => {
                const y = -(vb.y + (e.clientY - r.top) / r.height * vb.h), alt = zoneBox(n);
                if (griff === 'yBis') n.yBis = Math.max(alt.y1, Math.min(weltModell.yMax - 1, Math.round(y) - 1)); else n.yVon = Math.min(alt.y2, Math.max(weltModell.yMin, Math.round(y)));
                tagsNeu();
                drawSchnitt();
            };
            const los = () => { removeEventListener('pointermove', zieh); removeEventListener('pointerup', los); zonePlaetzeNeu(n); mapCommit(); };
            addEventListener('pointermove', zieh);
            addEventListener('pointerup', los);
            return;
        }
        drag = { x: ev.clientX, y: ev.clientY, vb: { ...vb }, ref: ev.target.closest?.('[data-ref]')?.getAttribute('data-ref'), moved: false };
        try { root.setPointerCapture(ev.pointerId); } catch { /* simulierte Ereignisse */ }
    });
    root.addEventListener('pointermove', ev => {
        const p = ort(ev), i = Math.floor(p.s * seite.n / seite.L), y = Math.floor(p.y), el = $('#cut-coords');
        if (el) {
            const da = i >= 0 && i < seite.n, b = da ? weltModell.block(seite.xs[i], y, seite.zs[i]) : -1;
            const raum = da && raumAmOrt(seite.xs[i], y, seite.zs[i]);
            el.textContent = da ? [`X ${seite.xs[i]} · Y ${y} · Z ${seite.zs[i]}`, b > 0 ? itemName(weltModell.palette[b].id) : null, raum ? raum.name : null].filter(Boolean).join(' · ') : '';
        }
        if (!drag) return;
        if (Math.abs(ev.clientX - drag.x) + Math.abs(ev.clientY - drag.y) > 4) drag.moved = true;
        if (!drag.moved) return;
        const r = root.getBoundingClientRect();
        vb.s = drag.vb.s - (ev.clientX - drag.x) / r.width * vb.w;
        vb.y = drag.vb.y - (ev.clientY - drag.y) / r.height * vb.h;
        root.setAttribute('viewBox', `${vb.s} ${vb.y} ${vb.w} ${vb.h}`);
        const cv = root.previousSibling;
        if (cv) cv.style.transform = `translate(${ev.clientX - drag.x}px, ${ev.clientY - drag.y}px)`;
    });
    root.addEventListener('pointerup', ev => {
        const d = drag;
        drag = null;
        if (!d) return;
        if (d.moved) { drawSchnitt(); return; }
        const p = ort(ev);
        mapUI.schnitt.pos = Math.max(0, Math.min(seite.L, p.s));
        const nurPunkt = d.ref && !istFlaeche(d.ref);
        if (d.ref) mapUI.sel = new Set([d.ref]); else mapUI.sel.clear();
        // Punkte sitzen in der Luft über ihrem Boden; für die Karte zählt die Höhe des Klicks
        const y = Math.max(weltModell.yMin, Math.min(weltModell.yMax - 1, Math.floor(p.y)));
        const stufe = mapStufen().findIndex(x => x.schnitt === y + (nurPunkt ? 1 : 0));
        if (stufe > 0) setStufe(stufe);
        drawMap();
        drawSchnitt();
        renderMapInspector();
    });
}
