'use strict';

/* =====================================================================
 * Spawn-Gebiete und Angriffswellen – Datenmodell und Datapack-Funktionen
 *
 * Jedes Gebiet beantwortet: wo (Punkte, Rechteck, Kreis, Raum), welche und wie viele (Wellen) und wann Schluss
 * ist (Grenzen). Wann es losgeht, sagen Regeln (datapack/regeln.js, „Dann: Wellen starten“) oder der Knopf im
 * Panel; nur der Modus „endlos im Takt“ läuft von selbst. Die Oberfläche steht in ereignisse/ereignisse.js.
 *
 * Funktionen je Gebiet (P = gebiete/<id>):
 *   P/pruefen          im Takt: Spieler im Bereich, Mobs zählen, Wellen, Zurücksetzen
 *   P/starten          aus einer Regel: bereit oder fertig → Welle 1 (läuft es schon, passiert nichts)
 *   P/ausloesen        von Hand (Panel/Befehl): bereit → Welle 1, läuft → nächste Welle
 *   P/welle_<k>        Welle k starten (Ansage)
 *   P/w<k>/…           Spawnen, Prüfen, „besiegt“ der Welle k
 *   P/ort, P/hier      freie Stelle suchen und dort den nächsten Mob beschwören
 *   P/r_versuch …      Raum: zufälligen Spawnplatz aus dem Storage <ns>:raeume nehmen (datapack/raeume.js)
 *   P/fertig           nach der letzten Welle: Belohnung, Abkühlzeit
 *   P/zuruecksetzen    Mobs entfernen, Wellen von vorn
 *
 * Mobs einer Welle: eigene Vorlagen (mobs/<vorlage>) oder normale Mobs (mobs/vanilla/<id>, Tags mob_vanilla, mob_vanilla_<id>)
 * Raid-Anzeige: Bossbar <ns>:g_<id> mit Welle und verbleibenden Mobs, nur für Spieler im Auslöse-Bereich
 * Ereignisse: <id>_w<k> (Welle k besiegt), <id>_fertig (alle Wellen besiegt)
 * Tags: gebiet_<id>, welle_<id>_<k> (dazu die Event-Tags der Mob-Vorlagen)
 * Raum: Spieler „im Bereich“ sind die mit <ns>.raum = Nummer des Raums; Spawn auf seinen Spawnplätzen.
 * Zustand im Scoreboard: #g.<id>.status 0 = bereit, 1 = läuft, 2 = fertig · #g.<id>.w<k> 0 = nicht gestartet,
 * 1 = spawnt, 2 = alle da, 3 = besiegt
 * ===================================================================== */

// Wie ein Gebiet losgeht: durch Regeln (oder den Knopf im Panel) oder endlos im Takt
const GEBIET_MODI = [
    ['regel', tr('Durch Regeln oder per Knopf')],
    ['takt', tr('Endlos im Takt, solange Spieler im Bereich sind')]
];
const NEXT_WAVE = [['alle_tot', tr('wenn alle Mobs tot sind')], ['rest', tr('wenn nur noch X übrig sind')], ['zeit', tr('nach Zeit')]];
const BOSSBAR_COLORS = [['red', tr('Rot')], ['yellow', tr('Gelb')], ['green', tr('Grün')], ['blue', tr('Blau')], ['purple', tr('Violett')], ['pink', tr('Pink')], ['white', tr('Weiß')]];
const BOSSBAR_STYLES = [['progress', tr('durchgehend')], ['notched_6', tr('6 Abschnitte')], ['notched_10', tr('10 Abschnitte')], ['notched_12', tr('12 Abschnitte')], ['notched_20', tr('20 Abschnitte')]];
const REWARDS = [
    ['', tr('Keine')],
    ['kategorie', tr('Loot eines Tags nachfüllen')],
    ['truhe_entsperren', tr('Gesperrte Truhe entsperren und befüllen')],
    ['truhe_setzen', tr('Neue Truhe setzen')],
    ['items', tr('Items fallen lassen')]
];

function newWelle() {
    return {
        mobs: [], verzoegerung: 0, abstand: 2,
        ansage: { an: false, titel: { de: '', en: '' }, untertitel: { de: '', en: '' }, farbe: 'gold', ton: '', ziel: 'gebiet' },
        naechste: { art: 'alle_tot', wert: 30 }
    };
}

function newGebiet(name = '') {
    return {
        id: '', name, info: '', gefahr: '', farbe: '#d14b3d', dimension: 'minecraft:overworld', art: 'punkte',
        ohneName: true,     // Gebiete heißen oft „Hinterhalt …“: Name nur auf Wunsch im Spiel (datapack/ortsname.js)
        punkte: [], rechteck: { x1: '', z1: '', x2: '', z2: '' }, kreis: { x: '', z: '', r: 16 }, raum: '',
        // art: 'regel' | 'takt' – der Rest beschreibt den Bereich, in dem Spieler zählen (Anzeige, Zurücksetzen, Takt)
        ausloeser: { art: 'regel', rand: 8, yVon: '', yBis: '', takt: 20 },
        wellen: [newWelle()],
        belohnung: { art: '', kategorie: '', lootTable: { mode: 'library', value: '' }, pos: { x: '', y: '', z: '' }, facing: 'north' },
        grenzen: { max: 8, abstand: 6, reset: true, resetNach: 30 },
        anzeige: { an: false, farbe: 'red', stil: 'progress', titel: { de: '', en: '' } }
    };
}

function hydrateGebiet(g) {
    const out = withDefaults(newGebiet(), g);
    out.wellen = (Array.isArray(g.wellen) ? g.wellen : []).map(w => {
        const nw = withDefaults(newWelle(), w);
        nw.mobs = (nw.mobs || []).map(x => ({ mob: x.mob || '', vanilla: x.vanilla || '', variante: x.variante || '', anzahl: x.anzahl ?? 1 }));
        return nw;
    });
    out.punkte = (Array.isArray(g.punkte) ? g.punkte : []).map(p => ({ x: p.x, y: p.y, z: p.z }));
    return out;
}

/* ---------- Geometrie ---------- */
const isNum = v => v !== '' && v != null && Number.isFinite(Number(v));
const N = v => Number(v);

// Spawn-Fläche als Rechteck { x1, z1, x2, z2, y1, y2 } oder null, wenn unvollständig
function spawnBox(g) {
    if (g.art === 'biom') return null;      // Wellen in einem Biom: rund um die Spieler dort (nur aus Tags, wellenAmOrt)
    if (g.art === 'raum') return raumBox(raumById(g.raum));
    if (g.art === 'punkte') {
        const p = g.punkte.filter(p => isNum(p.x) && isNum(p.y) && isNum(p.z));
        if (!p.length) return null;
        return {
            x1: Math.min(...p.map(a => N(a.x))), x2: Math.max(...p.map(a => N(a.x))),
            z1: Math.min(...p.map(a => N(a.z))), z2: Math.max(...p.map(a => N(a.z))),
            y1: Math.min(...p.map(a => N(a.y))), y2: Math.max(...p.map(a => N(a.y)))
        };
    }
    if (g.art === 'rechteck') {
        const r = g.rechteck;
        if (![r.x1, r.z1, r.x2, r.z2].every(isNum)) return null;
        return { x1: Math.min(N(r.x1), N(r.x2)), x2: Math.max(N(r.x1), N(r.x2)), z1: Math.min(N(r.z1), N(r.z2)), z2: Math.max(N(r.z1), N(r.z2)) };
    }
    const k = g.kreis;
    if (![k.x, k.z, k.r].every(isNum) || N(k.r) <= 0) return null;
    const r = Math.round(N(k.r));
    return { x1: N(k.x) - r, x2: N(k.x) + r, z1: N(k.z) - r, z2: N(k.z) + r };
}

// Auslöse-Bereich: Spawn-Fläche plus Rand, Höhe von–bis (leer = ganze Welt)
function triggerBox(g) {
    const b = spawnBox(g);
    if (!b) return null;
    // Raum: genau die Quader (mit dem Spielraum des Datapacks), kein Rand
    if (g.art === 'raum') return { x1: b.x1, x2: b.x2, z1: b.z1, z2: b.z2, y1: b.y1 - 1, y2: b.y2 + 1 };
    const rand = Math.max(0, Math.round(num(g.ausloeser.rand, 8)));
    const [ymin, ymax] = DIM_Y[g.dimension] || [-64, 320];
    const y1 = isNum(g.ausloeser.yVon) ? N(g.ausloeser.yVon) : ymin;
    const y2 = isNum(g.ausloeser.yBis) ? N(g.ausloeser.yBis) : ymax;
    return { x1: Math.floor(b.x1) - rand, x2: Math.floor(b.x2) + rand, z1: Math.floor(b.z1) - rand, z2: Math.floor(b.z2) + rand, y1: Math.min(y1, y2), y2: Math.max(y1, y2) };
}

// Volumen-Selektor für alle lebenden Spieler im Bereich (dx = Breite – 1, weil x … x+dx einschließlich)
function boxSelector(b, extra = '') {
    return `@a[x=${b.x1},y=${b.y1},z=${b.z1},dx=${b.x2 - b.x1},dy=${b.y2 - b.y1},dz=${b.z2 - b.z1},gamemode=!spectator${extra}]`;
}

function gebietCenter(g) {
    const b = spawnBox(g);
    if (!b) return null;
    if (g.art === 'kreis') return { x: N(g.kreis.x), z: N(g.kreis.z), y: null };
    return { x: Math.round((b.x1 + b.x2) / 2), z: Math.round((b.z1 + b.z2) / 2), y: b.y1 != null ? b.y2 : null };
}

const gebietById = id => (state.welt.gebiete || []).find(g => g.id === id);
const wellenMobCount = w => (w.mobs || []).reduce((s, x) => s + Math.max(0, Math.round(num(x.anzahl, 0))), 0);

/* ---------- Prüfung ---------- */
function checkGebiet(g, problems) {
    const L0 = tr`Gebiet „${g.name || g.id}“`;
    const err = m => problems.push(['err', `${L0}: ${m}`]);
    const warn = m => problems.push(['warn', `${L0}: ${m}`]);
    if (!/^[a-z0-9_]+$/.test(g.id)) err(tr`Die ID „${g.id}“ darf nur a–z, 0–9 und _ enthalten.`);
    if (g.art === 'raum') {
        const r = raumById(g.raum);
        if (!r) err(tr('Kein Raum gewählt (oder der Raum wurde gelöscht).'));
        else if (!r.quader.length) err(tr`Der Raum „${r.name}“ hat keine Fläche.`);
        else if (!r.plaetze.length) warn(tr`Der Raum „${r.name}“ hat keine Spawnplätze (Welt-Export laden und auf der Karte neu berechnen). Bis dahin erscheinen die Mobs auf der Oberfläche über dem Raum.`);
    } else if (g.art === 'biom') {
        if (!biomById(g.biom)) err(tr('Das Biom gibt es nicht (mehr).'));
    } else if (g.art === 'punkte' && !g.punkte.length) err(tr('Es hat keine Spawnpunkte.'));
    else if (g.art === 'punkte' && g.punkte.some(p => !isNum(p.x) || !isNum(p.y) || !isNum(p.z))) err(tr('Ein Spawnpunkt hat keine vollständigen Koordinaten.'));
    else if (!spawnBox(g)) err(g.art === 'kreis' ? tr('Mitte und Radius des Kreises fehlen.') : tr('Die Ecken des Rechtecks fehlen.'));
    if (!['punkte', 'biom'].includes(g.art) && g.dimension === 'minecraft:the_nether') warn(tr('Eine Fläche im Nether: „Oberfläche“ ist dort das Bedrock-Dach. Nimm im Nether besser feste Spawnpunkte.'));
    if (g.ohnePlaetze) warn(tr('Der Bereich ist in der Höhe begrenzt, hat aber keine Spawnplätze (Welt-Export laden und auf der Karte „Spawnplätze neu wählen“). Bis dahin erscheinen die Mobs auf der Oberfläche darüber.'));
    if (!g.wellen.length) warn(tr('Es hat keine Wellen – dort erscheint nichts.'));
    g.wellen.forEach((w, i) => {
        if (!w.mobs.length || !wellenMobCount(w)) err(tr`Welle ${i + 1} hat keine Mobs.`);
        for (const x of w.mobs) {
            if (x.vanilla) {
                const md = MOB_BY_ID.get(x.vanilla);
                if (!md) err(tr`Welle ${i + 1}: Den Mob „${x.vanilla}“ gibt es nicht.`);
                else if (!mobAvailable(md)) err(tr`Welle ${i + 1}: ${md.de} gibt es in ${versionLabel()} nicht.`);
                continue;
            }
            const e = mobEntryById(x.mob);
            if (!e) { err(tr`Welle ${i + 1}: Die Mob-Vorlage „${x.mob || '?'}“ gibt es nicht (mehr).`); continue; }
            if (x.variante && !e.varianten.some(v => v.id === x.variante)) err(tr`Welle ${i + 1}: ${mobEntryLabel(e)} hat keine Variante „${x.variante}“.`);
        }
    });
    const tb = triggerBox(g);
    if (tb) {
        const f = forceloadCmds(g.dimension, tb.x1, tb.z1, tb.x2, tb.z2);
        if (f.chunks > 256) err(tr`Der Bereich ist ${f.chunks} Chunks groß – Minecraft kann höchstens 256 auf einmal geladen halten. Mach das Gebiet kleiner.`);
        else if (f.chunks > 64) warn(tr`Der Bereich ist ${f.chunks} Chunks groß und bleibt während der Runde geladen. Das kostet Serverleistung.`);
    }
    const b = g.belohnung;
    if (b.art === 'kategorie') {
        if (!(state.welt.kategorien || []).some(k => k.id === b.kategorie)) err(tr('Belohnung: Kein Loot-Tag gewählt.'));
    } else if (b.art) {
        if (!lootSourceId(b.lootTable) || lootSourceId(b.lootTable) === 'minecraft:empty') err(tr('Belohnung: Keine Loot-Table gewählt.'));
        if (![b.pos.x, b.pos.y, b.pos.z].every(isNum)) err(tr('Belohnung: Die Position hat keine vollständigen Koordinaten.'));
    }
}

/* ---------- Datapack ---------- */
DATAPACK_PARTS.push(rt => {
    if (!datapackSupported()) return;
    const gebiete = state.welt.gebiete || [];
    const ids = new Set();
    for (const g of gebiete) {
        if (ids.has(g.id)) { rt.problems.push(['err', tr`Zwei Gebiete haben die ID „${g.id}“.`]); continue; }
        ids.add(g.id);
        const before = rt.problems.filter(p => p[0] === 'err').length;
        checkGebiet(g, rt.problems);
        if (rt.problems.filter(p => p[0] === 'err').length > before) continue;   // fehlerhafte Gebiete nicht erzeugen
        writeGebiet(rt, g);
    }
    // normale Mobs: eine Funktion je Mob-Art, mit denselben Event-Tags wie die Vorlagen
    const vanilla = new Set([...gebiete.flatMap(g => g.wellen.flatMap(w => w.mobs.filter(x => x.vanilla).map(x => x.vanilla))), ...regelVanillaMobs(), ...spawnVanillaMobs(), ...(typeof mobplanVanillaMobs === 'function' ? mobplanVanillaMobs() : [])]);
    if (vanilla.size && state.mobs.some(e => e.id === 'vanilla')) rt.problems.push(['err', tr('Eine Mob-Vorlage heißt „vanilla“ – diese ID ist für normale Mobs reserviert. Benenne die Vorlage um.')]);
    for (const id of vanilla) {
        if (!MOB_BY_ID.has(id)) continue;
        rt.add(fnPath(`mobs/vanilla/${id}`), fnHeader(tr`Normaler Mob ${id} (für Wellen, Regeln und den Mob-Plan)`) + fnBody([
            // „execute summon“ statt „summon … {…}“: Nur so bekommt der Mob, was er im Spiel hat (Bogen, Armbrust, Farbe …)
            `execute summon minecraft:${id} run function ${fnId('mobs/vanilla_neu')} {id:${q(id)}}`
        ]));
    }
    if (vanilla.size) rt.add(fnPath('mobs/vanilla_neu'), fnHeader(tr('Gerade beschworenen normalen Mob markieren (@s = der Mob)')) + fnBody([
        [evTag.base(), evTag.mob(), 'mob_vanilla', evTag.neu()].map(t => `tag @s add ${t}`),
        '$tag @s add mob_vanilla_$(id)',
        'data merge entity @s {PersistenceRequired:1b,CanPickUpLoot:0b}',
        // Spinnenreiter und Co. gehören dazu, zählen aber nicht mit
        `execute on passengers run tag @s add ${evTag.base()}`,
        `execute on vehicle run tag @s add ${evTag.base()}`
    ]));
    if (gebiete.length || regelnMitMobs() || (state.welt.spawns || []).length) {
        const maxAll = Math.max(1, Math.round(num(state.welt.maxMobs, 60)));
        rt.hook.los.push(`scoreboard players set ${sc('max_alle')} ${maxAll}`);
        // Blöcke, auf denen auf Flächen nicht gespawnt wird
        rt.add(`data/${dpNamespace()}/tags/block/fluessig.json`, JSON.stringify({ values: ['minecraft:water', 'minecraft:lava', 'minecraft:bubble_column'] }, null, 2) + '\n');
    }
});

function writeGebiet(rt, g) {
    const ns = dpNamespace(), O = dpObj();
    const id = g.id, P = `gebiete/${id}`;
    const s = x => sc(`g.${id}.${x}`);
    const G = `gebiet_${id}`, W = k => `welle_${id}_${k}`, SP = `${ns}_sp_${id}`;
    const dim = g.dimension;
    const a = g.ausloeser;
    const tb = triggerBox(g);
    const imRaum = g.art === 'raum';
    const biom = g.art === 'biom' ? biomById(g.biom) : null, BT = `${ns}_g_${id}`;
    const inBox = biom ? `@a[tag=${BT},gamemode=!spectator]` : imRaum ? raumSpieler(g.raum) : boxSelector(tb);
    const waves = g.wellen;
    const K = waves.length;
    const takt = a.art === 'takt';
    const T = sec => Math.max(0, Math.round(num(sec, 0) * 20));
    const minDist = Math.max(0, Math.round(num(g.grenzen.abstand, 6)));
    const maxHere = Math.max(1, Math.round(num(g.grenzen.max, 8)));
    const noPlayerNear = minDist > 0 ? ` unless entity @a[distance=..${minDist},gamemode=!spectator]` : '';
    const add = (path, what, lines) => rt.add(fnPath(`${P}/${path}`), fnHeader(tr`Gebiet „${g.name || id}“: ${what}`) + fnBody(lines));
    const call = path => `function ${fnId(`${P}/${path}`)}`;

    // ---------- Chunks, Start, Stop ----------
    if (tb) rt.hook.forceload.push(forceloadCmds(dim, tb.x1, tb.z1, tb.x2, tb.z2));
    // Belohnung außerhalb des Bereichs: deren Chunk ebenfalls laden
    const bp = g.belohnung.pos;
    if (g.belohnung.art && g.belohnung.art !== 'kategorie' && !(tb && N(bp.x) >= tb.x1 && N(bp.x) <= tb.x2 && N(bp.z) >= tb.z1 && N(bp.z) <= tb.z2)) {
        rt.hook.forceload.push(forceloadCmds(dim, N(bp.x), N(bp.z), N(bp.x), N(bp.z)));
    }
    const los = [];
    if (g.art === 'punkte') {
        for (const p of g.punkte) los.push(`execute in ${dim} run summon minecraft:marker ${N(p.x) + 0.5} ${N(p.y)} ${N(p.z) + 0.5} {Tags:[${q(ns)},${q(SP)}]}`);
    }
    los.push(call('bereit'));
    const b = g.belohnung;
    const bpos = `${N(b.pos.x)} ${N(b.pos.y)} ${N(b.pos.z)}`;
    const lockName = `${ns}_gesperrt`;
    if (b.art === 'truhe_entsperren') {
        // während der Runde gesperrt: öffnen kann sie nur, wer ein Item mit diesem Namen hält
        los.push(`execute in ${dim} run data merge block ${bpos} {lock:{components:{"minecraft:custom_name":${q(lockName)}}}}`);
        rt.hook.stop.push(`execute in ${dim} run data remove block ${bpos} lock`);
    }
    if (b.art === 'truhe_setzen') rt.hook.stop.push(`execute in ${dim} if block ${bpos} minecraft:chest run setblock ${bpos} minecraft:air`);
    // Raid-Anzeige (Bossbar)
    const bb = g.anzeige.an ? `${ns}:g_${id}` : null;
    const bbName = pick(g.anzeige.titel) || g.name || id;
    if (bb) {
        los.push(`bossbar remove ${bb}`, `bossbar add ${bb} ${textComp(bbName)}`, `bossbar set ${bb} color ${g.anzeige.farbe || 'red'}`, `bossbar set ${bb} style ${g.anzeige.stil || 'progress'}`, `bossbar set ${bb} visible false`);
        rt.hook.stop.push(`bossbar remove ${bb}`);
    }
    rt.hook.los.push(...los);
    rt.hook.takt.push(call('pruefen'));

    // ---------- Prüfen (jeder Takt) ----------
    const pr = [
        biom ? biomSpielerTaggen(biom, BT) : null,
        `execute in ${dim} store result score ${s('da')} if entity ${inBox}`,
        `execute store result score ${s('lebend')} if entity @e[tag=${G},tag=${ns}_mob]`
    ];
    if (takt) {
        const period = Math.max(TAKT, T(a.takt));
        pr.push(`execute if score ${s('da')} matches 1.. run scoreboard players add ${s('tk')} ${TAKT}`,
            `execute if score ${s('da')} matches 0 run scoreboard players set ${s('tk')} ${period}`,
            `execute if score ${s('da')} matches 1.. if score ${s('tk')} matches ${period}.. run ${call('takt_welle')}`);
    }
    waves.forEach((w, i) => {
        const k = i + 1;
        pr.push(`execute if score ${s('w' + k)} matches 1 run ${call(`w${k}/spawnen`)}`,
            `execute if score ${s('w' + k)} matches 1..2 run ${call(`w${k}/pruefen`)}`);
    });
    if (g.grenzen.reset) {
        const after = Math.max(TAKT, T(g.grenzen.resetNach));
        pr.push(`execute if score ${s('da')} matches 0 if score ${s('status')} matches 1 run scoreboard players add ${s('leer')} ${TAKT}`,
            `execute if score ${s('da')} matches 1.. run scoreboard players set ${s('leer')} 0`,
            `execute if score ${s('leer')} matches ${after}.. run ${call('zuruecksetzen')}`);
    }
    if (bb) {
        // nur sichtbar, solange Wellen laufen – für alle Spieler im Bereich
        pr.push(`execute if score ${s('status')} matches 1 in ${dim} run bossbar set ${bb} players ${inBox}`,
            `execute unless score ${s('status')} matches 1 run bossbar set ${bb} players`);
    }
    add('pruefen', tr('Prüfung im Takt'), pr);

    // ---------- Bereit / Zurücksetzen ----------
    add('bereit', tr('Wellen auf Anfang (ohne Mobs zu entfernen)'), [
        bb ? `bossbar set ${bb} visible false` : null,
        `scoreboard players set ${s('status')} 0`,
        `scoreboard players set ${s('welle')} 0`,
        `scoreboard players set ${s('leer')} 0`,
        waves.map((w, i) => `scoreboard players set ${s('w' + (i + 1))} 0`),
        takt ? `scoreboard players set ${s('tk')} ${Math.max(TAKT, T(a.takt))}` : null
    ]);
    add('zuruecksetzen', tr('Alle Spieler sind weg: Mobs entfernen, Wellen von vorn'), [
        removeEntities(`@e[tag=${G}]`),
        call('bereit')
    ]);

    // ---------- Auslösen ----------
    if (takt) {
        add('ausloesen', tr('Nächste Welle jetzt (von Hand oder per Takt)'), [call('takt_welle')]);
        add('starten', tr('Aus einer Regel: nächste Welle jetzt'), [call('takt_welle')]);
        add('takt_welle', tr('Takt: nächste Welle spawnen (nach der letzten wieder Welle 1)'), [
            `scoreboard players set ${s('tk')} 0`,
            `scoreboard players add ${s('welle')} 1`,
            `execute if score ${s('welle')} matches ${K + 1}.. run scoreboard players set ${s('welle')} 1`,
            waves.map((w, i) => `execute if score ${s('welle')} matches ${i + 1} run ${call('welle_' + (i + 1))}`)
        ]);
    } else {
        add('ausloesen', tr('Von Hand: bereit → Welle 1, läuft → nächste Welle, fertig → von vorn'), [
            `execute if score ${s('status')} matches 1 run return run ${call('naechste')}`,
            call('starten')
        ]);
        add('starten', tr('Aus einer Regel: Wellen von vorn starten, wenn sie nicht schon laufen'), [
            `execute if score ${s('status')} matches 1 run return 0`,
            `execute if score ${s('status')} matches 2 run ${call('bereit')}`,
            K ? call('welle_1') : null
        ]);
        add('naechste', tr('Nächste Welle sofort starten'), waves.slice(0, -1).map((w, i) =>
            `execute if score ${s('welle')} matches ${i + 1} run return run ${call('welle_' + (i + 2))}`));
    }

    // ---------- Wellen ----------
    waves.forEach((w, i) => {
        const k = i + 1, last = k === K;
        const sw = x => s(`w${k}${x ? '.' + x : ''}`);
        const total = wellenMobCount(w);
        const an = w.ansage;
        const pre = an.ziel === 'alle' ? '' : `execute in ${dim} as ${inBox} run `;
        const ansage = [];
        if (an.an && (pick(an.titel) || pick(an.untertitel))) {
            const who = an.ziel === 'alle' ? '@a' : '@s';
            if (pick(an.untertitel)) ansage.push(`${pre}title ${who} subtitle ${textComp(pick(an.untertitel), 'white')}`);
            ansage.push(`${pre}title ${who} title ${textComp(pick(an.titel) || ' ', an.farbe || 'gold')}`);
        }
        if (an.an && an.ton) ansage.push(`execute ${an.ziel === 'alle' ? 'as @a' : `in ${dim} as ${inBox}`} at @s run playsound ${nsId(an.ton)} master @s ~ ~ ~ 1 1`);
        add(`welle_${k}`, tr`Welle ${k} starten`, [
            `scoreboard players set ${s('status')} 1`,
            `scoreboard players set ${s('welle')} ${k}`,
            `scoreboard players set ${sw()} 1`,
            `scoreboard players set ${sw('n')} 0`,
            `scoreboard players set ${sw('t')} 0`,
            `scoreboard players set ${sw('c')} ${T(w.verzoegerung)}`,
            `scoreboard players set ${sw('weiter')} 0`,
            k > 1 && !takt ? `scoreboard players set ${s('w' + (k - 1) + '.weiter')} 1` : null,
            bb ? [`bossbar set ${bb} name [${textComp(bbName)},${textComp(L(` – Welle ${k}/${K}`, ` – Wave ${k}/${K}`), 'gray')}]`,
                `bossbar set ${bb} max ${Math.max(1, total)}`, `bossbar set ${bb} value ${Math.max(1, total)}`, `bossbar set ${bb} visible true`] : null,
            ansage
        ]);
        // Spawnen: alle `abstand` Sekunden ein Mob (0 = alle auf einmal), solange Platz ist
        const spacing = T(w.abstand);
        add(`w${k}/spawnen`, tr`Welle ${k}: Zeit zählen, nächsten Mob beschwören`, [
            `scoreboard players remove ${sw('c')} ${TAKT}`,
            `execute if score ${sw('c')} matches 1.. run return 0`,
            call(`w${k}/versuch`)
        ]);
        add(`w${k}/versuch`, tr`Welle ${k}: einen Mob beschwören, wenn Platz ist`, [
            `execute if score ${s('lebend')} matches ${maxHere}.. run return 0`,
            `execute if score ${sc('alle')} >= ${sc('max_alle')} run return 0`,
            `scoreboard players set ${sc('ok')} 0`,
            `scoreboard players set ${sc('gw')} ${k}`,
            call('ort'),
            `execute if score ${sc('ok')} matches 0 run return 0`,
            `scoreboard players set ${sw('c')} ${spacing}`,
            `execute if score ${sw('n')} matches ${total}.. run scoreboard players set ${sw()} 2`,
            spacing === 0 ? `execute if score ${sw()} matches 1 run ${call(`w${k}/versuch`)}` : null
        ]);
        // Welcher Mob als n-ter kommt (z. B. 0–3 Skelette, 4–5 Zombies)
        let from = 0;
        const mobLines = [];
        for (const x of w.mobs) {
            const n = Math.max(0, Math.round(num(x.anzahl, 0)));
            if (!n) continue;
            let fn;
            if (x.vanilla) fn = fnId(`mobs/vanilla/${x.vanilla}`);
            else {
                const e = mobEntryById(x.mob);
                fn = mobFnId(e, x.variante ? e.varianten.find(vv => vv.id === x.variante) : null);
            }
            mobLines.push(`execute if score ${sw('n')} matches ${from}..${from + n - 1} run function ${fn}`);
            from += n;
        }
        add(`w${k}/mob`, tr`Welle ${k}: nächsten Mob hier beschwören und markieren`, [
            `tag @e[tag=${ns}_neu] remove ${ns}_neu`,
            mobLines,
            `tag @e[tag=${ns}_neu] add ${G}`,
            `tag @e[tag=${ns}_neu] add ${W(k)}`,
            `tag @e[tag=${ns}_neu] remove ${ns}_neu`,
            `scoreboard players add ${sw('n')} 1`,
            `scoreboard players add ${s('lebend')} 1`,
            `scoreboard players add ${sc('alle')} 1`
        ]);
        // Prüfen: Zeit, nächste Welle, besiegt
        const nx = w.naechste;
        const pr2 = [
            `scoreboard players add ${sw('t')} ${TAKT}`,
            `execute store result score ${sc('lw')} if entity @e[tag=${W(k)},tag=${ns}_mob]`,
            // Bossbar: noch nicht erschienene + lebende Mobs der laufenden Welle
            bb ? [`scoreboard players set ${sc('bb')} ${total}`, `scoreboard players operation ${sc('bb')} -= ${sw('n')}`, `scoreboard players operation ${sc('bb')} += ${sc('lw')}`,
                `execute if score ${s('welle')} matches ${k} store result bossbar ${bb} value run scoreboard players get ${sc('bb')}`] : null,
            `execute if score ${sw()} matches 2 if score ${sc('lw')} matches 0 run return run ${call(`w${k}/besiegt`)}`
        ];
        if (!last && !takt) {
            if (nx.art === 'zeit') pr2.push(`execute if score ${sw('weiter')} matches 0 if score ${sw('t')} matches ${T(nx.wert)}.. run ${call('welle_' + (k + 1))}`);
            if (nx.art === 'rest') pr2.push(`execute if score ${sw()} matches 2 if score ${sw('weiter')} matches 0 if score ${sc('lw')} matches ..${Math.max(0, Math.round(num(nx.wert, 0)))} run ${call('welle_' + (k + 1))}`);
        }
        add(`w${k}/pruefen`, tr`Welle ${k}: nächste Welle fällig? besiegt?`, pr2);
        add(`w${k}/besiegt`, tr`Welle ${k} ist besiegt`, [
            `scoreboard players set ${sw()} 3`,
            !last && !takt && nx.art === 'alle_tot' ? `execute if score ${sw('weiter')} matches 0 run ${call('welle_' + (k + 1))}` : null,
            dpEvent(rt, `${id}_w${k}`),
            last && !takt ? call('fertig') : null
        ]);
    });

    // ---------- Ort suchen ----------
    const hier = [
        `scoreboard players set ${sc('ok')} 1`,
        waves.map((w, i) => `execute if score ${sc('gw')} matches ${i + 1} run ${call(`w${i + 1}/mob`)}`)
    ];
    add('hier', tr('An dieser Stelle den nächsten Mob der laufenden Welle beschwören'), hier);
    writeOrtSuche(add, call, P, { art: g.art, dim, marker: SP, box: spawnBox(g), kreis: g.kreis, raum: g.raum, plaetze: g.plaetze?.length ? { id: `g_${id}`, liste: g.plaetze } : null,
        biom: g.biom, sel: inBox, typen: gebietMobs(g), abstand: minDist }, noPlayerNear);
    if (g.plaetze?.length) rt.hook.los.push(plaetzeCmd(`g_${id}`, g.plaetze));

    // ---------- Fertig / Belohnung ----------
    const reward = [];
    const lid = b.art && b.art !== 'kategorie' ? lootSourceId(b.lootTable) : '';
    if (b.art === 'kategorie') reward.push(`function ${fnId('loot/kategorie/' + b.kategorie)}`);
    if (b.art === 'truhe_entsperren') reward.push(`execute in ${dim} run data remove block ${bpos} lock`, `execute in ${dim} run loot replace block ${bpos} container.0 27 loot ${lid}`);
    if (b.art === 'truhe_setzen') reward.push(`execute in ${dim} run setblock ${bpos} minecraft:chest[facing=${b.facing || 'north'}]{LootTable:${q(lid)}}`);
    if (b.art === 'items') reward.push(`execute in ${dim} run loot spawn ${N(b.pos.x) + 0.5} ${N(b.pos.y)} ${N(b.pos.z) + 0.5} loot ${lid}`);
    if (!takt) {
        add('fertig', tr('Alle Wellen geschafft: Belohnung, Ereignis „fertig“'), [
            `scoreboard players set ${s('status')} 2`,
            bb ? [`bossbar set ${bb} players`, `bossbar set ${bb} visible false`] : null,
            reward,
            dpEvent(rt, `${id}_fertig`)
        ]);
    }
}

/* ---------- Spawnstelle suchen (Gebiete und Regeln) ----------
 * Schreibt P/ort und Hilfsfunktionen; findet ort eine freie Stelle, ruft es dort call('hier') auf (hier setzt #ok = 1).
 * spec.art: 'punkte' (Marker mit Tag spec.marker) · 'rechteck' / 'kreis' (zufällig auf der Oberfläche in spec.box /
 * spec.kreis) · 'raum' (Spawnplätze aus dem Storage <ns>:raeume, sonst Oberfläche über dem Raum) · 'punkt' (genau dort) ·
 * 'biom' (rund um einen der Spieler spec.sel, siehe writeUmSpieler in datapack/spawns.js) */
const plaetzeCmd = (id, liste) => `data modify storage ${dpNamespace()}:raeume ${id} set value [${liste.map(p => `{x:${p[0]},y:${p[1]},z:${p[2]}}`).join(',')}]`;
function writeOrtSuche(add, call, P, spec, noPlayerNear) {
    const ns = dpNamespace(), dim = spec.dim;
    if (spec.art === 'biom') {
        writeUmSpieler(add, call, P, { dim, sel: spec.sel, vorher: spec.vorher, biom: biomById(spec.biom), typen: spec.typen, abstand: spec.abstand ?? 8, weit: 32 });
        return;
    }
    if (spec.art === 'punkt') {
        const p = spec.punkt;
        add('ort', tr('Am Punkt beschwören'), [`execute in ${dim} positioned ${N(p.x) + 0.5} ${N(p.y)} ${N(p.z) + 0.5}${noPlayerNear} run ${call('hier')}`]);
        return;
    }
    if (spec.art === 'punkte') {
        add('ort', tr('Zufälligen freien Spawnpunkt wählen'), [
            `tag @e[type=minecraft:marker,tag=${ns}_frei] remove ${ns}_frei`,
            `execute as @e[type=minecraft:marker,tag=${spec.marker}] at @s${noPlayerNear} run tag @s add ${ns}_frei`,
            `execute as @e[type=minecraft:marker,tag=${ns}_frei,sort=random,limit=1] at @s run ${call('hier')}`,
            `tag @e[type=minecraft:marker,tag=${ns}_frei] remove ${ns}_frei`
        ]);
        return;
    }
    const raum = spec.art === 'raum' ? raumById(spec.raum) : null;
    // feste Spawnplätze aus dem Weltmodell: vom Raum oder von einem Bereich mit begrenzter Höhe
    const platz = spec.plaetze?.liste.length ? spec.plaetze : raum?.plaetze.length ? { id: raum.id, liste: raum.plaetze } : null;
    if (platz) {
        add('ort', tr('Zufälligen Spawnplatz im Raum wählen (bis zu 8 Versuche)'), [
            `scoreboard players set ${sc('versuche')} 8`,
            call('r_versuch')
        ]);
        add('r_versuch', tr('Ein Versuch: zufälligen Spawnplatz nehmen'), [
            `scoreboard players remove ${sc('versuche')} 1`,
            `execute store result storage ${ns}:tmp i int 1 run random value 0..${platz.liste.length - 1}`,
            `function ${fnId(`${P}/r_platz`)} with storage ${ns}:tmp`,
            `execute if score ${sc('ok')} matches 0 if score ${sc('versuche')} matches 1.. run ${call('r_versuch')}`
        ]);
        add('r_platz', tr('Spawnplatz Nummer i aus dem Storage holen'), [
            `$data modify storage ${ns}:tmp p set from storage ${ns}:raeume ${platz.id}[$(i)]`,
            `function ${fnId(`${P}/r_hier`)} with storage ${ns}:tmp p`
        ]);
        add('r_hier', tr('Am Spawnplatz beschwören, wenn kein Spieler zu nah ist'), [
            `$execute in ${dim} positioned $(x) $(y) $(z) align xz positioned ~0.5 ~ ~0.5${noPlayerNear} run ${call('hier')}`
        ]);
        return;
    }
    const bx = spec.art === 'raum' ? raumBox(raum) : spec.box;
    const circle = spec.art === 'kreis';
    const r = circle ? Math.round(N(spec.kreis.r)) : 0;
    add('ort', tr('Zufällige freie Stelle auf der Oberfläche suchen (bis zu 8 Versuche)'), [
        `scoreboard players set ${sc('versuche')} 8`,
        call('versuch')
    ]);
    add('versuch', tr('Ein Versuch: zufällige Stelle prüfen'), [
        `scoreboard players remove ${sc('versuche')} 1`,
        `execute store result score ${sc('x')} run random value ${Math.floor(bx.x1)}..${Math.floor(bx.x2)}`,
        `execute store result score ${sc('z')} run random value ${Math.floor(bx.z1)}..${Math.floor(bx.z2)}`,
        `execute store result storage ${ns}:tmp x int 1 run scoreboard players get ${sc('x')}`,
        `execute store result storage ${ns}:tmp z int 1 run scoreboard players get ${sc('z')}`,
        circle ? [
            // im Kreis? (x − mx)² + (z − mz)² ≤ r²
            `scoreboard players operation ${sc('dx')} = ${sc('x')}`,
            addConst(sc('dx'), -Math.round(N(spec.kreis.x))),
            `scoreboard players operation ${sc('dx')} *= ${sc('dx')}`,
            `scoreboard players operation ${sc('dz')} = ${sc('z')}`,
            addConst(sc('dz'), -Math.round(N(spec.kreis.z))),
            `scoreboard players operation ${sc('dz')} *= ${sc('dz')}`,
            `scoreboard players operation ${sc('dx')} += ${sc('dz')}`,
            `scoreboard players set ${sc('r2')} ${r * r}`,
            `execute if score ${sc('dx')} <= ${sc('r2')} run function ${fnId(`${P}/versuch_ort`)} with storage ${ns}:tmp`
        ] : `function ${fnId(`${P}/versuch_ort`)} with storage ${ns}:tmp`,
        `execute if score ${sc('ok')} matches 0 if score ${sc('versuche')} matches 1.. run ${call('versuch')}`
    ]);
    add('versuch_ort', tr('Stelle auf der Oberfläche prüfen (kein Wasser, kein Spieler zu nah)'), [
        `$execute in ${dim} positioned $(x) 0 $(z) align xz positioned ~0.5 ~ ~0.5 if loaded ~ ~ ~ positioned over motion_blocking_no_leaves unless block ~ ~-1 ~ #${ns}:fluessig${noPlayerNear} run ${call('hier')}`
    ]);
}
