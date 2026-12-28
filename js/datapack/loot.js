'use strict';

/* =====================================================================
 * Loot-Stellen und Kategorien – Datenmodell und Datapack-Funktionen
 *
 * Eine Loot-Stelle ist ein Block (Truhe, Fass, Regal, Topf, Ofen, verdächtiger Sand …) oder ein
 * Item-Rahmen in der Welt. Jede Stelle gehört zu höchstens einer Kategorie (z. B. Burg, Mine);
 * die Kategorie bestimmt die Loot-Table. Wie befüllt wird, hängt an der Art der Stelle – das ist die Spalte
 * „gruppe“ der CSV (siehe docs/PANEL-SCHNITTSTELLE.md); fehlt sie, wird die Art aus dem Block abgeleitet.
 * Auf echten Servern geprüft:
 *
 *   behaelter     Truhe, Fass, Shulker …   wie Vanilla (LootTable, beim ersten Öffnen) oder sofort per /loot
 *   redstone      Spender, Werfer …        wie Behälter
 *   regal         3 Plätze                 /loot replace block … container.0 3; Loot-Table mit „Pool je Platz“: links, Mitte, rechts
 *                                          einzeln (<table>/links … in container.0–2)
 *   buecherregal  6 Plätze (nur Bücher)    /loot replace block … container.0 6; auf Wunsch freie Plätze mit Büchern auffüllen
 *   topf          1 Platz                  über den Helfer: /loot replace block speichert der Topf nicht – nach dem Entladen
 *                                          des Chunks wäre das Item weg (auf Servern geprüft); data modify markiert ihn
 *   ofen          3 Plätze                 über einen unsichtbaren Helfer (/loot nimmt den Ausgabeplatz nicht an):
 *                                          Loot-Table vom Typ Ofen Platz für Platz (<table>/zutat …), sonst nur das Ergebnis
 *   braustand     5 Plätze                 /loot insert – jedes Item kommt in den passenden Platz, der Rest fällt weg;
 *                                          mit „Pool je Platz“: Flaschen (container.0, 3), Zutat (3), Lohenstaub (4) einzeln
 *   plattenspieler 1 Schallplatte          /loot replace block … container.0 1 – spielt sofort, anderes nimmt er nicht an
 *   lagerfeuer    4 Plätze                 über eine Truhenlore als Zwischenablage (Items → Lagerfeuer), Garzeit aus der Table;
 *                                          brennt das Feuer, springt alles nach der Garzeit heraus (Essen gebraten)
 *   archaeologie  verdächtiger Sand/Kies   LootTable am Block
 *   rahmen        Item-Rahmen              /loot replace entity <uuid> contents
 *   lesepult      1 Buch                   kein Behälter: Buch über den Helfer, Blockzustand has_book je Blickrichtung
 *   ruestungsstaender 6 Plätze             Loot-Table vom Typ Rüstungsständer Platz für Platz (<table>/kopf …), sonst Kopf
 *   fahrzeug      Lore/Boot mit Truhe      wie Behälter, aber über die UUID: LootTable beim Öffnen oder sofort
 *                                          (Truhenlore, Trichterlore, Truhenboote, Bambusfloß mit Truhe)
 *
 *   loot/befuellen, loot/leeren           alle Kategorien
 *   loot/kategorie/<id>                   eine Kategorie befüllen (auch zum Nachfüllen), …/leeren
 * Entfernte Chunks werden kurz per forceload geladen und nach dem Befüllen wieder freigegeben.
 * ===================================================================== */

const LOOT_ARTS = {
    behaelter: { label: tr('Behälter'), icon: 'chest' },
    regal: { label: tr('Regal'), icon: 'oak_shelf' },
    buecherregal: { label: tr('Bücherregal'), icon: 'chiseled_bookshelf' },
    topf: { label: tr('Topf'), icon: 'decorated_pot' },
    ofen: { label: tr('Ofen'), icon: 'furnace' },
    braustand: { label: tr('Braustand'), icon: 'brewing_stand' },
    lagerfeuer: { label: tr('Lagerfeuer'), icon: 'campfire' },
    archaeologie: { label: tr('Archäologie'), icon: 'suspicious_sand' },
    rahmen: { label: tr('Rahmen'), icon: 'item_frame' },
    redstone: { label: tr('Redstone'), icon: 'dispenser' },
    lesepult: { label: tr('Lesepult'), icon: 'lectern' },
    plattenspieler: { label: tr('Plattenspieler'), icon: 'jukebox' },
    ruestungsstaender: { label: tr('Rüstungsständer'), icon: 'armor_stand' },
    fahrzeug: { label: tr('Lore/Boot mit Truhe'), icon: 'chest_minecart' }
};
// Arten, die Entities sind (Ziel über die UUID)
const ENTITY_ARTS = new Set(['rahmen', 'ruestungsstaender', 'fahrzeug']);
// Fahrzeuge mit Inventar (Spalte „block“ der CSV ist die Entity)
const VEHICLE_RE = /^(chest_minecart|hopper_minecart|.+_chest_boat|.+_chest_raft)$/;
const entityTypeOf = (art, s) => (art === 'fahrzeug'
    ? 'minecraft:' + (VEHICLE_RE.test(strip(s?.block)) ? strip(s.block) : 'chest_minecart')
    : { rahmen: `#${dpNamespace()}:rahmen`, ruestungsstaender: 'minecraft:armor_stand' }[art]);
// Entity einer Stelle: über die UUID, ohne UUID die nächste passende Entity an der Stelle
function entityTarget(s, at) {
    if (s.uuid) return { pre: '', sel: s.uuid };
    return { pre: `${at}execute positioned ${s.x + 0.5} ${s.y + 0.5} ${s.z + 0.5} run `, sel: `@e[type=${entityTypeOf(spotArt(s), s)},distance=..1.5,sort=nearest,limit=1]` };
}
// Lesepult: Blickrichtung aus der CSV, sonst alle vier prüfen
const lecternFacings = s => (['north', 'south', 'east', 'west'].includes(s.facing) ? [s.facing] : ['north', 'south', 'east', 'west']);
const CONTAINER_SLOTS = { dispenser: 9, dropper: 9, crafter: 9, hopper: 5 };

// Art aus dem Block (für CSV-Dateien ohne Spalte „gruppe“)
function artOfBlock(block) {
    const b = strip(block);
    if (/item_frame$/.test(b)) return 'rahmen';
    if (b === 'chiseled_bookshelf') return 'buecherregal';
    if (b === 'shelf' || /_shelf$/.test(b)) return 'regal';
    if (b === 'decorated_pot') return 'topf';
    if (/^(furnace|blast_furnace|smoker)$/.test(b)) return 'ofen';
    if (b === 'brewing_stand') return 'braustand';
    if (b === 'campfire' || b === 'soul_campfire') return 'lagerfeuer';
    if (/^(brushable_block|suspicious_sand|suspicious_gravel)$/.test(b)) return 'archaeologie';
    if (b in CONTAINER_SLOTS) return 'redstone';
    if (b === 'lectern') return 'lesepult';
    if (b === 'jukebox') return 'plattenspieler';
    if (b === 'armor_stand') return 'ruestungsstaender';
    if (VEHICLE_RE.test(b)) return 'fahrzeug';
    return 'behaelter';
}
const spotArt = s => (LOOT_ARTS[s.gruppe] ? s.gruppe : artOfBlock(s.block));
// Stellen, deren Art nicht aus der Spalte „gruppe“ kommt
const spotArtGuessed = s => !LOOT_ARTS[s.gruppe];
function spotSlots(s) {
    if (isNum(s.plaetze) && N(s.plaetze) > 0) return N(s.plaetze);
    const art = spotArt(s);
    if (art === 'fahrzeug') return strip(s.block) === 'hopper_minecart' ? 5 : 27;
    return { regal: 3, buecherregal: 6, topf: 1, ofen: 3, braustand: 5, lagerfeuer: 4, archaeologie: 1, rahmen: 1, lesepult: 1, plattenspieler: 1, ruestungsstaender: 6 }[art] || CONTAINER_SLOTS[strip(s.block)] || 27;
}
// Item zum Anzeigen: Die CSV nennt das Blockobjekt (shelf, brushable_block), nicht den Block
const SPOT_BLOCK_ITEM = { shelf: 'oak_shelf', brushable_block: 'suspicious_sand' };
const spotItem = s => SPOT_BLOCK_ITEM[strip(s.block)] || strip(s.block);

// „Passt zu“: für welche Loot-Stellen taugt eine Loot-Table (nach ihrem Typ)?
const TABLE_FITS = {
    chest: ['behaelter', 'redstone', 'fahrzeug', 'topf', 'ofen', 'braustand', 'regal', 'rahmen', 'lagerfeuer'],
    lectern: ['lesepult'],
    jukebox: ['plattenspieler'],
    armor_stand: ['ruestungsstaender'],
    shelf: ['regal'],
    bookshelf: ['buecherregal'],
    frame: ['rahmen'],
    pot: ['topf'],
    furnace: ['ofen'],
    brewing: ['braustand'],
    campfire: ['lagerfeuer'],
    archaeology: ['archaeologie'],
    generic: Object.keys(LOOT_ARTS),
    entity: ['mob']
};
function tableFits(t) {
    return TABLE_FITS[t.type] || [];
}
function tableFitsLabel(t) {
    const f = tableFits(t);
    if (!f.length) return tr('keine Loot-Stellen (nur über Befehle oder als Drops)');
    return f.map(a => (a === 'mob' ? tr('Mob-Drops') : LOOT_ARTS[a].label)).join(', ');
}

function newKategorie(name = '') {
    return { id: '', name, farbe: '#d14b3d', lootTable: { mode: 'library', value: '' }, befuellung: 'vanilla', nachfuellen: { an: false, nach: 600, wiederholen: false } };
}
/* ---------- Ausblenden ----------
 * Manche Blöcke sind nur Baumaterial (z. B. Regale als Deko). Ausgeblendete Stellen erscheinen nicht auf der Karte
 * und in der Liste und werden nie befüllt. Regeln je Art (state.welt.ausblenden = { arten: [art], leer: [art] }):
 * die ganze Art, oder alle Stellen der Art, die beim Scan leer waren. Pro Stelle überstimmt s.ausgeblendet
 * (true/false) die Regeln – so holt man einzelne zurück. Bleibt beim erneuten CSV-Import erhalten (kern/csv.js). */
const spotEmptyAtScan = s => s.inhalt !== '' && s.inhalt != null && Number(s.inhalt) === 0;
function spotHiddenByRule(s) {
    const r = state.welt.ausblenden || {};
    const art = spotArt(s);
    return (r.arten || []).includes(art) || ((r.leer || []).includes(art) && spotEmptyAtScan(s));
}
// … oder ein Tag „nur Deko“ (welt/tags.js)
const spotHiddenVonSelbst = s => spotHiddenByRule(s) || spotDeko(s);
const spotHidden = s => (s.ausgeblendet === true || s.ausgeblendet === false ? s.ausgeblendet : spotHiddenVonSelbst(s));
const visibleSpots = () => (state.welt.lootStellen || []).filter(s => !spotHidden(s));
// Einzelne Stellen aus- oder einblenden: Entspricht das der Regel, wird die Ausnahme wieder entfernt
function setSpotHidden(s, hide) {
    if (hide === spotHiddenVonSelbst(s)) delete s.ausgeblendet; else s.ausgeblendet = hide;
}

const spotsOf = k => (state.welt.lootStellen || []).filter(s => s.kategorie === k.id && s.status !== 'weg' && !spotHidden(s));

/* ---------- Befehle je Stelle ---------- */
const posOf = s => `${s.x} ${s.y} ${s.z}`;
// Loot-Table aus der eigenen Liste, falls die Kategorie eine nutzt (für Ofen-Plätze und Garzeit)
const katTable = k => (k.lootTable.mode === 'library' ? tableById(k.lootTable.value) : null);
// Loot-Tables mit einem Pool je Platz (Ofen, Rüstungsständer, Braustand und Regal mit „Pool je Platz“):
// [[platz, container-Index, Anzahl]] der benutzten Plätze, sonst null
const tableSlotsOf = (t, type) => (t && t.type === type && typeSlots(t)
    ? typeSlots(t).map(([slot]) => [slot, ...slotContainer(type, slot)]).filter(([slot]) => t.pools.some(p => poolSlot(p, type) === slot)) : null);
const furnaceSlotsOf = t => tableSlotsOf(t, 'furnace');
const ARMOR_CMD = { kopf: 'armor.head', brust: 'armor.chest', beine: 'armor.legs', fuesse: 'armor.feet', hand: 'weapon.mainhand', nebenhand: 'weapon.offhand' };

// hlp = { stand: Rüstungsständer (eine Hand als Zwischenablage), kiste: Truhenlore (4 Plätze) }
function fillCmds(s, lid, k, hlp) {
    const at = `execute in ${s.dimension} run `;
    const p = posOf(s);
    const t = katTable(k);
    switch (spotArt(s)) {
        case 'behaelter': case 'redstone':
            return k.befuellung === 'sofort'
                ? [`${at}data remove block ${p} LootTable`, `${at}loot replace block ${p} container.0 ${spotSlots(s)} loot ${lid}`]
                : [`${at}data merge block ${p} {Items:[],LootTable:${q(lid)}}`];
        case 'regal': case 'braustand': {
            const slots = tableSlotsOf(t, spotArt(s) === 'regal' ? 'shelf' : 'brewing');
            if (slots) return [`${at}data merge block ${p} {Items:[]}`, ...slots.map(([slot, i, n]) => `${at}loot replace block ${p} container.${i} ${n} loot ${lid}/${slot}`)];
            return spotArt(s) === 'regal' ? [`${at}loot replace block ${p} container.0 ${spotSlots(s)} loot ${lid}`]
                : [`${at}data merge block ${p} {Items:[]}`, `${at}loot insert ${p} loot ${lid}`];
        }
        case 'buecherregal': {
            const lines = [`${at}loot replace block ${p} container.0 ${spotSlots(s)} loot ${lid}`];
            // freie Plätze mit normalen Büchern auffüllen (der Blockzustand slot_N_occupied geht mit, auf Servern geprüft)
            if (t && t.type === 'bookshelf' && t.restBuecher) {
                for (let i = 0; i < 6; i++) lines.push(`execute in ${s.dimension} unless data block ${p} Items[{Slot:${i}b}] run item replace block ${p} container.${i} with minecraft:book`);
            }
            return lines;
        }
        case 'plattenspieler':
            return [`${at}loot replace block ${p} container.0 1 loot ${lid}`];
        case 'topf':
            return [`loot replace entity ${hlp.stand} weapon.mainhand 1 loot ${lid}`, `${at}data remove block ${p} item`,
                `${at}data modify block ${p} item set from entity ${hlp.stand} equipment.mainhand`];
        case 'ofen': {
            // „… mainhand 1 …“ leert die Hand auch, wenn nichts gewürfelt wird (sonst bliebe das Item der vorigen Stelle)
            const slots = furnaceSlotsOf(t);
            if (!slots) return [`loot replace entity ${hlp.stand} weapon.mainhand 1 loot ${lid}`, `${at}item replace block ${p} container.2 from entity ${hlp.stand} weapon.mainhand`];
            return slots.flatMap(([slot, i]) => [`loot replace entity ${hlp.stand} weapon.mainhand 1 loot ${lid}/${slot}`, `${at}item replace block ${p} container.${i} from entity ${hlp.stand} weapon.mainhand`]);
        }
        case 'lagerfeuer': {
            const ticks = Math.max(1, Math.round(num(t && t.type === 'campfire' ? t.garzeit : 30, 30) * 20));
            return [`loot replace entity ${hlp.kiste} container.0 4 loot ${lid}`,
                `${at}data modify block ${p} Items set from entity ${hlp.kiste} Items`,
                `${at}data merge block ${p} {CookingTimes:[I;0,0,0,0],CookingTotalTimes:[I;${ticks},${ticks},${ticks},${ticks}]}`];
        }
        case 'archaeologie':
            return [`${at}data remove block ${p} item`, `${at}data merge block ${p} {LootTable:${q(lid)}}`];
        case 'rahmen':
            return s.uuid
                ? [`loot replace entity ${s.uuid} contents loot ${lid}`]
                : [`${at}execute positioned ${s.x + 0.5} ${s.y + 0.5} ${s.z + 0.5} run loot replace entity @e[type=#${dpNamespace()}:rahmen,distance=..1,sort=nearest,limit=1] contents loot ${lid}`];
        case 'fahrzeug': {
            const { pre, sel } = entityTarget(s, at);
            return k.befuellung === 'sofort'
                ? [`${pre}data remove entity ${sel} LootTable`, `${pre}loot replace entity ${sel} container.0 ${spotSlots(s)} loot ${lid}`]
                : [`${pre}data merge entity ${sel} {Items:[],LootTable:${q(lid)}}`];
        }
        case 'ruestungsstaender': {
            // Brust, Beine, Füße nehmen nur passende Rüstung an, Kopf und Hände alles (auf Servern geprüft)
            const { pre, sel } = entityTarget(s, at);
            const slots = tableSlotsOf(t, 'armor_stand');
            if (!slots) return [`${pre}loot replace entity ${sel} armor.head 1 loot ${lid}`];
            return slots.map(([slot]) => `${pre}loot replace entity ${sel} ${ARMOR_CMD[slot]} 1 loot ${lid}/${slot}`);
        }
        case 'lesepult': {
            // kein Behälter: Buch über den Helfer; der Blockzustand has_book muss mit (setblock behält das Buch, auf Servern geprüft)
            const has = `data entity ${hlp.stand} equipment.mainhand`;
            const lec = (f, b) => `minecraft:lectern[facing=${f},has_book=${b}]`;
            return [`loot replace entity ${hlp.stand} weapon.mainhand 1 loot ${lid}`,
                `${at}data remove block ${p} Book`,
                lecternFacings(s).map(f => `${at}execute if ${has} if block ${p} ${lec(f, false)} run setblock ${p} ${lec(f, true)}`),
                lecternFacings(s).map(f => `${at}execute unless ${has} if block ${p} ${lec(f, true)} run setblock ${p} ${lec(f, false)}`),
                `${at}data modify block ${p} Book set from entity ${hlp.stand} equipment.mainhand`].flat();
        }
    }
    return [];
}
function clearCmds(s, k) {
    const at = `execute in ${s.dimension} run `;
    const p = posOf(s);
    switch (spotArt(s)) {
        case 'lagerfeuer': return [`${at}data merge block ${p} {Items:[]}`];
        case 'behaelter': case 'redstone': return [`${at}data remove block ${p} LootTable`, `${at}data merge block ${p} {Items:[]}`];
        case 'regal': case 'buecherregal': case 'braustand': return [`${at}data merge block ${p} {Items:[]}`];
        case 'topf': return [`${at}data remove block ${p} item`];
        case 'plattenspieler': return [`${at}item replace block ${p} container.0 with minecraft:air`];
        case 'ofen': return (furnaceSlotsOf(k && katTable(k)) || [['ergebnis', 2]]).map(([, i]) => `${at}item replace block ${p} container.${i} with minecraft:air`);
        case 'archaeologie': return [`${at}data remove block ${p} LootTable`, `${at}data remove block ${p} item`];
        case 'rahmen': return s.uuid ? [`item replace entity ${s.uuid} contents with minecraft:air`]
            : [`${at}execute positioned ${s.x + 0.5} ${s.y + 0.5} ${s.z + 0.5} run item replace entity @e[type=#${dpNamespace()}:rahmen,distance=..1,sort=nearest,limit=1] contents with minecraft:air`];
        case 'fahrzeug': { const { pre, sel } = entityTarget(s, at); return [`${pre}data remove entity ${sel} LootTable`, `${pre}data merge entity ${sel} {Items:[]}`]; }
        case 'ruestungsstaender': {
            const { pre, sel } = entityTarget(s, at);
            return (tableSlotsOf(k && katTable(k), 'armor_stand') || [['kopf']]).map(([slot]) => `${pre}item replace entity ${sel} ${ARMOR_CMD[slot]} with minecraft:air`);
        }
        case 'lesepult':
            return [`${at}data remove block ${p} Book`,
                ...lecternFacings(s).map(f => `${at}execute if block ${p} minecraft:lectern[facing=${f},has_book=true] run setblock ${p} minecraft:lectern[facing=${f},has_book=false]`)];
    }
    return [];
}

// Chunks der Stellen: laden (nur merken, wenn wir sie geladen haben) und danach wieder freigeben
function chunkCmds(spots, tag) {
    const seen = new Map();
    for (const s of spots) {
        const cx = Math.floor(s.x / 16), cz = Math.floor(s.z / 16);
        seen.set(`${s.dimension}|${cx}|${cz}`, { dim: s.dimension, cx, cz });
    }
    const dimShort = d => strip(d).replace(/[^a-z0-9]/g, '');
    const add = [], remove = [];
    for (const { dim, cx, cz } of seen.values()) {
        const holder = sc(`fl.${tag}.${dimShort(dim)}.${cx}.${cz}`);
        add.push(`execute in ${dim} store success score ${holder} run forceload add ${cx * 16} ${cz * 16}`);
        remove.push(`execute if score ${holder} matches 1 in ${dim} run forceload remove ${cx * 16} ${cz * 16}`, `scoreboard players set ${holder} 0`);
    }
    return { add, remove, n: seen.size };
}

/* ---------- Prüfung ---------- */
function checkLoot(problems) {
    const kats = state.welt.kategorien || [];
    const ids = new Set();
    for (const k of kats) {
        const L0 = tr`Tag „${k.name || k.id}“`;
        if (ids.has(k.id)) problems.push(['err', tr`Zwei Loot-Gruppen haben die ID „${k.id}“.`]);
        ids.add(k.id);
        if (!/^[a-z0-9_]+$/.test(k.id)) problems.push(['err', `${L0}: ` + tr`Die ID „${k.id}“ darf nur a–z, 0–9 und _ enthalten.`]);
        if (k.sammel) continue;     // mehrere Loot-Wirkungen eines Tags: geprüft werden die Teile
        const lid = lootSourceId(k.lootTable);
        if (!lid || lid === 'minecraft:empty') { problems.push(['err', `${L0}: ` + tr('Keine Loot-Table gewählt.')]); continue; }
        const spots = spotsOf(k);
        if (!spots.length) problems.push(['warn', `${L0}: ` + tr('Ihm sind keine Loot-Stellen zugeordnet.')]);
        const t = k.lootTable.mode === 'library' ? tableById(k.lootTable.value) : null;
        if (t) {
            const fits = tableFits(t);
            const bad = [...new Set(spots.map(spotArt))].filter(a => !fits.includes(a));
            if (bad.length) problems.push(['warn', `${L0}: ` + tr`Die Loot-Table ${tableId(t)} (Typ „${TYPE_BY_ID.get(t.type)?.label}“) passt nicht zu ${bad.map(a => LOOT_ARTS[a].label).join(', ')}.`]);
            if (spots.some(s => spotArt(s) === 'buecherregal') && t.pools.some(p => p.entries.some(e => e.kind === 'item' && !['book', 'writable_book', 'written_book', 'enchanted_book', 'knowledge_book'].includes(strip(e.name))))) {
                problems.push(['warn', `${L0}: ` + tr('In gemeißelte Bücherregale kommen nur Bücher – andere Items bleiben draußen.')]);
            }
        }
        const c = chunkCmds(spots, k.id);
        if (c.n > 300) problems.push(['warn', `${L0}: ` + tr`Die Stellen liegen in ${c.n} Chunks. Das Laden zum Befüllen kann den Server kurz bremsen.`]);
    }
    const st = visibleSpots();
    const missing = new Map();
    const aktiv = st.filter(s => s.kategorie && s.status !== 'weg');
    aktiv.forEach(s => { const m = missingIn('items', spotItem(s)); if (m) missing.set(itemName(spotItem(s)), m); });
    missing.forEach((m, name) => problems.push(['warn', tr`„${name}“ gibt es ${m} – diese Loot-Stellen kann ${versionLabel()} nicht befüllen.`]));
    const geraten = aktiv.filter(spotArtGuessed).length;
    if (geraten) problems.push(['warn', tr`${geraten} Loot-Stellen haben keine bekannte Gruppe (Spalte „gruppe“ der CSV) – wie sie befüllt werden, ist aus dem Block abgeleitet.`]);
    const orphan = st.filter(s => s.kategorie && !ids.has(s.kategorie)).length;
    if (orphan) problems.push(['warn', tr`${orphan} Loot-Stellen gehören zu einem Tag, den es nicht mehr gibt – sie bleiben unberührt.`]);
    const weg = st.filter(s => s.status === 'weg' && s.kategorie).length;
    if (weg) problems.push(['warn', tr`${weg} Loot-Stellen mit Loot-Tag fehlten beim letzten Import (verschwunden?) – sie werden nicht befüllt.`]);
    if (kats.length && !(state.regeln || []).some(r => r.an && r.dann.some(d => d.art === 'loot' && d.modus !== 'leeren'))) {
        problems.push(['warn', tr('Es gibt Tags mit Loot, aber keine Regel befüllt sie – die Truhen werden zum Rundenstart nicht gefüllt.')]);
    }
}

/* ---------- Datapack ---------- */
DATAPACK_PARTS.push(rt => {
    if (!datapackSupported()) return;
    const kats = (state.welt.kategorien || []);
    if (!kats.length) return;
    const before = rt.problems.filter(p => p[0] === 'err').length;
    checkLoot(rt.problems);
    if (rt.problems.filter(p => p[0] === 'err').length > before) return;
    const ns = dpNamespace();
    const add = (path, what, lines) => rt.add(fnPath(path), fnHeader(what) + fnBody(lines));
    rt.add(`data/${ns}/tags/entity_type/rahmen.json`, JSON.stringify({ values: ['minecraft:item_frame', 'minecraft:glow_item_frame'] }, null, 2) + '\n');
    for (const k of kats) {
        const P = `loot/kategorie/${k.id}`;
        if (k.sammel) {
            add(P, tr`Tag „${k.name}“ befüllen (alle Loot-Wirkungen)`, k.sammel.map(id => `function ${fnId('loot/kategorie/' + id)}`));
            add(P + '/leeren', tr`Tag „${k.name}“ leeren`, k.sammel.map(id => `function ${fnId(`loot/kategorie/${id}/leeren`)}`));
            continue;
        }
        const spots = spotsOf(k);
        const lid = lootSourceId(k.lootTable);
        const c = chunkCmds(spots, k.id);
        // Helfer nur, wenn es Öfen, Lesepulte, Töpfe bzw. Lagerfeuer gibt – beschworen an der ersten solchen Stelle (Chunk ist geladen)
        const hlp = { stand: `@e[type=minecraft:armor_stand,tag=${ns}_lh,limit=1]`, kiste: `@e[type=minecraft:chest_minecart,tag=${ns}_lk,limit=1]` };
        const first = spots.find(s => ['ofen', 'lesepult', 'topf'].includes(spotArt(s)));
        const fire = spots.find(s => spotArt(s) === 'lagerfeuer');
        add(P, tr`Tag „${k.name}“ befüllen (${spots.length} Stellen)`, [
            c.add,
            // ab 26.x sind Chunks erst einige Ticks nach forceload geladen
            `schedule function ${fnId(P + '/jetzt')} 40t replace`
        ]);
        add(P + '/jetzt', tr`Tag „${k.name}“: Loot hineinlegen`, [
            first ? `execute in ${first.dimension} run summon minecraft:armor_stand ${first.x + 0.5} ${first.y} ${first.z + 0.5} {Tags:[${q(ns)},${q(ns + '_lh')}],Invisible:1b,Marker:1b,NoGravity:1b}` : null,
            fire ? `execute in ${fire.dimension} run summon minecraft:chest_minecart ${fire.x + 0.5} ${fire.y + 1} ${fire.z + 0.5} {Tags:[${q(ns)},${q(ns + '_lk')}],NoGravity:1b,Invulnerable:1b}` : null,
            spots.map(s => fillCmds(s, lid, k, hlp)),
            first ? `kill ${hlp.stand}` : null,
            // leere Lore hinterlässt beim Entfernen nichts (auf dem Server geprüft)
            fire ? [`data merge entity ${hlp.kiste} {Items:[]}`, `kill ${hlp.kiste}`] : null,
            c.remove
        ]);
        add(P + '/leeren', tr`Tag „${k.name}“ leeren`, [c.add, `schedule function ${fnId(P + '/leeren_jetzt')} 40t replace`]);
        add(P + '/leeren_jetzt', tr`Tag „${k.name}“: Inhalt entfernen`, [spots.map(s => clearCmds(s, k)), c.remove]);
        rt.hook.schedules.push(P + '/jetzt', P + '/leeren_jetzt');
        // Nachfüllen während der Runde
        const nf = k.nachfuellen;
        if (nf.an && isNum(nf.nach) && N(nf.nach) > 0) {
            const t = sc(`nf.${k.id}`);
            const ticks = Math.max(TAKT, Math.round(N(nf.nach) * 20));
            rt.hook.los.push(`scoreboard players set ${t} 0`);
            rt.hook.takt.push(`execute if score ${t} matches 0.. run scoreboard players add ${t} ${TAKT}`,
                `execute if score ${t} matches ${ticks}.. run function ${fnId(P + '/nachfuellen')}`);
            add(P + '/nachfuellen', tr`Tag „${k.name}“ nachfüllen`, [
                `scoreboard players set ${t} ${nf.wiederholen ? 0 : -1}`,
                `function ${fnId(P)}`,
                tellAll(L(`Die Beute in „${k.name}“ wurde nachgefüllt!`, `The loot in “${k.name}” has been refilled!`), 'gold')
            ]);
        }
    }
    add('loot/befuellen', tr('Alle Loot-Stellen befüllen'), kats.filter(k => !k.sammel).map(k => `function ${fnId('loot/kategorie/' + k.id)}`));
    add('loot/leeren', tr('Alle Loot-Stellen leeren'), kats.filter(k => !k.sammel).map(k => `function ${fnId('loot/kategorie/' + k.id + '/leeren')}`));
});
