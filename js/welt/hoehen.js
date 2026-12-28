'use strict';

/* =====================================================================
 * Höhen: Auf welchen Etagen liegen Räume, Gänge und Höhlen?
 *
 * hoehenBerechnen sucht einmal je Welt alle Innenräume (welt/raeume.js, je Raum eine Etage) und merkt sich je Raum
 * Höhe, Art und Zellen, dazu den Verlauf der Gänge. hoehenEtagen fasst daraus für einen Ausschnitt der Karte die
 * Etagen zusammen: Höhen, auf denen nur Luft oder Stein ist, kommen darin nicht vor.
 *
 * wmHoehenTon gibt Boden über der gewählten Etage einen warmen, darunter einen kühlen Stich und dunkelt an Stufen die
 * tiefere Seite ab; die Blockfarben und das Gelände draußen bleiben, wie sie sind. Alles ohne Oberfläche; die Anzeige steht in karte/hoehen.js.
 * ===================================================================== */

const HOEHEN_KACHEL = 1024;    // so große Stücke der Welt auf einmal (dazwischen kommt der Browser zum Zug)
const ETAGEN_MAX = 16;         // mehr Etagen zeigt der Regler nicht auf einmal

// → { raeume: [{ y, art, n, xs, zs, x1, z1, x2, z2, mx, mz }], linien: [[[x, y, z], …], …] }; y = Höhe der Füße
async function hoehenBerechnen(m, pause = null) {
    const D = { raeume: [], linien: [] };
    for (let z = m.z1; z < m.z2; z += HOEHEN_KACHEL) for (let x = m.x1; x < m.x2; x += HOEHEN_KACHEL) {
        if (pause) await pause();
        const linien = [];
        const { raeume, Z } = raeumeImBereich(m, { x1: x, z1: z, x2: Math.min(m.x2, x + HOEHEN_KACHEL) - 1, z2: Math.min(m.z2, z + HOEHEN_KACHEL) - 1 }, { linien });
        for (const t of raeume) {
            const xs = Int32Array.from(t, i => Z.x(i)), zs = Int32Array.from(t, i => Z.z(i)), r = { y: t.y, art: t.art, n: t.length, xs, zs, x1: Infinity, z1: Infinity, x2: -Infinity, z2: -Infinity };
            let sx = 0, sz = 0;
            for (let k = 0; k < xs.length; k++) {
                sx += xs[k]; sz += zs[k];
                r.x1 = Math.min(r.x1, xs[k]); r.x2 = Math.max(r.x2, xs[k]); r.z1 = Math.min(r.z1, zs[k]); r.z2 = Math.max(r.z2, zs[k]);
            }
            r.mx = sx / xs.length; r.mz = sz / zs.length;
            D.raeume.push(r);
        }
        for (const l of linien) D.linien.push(l.map(i => [Z.x(i), Z.fuss(i), Z.z(i)]));
    }
    return D;
}

// Etagen im Ausschnitt b { x1, z1, x2, z2 }, von oben nach unten: [{ y, n, art, arten: { raum: { zahl, n }, … } }].
// Räume, deren Ebene höchstens einen Block daneben liegt, zählen zur selben Etage. weitere = wie viele kleine fehlen
function hoehenEtagen(D, b, max = ETAGEN_MAX) {
    const jeY = new Map();
    for (const r of D.raeume) {
        if (r.x2 < b.x1 || r.x1 > b.x2 || r.z2 < b.z1 || r.z1 > b.z2) continue;
        let n = r.n;
        if (r.x1 < b.x1 || r.x2 > b.x2 || r.z1 < b.z1 || r.z2 > b.z2) {
            n = 0;
            for (let k = 0; k < r.n; k++) if (r.xs[k] >= b.x1 && r.xs[k] <= b.x2 && r.zs[k] >= b.z1 && r.zs[k] <= b.z2) n++;
            if (!n) continue;
        }
        if (!jeY.has(r.y)) jeY.set(r.y, { y: r.y, n: 0, arten: {} });
        const e = jeY.get(r.y), a = e.arten[r.art] ||= { zahl: 0, n: 0 };
        e.n += n; a.n += n; a.zahl++;
    }
    const offen = [...jeY.values()].sort((a, b2) => b2.n - a.n || b2.y - a.y), liste = [];
    for (const e of offen) {
        const da = liste.find(x => Math.abs(x.y - e.y) <= 1);
        if (!da) { liste.push(e); continue; }
        da.n += e.n;
        for (const [k, a] of Object.entries(e.arten)) { const z = da.arten[k] ||= { zahl: 0, n: 0 }; z.zahl += a.zahl; z.n += a.n; }
    }
    // ein Gang hat wenig Fläche, ist aber genauso wichtig
    const gewicht = e => e.n + 3 * (e.arten.gang?.n || 0);
    const zeigen = liste.sort((a, b2) => gewicht(b2) - gewicht(a)).slice(0, max);
    for (const e of zeigen) e.art = Object.entries(e.arten).sort((a, b2) => b2[1].n - a[1].n)[0][0];
    return { liste: zeigen.sort((a, b2) => b2.y - a.y), weitere: liste.length - zeigen.length };
}

/* ---------- Farbe ---------- */
// Abstand zur gewählten Etage in Blöcken (0 = gleiche Höhe) → Farbe: darüber orange, gleich hell, darunter blau
const HOEHE_GLEICH = [240, 232, 214], HOEHE_UEBER = [246, 146, 62], HOEHE_UNTER = [92, 158, 246];
const hoehenAnteil = d => (d > 0 ? Math.min(1, 0.5 + d * 0.25) : d < 0 ? Math.min(1, 0.3 - d * 0.1) : 0);
function hoehenFarbe(d) {
    const a = hoehenAnteil(d), z = d > 0 ? HOEHE_UEBER : HOEHE_UNTER;
    return HOEHE_GLEICH.map((v, k) => Math.round(v + (z[k] - v) * a));
}

// Bild b (von wmBild) mit Höhen → neue Pixel. Die Blockfarben bleiben: Innen bekommt nur Boden über oder unter der
// gewählten Etage einen Farbstich, Gelände unter freiem Himmel gar keinen
const HOEHEN_STICH = 0.34;
function wmHoehenTon(b, schnitt) {
    if (schnitt == null) return b.px;
    const { W, bodenY, innen, lava } = b, px = new Uint8ClampedArray(b.px);
    for (let i = 0, q = 0; i < bodenY.length; i++, q += 4) {
        const y = bodenY[i];
        if (y === WM_OHNE || !innen[i] || lava[i]) continue;
        const d = y + 2 - schnitt;   // Füße (y + 1) gegenüber der Etage (Schnitt - 1)
        if (d) {
            const st = HOEHEN_STICH * hoehenAnteil(d), z = d > 0 ? HOEHE_UEBER : HOEHE_UNTER;
            const hell = (px[q] * 0.3 + px[q + 1] * 0.59 + px[q + 2] * 0.11) / (z[0] * 0.3 + z[1] * 0.59 + z[2] * 0.11);
            for (let k = 0; k < 3; k++) px[q + k] = px[q + k] * (1 - st) + z[k] * hell * st;
        }
        // Die tiefere Seite einer Stufe liegt im Schatten
        const x = i % W;
        let stufe = 0;
        for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < bodenY.length && innen[j] && bodenY[j] !== WM_OHNE && bodenY[j] - y > stufe) stufe = bodenY[j] - y;
        if (stufe) { const f = stufe > 1 ? 0.72 : 0.86; px[q] *= f; px[q + 1] *= f; px[q + 2] *= f; }
    }
    return px;
}
