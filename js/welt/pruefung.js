'use strict';

/* =====================================================================
 * Prüfung mit Ort (reine Logik, ohne Oberfläche) – die Karte zeigt das Ergebnis als Marker (karte/pruefung.js)
 *
 * kartenPruefung(dim) → [{ stufe, ref, x, y, z, text }]
 *   stufe  err (blockiert den Export) · warn · info (Hinweis, z. B. Loot-Stelle ohne Kategorie)
 *   ref    Verweis auf das Element der Karte (g~<id>, sp~<id>~<i>, …), y fehlt bei Flächen
 *
 * Zwei Quellen:
 *   1. dieselben Prüfungen wie vor dem Export (checkGebiet, checkRegel, checkRaum, Mob-Plan) – nur mit Ort
 *   2. das Weltmodell: Steht der Punkt in der Wand, reicht die Kopfhöhe für den höchsten Mob, ist Boden darunter,
 *      gibt es am Schalter wirklich einen Schalter und an der gesetzten Loot-Stelle einen Block?
 * Das Weltmodell ist der Stand des letzten Welt-Exports – deshalb sind diese Meldungen nie Fehler, nur Hinweise.
 * ===================================================================== */

// Diese Mobs fliegen (oder dürfen schweben): kein Boden nötig
const MOB_FLIEGT = new Set(['ghast', 'happy_ghast', 'phantom', 'blaze', 'vex', 'bat', 'bee', 'allay', 'parrot', 'wither', 'ender_dragon', 'breeze']);
const PRUEF_FALL = 3;       // so viele Blöcke darf ein Punkt über dem Boden liegen (mehr gibt Fallschaden)
const SCHALTER_RE = /(_button|_pressure_plate|:lever)$/;

/* Passt jemand mit so viel Kopfhöhe an die Stelle (y = Füße)? null = ja oder keine Daten, sonst
 * { art: 'wand' } · { art: 'kopf', frei } · { art: 'lava' } · { art: 'luft', boden (Y oder null) } */
function platzPruefen(m, x, y, z, hoehe = 2, fliegt = false) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (!m.saeule(x, z) || y < m.yMin || y >= m.yMax) return null;
    const id = i => (i > 0 ? m.palette[i]?.id || '' : '');
    const fuss = m.block(x, y, z);
    // Halbe Blöcke (Teppich, Stufe, Schnee) an den Füßen stören nicht
    if (!m.frei(fuss) && m.klasse(fuss) !== WK.halb) return { art: 'wand' };
    if (id(fuss) === 'minecraft:lava') return { art: 'lava' };
    for (let k = 1; k < hoehe; k++) if (y + k < m.yMax && !m.frei(m.block(x, y + k, z))) return { art: 'kopf', frei: k };
    if (fliegt || !m.frei(fuss)) return null;
    for (let yy = y - 1; yy >= m.yMin; yy--) {
        const b = m.block(x, yy, z);
        if (id(b) === 'minecraft:lava') return { art: 'lava' };
        if (m.klasse(b) === WK.fluessig) return null;      // fällt ins Wasser
        if (!m.frei(b)) return y - 1 - yy > PRUEF_FALL ? { art: 'luft', boden: yy } : null;
    }
    return { art: 'luft', boden: null };
}
function platzText(p, wer, hoehe) {
    switch (p.art) {
        case 'wand': return tr`${wer} steckt in einem Block.`;
        case 'lava': return tr`${wer} steht in oder über Lava.`;
        case 'kopf': return tr`${wer} braucht ${hoehe} Blöcke Platz, frei sind nur ${p.frei}.`;
        case 'luft': return p.boden == null ? tr`${wer} schwebt über dem Nichts.` : tr`${wer} schwebt in der Luft – der Boden ist erst auf Y ${p.boden}.`;
    }
    return '';
}

// Mob-Arten (Kurznamen) einer Welle, Aktion oder Auswahl { mob, vanilla }
const mobTypVon = x => x.vanilla || mobEntryById(x.mob)?.mob.id || '';
// Der Mob mit dem größten Platzbedarf: { typ, hoehe, fliegt (alle fliegen) }
function groessterMob(typen) {
    const t = [...new Set(typen.filter(Boolean))];
    if (!t.length) return { typ: '', hoehe: 2, fliegt: false };
    const typ = t.reduce((a, b) => (mobHoehe(b) > mobHoehe(a) ? b : a));
    return { typ, hoehe: mobHoehe(typ), fliegt: t.every(x => MOB_FLIEGT.has(mobKurz(x))) };
}
const gebietMobs = g => g.wellen.flatMap(w => w.mobs.map(mobTypVon));
const regelMobs = r => r.dann.filter(d => d.art === 'mobs').map(mobTypVon);
// Welche Mobs erscheinen in einem Raum (aus Gebieten und Regeln)?
const raumMobs = id => [...(state.welt.gebiete || []).filter(g => g.art === 'raum' && g.raum === id).flatMap(gebietMobs),
    ...aktiveRegeln().filter(r => r.ort.art === 'raum' && r.ort.raum === id).flatMap(regelMobs),
    ...(state.welt.spawns || []).filter(s => s.ort.art === 'raum' && s.ort.obj.id === id).flatMap(s => s.w.mobs.map(mobTypVon))];

function kartenPruefung(dim = 'minecraft:overworld') {
    // Regeln und Gebiete, die aus einem Tag entstehen, haben auf der Karte keinen eigenen Platz: Sie zeigen auf den Ort
    return mitTags(u => kartenPruefungRoh(dim).map(e => ({ ...e, ref: u.herkunft.get(String(e.ref).split('~').slice(0, 2).join('~')) || e.ref })));
}
function kartenPruefungRoh(dim) {
    const out = [];
    const ober = dim === 'minecraft:overworld';
    const m = ober && typeof weltModell !== 'undefined' ? weltModell : null;
    const melde = (stufe, ref, p, text) => {
        if (!p || !isNum(p.x) || !isNum(p.z)) return;
        out.push({ stufe, ref, x: N(p.x), z: N(p.z), y: isNum(p.y) ? N(p.y) : null, text });
    };
    // Meldungen der Export-Prüfung mit einem Ort versehen
    const uebernehmen = (ref, p, fn) => { const l = []; fn(l); l.forEach(([stufe, text]) => melde(stufe, ref, p, text)); };
    // Platz an einer Stelle prüfen (Koordinaten sind Blöcke)
    const platz = (ref, p, wer, hoehe = 2, fliegt = false) => {
        if (!m || ![p.x, p.y, p.z].every(isNum)) return;
        const r = platzPruefen(m, N(p.x), N(p.y), N(p.z), hoehe, fliegt);
        if (r) melde('warn', ref, { x: N(p.x) + 0.5, y: p.y, z: N(p.z) + 0.5 }, platzText(r, wer, hoehe));
    };
    const mitMob = (text, g) => (g.typ ? `${text} (${mobTypName(g.typ)})` : text);

    // Spawn-Gebiete und ihre Punkte
    for (const g of state.welt.gebiete || []) {
        if ((g.dimension || 'minecraft:overworld') !== dim) continue;
        const c = gebietCenter(g);
        uebernehmen('g~' + g.id, c && { x: c.x + 0.5, z: c.z + 0.5 }, l => checkGebiet(g, l));
        if (g.art !== 'punkte') continue;
        const gr = groessterMob(gebietMobs(g));
        g.punkte.forEach((p, i) => platz(`sp~${g.id}~${i}`, p, mitMob(tr`Spawnpunkt ${i + 1} von „${g.name || g.id}“`, gr), gr.hoehe, gr.fliegt));
    }

    // Mob-Spawning an Orten
    for (const s of state.welt.spawns || []) {
        if (s.ort.dim !== dim) continue;
        const b = s.ort.box;
        uebernehmen(s.ort.key, s.ort.weit ? null : { x: (b.x1 + b.x2 + 1) / 2, z: (b.z1 + b.z2 + 1) / 2 }, l => checkSpawn(s, l));
    }

    // Räume
    if (ober) for (const r of state.welt.raeume || []) {
        const b = raumBox(r);
        const mitte = b && { x: (b.x1 + b.x2 + 1) / 2, y: b.y1, z: (b.z1 + b.z2 + 1) / 2 };
        uebernehmen('r~' + r.id, mitte, l => checkRaum(r, l));
        const mobs = raumMobs(r.id);
        if (!mobs.length || !b) continue;
        if (!r.plaetze.length) { melde('warn', 'r~' + r.id, mitte, tr`Raum „${r.name}“ hat keine Spawnplätze – Mobs erscheinen auf der Oberfläche darüber.`); continue; }
        if (!m) continue;
        const gr = groessterMob(mobs);
        const schlecht = r.plaetze.filter(([x, y, z]) => platzPruefen(m, x, y, z, gr.hoehe, gr.fliegt));
        if (schlecht.length) {
            melde('warn', 'r~' + r.id, mitte, tr`Raum „${r.name}“: ${schlecht.length} von ${r.plaetze.length} Spawnplätzen passen nicht für ${mobTypName(gr.typ)} (${gr.hoehe} Blöcke hoch).`);
        }
    }

    // Regeln
    for (const r of state.regeln || []) {
        if (!r.an || regelOrtDim(r.ort) !== dim) continue;
        const o = r.ort, box = regelOrtBox(o);
        const p = o.art === 'punkt' ? { x: N(o.punkt.x) + 0.5, y: o.punkt.y, z: N(o.punkt.z) + 0.5 } : box && { x: (box.x1 + box.x2 + 1) / 2, z: (box.z1 + box.z2 + 1) / 2 };
        const ref = 'e~' + r.id;
        // ohne Ort auf der Karte (überall): Die Meldung steht nur in der Prüfung vor dem Export
        uebernehmen(ref, p, l => checkRegel(r, l));
        const mobs = regelMobs(r);
        if (o.art === 'punkt' && mobs.length) { const gr = groessterMob(mobs); platz(ref, o.punkt, mitMob(tr`Regel „${regelName(r)}“: Der Punkt für die Mobs`, gr), gr.hoehe, gr.fliegt); }
        const s = r.wenn.pos;
        if (m && r.wenn.art === 'schalter' && [s.x, s.y, s.z].every(isNum) && m.saeule(N(s.x), N(s.z))) {
            const b = m.block(N(s.x), N(s.y), N(s.z));
            if (!SCHALTER_RE.test(b > 0 ? m.palette[b]?.id || '' : '')) melde('warn', ref, { x: N(s.x) + 0.5, y: s.y, z: N(s.z) + 0.5 }, tr`Regel „${regelName(r)}“: Bei ${s.x} ${s.y} ${s.z} steht kein Knopf, Hebel und keine Druckplatte.`);
        }
    }

    // Startplattformen und Lobby
    for (const b of state.bausteine || []) {
        if (b.typ !== 'plattformen' || (b.dimension || 'minecraft:overworld') !== dim) continue;
        b.punkte.forEach((p, i) => platz(`p~${b.id}~${i}`, p, tr`${b.name} – Plattform ${i + 1}`));
    }
    const lp = state.spiel?.lobby?.an && state.spiel.lobby.punkt;
    if (lp && (lp.dim || 'minecraft:overworld') === dim) platz(null, lp, tr('Der Lobby-Punkt'));

    // Mob-Plan
    const plan = state.welt.mobplan;
    if (ober && plan) {
        for (const [uuid, d] of Object.entries(plan.entscheid)) {
            uebernehmen('m~' + uuid, d, l => checkMobEntscheid(uuid, d, l));
            if (d.art !== 'ersetzen' || !m) continue;
            // nur, was der neue Mob schlechter macht: Der alte steht ja schon dort
            const typ = mobTypVon(d);
            if (!typ || mobHoehe(typ) <= mobHoehe(d.typ)) continue;
            const r = platzPruefen(m, d.x, d.y, d.z, mobHoehe(typ), true);
            if (r?.art === 'kopf') melde('warn', 'm~' + uuid, d, platzText(r, tr`${mobTypName(typ)} statt ${mobTypName(d.typ)}`, mobHoehe(typ)));
        }
        for (const w of plan.wunsch) {
            uebernehmen('mw~' + w.id, { x: N(w.x) + 0.5, y: w.y, z: N(w.z) + 0.5 }, l => checkWunschMob(w, l));
            const typ = mobTypVon(w);
            if (typ) platz('mw~' + w.id, w, tr`Neuer Mob „${wunschName(w)}“`, mobHoehe(typ), MOB_FLIEGT.has(mobKurz(typ)));
        }
    }

    // Loot-Stellen
    const kats = new Set((state.welt.kategorien || []).map(k => k.id));
    for (const s of state.welt.lootStellen || []) {
        if ((s.dimension || 'minecraft:overworld') !== dim || spotHidden(s)) continue;
        const ref = 'l~' + Csv.key(s), p = { x: s.x + 0.5, y: s.y, z: s.z + 0.5 };
        if (kats.size && !kats.has(s.kategorie)) melde('info', ref, p, tr`${spotLabel(s)}: kein Loot – wird nicht befüllt.`);
        if (s.status === 'weg' && s.kategorie) melde('warn', ref, p, tr`${spotLabel(s)}: war im letzten Scan nicht mehr da.`);
        else if (m && s.manuell && !ENTITY_ARTS.has(spotArt(s)) && m.saeule(s.x, s.z) && N(s.y) >= m.yMin && N(s.y) < m.yMax && m.klasse(m.block(s.x, N(s.y), s.z)) === WK.luft) {
            melde('warn', ref, p, tr`${spotLabel(s)}: Dort steht in der Welt noch kein Block – ohne ihn kann das Datapack nichts befüllen.`);
        }
    }
    const rang = { err: 0, warn: 1, info: 2 };
    return out.sort((a, b) => rang[a.stufe] - rang[b.stufe]);
}
