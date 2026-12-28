'use strict';

/* =====================================================================
 * Biome als Orte (reine Logik, ohne Oberfläche)
 *
 * Ein Biom ist ein Ort wie ein Bereich: Man kann ihm Tags geben, Regeln, Wellen und Mob-Spawning. Es umfasst das ganze
 * Biom, egal wo es in der Welt liegt. An der Welt selbst ändert sich nichts.
 *   state.welt.biome: [{ id, name, farbe, dim, biome: ['forest', …], alle, yVon, yBis }]
 *     biome   Kurz-IDs ohne „minecraft:“ (auch „paket:id“ oder „#tag“) · alle: die ganze Dimension, egal welches Biom
 *     yVon / yBis  leer = ganze Höhe
 * Schlüssel des Orts: b~<id>. Biome liegen in keinem anderen Ort; alles Genauere geht ihnen vor (welt/tags.js).
 *
 * Im Spiel sieht das Datapack selbst nach („execute if biome“, Biom-Tag <ns>:ort_<id>). Auf der Karte braucht der
 * Generator die Biome aus dem Welt-Export (optional, docs/PANEL-SCHNITTSTELLE.md):
 *   biome.json            { zelle: 4, palette: ['minecraft:plains', …] }
 *   biome/<tx>_<tz>.bin   wie die Kacheln, aber in Zellen von 4 × 4 × 4 Blöcken: je Säule uint16 Anzahl Läufe, dann je
 *                         Lauf uint16 Länge (Zellen) und uint16 Palette-Index, von y_min aufwärts. Anzahl 0 = keine Daten.
 * ===================================================================== */

const BIOM_NETHER = ['nether_wastes', 'soul_sand_valley', 'crimson_forest', 'warped_forest', 'basalt_deltas'];
const BIOM_ENDE = ['the_end', 'end_highlands', 'end_midlands', 'small_end_islands', 'end_barrens'];
const biomKurz = b => String(b || '').trim().replace(/^(#?)minecraft:/, '$1');
const biomLang = b => { const t = b[0] === '#' ? '#' : '', id = b.slice(t.length); return t + (id.includes(':') ? id : 'minecraft:' + id); };
const biomName = b => BIOMES.get(biomKurz(b)) || biomKurz(b);
const biomDim = b => (BIOM_NETHER.includes(biomKurz(b)) ? 'minecraft:the_nether' : BIOM_ENDE.includes(biomKurz(b)) ? 'minecraft:the_end' : 'minecraft:overworld');
const BIOM_RE = /^#?[a-z0-9_.-]+(:[a-z0-9_./-]+)?$/;

const newBiomOrt = (extra = {}) => ({ id: '', name: '', farbe: '#7fb968', dim: 'minecraft:overworld', biome: [], alle: false, yVon: '', yBis: '', info: '', gefahr: '', ohneName: false, ...extra });
function hydrateBiome(liste) {
    const out = (Array.isArray(liste) ? liste : []).filter(b => b && typeof b === 'object').map(b => {
        const x = withDefaults(newBiomOrt(), b);
        x.biome = [...new Set((Array.isArray(b.biome) ? b.biome : []).map(biomKurz).filter(Boolean))];
        x.alle = !!x.alle;
        return x;
    });
    out.forEach((b, i) => { b.id = uniqueId(out.slice(0, i), b.id || b.name || 'biom'); });
    return out;
}
const biomById = id => (state.welt.biome || []).find(b => b.id === id) || null;
const biomOrtName = b => b.name || (b.alle ? DIMENSIONS.find(d => d[0] === b.dim)?.[1] || b.dim : b.biome.slice(0, 3).map(biomName).join(', ') + (b.biome.length > 3 ? ' …' : '')) || tr('Biom ohne Namen');
const biomHatHoehe = b => isNum(b.yVon) || isNum(b.yBis);
function biomHoehe(b) {
    const [ymin, ymax] = DIM_Y[b.dim] || [-64, 320];
    const a = isNum(b.yVon) ? N(b.yVon) : ymin, c = isNum(b.yBis) ? N(b.yBis) : ymax;
    return { y1: Math.min(a, c), y2: Math.max(a, c) };
}
// Biom-Tag im Datapack: data/<ns>/tags/worldgen/biome/ort_<id>.json
const biomTag = id => `#${dpNamespace()}:ort_${id}`;
function biomAnlegen(biome = [], extra = {}) {
    const l = (state.welt.biome ||= []);
    const b = newBiomOrt({ biome: [...new Set(biome.map(biomKurz))], farbe: TAG_FARBEN[(l.length + 6) % TAG_FARBEN.length], ...extra });
    if (b.biome.length && !extra.dim) b.dim = biomDim(b.biome[0]);
    b.name ||= biomOrtName(b);
    b.id = uniqueId(l, b.name);
    l.push(b);
    tagsNeu();
    return b;
}

/* ---------- Biome aus dem Welt-Export ---------- */
class BiomDaten {
    constructor(m, info, kacheln) {
        this.m = m;
        this.C = +info.zelle || 4;
        this.T = m.T / this.C;
        this.palette = (info.palette || []).map(biomKurz);
        this.kacheln = kacheln;
    }
    // Palette-Index an (x, y, z); -1 ohne Daten
    index(x, y, z) {
        const m = this.m, C = this.C;
        if (x < m.x1 || z < m.z1 || x >= m.x2 || z >= m.z2) return -1;
        const cx = Math.floor(x / C), cz = Math.floor(z / C), tx = Math.floor(cx / this.T), tz = Math.floor(cz / this.T);
        const k = this.kacheln.get(`${tx}_${tz}`);
        if (!k) return -1;
        let o = k.off[(cz - tz * this.T) * this.T + (cx - tx * this.T)];
        const n = k.d[o];
        if (!n) return -1;
        const cy = Math.max(0, Math.floor((y - m.yMin) / C));
        for (let r = 0, s = 0; r < n; r++) { s += k.d[o + 1 + 2 * r]; if (cy < s) return k.d[o + 2 + 2 * r]; }
        return k.d[o + 2 * n];
    }
    an(x, y, z) { return this.palette[this.index(x, y, z)] || ''; }
    // Zellen der Oberfläche (oder einer Höhe): fn(x, z, Biom-Index) – x, z sind die Ecke der Zelle
    zellen(y, fn) {
        const m = this.m, C = this.C;
        for (let z = Math.ceil(m.z1 / C) * C; z < m.z2; z += C) for (let x = Math.ceil(m.x1 / C) * C; x < m.x2; x += C) {
            const yy = y ?? this.oben(x, z), i = yy == null ? -1 : this.index(x, yy, z);
            if (i >= 0) fn(x, z, i);
        }
    }
    oben(x, z) {
        this.hoch ||= new Map();
        const k = x * 100003 + z;
        if (!this.hoch.has(k)) this.hoch.set(k, wmGelaende(this.m, x, z));
        return this.hoch.get(k);
    }
    // Fläche je Biom an der Oberfläche: Map id → { n (Zellen), x1, x2, z1, z2 }
    flaechen() {
        if (this.fl) return this.fl;
        const f = new Map();
        this.zellen(null, (x, z, i) => {
            const id = this.palette[i], e = f.get(id) || { n: 0, x1: Infinity, x2: -Infinity, z1: Infinity, z2: -Infinity };
            e.n++; e.x1 = Math.min(e.x1, x); e.x2 = Math.max(e.x2, x + this.C - 1); e.z1 = Math.min(e.z1, z); e.z2 = Math.max(e.z2, z + this.C - 1);
            f.set(id, e);
        });
        return (this.fl = f);
    }
}
async function biomDatenLesen(modell, byName) {
    const f = byName.get('biome.json');
    if (!f) return null;
    try {
        const info = JSON.parse(new TextDecoder().decode(await f.bytes()));
        const C = +info.zelle || 4, kacheln = new Map();
        if (!Array.isArray(info.palette) || modell.T % C) return null;
        for (const [name, x] of byName) {
            const t = name.match(/^biome\/(-?\d+_-?\d+)\.bin$/);
            if (t) kacheln.set(t[1], wmKachel(await x.bytes(), modell.T / C));
        }
        return kacheln.size ? new BiomDaten(modell, info, kacheln) : null;
    } catch { return null; }      // ohne Biome geht alles andere trotzdem
}
const biomDaten = (dim = 'minecraft:overworld') => (dim === 'minecraft:overworld' && typeof weltModell !== 'undefined' && weltModell?.biome) || null;

// Ort (für welt/tags.js): ohne Daten umfasst er rechnerisch nichts, das Datapack kennt ihn trotzdem
function biomOrt(b) {
    const d = biomDaten(b.dim), y = biomHoehe(b), set = new Set(b.biome);
    const enthaelt = b.alle ? (x, yy) => yy >= y.y1 && yy <= y.y2 : d ? (x, yy, z) => yy >= y.y1 && yy <= y.y2 && set.has(d.an(x, yy, z)) : () => false;
    let box = null;
    if (d) {
        const f = b.alle ? [{ x1: d.m.x1, x2: d.m.x2 - 1, z1: d.m.z1, z2: d.m.z2 - 1 }] : b.biome.map(id => d.flaechen().get(id)).filter(Boolean);
        if (f.length) box = { x1: Math.min(...f.map(e => e.x1)), x2: Math.max(...f.map(e => e.x2)), z1: Math.min(...f.map(e => e.z1)), z2: Math.max(...f.map(e => e.z2)), ...y };
    }
    return {
        key: 'b~' + b.id, art: 'biom', obj: b, name: biomOrtName(b), farbe: b.farbe, dim: b.dim, enthaelt, eltern: null, tiefe: 0, kinder: [],
        // weit: nirgends auf der Karte zu sehen (keine Biom-Daten, oder das Biom kommt in der Welt nicht vor)
        box: box || { x1: -3e7, x2: 3e7, z1: -3e7, z2: 3e7, ...y }, weit: !box, daten: !!d || b.alle,
        groesse: b.alle ? 1e18 : 1e15 + b.biome.length * 1e12 + (y.y2 - y.y1)
    };
}

/* ---------- Prüfung und Datapack ---------- */
function checkBiom(b, problems) {
    const L0 = tr`Biom „${biomOrtName(b)}“`;
    if (!/^[a-z0-9_]+$/.test(b.id)) problems.push(['err', tr`${L0}: Die ID „${b.id}“ darf nur a–z, 0–9 und _ enthalten.`]);
    if (b.alle) return;
    if (!b.biome.length) problems.push(['err', tr`${L0}: Es ist kein Biom gewählt.`]);
    for (const x of b.biome) {
        if (!BIOM_RE.test(x)) problems.push(['err', tr`${L0}: „${x}“ ist kein Biom.`]);
        else if (BIOMES.has(x) && !availIn('biomes', x)) problems.push(['err', tr`${L0}: ${biomName(x)} gibt es in ${versionLabel()} nicht.`]);
        else if (BIOMES.has(x) && biomDim(x) !== b.dim) problems.push(['warn', tr`${L0}: ${biomName(x)} gibt es normalerweise nur in einer anderen Dimension.`]);
    }
}
// execute-Teil „die Stelle liegt im Biom“ (Dimension, Biom) – Höhe extra
const biomIf = b => `if dimension ${b.dim}${b.alle ? '' : ` if biome ~ ~ ~ ${biomTag(b.id)}`}`;
// Spieler (nicht zuschauend) in einem Biom markieren: Befehle, die den Tag T setzen
function biomSpielerTaggen(b, T) {
    const y = biomHoehe(b);
    return [`tag @a remove ${T}`,
        `execute as @a[gamemode=!spectator] at @s ${biomIf(b)}${biomHatHoehe(b) ? ` if entity @s[y=${y.y1},dy=${y.y2 - y.y1}]` : ''} run tag @s add ${T}`];
}
// Biome, die das Datapack gerade braucht (Regeln, Gebiete, Mob-Spawning)
function biomeGebraucht() {
    const ids = new Set();
    for (const r of aktiveRegeln()) if (r.ort.art === 'biom') ids.add(r.ort.biom);
    for (const g of state.welt.gebiete || []) if (g.art === 'biom') ids.add(g.biom);
    // Mob-Spawning: das Biom selbst und die genaueren Biome, die es ausspart
    if ((state.welt.spawns || []).some(s => s.ort.art === 'biom')) for (const s of state.welt.spawns) if (s.ort.art === 'biom') ids.add(s.ort.obj.id);
    for (const { o } of ortsnamenListe()) if (o.art === 'biom') ids.add(o.obj.id);
    return [...ids].map(biomById).filter(Boolean);
}
DATAPACK_PARTS.push(rt => {
    if (!datapackSupported()) return;
    for (const b of biomeGebraucht()) {
        checkBiom(b, rt.problems);
        if (!b.alle && b.biome.length) rt.add(`data/${dpNamespace()}/tags/worldgen/biome/ort_${b.id}.json`, JSON.stringify({ values: b.biome.map(biomLang) }, null, 2) + '\n');
    }
});
