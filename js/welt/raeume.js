'use strict';

/* =====================================================================
 * Räume: erkennen, in Quader zerlegen, Spawnplätze wählen (reine Logik, ohne Oberfläche)
 *
 * Begehbare Zelle: Säule (x, z) mit einem Block, auf dem man stehen kann (Boden f), darüber mindestens zwei freie
 * Blöcke. Gespeichert wird die Füße-Höhe f + 1. Zäune, Mauern und Laub zählen nicht als Boden.
 * Nachbarn: die vier Nachbarsäulen, Höhenunterschied höchstens 1 (Stufe, Treppe) und zwei Blöcke gemeinsamer Platz.
 * Leitern verbinden nach oben. Türen, Falltüren und Zauntore trennen: Zellen mit Tür gehören zu keinem Raum.
 *
 * Innen: über der Zelle liegt in höchstens 24 Blöcken etwas, das kein Laub ist (Dach, Höhlendecke). Erkannt wird nur
 * innen; Außenräume (Dorf, Burghof) zeichnest du von Hand.
 *
 * Im Bereich bleiben nur Räume ab 24 Zellen – oder kleinere, die an eine Tür grenzen (Hütte, Kammer).
 *
 * Etagen: Ein Raum liegt immer auf einer Höhe – sein Boden darf nur eine Stufe höher oder tiefer sein als die Ebene, die
 * darin am größten ist. Treppen, Emporen und andere Stockwerke gehören nicht dazu; was auf der Treppe zwischen zwei
 * Etagen übrig bleibt, ist zu klein für einen eigenen Raum und fällt weg.
 *
 * Engstellen: Jede Zelle bekommt ihren Abstand zum Rand. Zellen mit Abstand ≥ 3 (Stellen mindestens 5 breit) bilden
 * Kerne; jeder zusammenhängende Kern wird mit seinem Rand ein Raum. Was schmal ist und sich mindestens 10 Blöcke
 * hinzieht, ist ein Gang und wird ein eigener Raum; kürzere Nischen und Durchgänge gehören zum nächsten Kern.
 * Ein Bereich ganz ohne Kern (kleine Räume hinter Türen) bleibt ein Raum – oder ist ein Gang, wenn er lang und schmal ist.
 *
 * Art: gang, hoehle (Boden und Decke überwiegend natürlicher Stein, Erde …), raum oder vordach (Streifen unter einem
 * Dachüberstand; „Alle im Bereich“ lässt ihn weg).
 *
 * Datapack: Ein Raum ist eine Liste von Quadern { x1, y1, z1, x2, y2, z2 } in Füße-Höhe (einschließlich). Die Zerlegung
 * wächst gierig Rechtecke, solange keine fremde begehbare Zelle hineinfällt. Spawnplätze: bis zu 32 möglichst weit
 * auseinander liegende Zellen [x, y, z] (y = Füße).
 * ===================================================================== */

const RZ_TUER = 1, RZ_LEITER = 2, RZ_WASSER = 4, RZ_INNEN = 8;
const RAUM_KERN = 3;          // Abstand zum Rand, ab dem eine Zelle Kern ist
const RAUM_KERN_MIN = 6;      // kleinere Kerne zählen nicht
const GANG_LAENGE = 10;       // so lang muss eine schmale Stelle sein, damit sie ein Gang ist
const RAUM_MIN = 4;           // kleinere Räume werden verworfen (Klick)
const RAUM_MIN_BEREICH = 24;  // beim Erkennen im Bereich: kleinere Nischen und Höhlentaschen weglassen
const RAUM_PLAETZE = 32, RAUM_PLAETZE_AUTO = 256, RAUM_PLAETZE_MAX = 500;
// Wie viele Spawnplätze? Von sich aus einer je 40 Blöcke Boden, mindestens 32 und höchstens 256; wunsch: von Hand (Feld plaetzeZahl)
const raumPlaetzeZahl = (zellen, wunsch = '') => (num(wunsch, 0) >= 1 ? Math.min(RAUM_PLAETZE_MAX, Math.round(num(wunsch, 0))) : Math.min(RAUM_PLAETZE_AUTO, Math.max(RAUM_PLAETZE, Math.round(zellen / 40))));
const RAUM_DACH = 24;         // so weit darf die Decke über dem Boden liegen, damit es „innen“ ist
const RAUM_FUELL_MAX = 60000; // Zellen beim Füllen per Klick
const RAUM_FARBEN = ['#e0a458', '#7fb7be', '#c17fb3', '#8cc084', '#d9725e', '#6d8fd6', '#d6c35a', '#5fbfa4'];

// Blöcke, aus denen Höhlen sind
const RAUM_NATUR = /^(stone|(cobbled_)?deepslate|granite|diorite|andesite|tuff|calcite|(pointed_)?dripstone(_block)?|dirt|coarse_dirt|rooted_dirt|podzol|mycelium|gravel|clay|(red_)?sand(stone)?|grass_block|moss_block|mud|(smooth_)?basalt|blackstone|netherrack|soul_(sand|soil)|end_stone|magma_block|obsidian|bedrock|snow_block|powder_snow|(packed_|blue_)?ice|sculk|(budding_)?amethyst_block|(.+_)?terracotta|infested_.+|.+_ore|raw_.+_block)$/;
const raumNatur = m => (m.palNatur ||= Uint8Array.from(m.palette, p => (RAUM_NATUR.test(String(p.id).replace('minecraft:', '')) ? 1 : 0)));

/* ---------- Zellen eines Bereichs ---------- */
class RaumZellen {
    // m: Weltmodell · b: { x1, z1, x2, z2 } einschließlich · y: [von, bis] für den Boden (optional) · nurInnen: Gelände weglassen
    constructor(m, b, y = null, nurInnen = false) {
        const x1 = Math.max(m.x1, Math.floor(Math.min(b.x1, b.x2))), x2 = Math.min(m.x2 - 1, Math.floor(Math.max(b.x1, b.x2)));
        const z1 = Math.max(m.z1, Math.floor(Math.min(b.z1, b.z2))), z2 = Math.min(m.z2 - 1, Math.floor(Math.max(b.z1, b.z2)));
        this.m = m;
        this.x1 = x1; this.z1 = z1;
        this.W = Math.max(0, x2 - x1 + 1); this.H = Math.max(0, z2 - z1 + 1);
        const yVon = y ? y[0] : -Infinity, yBis = y ? y[1] : Infinity;
        const start = new Int32Array(this.W * this.H + 1);
        this.aussen = new Int32Array(this.W * this.H).fill(-1e9);   // je Säule der unterste Boden unter freiem Himmel
        const F = [], TOP = [], FL = [], LT = [], P = [], NAT = [], natur = raumNatur(m);
        const K = m.palK, FREI = WM_FREI, yMin = m.yMin;
        const TUER = WK.tuer, LEITER = WK.leiter, WASSER = WK.fluessig, LAUB = WK.laub, HOCH = WK.hoch;
        for (let lz = 0; lz < this.H; lz++) for (let lx = 0; lx < this.W; lx++) {
            const c = lz * this.W + lx;
            start[c] = F.length;
            const s = m.saeule(x1 + lx, z1 + lz);
            if (!s) continue;
            const [d, o] = s;
            const n = d[o];
            let yy = yMin, boden = -1e9, bodenK = 0, bodenP = 0, frei = -1, fl = 0, lt = -1e9;
            const schliessen = (oben, deckeK, deckeP = 0) => {
                // freier Abschnitt frei … oben über dem Boden; Decke darüber (oder Himmel)
                if (boden === -1e9 || bodenK === LAUB || bodenK === HOCH) return;
                if (boden < yVon || boden > yBis || oben - boden < 2) return;
                let f = fl;
                if (deckeK >= 0 && deckeK !== LAUB && oben + 1 - boden <= RAUM_DACH + 1) f |= RZ_INNEN;
                else {
                    if (this.aussen[c] === -1e9) this.aussen[c] = boden;
                    if (nurInnen) return;
                }
                F.push(boden); TOP.push(oben); FL.push(f); LT.push(lt); P.push(bodenP); NAT.push(natur[bodenP] + natur[deckeP]);
            };
            for (let r = 0; r < n; r++) {
                const len = d[o + 1 + 2 * r], p = d[o + 2 + 2 * r], k = K[p];
                const a = yy, e = yy + len - 1;
                if (!p || FREI[k]) {
                    if (frei < 0) { frei = a; fl = 0; lt = -1e9; }
                    if (k === TUER && p && a <= boden + 2 && e >= boden + 1) fl |= RZ_TUER;
                    if (k === LEITER && p) { fl |= RZ_LEITER; lt = e; }
                    if (k === WASSER && p && a <= boden + 1 && e >= boden + 1) fl |= RZ_WASSER;
                } else {
                    if (frei >= 0) schliessen(a - 1, k, p);
                    frei = -1;
                    boden = e; bodenK = k; bodenP = p;
                }
                yy += len;
            }
            // oberhalb der Daten ist alles frei (Himmel)
            if (frei < 0) { frei = yy; fl = 0; lt = -1e9; }
            schliessen(yy + 1000, -1);
        }
        start[this.W * this.H] = F.length;
        this.start = start;
        this.n = F.length;
        this.f = Int32Array.from(F); this.top = Int32Array.from(TOP); this.flag = Uint8Array.from(FL); this.lt = Int32Array.from(LT);
        this.p = Uint16Array.from(P);          // Block, auf dem man steht (Palette)
        this.natur = Uint8Array.from(NAT);     // 0–2: Boden und Decke aus natürlichem Gestein
        this.col = new Int32Array(this.n);
        for (let c = 0; c < this.W * this.H; c++) for (let i = start[c]; i < start[c + 1]; i++) this.col[i] = c;
        this.raum = new Int32Array(this.n);    // Besitzer (Raum-Nummer), 0 = keiner
        this.nr = new Int32Array(this.n).fill(-1);   // Arbeitsfeld: Platz in der gerade betrachteten Liste (danach wieder -1)
    }
    x(i) { return this.x1 + this.col[i] % this.W; }
    z(i) { return this.z1 + Math.floor(this.col[i] / this.W); }
    fuss(i) { return this.f[i] + 1; }
    spalte(x, z) {
        const lx = x - this.x1, lz = z - this.z1;
        return lx < 0 || lz < 0 || lx >= this.W || lz >= this.H ? -1 : lz * this.W + lx;
    }
    // Zelle, deren Boden am höchsten unter y liegt (Füße ≤ y + 1)
    zelleUnter(x, z, y = Infinity) {
        const c = this.spalte(x, z);
        if (c < 0) return -1;
        let best = -1;
        for (let i = this.start[c]; i < this.start[c + 1]; i++) if (this.f[i] + 1 <= y + 1 && (best < 0 || this.f[i] > this.f[best])) best = i;
        return best;
    }
    // Kann man von i nach j gehen (Nachbarsäulen)?
    verbunden(i, j) {
        const fi = this.f[i], fj = this.f[j];
        const lo = Math.max(fi, fj) + 1, hi = Math.min(this.top[i], this.top[j]);
        if (hi - lo + 1 < 2) return false;
        const dd = fj - fi;
        if (dd >= -1 && dd <= 1) return true;
        if (dd > 1) return (this.flag[i] & RZ_LEITER) !== 0 && fj <= this.lt[i];
        return (this.flag[j] & RZ_LEITER) !== 0 && fi <= this.lt[j];
    }
    // Nachbarn von i: fn(j, richtung 0–3)
    nachbarn(i, fn) {
        const c = this.col[i], lx = c % this.W, lz = (c - lx) / this.W;
        if (lx + 1 < this.W) this._in(i, c + 1, 0, fn);
        if (lx > 0) this._in(i, c - 1, 1, fn);
        if (lz + 1 < this.H) this._in(i, c + this.W, 2, fn);
        if (lz > 0) this._in(i, c - this.W, 3, fn);
    }
    _in(i, c, r, fn) { for (let j = this.start[c]; j < this.start[c + 1]; j++) if (this.verbunden(i, j)) fn(j, r); }
}

/* ---------- Zusammenhängende Bereiche und Engstellen ---------- */
// Zellen, die dazugehören dürfen: erlaubt[i] = 1
function raumKomponenten(Z, erlaubt, max = Infinity, seeds = null) {
    const komp = new Int32Array(Z.n).fill(-1);
    const out = [];
    const q = new Int32Array(Z.n);
    for (let nr = 0; nr < (seeds ? seeds.length : Z.n); nr++) {
        const s = seeds ? seeds[nr] : nr;
        if (!erlaubt[s] || komp[s] >= 0) continue;
        const k = out.length;
        let a = 0, e = 0;
        q[e++] = s; komp[s] = k;
        let voll = false;
        while (a < e) {
            const i = q[a++];
            if (e >= max) { voll = true; break; }
            Z.nachbarn(i, j => { if (erlaubt[j] && komp[j] < 0) { komp[j] = k; q[e++] = j; } });
        }
        const teil = Array.from(q.subarray(0, e));
        teil.voll = voll;
        out.push(teil);
    }
    return out;
}

// Zusammenhängende Teile einer Liste von Zellen (nur über Zellen der Liste), optional nur wo passt(i, j)
function raumTeile(Z, zellen, passt = null) {
    const nr = Z.nr, out = [];
    for (const i of zellen) nr[i] = 0;
    for (const s of zellen) {
        if (nr[s] !== 0) continue;
        const teil = [s];
        nr[s] = 1;
        for (let a = 0; a < teil.length; a++) {
            const i = teil[a];
            Z.nachbarn(i, j => { if (nr[j] === 0 && (!passt || passt(i, j))) { nr[j] = 1; teil.push(j); } });
        }
        out.push(teil);
    }
    for (const i of zellen) nr[i] = -1;
    return out;
}

// Einen zusammenhängenden Bereich in Etagen teilen: Jedes Stück liegt höchstens eine Stufe um seine größte Ebene
// (y = deren Füße-Höhe). Die größten Ebenen zuerst; kleine Reste (Treppen) kommen als eigene kleine Stücke zurück.
function raumEtagen(Z, zellen) {
    let min = Infinity, max = -Infinity;
    for (const i of zellen) { if (Z.f[i] < min) min = Z.f[i]; if (Z.f[i] > max) max = Z.f[i]; }
    if (min === max) { const t = zellen.slice(); t.y = min + 1; return [t]; }
    const ebenen = raumTeile(Z, zellen, (i, j) => Z.f[i] === Z.f[j]).sort((a, b) => b.length - a.length || Z.f[a[0]] - Z.f[b[0]]);
    const nr = Z.nr, out = [];
    for (const i of zellen) nr[i] = 0;
    for (const e of ebenen) {
        if (nr[e[0]] !== 0) continue;
        const f = Z.f[e[0]], teil = e.slice();
        for (const i of teil) nr[i] = 1;
        for (let a = 0; a < teil.length; a++) Z.nachbarn(teil[a], j => { if (nr[j] === 0 && Math.abs(Z.f[j] - f) <= 1) { nr[j] = 1; teil.push(j); } });
        teil.y = f + 1;
        out.push(teil);
    }
    for (const i of zellen) nr[i] = -1;
    return out;
}

// Von Zellen aus: am weitesten entfernte Zelle und der Weg dorthin (über die Zellen, deren nr ≥ 0 ist)
function raumWeitWeg(Z, zellen, start) {
    const vor = new Map(start.map(s => [s, -1])), q = start.slice();
    for (let a = 0; a < q.length; a++) Z.nachbarn(q[a], j => { if (Z.nr[j] >= 0 && !vor.has(j)) { vor.set(j, q[a]); q.push(j); } });
    const weg = [];
    for (let i = q[q.length - 1]; i !== -1; i = vor.get(i)) weg.push(i);
    return weg;   // vom Ende zurück zum Start
}
// Ist ein schmales Stück lang genug für einen Gang?
function istGang(Z, zellen) {
    if (zellen.length < GANG_LAENGE) return false;
    for (const i of zellen) Z.nr[i] = 0;
    const L = raumWeitWeg(Z, zellen, [raumWeitWeg(Z, zellen, [zellen[0]])[0]]).length;
    for (const i of zellen) Z.nr[i] = -1;
    const breit = zellen.length / L;
    return L >= GANG_LAENGE && breit <= 4 && L >= 4.5 * breit;
}
// Schmaler Streifen unter einem Dachüberstand: Fast jede Zelle grenzt an Boden unter freiem Himmel – kein Gang
function istVordach(Z, zellen) {
    let n = 0;
    for (const i of zellen) {
        const c = Z.col[i], lx = c % Z.W, lz = (c - lx) / Z.W;
        if ([lx ? c - 1 : -1, lx < Z.W - 1 ? c + 1 : -1, lz ? c - Z.W : -1, lz < Z.H - 1 ? c + Z.W : -1].some(k => k >= 0 && Math.abs(Z.aussen[k] - Z.f[i]) <= 1)) n++;
    }
    return n > zellen.length * 0.45;
}
// Verlauf eines Gangs mit seinen Abzweigungen: Linien aus Zellen
function gangLinien(Z, zellen) {
    for (const i of zellen) Z.nr[i] = 0;
    const out = [raumWeitWeg(Z, zellen, [raumWeitWeg(Z, zellen, [zellen[0]])[0]])];
    const da = new Set(out[0]);
    while (out.length < 40) {
        const w = raumWeitWeg(Z, zellen, [...da]);
        if (w.length < 8) break;
        out.push(w);
        w.forEach(i => da.add(i));
    }
    for (const i of zellen) Z.nr[i] = -1;
    return out;
}
const raumArt = (Z, zellen) => { let n = 0; for (const i of zellen) n += Z.natur[i]; return n >= zellen.length * 1.5 ? 'hoehle' : 'raum'; };

// Einen Bereich in Räume teilen: an Etagen immer, an Engstellen auf Wunsch → Liste von Zell-Listen { y, art }.
// linien: bekommt den Verlauf jedes Gangs (auch über Stufen hinweg)
function raumTeilen(Z, zellen, engstellen = true, linien = null) {
    const fertig = (teile, art = '') => { for (const t of teile) t.art = art || raumArt(Z, t); return teile; };
    if (!engstellen) return fertig(raumEtagen(Z, zellen));
    const nr = Z.nr, n = zellen.length;
    for (let k = 0; k < n; k++) nr[zellen[k]] = k;
    // Abstand zum Rand (Rand = weniger als vier Richtungen frei)
    const dist = new Int32Array(n), q = new Int32Array(n);
    let a = 0, e = 0;
    for (let k = 0; k < n; k++) {
        let r = 0;
        Z.nachbarn(zellen[k], (j, dir) => { if (nr[j] >= 0) r |= 1 << dir; });
        if (r !== 15) { dist[k] = 1; q[e++] = k; }
    }
    while (a < e) {
        const k = q[a++];
        Z.nachbarn(zellen[k], j => { const t = nr[j]; if (t >= 0 && !dist[t]) { dist[t] = dist[k] + 1; q[e++] = t; } });
    }
    for (let k = 0; k < n; k++) if (!dist[k]) dist[k] = RAUM_KERN;   // ganz ohne Rand (kommt kaum vor)
    for (const i of zellen) nr[i] = -1;
    const kerne = raumTeile(Z, zellen.filter((_, k) => dist[k] >= RAUM_KERN)).filter(t => t.length >= RAUM_KERN_MIN);
    const gangTeile = g => {
        const teile = raumEtagen(Z, g);
        if (istVordach(Z, g)) return fertig(teile, 'vordach');
        if (linien) linien.push(...gangLinien(Z, g));
        return fertig(teile, 'gang');
    };
    if (!kerne.length) return istGang(Z, zellen) ? gangTeile(zellen) : fertig(raumEtagen(Z, zellen));
    // Rand zurückgeben: alles, was höchstens zwei Blöcke (auch schräg) neben einem Kern liegt, ist kein Gang
    const kern = new Set(kerne.flat()), weit = new Set(kern), drin = new Set(zellen);
    let rand = [...kern];
    for (let s = 1; s < RAUM_KERN; s++) {
        const neu = [];
        const dazu = j => { if (drin.has(j) && !weit.has(j)) { weit.add(j); neu.push(j); } };
        for (const i of rand) Z.nachbarn(i, (j, r1) => { if (!drin.has(j)) return; dazu(j); Z.nachbarn(j, (k, r2) => { if (r1 >> 1 !== r2 >> 1) dazu(k); }); });
        rand = neu;
    }
    const gaenge = [];
    for (const t of raumTeile(Z, zellen.filter(i => !weit.has(i)))) { if (istGang(Z, t)) gaenge.push(t); else for (const i of t) weit.add(i); }
    const out = [];
    for (const teil of raumTeile(Z, zellen.filter(i => weit.has(i)))) for (const et of raumEtagen(Z, teil)) {
        // auf dieser Etage: jeder zusammenhängende Kern ein Raum, der Rest zum nächsten
        const eigene = raumTeile(Z, et.filter(i => kern.has(i))).filter(t => t.length >= RAUM_KERN_MIN);
        if (eigene.length < 2) { out.push(...fertig([et])); continue; }
        for (const i of et) nr[i] = 0;
        const teile = eigene.map(() => []), folge = [];
        eigene.forEach((t, k) => { for (const i of t) { nr[i] = k + 1; folge.push(i); } });
        for (let b = 0; b < folge.length; b++) Z.nachbarn(folge[b], j => { if (nr[j] === 0) { nr[j] = nr[folge[b]]; folge.push(j); } });
        for (const i of folge) teile[nr[i] - 1].push(i);
        for (const i of et) nr[i] = -1;
        out.push(...fertig(teile.map(t => Object.assign(t, { y: et.y }))));
    }
    for (const g of gaenge) out.push(...gangTeile(g));
    return out;
}

// Zelle, die man mit einem Klick auf x/z meint. Steht dort ein Möbelstück oder ein Pfeiler (kein Platz zum Stehen),
// ist es die nächste Zelle daneben auf etwa gleicher Höhe – nicht die Höhle tief darunter
function zelleAn(Z, x, z, schnitt) {
    const s = Z.zelleUnter(x, z, schnitt), col = Z.m.saeule(x, z);
    if (!col) return s;
    const [d, o] = col;
    let y = Z.m.yMin, fest = false, sicht = -1e9;
    for (let r = 0; r < d[o] && y <= schnitt + 1; r++) {
        const p = d[o + 2 + 2 * r], frei = !p || WM_FREI[Z.m.palK[p]];
        if (frei && fest) sicht = y - 1;
        fest = !frei;
        y += d[o + 1 + 2 * r];
        if (fest && y > schnitt + 1) sicht = schnitt - 1;   // Pfeiler oder Wand, vom Schnitt durchtrennt
    }
    if (s >= 0 && Z.f[s] >= sicht) return s;
    let best = s, weit = 1e9;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        const j = Z.zelleUnter(x + dx, z + dz, schnitt), w = dx * dx + dz * dz;
        if (j >= 0 && Z.f[j] >= sicht - 4 && Z.f[j] <= sicht + 2 && w < weit) { best = j; weit = w; }
    }
    return best;
}

/* ---------- Erkennen ---------- */
// Ein kleines Stück, von dem es sowohl hinauf als auch hinunter weitergeht, ist eine Treppe
function istTreppe(Z, zellen, erlaubt) {
    if (zellen.length >= RAUM_MIN_BEREICH) return false;
    const drin = new Set(zellen), ys = zellen.map(i => Z.f[i]), lo = Math.min(...ys), hi = Math.max(...ys);
    let hinauf = false, hinunter = false;
    for (const i of zellen) Z.nachbarn(i, j => { if (!drin.has(j) && erlaubt[j]) { if (Z.f[j] > hi) hinauf = true; if (Z.f[j] < lo) hinunter = true; } });
    return hinauf && hinunter;
}
// Raum an (x, z) unter der Schnitthöhe füllen. → { zellen, Z } oder { fehler }
function raumFuellen(m, x, z, schnitt = null, opts = {}) {
    const R = opts.radius || 160;
    const Z = new RaumZellen(m, { x1: x - R, z1: z - R, x2: x + R, z2: z + R });
    const s = zelleAn(Z, Math.floor(x), Math.floor(z), schnitt == null ? Infinity : schnitt);
    if (s < 0) return { fehler: tr('Hier gibt es keinen Boden mit zwei Blöcken Platz darüber.') };
    if (Z.flag[s] & RZ_TUER) return { fehler: tr('Das ist eine Tür – klick in den Raum daneben.') };
    const innen = (Z.flag[s] & RZ_INNEN) !== 0;
    if (!innen && !opts.aussen) return { fehler: tr('Hier ist unter freiem Himmel. Außenräume zeichnest du von Hand (Modus „Von Hand“).') };
    const erlaubt = new Uint8Array(Z.n);
    for (let i = 0; i < Z.n; i++) erlaubt[i] = !(Z.flag[i] & RZ_TUER) && ((Z.flag[i] & RZ_INNEN) !== 0) === innen && !(opts.vergeben && opts.vergeben(Z, i)) ? 1 : 0;
    erlaubt[s] = 1;
    const [teil] = raumKomponenten(Z, erlaubt, RAUM_FUELL_MAX, [s]);
    if (teil.voll) return { fehler: tr('Der Bereich ist riesig und hat kein Ende – ist er wirklich ein Raum? Zeichne ihn lieber von Hand.') };
    const zellen = raumTeilen(Z, teil, opts.teilen !== false).find(t => t.includes(s));
    const treppe = istTreppe(Z, zellen, erlaubt);
    if (treppe || zellen.length < RAUM_MIN) return { fehler: treppe || teil.length >= RAUM_MIN ? tr('Das ist eine Treppe oder Stufe zwischen zwei Höhen – klick in den Raum darüber oder darunter.') : tr('Das ist zu klein für einen Raum.') };
    // am Rand des Suchfensters abgeschnitten?
    const rand = zellen.some(i => { const c = Z.col[i], lx = c % Z.W, lz = (c - lx) / Z.W; return lx === 0 || lz === 0 || lx === Z.W - 1 || lz === Z.H - 1; });
    return { zellen, Z, abgeschnitten: rand && Z.W === 2 * R + 1 };
}

// Alle Innenräume in einem Rechteck. → { raeume: [zellen …], Z }
function raeumeImBereich(m, b, opts = {}) {
    const Z = new RaumZellen(m, b, opts.y || null, true);
    const erlaubt = new Uint8Array(Z.n);
    for (let i = 0; i < Z.n; i++) erlaubt[i] = (Z.flag[i] & RZ_INNEN) && !(Z.flag[i] & RZ_TUER) && !(opts.vergeben && opts.vergeben(Z, i)) ? 1 : 0;
    // Zellen neben einer Tür: kleine Räume dort sind gebaut (Hütte, Kammer) und bleiben, Höhlentaschen ohne Tür nicht
    const tuer = new Uint8Array(Z.n);
    for (let i = 0; i < Z.n; i++) if (Z.flag[i] & RZ_TUER) Z.nachbarn(i, j => { tuer[j] = 1; });
    const raeume = [];
    for (const k of raumKomponenten(Z, erlaubt)) {
        for (const t of raumTeilen(Z, k, opts.teilen !== false, opts.linien || null)) {
            if (t.art === 'vordach') continue;
            const gross = t.length >= (t.art === 'gang' ? GANG_LAENGE : opts.min ?? RAUM_MIN_BEREICH) || (t.length >= RAUM_MIN && t.some(i => tuer[i]));
            if (gross && !istTreppe(Z, t, erlaubt)) raeume.push(t);
        }
    }
    return { raeume, Z };
}

/* ---------- Quader ---------- */
// Zellen eines Raums (Besitzer rid in Z.raum) gierig in Quader zerlegen
function raumQuader(Z, zellen, rid) {
    const W = Z.W, fuss = i => Z.f[i] + 1;
    const fremd = j => Z.raum[j] !== rid && !(Z.flag[j] & RZ_TUER);
    const genommen = new Uint8Array(Z.n);
    const order = [...zellen].sort((a, b) => Z.col[a] - Z.col[b] || Z.f[a] - Z.f[b]);
    const out = [];
    // Streifen von Spalten zählen: eigene freie Zellen mit Füßen in [y1, y2] (±1), fremde mit Füßen in [y1 − 1, y2 + 1]
    const zaehle = (lx1, lz1, lx2, lz2, y1, y2) => {
        let gewinn = 0, fr = 0, ny1 = y1, ny2 = y2;
        for (let lz = lz1; lz <= lz2; lz++) for (let lx = lx1; lx <= lx2; lx++) {
            const c = lz * W + lx;
            for (let j = Z.start[c]; j < Z.start[c + 1]; j++) {
                const y = fuss(j);
                if (Z.raum[j] === rid && !genommen[j] && y >= y1 - 1 && y <= y2 + 1) { gewinn++; if (y < ny1) ny1 = y; if (y > ny2) ny2 = y; }
            }
        }
        for (let lz = lz1; lz <= lz2; lz++) for (let lx = lx1; lx <= lx2; lx++) {
            const c = lz * W + lx;
            for (let j = Z.start[c]; j < Z.start[c + 1]; j++) { const y = fuss(j); if (fremd(j) && y >= ny1 - 1 && y <= ny2 + 1) fr++; }
        }
        return { gewinn, fr, ny1, ny2 };
    };
    for (const s of order) {
        if (genommen[s]) continue;
        const c = Z.col[s];
        let lx1 = c % W, lz1 = (c - lx1) / W, lx2 = lx1, lz2 = lz1, y1 = fuss(s), y2 = y1;
        for (let weiter = true; weiter;) {
            weiter = false;
            for (const r of [0, 2, 1, 3]) {
                const st = r === 0 ? (lx2 + 1 < W ? [lx2 + 1, lz1, lx2 + 1, lz2] : null)
                    : r === 1 ? (lx1 > 0 ? [lx1 - 1, lz1, lx1 - 1, lz2] : null)
                        : r === 2 ? (lz2 + 1 < Z.H ? [lx1, lz2 + 1, lx2, lz2 + 1] : null)
                            : (lz1 > 0 ? [lx1, lz1 - 1, lx2, lz1 - 1] : null);
                if (!st) continue;
                const k = zaehle(...st, y1, y2);
                if (!k.gewinn || k.fr) continue;
                // wächst die Höhe, dürfen auch im bisherigen Quader keine fremden Zellen dazukommen
                if ((k.ny1 < y1 || k.ny2 > y2) && zaehle(lx1, lz1, lx2, lz2, k.ny1, k.ny2).fr) continue;
                if (r === 0) lx2++; else if (r === 1) lx1--; else if (r === 2) lz2++; else lz1--;
                y1 = k.ny1; y2 = k.ny2;
                weiter = true;
            }
        }
        for (let lz = lz1; lz <= lz2; lz++) for (let lx = lx1; lx <= lx2; lx++) {
            const cc = lz * W + lx;
            for (let j = Z.start[cc]; j < Z.start[cc + 1]; j++) if (Z.raum[j] === rid && fuss(j) >= y1 && fuss(j) <= y2) genommen[j] = 1;
        }
        genommen[s] = 1;
        out.push({ x1: Z.x1 + lx1, y1, z1: Z.z1 + lz1, x2: Z.x1 + lx2, y2, z2: Z.z1 + lz2 });
    }
    return out;
}

/* ---------- Spawnplätze ---------- */
// Bis zu n Zellen, möglichst weit auseinander (erst die nahe der Mitte, dann immer die weiteste)
function raumPlaetze(Z, zellen, n = raumPlaetzeZahl(zellen.length)) {
    const ok = zellen.filter(i => !(Z.flag[i] & (RZ_WASSER | RZ_TUER)));
    if (!ok.length) return [];
    const X = ok.map(i => Z.x(i)), Y = ok.map(i => Z.fuss(i)), ZZ = ok.map(i => Z.z(i));
    const mx = X.reduce((s, v) => s + v, 0) / ok.length, my = Y.reduce((s, v) => s + v, 0) / ok.length, mz = ZZ.reduce((s, v) => s + v, 0) / ok.length;
    const d2 = (k, x, y, z) => (X[k] - x) ** 2 + 4 * (Y[k] - y) ** 2 + (ZZ[k] - z) ** 2;
    let erst = 0;
    for (let k = 1; k < ok.length; k++) if (d2(k, mx, my, mz) < d2(erst, mx, my, mz)) erst = k;
    const min = new Float64Array(ok.length).fill(Infinity);
    const out = [];
    let cur = erst;
    while (out.length < Math.min(n, ok.length)) {
        out.push([X[cur], Y[cur], ZZ[cur]]);
        let best = -1;
        for (let k = 0; k < ok.length; k++) {
            const d = d2(k, X[cur], Y[cur], ZZ[cur]);
            if (d < min[k]) min[k] = d;
            if (min[k] > 0 && (best < 0 || min[k] > min[best])) best = k;
        }
        if (best < 0) break;
        cur = best;
    }
    return out;
}

/* ---------- Räume als Objekte ---------- */
function newRaum(name = '') {
    return { id: '', name, farbe: RAUM_FARBEN[0], quelle: 'erkannt', art: 'raum', innen: true, quader: [], plaetze: [], plaetzeZahl: '', zellen: 0, info: '', gefahr: '', ohneName: false };
}
function hydrateRaum(r) {
    const out = withDefaults(newRaum(), r || {});
    out.quader = (Array.isArray(r?.quader) ? r.quader : []).filter(q => q && ['x1', 'y1', 'z1', 'x2', 'y2', 'z2'].every(k => Number.isFinite(+q[k])))
        .map(q => ({ x1: Math.min(+q.x1, +q.x2), y1: Math.min(+q.y1, +q.y2), z1: Math.min(+q.z1, +q.z2), x2: Math.max(+q.x1, +q.x2), y2: Math.max(+q.y1, +q.y2), z2: Math.max(+q.z1, +q.z2) }));
    out.plaetze = (Array.isArray(r?.plaetze) ? r.plaetze : []).filter(p => Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every(v => Number.isFinite(+v))).map(p => p.slice(0, 3).map(Number));
    return out;
}
const RAUM_ART = { raum: tr('Raum'), gang: tr('Gang'), hoehle: tr('Höhle') };
const raumById = id => (state.welt.raeume || []).find(r => r.id === id);
function raumBox(r) {
    if (!r?.quader?.length) return null;
    const q = r.quader;
    return { x1: Math.min(...q.map(b => b.x1)), y1: Math.min(...q.map(b => b.y1)), z1: Math.min(...q.map(b => b.z1)),
        x2: Math.max(...q.map(b => b.x2)), y2: Math.max(...q.map(b => b.y2)), z2: Math.max(...q.map(b => b.z2)) };
}
// Liegt eine Stelle (Block x, y, z; y = Füße oder Block) im Raum? Mit dem Spielraum des Datapacks (−1 … +1 in der Höhe)
const raumEnthaelt = (r, x, y, z) => (r.quader || []).some(b => x >= b.x1 && x <= b.x2 && z >= b.z1 && z <= b.z2 && y >= b.y1 - 1 && y <= b.y2 + 1);
const raumZellenZahl = r => r.zellen || 0;

// Aus Zellen einen Raum berechnen (Quader, Plätze, Größe, innen?)
function raumAusZellen(Z, zellen, rid) {
    for (const i of zellen) Z.raum[i] = rid;
    const innen = zellen.filter(i => Z.flag[i] & RZ_INNEN).length * 2 >= zellen.length;
    return { quader: raumQuader(Z, zellen, rid), plaetze: raumPlaetze(Z, zellen), zellen: zellen.length, innen, art: RAUM_ART[zellen.art] ? zellen.art : 'raum' };
}
// Einen Raum, der über mehrere Etagen geht, in einen Raum je Etage teilen: [größter, …] oder null, wenn es nichts zu teilen gibt
function raumNachEtagen(m, r) {
    const { Z, zellen } = raumZellenAusQuader(m, r.quader);
    if (!Z || !zellen.length) return null;
    const teile = raumTeile(Z, zellen).flatMap(k => raumEtagen(Z, k)).sort((a, b) => b.length - a.length);
    const gross = teile.filter((t, k) => !k || t.length >= RAUM_MIN_BEREICH);
    if (teile.length < 2) return null;
    gross.forEach((t, k) => { t.art = r.art || 'raum'; for (const i of t) Z.raum[i] = k + 1; });
    return gross.map((t, k) => ({ y: t.y, ...raumAusZellen(Z, t, k + 1) }));
}
const raumHoehe = r => { const b = raumBox(r); return b ? b.y2 - b.y1 : 0; };
const raumMehrereEtagen = r => r.quelle !== 'hand' && raumHoehe(r) > 2;

// Zellen des Weltmodells, die in den Quadern eines Raums liegen (für Plätze, Zusammenfassen, Teilen)
function raumZellenAusQuader(m, quader) {
    if (!quader.length) return { Z: null, zellen: [] };
    const b = raumBox({ quader });
    const Z = new RaumZellen(m, { x1: b.x1 - 1, z1: b.z1 - 1, x2: b.x2 + 1, z2: b.z2 + 1 });
    const zellen = [];
    for (let i = 0; i < Z.n; i++) {
        const x = Z.x(i), z = Z.z(i), y = Z.fuss(i);
        if (!(Z.flag[i] & RZ_TUER) && quader.some(q => x >= q.x1 && x <= q.x2 && z >= q.z1 && z <= q.z2 && y >= q.y1 && y <= q.y2)) zellen.push(i);
    }
    return { Z, zellen };
}

// Spawnplätze (und Größe) eines Raums aus dem Weltmodell neu bestimmen; Quader bleiben
function raumPlaetzeNeu(m, r) {
    const { Z, zellen } = raumZellenAusQuader(m, r.quader);
    if (!Z) return r;
    r.plaetze = raumPlaetze(Z, zellen, raumPlaetzeZahl(zellen.length, r.plaetzeZahl));
    r.zellen = zellen.length;
    return r;
}

// Raum entlang einer Linie a → b teilen: [links, rechts] (je { quader, plaetze, zellen, innen }) oder null
function raumTeilenLinie(m, r, a, b) {
    const { Z, zellen } = raumZellenAusQuader(m, r.quader);
    if (!Z || zellen.length < 2) return null;
    const seite = i => (b.x - a.x) * (Z.z(i) + 0.5 - a.z) - (b.z - a.z) * (Z.x(i) + 0.5 - a.x) > 0;
    const A = zellen.filter(seite), B = zellen.filter(i => !seite(i));
    if (!A.length || !B.length) return null;
    return [raumAusZellen(Z, A, 1), raumAusZellen(Z, B, 2)];
}

// Raum von Hand: Rechteck mit Füße-Höhe von … bis. Mit Weltmodell kommen Plätze dazu.
function raumVonHand(m, rect, y1, y2) {
    const q = { x1: rect.x1, y1: Math.min(y1, y2), z1: rect.z1, x2: rect.x2, y2: Math.max(y1, y2), z2: rect.z2 };
    const out = { quader: [q], plaetze: [], zellen: (q.x2 - q.x1 + 1) * (q.z2 - q.z1 + 1), innen: false };
    if (m) {
        const { Z, zellen } = raumZellenAusQuader(m, [q]);
        if (Z) { out.plaetze = raumPlaetze(Z, zellen); out.zellen = zellen.length; }
    }
    return out;
}

// Füße-Höhen im Rechteck (Oberfläche: Gelände) – Vorschlag für einen Raum von Hand
function raumHoeheVorschlag(m, rect, schnitt = null, tiefe = 16) {
    const ys = [];
    const step = Math.max(1, Math.floor(Math.max(rect.x2 - rect.x1, rect.z2 - rect.z1) / 64));
    for (let z = rect.z1; z <= rect.z2; z += step) for (let x = rect.x1; x <= rect.x2; x += step) {
        const y = wmStehY(m, x, z, schnitt);
        if (y == null || (schnitt != null && y < schnitt - tiefe)) continue;
        ys.push(y);
    }
    if (!ys.length) return null;
    ys.sort((a, b) => a - b);
    // unter einem Schnitt: einzelne Löcher und Treppen nach unten ziehen den Boden nicht ins Stockwerk darunter
    return [ys[schnitt == null ? 0 : Math.floor(ys.length * 0.08)], ys[ys.length - 1] + 2];
}
