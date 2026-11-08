'use strict';

/* =====================================================================
 * Spawn-Gebiete und Angriffswellen – Datenmodell und Datapack-Funktionen
 *
 * Jedes Gebiet beantwortet: wo (Punkte, Rechteck, Kreis), wann (Auslöser), welche und wie viele
 * (Wellen) und wann Schluss ist (Grenzen). Die Oberfläche steht in zusammenbau/gebiete.js.
 *
 * Funktionen je Gebiet (P = gebiete/<id>):
 *   P/pruefen          im Takt: Spieler im Bereich, Mobs zählen, Auslöser, Wellen, Zurücksetzen
 *   P/ausloesen        von Hand (Panel/Befehl): bereit → Welle 1, läuft → nächste Welle
 *   P/welle_<k>        Welle k starten (Ansage)
 *   P/w<k>/…           Spawnen, Prüfen, „besiegt“ der Welle k
 *   P/ort, P/hier      freie Stelle suchen und dort den nächsten Mob beschwören
 *   P/fertig           nach der letzten Welle: Belohnung, Abkühlzeit
 *   P/zuruecksetzen    Mobs entfernen, Wellen von vorn
 *
 * Mobs einer Welle: eigene Vorlagen (mobs/<vorlage>) oder normale Mobs (mobs/vanilla/<id>, Tags mob_vanilla, mob_vanilla_<id>)
 * Raid-Anzeige: Bossbar <ns>:g_<id> mit Welle und verbleibenden Mobs, nur für Spieler im Auslöse-Bereich
 * Auslöser „Glocke“: Statistik minecraft.custom:minecraft.bell_ring im Scoreboard <ns>.glocke
 * Tags: gebiet_<id>, welle_<id>_<k> (dazu die Event-Tags der Mob-Vorlagen)
 * Zustand im Scoreboard: #g.<id>.status 0 = bereit, 1 = läuft, 2 = fertig · #g.<id>.w<k> 0 = nicht gestartet,
 * 1 = spawnt, 2 = alle da, 3 = besiegt
 * ===================================================================== */

const TRIGGERS = [
    ['betreten', tr('Spieler betritt den Bereich')],
    ['naehe', tr('Spieler in der Nähe eines Punktes')],
    ['zeit', tr('Zeitpunkt in der Runde')],
    ['ereignis', tr('Ereignis (Welle besiegt)')],
    ['takt', tr('Dauernd im Takt')],
    ['glocke', tr('Spieler läutet eine Glocke im Bereich')],
    ['knopf', tr('Nur per Knopf / Befehl')]
];
const NEXT_WAVE = [['alle_tot', tr('wenn alle Mobs tot sind')], ['rest', tr('wenn nur noch X übrig sind')], ['zeit', tr('nach Zeit')]];
const BOSSBAR_COLORS = [['red', tr('Rot')], ['yellow', tr('Gelb')], ['green', tr('Grün')], ['blue', tr('Blau')], ['purple', tr('Violett')], ['pink', tr('Pink')], ['white', tr('Weiß')]];
const BOSSBAR_STYLES = [['progress', tr('durchgehend')], ['notched_6', tr('6 Abschnitte')], ['notched_10', tr('10 Abschnitte')], ['notched_12', tr('12 Abschnitte')], ['notched_20', tr('20 Abschnitte')]];
const REWARDS = [
    ['', tr('Keine')],
    ['kategorie', tr('Loot-Kategorie nachfüllen')],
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
        id: '', name, farbe: '#d14b3d', dimension: 'minecraft:overworld', art: 'punkte',
        punkte: [], rechteck: { x1: '', z1: '', x2: '', z2: '' }, kreis: { x: '', z: '', r: 16 },
        ausloeser: {
            art: 'betreten', rand: 8, yVon: '', yBis: '', punkt: { x: '', y: '', z: '' }, radius: 16,
            zeit: 300, ereignis: { gebiet: '', welle: 1 }, takt: 20, wiederholen: false, abkuehlung: 60
        },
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
    if (g.art === 'punkte' && !g.punkte.length) err(tr('Es hat keine Spawnpunkte.'));
    else if (g.art === 'punkte' && g.punkte.some(p => !isNum(p.x) || !isNum(p.y) || !isNum(p.z))) err(tr('Ein Spawnpunkt hat keine vollständigen Koordinaten.'));
    else if (!spawnBox(g)) err(g.art === 'kreis' ? tr('Mitte und Radius des Kreises fehlen.') : tr('Die Ecken des Rechtecks fehlen.'));
    if (g.art !== 'punkte' && g.dimension === 'minecraft:the_nether') warn(tr('Eine Fläche im Nether: „Oberfläche“ ist dort das Bedrock-Dach. Nimm im Nether besser feste Spawnpunkte.'));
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
    const a = g.ausloeser;
    if (a.art === 'ereignis') {
        const src = gebietById(a.ereignis.gebiet);
        if (!src) err(tr('Auslöser „Ereignis“: Kein Gebiet gewählt.'));
        else if (!src.wellen[N(a.ereignis.welle) - 1]) err(tr`Auslöser „Ereignis“: ${src.name} hat keine Welle ${a.ereignis.welle}.`);
    }
    if (a.art === 'naehe' && ![a.punkt.x, a.punkt.y, a.punkt.z].every(isNum)) err(tr('Auslöser „In der Nähe“: Der Punkt hat keine vollständigen Koordinaten.'));
    if (a.art === 'zeit' && !isNum(a.zeit)) err(tr('Auslöser „Zeitpunkt“: Keine Zeit angegeben.'));
    const tb = triggerBox(g);
    if (tb) {
        const f = forceloadCmds(g.dimension, tb.x1, tb.z1, tb.x2, tb.z2);
        if (f.chunks > 256) err(tr`Der Bereich ist ${f.chunks} Chunks groß – Minecraft kann höchstens 256 auf einmal geladen halten. Mach das Gebiet kleiner.`);
        else if (f.chunks > 64) warn(tr`Der Bereich ist ${f.chunks} Chunks groß und bleibt während der Runde geladen. Das kostet Serverleistung.`);
    }
    const b = g.belohnung;
    if (b.art === 'kategorie') {
        if (!(state.welt.kategorien || []).some(k => k.id === b.kategorie)) err(tr('Belohnung: Keine Loot-Kategorie gewählt.'));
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
    const vanilla = new Set(gebiete.flatMap(g => g.wellen.flatMap(w => w.mobs.filter(x => x.vanilla).map(x => x.vanilla))));
    if (vanilla.size && state.mobs.some(e => e.id === 'vanilla')) rt.problems.push(['err', tr('Eine Mob-Vorlage heißt „vanilla“ – diese ID ist für normale Mobs reserviert. Benenne die Vorlage um.')]);
    for (const id of vanilla) {
        if (!MOB_BY_ID.has(id)) continue;
        rt.add(fnPath(`mobs/vanilla/${id}`), fnHeader(tr`Normaler Mob ${id} (für Wellen)`) + fnBody([
            `summon minecraft:${id} ~ ~ ~ {Tags:[${[evTag.base(), evTag.mob(), 'mob_vanilla', 'mob_vanilla_' + id, evTag.neu()].map(q).join(',')}],PersistenceRequired:1b,CanPickUpLoot:0b}`
        ]));
    }
    // Glocke läuten: Statistik zählen, nach allen Gebieten zurücksetzen
    if (gebiete.some(g => g.ausloeser.art === 'glocke')) {
        rt.hook.objectives.push(`scoreboard objectives add ${dpObj('glocke')} minecraft.custom:minecraft.bell_ring`);
        rt.hook.los.push(`scoreboard players reset * ${dpObj('glocke')}`);
        rt.hook.takt.push(`scoreboard players reset * ${dpObj('glocke')}`);
    }
    if (gebiete.length) {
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
    const inBox = boxSelector(tb);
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
    const f = forceloadCmds(dim, tb.x1, tb.z1, tb.x2, tb.z2);
    rt.hook.forceload.push(f);
    // Belohnung außerhalb des Bereichs: deren Chunk ebenfalls laden
    const bp = g.belohnung.pos;
    if (g.belohnung.art && g.belohnung.art !== 'kategorie' && !(N(bp.x) >= tb.x1 && N(bp.x) <= tb.x2 && N(bp.z) >= tb.z1 && N(bp.z) <= tb.z2)) {
        rt.hook.forceload.push(forceloadCmds(dim, N(bp.x), N(bp.z), N(bp.x), N(bp.z)));
    }
    const los = [];
    if (g.art === 'punkte') {
        for (const p of g.punkte) los.push(`execute in ${dim} run summon minecraft:marker ${N(p.x) + 0.5} ${N(p.y)} ${N(p.z) + 0.5} {Tags:[${q(ns)},${q(SP)}]}`);
    }
    los.push(`scoreboard players set ${s('aus')} 0`, call('bereit'));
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
        `execute in ${dim} store result score ${s('da')} if entity ${inBox}`,
        `execute store result score ${s('lebend')} if entity @e[tag=${G},tag=${ns}_mob]`
    ];
    if (a.art === 'betreten') pr.push(`execute if score ${s('status')} matches 0 if score ${s('da')} matches 1.. run ${call('ausloesen')}`);
    if (a.art === 'naehe') pr.push(`execute if score ${s('status')} matches 0 in ${dim} positioned ${N(a.punkt.x) + 0.5} ${N(a.punkt.y)} ${N(a.punkt.z) + 0.5} if entity @a[distance=..${Math.max(1, Math.round(num(a.radius, 16)))},gamemode=!spectator] run ${call('ausloesen')}`);
    if (a.art === 'zeit') pr.push(`execute if score ${s('status')} matches 0 if score ${s('aus')} matches 0 if score ${sc('zeit')} matches ${T(a.zeit)}.. run ${call('ausloesen')}`);
    if (a.art === 'glocke') pr.push(`execute if score ${s('status')} matches 0 in ${dim} if entity ${boxSelector(tb, `,scores={${dpObj('glocke')}=1..}`)} run ${call('ausloesen')}`);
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
    if (a.wiederholen && !takt) {
        pr.push(`execute if score ${s('status')} matches 2 run scoreboard players remove ${s('abk')} ${TAKT}`,
            `execute if score ${s('status')} matches 2 if score ${s('abk')} matches ..0 run ${call('bereit')}`);
    }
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
        add('takt_welle', tr('Takt: nächste Welle spawnen (nach der letzten wieder Welle 1)'), [
            `scoreboard players set ${s('tk')} 0`,
            `scoreboard players add ${s('welle')} 1`,
            `execute if score ${s('welle')} matches ${K + 1}.. run scoreboard players set ${s('welle')} 1`,
            waves.map((w, i) => `execute if score ${s('welle')} matches ${i + 1} run ${call('welle_' + (i + 1))}`)
        ]);
    } else {
        add('ausloesen', tr('Auslösen: bereit → Welle 1, läuft → nächste Welle, fertig → von vorn'), [
            `execute if score ${s('status')} matches 1 run return run ${call('naechste')}`,
            `execute if score ${s('status')} matches 2 run ${call('bereit')}`,
            a.art === 'zeit' && !a.wiederholen ? `scoreboard players set ${s('aus')} 1` : null,
            K ? call('welle_1') : null
        ]);
        add('naechste', tr('Nächste Welle sofort starten'), waves.slice(0, -1).map((w, i) =>
            `execute if score ${s('welle')} matches ${i + 1} run return run ${call('welle_' + (i + 2))}`));
    }
    if (a.art === 'ereignis') {
        const src = gebietById(a.ereignis.gebiet);
        dpEvent(rt, `${src.id}_w${N(a.ereignis.welle)}`, [`execute if score ${s('status')} matches 0 run ${call('ausloesen')}`]);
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
    if (g.art === 'punkte') {
        add('ort', tr('Zufälligen freien Spawnpunkt wählen'), [
            `tag @e[type=minecraft:marker,tag=${ns}_frei] remove ${ns}_frei`,
            `execute as @e[type=minecraft:marker,tag=${SP}] at @s${noPlayerNear} run tag @s add ${ns}_frei`,
            `execute as @e[type=minecraft:marker,tag=${ns}_frei,sort=random,limit=1] at @s run ${call('hier')}`,
            `tag @e[type=minecraft:marker,tag=${ns}_frei] remove ${ns}_frei`
        ]);
    } else {
        const bx = spawnBox(g);
        const circle = g.art === 'kreis';
        const r = circle ? Math.round(N(g.kreis.r)) : 0;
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
                addConst(sc('dx'), -Math.round(N(g.kreis.x))),
                `scoreboard players operation ${sc('dx')} *= ${sc('dx')}`,
                `scoreboard players operation ${sc('dz')} = ${sc('z')}`,
                addConst(sc('dz'), -Math.round(N(g.kreis.z))),
                `scoreboard players operation ${sc('dz')} *= ${sc('dz')}`,
                `scoreboard players operation ${sc('dx')} += ${sc('dz')}`,
                `scoreboard players set ${sc('r2')} ${r * r}`,
                `execute if score ${sc('dx')} <= ${sc('r2')} run function ${fnId(`${P}/versuch_ort`)} with storage ${ns}:tmp`
            ] : `function ${fnId(`${P}/versuch_ort`)} with storage ${ns}:tmp`,
            `execute if score ${sc('ok')} matches 0 if score ${sc('versuche')} matches 1.. run ${call('versuch')}`
        ]);
        add('versuch_ort', tr('Stelle auf der Oberfläche prüfen (kein Wasser, kein Spieler zu nah)'), [
            `$execute in ${dim} positioned $(x) 0 $(z) align xz positioned ~0.5 ~ ~0.5 positioned over motion_blocking_no_leaves unless block ~ ~-1 ~ #${ns}:fluessig${noPlayerNear} run ${call('hier')}`
        ]);
    }

    // ---------- Fertig / Belohnung ----------
    const reward = [];
    const lid = b.art && b.art !== 'kategorie' ? lootSourceId(b.lootTable) : '';
    if (b.art === 'kategorie') reward.push(`function ${fnId('loot/kategorie/' + b.kategorie)}`);
    if (b.art === 'truhe_entsperren') reward.push(`execute in ${dim} run data remove block ${bpos} lock`, `execute in ${dim} run loot replace block ${bpos} container.0 27 loot ${lid}`);
    if (b.art === 'truhe_setzen') reward.push(`execute in ${dim} run setblock ${bpos} minecraft:chest[facing=${b.facing || 'north'}]{LootTable:${q(lid)}}`);
    if (b.art === 'items') reward.push(`execute in ${dim} run loot spawn ${N(b.pos.x) + 0.5} ${N(b.pos.y)} ${N(b.pos.z) + 0.5} loot ${lid}`);
    if (!takt) {
        add('fertig', tr('Alle Wellen geschafft: Belohnung, Abkühlzeit'), [
            `scoreboard players set ${s('status')} 2`,
            bb ? [`bossbar set ${bb} players`, `bossbar set ${bb} visible false`] : null,
            a.wiederholen ? `scoreboard players set ${s('abk')} ${Math.max(TAKT, T(a.abkuehlung))}` : null,
            reward
        ]);
    }
}
