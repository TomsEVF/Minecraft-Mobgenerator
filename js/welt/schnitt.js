'use strict';

/* =====================================================================
 * Seitenansicht: senkrechter Schnitt durch das Weltmodell entlang einer Linie (reine Logik, ohne Oberfläche)
 *
 * wmSeite(m, a, b)   Bild des Schnitts von a nach b: 1 Pixel je Block, oben yMax, links a. Spalten in gleichmäßigen
 *                    Schritten von etwa einem Block. Himmel und fehlende Daten durchsichtig, Luft unter einem Dach
 *                    dunkel, feste Läufe oben in der Farbe ihres obersten Blocks und darunter wie Fels (das Modell kennt
 *                    von zusammengefassten Läufen nur den obersten Block).
 * schnittRaeume      Räume, die die Linie kreuzt, als Rechtecke { raum, s1, s2, y1, y2 } (s = Blöcke ab a)
 * schnittPunkt       Lage eines Punktes zur Linie: { s, abstand } oder null, wenn er neben den Enden liegt
 * ===================================================================== */
const SEITE_MAX = 3000;     // längste Linie in Blöcken

function schnittSpalten(a, b) {
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.min(SEITE_MAX, Math.round(L)));
    const xs = new Int32Array(n), zs = new Int32Array(n);
    for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        xs[i] = Math.floor(a.x + (b.x - a.x) * t);
        zs[i] = Math.floor(a.z + (b.z - a.z) * t);
    }
    return { n, L: Math.max(1, L), xs, zs };
}

function wmSeite(m, a, b) {
    const sp = schnittSpalten(a, b);
    const { n, xs, zs } = sp, H = m.yMax - m.yMin;
    const px = new Uint8ClampedArray(n * H * 4);
    let yLow = Infinity, yHigh = -Infinity;
    const setze = (i, y, R, G, B, A = 255) => { const q = ((m.yMax - 1 - y) * n + i) * 4; px[q] = R; px[q + 1] = G; px[q + 2] = B; px[q + 3] = A; };
    for (let i = 0; i < n; i++) {
        const s = m.saeule(xs[i], zs[i]);
        if (!s) continue;
        const [d, o] = s, laeufe = [];
        let y = m.yMin, dach = -Infinity;
        for (let r = 0; r < d[o]; r++) {
            const len = d[o + 1 + 2 * r], p = d[o + 2 + 2 * r];
            laeufe.push([y, y + len - 1, p]);
            if (!m.frei(p)) dach = y + len - 1;
            y += len;
        }
        if (dach > yHigh) yHigh = dach;
        for (const [y1, y2, p] of laeufe) {
            const k = m.palK[p], R = m.palRGB[p * 3], G = m.palRGB[p * 3 + 1], B = m.palRGB[p * 3 + 2];
            const luft = p <= 0 || k === WK.luft;
            if (luft || m.frei(p)) {
                if (y1 < dach && y1 < yLow) yLow = y1;
                for (let yy = y1; yy <= y2; yy++) {
                    const innen = yy < dach;
                    if (k === WK.fluessig) setze(i, yy, ...(m.palLava[p] ? WM_LAVA : WM_WASSER));
                    else if (luft) { if (innen) setze(i, yy, 20, 21, 29); } else setze(i, yy, R, G, B);
                }
                continue;
            }
            for (let yy = y1; yy <= y2; yy++) {
                const tief = y2 - yy;
                if (k !== WK.fest || tief === 0) setze(i, yy, R, G, B);
                else { const f = tief < 3 ? 0.55 : 0.18; setze(i, yy, R * f * 0.8 + 74 * (1 - f), G * f * 0.8 + 73 * (1 - f), B * f * 0.8 + 79 * (1 - f)); }
            }
        }
    }
    if (yHigh === -Infinity) return { ...sp, H, px, yLow: null, yHigh: null };
    return { ...sp, H, px, yLow: Math.min(yLow, yHigh), yHigh };
}

function schnittRaeume(sp, raeume) {
    const out = [];
    for (const raum of raeume || []) for (const q of raum.quader) {
        let von = -1;
        for (let i = 0; i <= sp.n; i++) {
            const drin = i < sp.n && sp.xs[i] >= q.x1 && sp.xs[i] <= q.x2 && sp.zs[i] >= q.z1 && sp.zs[i] <= q.z2;
            if (drin && von < 0) von = i;
            if (!drin && von >= 0) { out.push({ raum, s1: von * sp.L / sp.n, s2: i * sp.L / sp.n, y1: q.y1, y2: q.y2 }); von = -1; }
        }
    }
    return out;
}

function schnittPunkt(a, b, p) {
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
    if (!L) return null;
    const s = ((p.x - a.x) * dx + (p.z - a.z) * dz) / L;
    if (s < 0 || s > L) return null;
    return { s, abstand: Math.abs((p.x - a.x) * dz - (p.z - a.z) * dx) / L };
}
