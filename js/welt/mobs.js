'use strict';

/* =====================================================================
 * Mob-Scan und Mob-Plan: was mit den Entities der Welt passiert
 *
 * Der Mob-Scan steht als entities.json im Welt-Export des Panels (welt/modell.js → weltEntities):
 *   { uuid, typ, x, y, z, yaw, pitch, name, tags, persistent, ausruestung, leben?, reiter?, snbt }
 * Eigene Event-Mobs (Tag <ns> oder <ns>_…), Items und Geschosse fehlen in der Liste.
 *
 * state.welt.mobplan:
 *   entscheid  { <uuid>: { art, typ, x, y, z, yaw, pitch, name, snbt?, mob?, vanilla?, variante?, zurueck?, team? } }
 *              art: bleibt | neu | ersetzen | entfernen. Die Lage steht mit drin, damit der Plan auch nach einem
 *              neuen Scan noch stimmt (entfernte und ersetzte Mobs fehlen dann ja im Scan).
 *   wunsch     [{ id, name, mob, vanilla, variante, x, y, z, yaw, wann: runde | einmal }]  neue Mobs von der Karte
 *   aus        { gruppen: [], arten: [] }  auf der Karte ausgeblendet (Gruppe wie „tier“ oder Art wie „minecraft:cow“)
 *   versteckt  [<uuid>]                     einzeln ausgeblendet
 * Ausgeblendet heißt nur: nicht auf der Karte. Eine Entscheidung gilt trotzdem.
 * Das Datapack dazu steht in datapack/mobplan.js, die Karte in karte/mobs.js.
 * ===================================================================== */

const MOB_GRUPPEN = [['monster', tr('Monster')], ['neutral', tr('Neutrale')], ['tier', tr('Tiere')], ['dorf', tr('Dorf')], ['sonstiges', tr('Sonstiges')]];
const MOB_ENTSCHEIDUNGEN = [
    ['', tr('unverändert')],
    ['bleibt', tr('bleibt (verschwindet nie)')],
    ['neu', tr('jede Runde neu')],
    ['ersetzen', tr('ersetzen durch …')],
    ['entfernen', tr('entfernen')]
];
const MOB_FARBE = { '': '#cfd3da', bleibt: '#5fbf4a', neu: '#3d8bd1', ersetzen: '#9b59b6', entfernen: '#d14b3d' };
const WUNSCH_WANN = [['runde', tr('jede Runde')], ['einmal', tr('einmal (bleibt in der Welt)')]];

// Was nie in die Liste kommt: Items, Erfahrung, Geschosse und kurzlebige Effekte
const MOB_NICHT = new Set(['item', 'experience_orb', 'arrow', 'spectral_arrow', 'trident', 'snowball', 'egg', 'ender_pearl', 'fireball',
    'small_fireball', 'dragon_fireball', 'wither_skull', 'potion', 'splash_potion', 'lingering_potion', 'experience_bottle', 'firework_rocket',
    'fishing_bobber', 'llama_spit', 'shulker_bullet', 'falling_block', 'tnt', 'area_effect_cloud', 'lightning_bolt', 'evoker_fangs',
    'eye_of_ender', 'wind_charge', 'breeze_wind_charge', 'player']);
const MOB_DORF = new Set(['villager', 'wandering_trader', 'iron_golem', 'trader_llama']);
// Platz in Blöcken (Höhe; Breite > 1 Block bei Spinnen u. a.) – zum Einrasten auf den Boden
const MOB_HOEHE = { enderman: 3, iron_golem: 3, ravager: 3, wither_skeleton: 3, warden: 3, camel: 3, ghast: 5, happy_ghast: 5, giant: 12, wither: 4, ender_dragon: 8,
    chicken: 1, rabbit: 1, cat: 1, ocelot: 1, fox: 1, bee: 1, silverfish: 1, endermite: 1, bat: 1, parrot: 1, axolotl: 1, frog: 1, tadpole: 1, allay: 1,
    vex: 1, armadillo: 1, spider: 1, cave_spider: 1, turtle: 1, slime: 1, magma_cube: 1, pufferfish: 1, cod: 1, salmon: 1, tropical_fish: 1, baby: 1 };
const MOB_BREIT = new Set(['spider', 'ravager', 'ghast', 'happy_ghast', 'giant', 'ender_dragon', 'sniffer', 'camel', 'hoglin', 'zoglin']);

const mobKurz = typ => String(typ || '').replace(/^minecraft:/, '');
const mobHoehe = typ => MOB_HOEHE[mobKurz(typ)] || 2;
function mobGruppe(typ) {
    const k = mobKurz(typ);
    if (MOB_DORF.has(k)) return 'dorf';
    const cat = MOB_BY_ID.get(k)?.cat;
    return cat === 'hostile' || cat === 'boss' ? 'monster' : cat === 'neutral' ? 'neutral' : cat === 'passive' ? 'tier' : 'sonstiges';
}
const mobTypName = typ => { const md = MOB_BY_ID.get(mobKurz(typ)); return md ? mobName(md) : mobKurz(typ); };
// Bild: Spawn-Ei, sonst das Item (Rüstungsständer, Lore …), sonst ein Fragezeichen-Block
const mobBild = typ => { const k = mobKurz(typ), md = MOB_BY_ID.get(k); return md ? mobIconId(md) : (ITEMS.has(k) ? k : 'structure_void'); };

/* ---------- Modell ---------- */
function newMobplan() {
    return { entscheid: {}, wunsch: [], aus: { gruppen: [], arten: [] }, versteckt: [], gemerkt: {} };
}
function newWunschMob(extra = {}) {
    return { id: '', name: '', mob: '', vanilla: 'zombie', variante: '', x: 0, y: 64, z: 0, yaw: 0, wann: 'runde', ...extra };
}
function hydrateMobplan(src) {
    const p = newMobplan();
    if (!src || typeof src !== 'object') return p;
    const ART = new Set(MOB_ENTSCHEIDUNGEN.map(x => x[0]).filter(Boolean));
    for (const [uuid, e] of Object.entries(src.entscheid || {})) {
        if (e && ART.has(e.art) && isNum(e.x) && isNum(e.y) && isNum(e.z)) p.entscheid[uuid] = { ...e };
    }
    const seen = [];
    p.wunsch = (Array.isArray(src.wunsch) ? src.wunsch : []).filter(w => w && isNum(w.x) && isNum(w.z)).map(w => {
        const out = { ...newWunschMob(), ...w };
        out.id = uniqueId(seen, out.id || out.name || 'mob');
        if (!['runde', 'einmal'].includes(out.wann)) out.wann = 'runde';
        seen.push(out);
        return out;
    });
    p.aus = { gruppen: Array.isArray(src.aus?.gruppen) ? src.aus.gruppen : [], arten: Array.isArray(src.aus?.arten) ? src.aus.arten : [] };
    p.gemerkt = src.gemerkt && typeof src.gemerkt === 'object' && !Array.isArray(src.gemerkt) ? src.gemerkt : {};
    p.versteckt = Array.isArray(src.versteckt) ? src.versteckt.filter(x => typeof x === 'string') : [];
    return p;
}
const mobplan = () => (state.welt.mobplan ||= newMobplan());

/* ---------- Scan ---------- */
// Entities aus dem Scan, ohne eigene Event-Mobs, Items und Geschosse
let mobScanCache = { quelle: null, ns: '', liste: [] };
function scanMobs() {
    const src = typeof weltEntities !== 'undefined' ? weltEntities : [];
    const ns = dpNamespace();
    if (mobScanCache.quelle === src && mobScanCache.ns === ns) return mobScanCache.liste;
    const eigen = t => t === ns || String(t).startsWith(ns + '_');
    const liste = (src || []).filter(e => e && e.uuid && !MOB_NICHT.has(mobKurz(e.typ)) && !(e.tags || []).some(eigen) && isNum(e.x) && isNum(e.z));
    mobScanCache = { quelle: src, ns, liste };
    return liste;
}
// Alle Einträge: Scan plus geplante Mobs, die im Scan fehlen (schon entfernt oder ersetzt) – { …, fehlt }
let mobListeCache = { scan: null, ent: null, gem: null, m: 0, n: -1, liste: [], index: new Map() };
function mobEintraege() {
    const scan = scanMobs(), ent = mobplan().entscheid, n = Object.keys(ent).length;
    // vom letzten Export gemerkte Mobs (welt/tags.js: mobsMerken) – das Datapack hat sie vielleicht schon entfernt
    const gem = mobplan().gemerkt || {}, m = Object.keys(gem).length;
    const c = mobListeCache;
    if (c.scan === scan && c.ent === ent && c.n === n && c.gem === mobplan().gemerkt && c.m === m) return c.liste;
    const da = new Set(scan.map(e => e.uuid));
    const fehlt = Object.entries(ent).filter(([u]) => !da.has(u))
        .map(([uuid, d]) => ({ uuid, typ: d.typ, x: d.x, y: d.y, z: d.z, yaw: d.yaw || 0, pitch: d.pitch || 0, name: d.name || '', tags: [], snbt: d.snbt || '', fehlt: true }));
    for (const [uuid, e] of Object.entries(gem)) if (!da.has(uuid) && !ent[uuid]) fehlt.push({ uuid, ...e, fehlt: true });
    const liste = fehlt.length ? scan.concat(fehlt) : scan;
    mobListeCache = { scan, ent, n, gem: mobplan().gemerkt, m, liste, index: new Map(liste.map(e => [e.uuid, e])) };
    return liste;
}
const mobEintrag = uuid => { mobEintraege(); return mobListeCache.index.get(uuid) || null; };
const mobEntscheid = uuid => mobplan().entscheid[uuid] || null;
const mobArt = e => mobEntscheid(e.uuid)?.art || '';
const mobVersteckt = e => {
    const p = mobplan();
    return p.versteckt.includes(e.uuid) || p.aus.gruppen.includes(mobGruppe(e.typ)) || p.aus.arten.includes(e.typ);
};
function setMobVersteckt(e, an) {
    const p = mobplan();
    p.versteckt = p.versteckt.filter(u => u !== e.uuid);
    if (an) p.versteckt.push(e.uuid);
}
// Entscheidung setzen (art '' = unverändert); extra z. B. { mob, vanilla, variante, zurueck }
function setMobEntscheid(e, art, extra = {}) {
    const p = mobplan();
    if (!art) { delete p.entscheid[e.uuid]; return; }
    const alt = p.entscheid[e.uuid] || {};
    p.entscheid[e.uuid] = {
        ...alt, ...extra, art,
        typ: e.typ, x: e.x, y: e.y, z: e.z, yaw: e.yaw || 0, pitch: e.pitch || 0, name: e.name || '',
        snbt: art === 'neu' ? (e.snbt || alt.snbt || '') : undefined
    };
}
const mobEntscheidText = d => {
    if (!d) return tr('unverändert');
    if (d.art === 'ersetzen') return tr`ersetzen durch ${d.vanilla ? mobTypName(d.vanilla) : (mobEntryById(d.mob) ? mobEntryLabel(mobEntryById(d.mob)) : '?')}`;
    return MOB_ENTSCHEIDUNGEN.find(x => x[0] === d.art)?.[1] || d.art;
};
const wunschName = w => w.name || (w.vanilla ? mobTypName(w.vanilla) : mobEntryById(w.mob) ? mobEntryLabel(mobEntryById(w.mob)) : tr('Mob'));
const wunschById = id => mobplan().wunsch.find(w => w.id === id) || null;

/* ---------- SNBT ---------- */
// Oberste Ebene eines Compounds in [Schlüssel, Rohtext] zerlegen – Werte bleiben unangetastet
function snbtTeile(s) {
    s = String(s || '').trim();
    if (!s.startsWith('{') || !s.endsWith('}')) return null;
    const out = [];
    let i = 1;
    const n = s.length - 1;
    const ws = () => { while (i < n && /\s/.test(s[i])) i++; };
    const quoted = () => { const q = s[i++]; let t = ''; while (i < n && s[i] !== q) { if (s[i] === '\\') t += s[i++]; t += s[i++]; } i++; return t; };
    while (i < n) {
        ws();
        if (i >= n) break;
        let key;
        if (s[i] === '"' || s[i] === "'") key = quoted();
        else { const a = i; while (i < n && s[i] !== ':' && !/\s/.test(s[i])) i++; key = s.slice(a, i); }
        ws();
        if (s[i] !== ':') return null;
        i++;
        ws();
        const a = i;
        let tiefe = 0;
        while (i < n) {
            const c = s[i];
            if (c === '"' || c === "'") { quoted(); continue; }
            if (c === '{' || c === '[') tiefe++;
            else if (c === '}' || c === ']') tiefe--;
            else if (c === ',' && tiefe === 0) break;
            i++;
        }
        out.push([key, s.slice(a, i).trim()]);
        if (s[i] === ',') i++;
    }
    return out;
}
const mpSnbtKey = k => (/^[A-Za-z0-9_.+-]+$/.test(k) ? k : JSON.stringify(k));
const snbtBauen = teile => `{${teile.map(([k, v]) => `${mpSnbtKey(k)}:${v}`).join(',')}}`;
// UUIDs überall entfernen (auch bei Reitern), damit eine Kopie nie mit dem Original oder einer alten Kopie kollidiert
const snbtOhneUuid = s => String(s).replace(/(,\s*)?\bUUID\s*:\s*\[I;[^\]]*\]\s*(,)?/g, (m, vor, nach) => (vor && nach ? ',' : ''));
// NBT für „jede Runde neu“: ohne Lage, Bewegung und UUID, mit Event-Tags und ohne Despawn
function mobKopieNbt(snbt, tags, team = '') {
    const teile = snbtTeile(snbtOhneUuid(snbt || '{}')) || [];
    const weg = new Set(['Pos', 'Motion', 'UUID', 'FallDistance', 'fall_distance', 'OnGround', 'PortalCooldown', 'Fire', 'Brain', 'Leash', 'leash', 'HurtByTimestamp', 'Tags', 'PersistenceRequired', ...(team ? ['Team'] : [])]);
    const alteTags = teile.find(([k]) => k === 'Tags')?.[1] || '[]';
    const innen = alteTags.replace(/^\[|\]$/g, '').trim();
    const neueTags = `[${tags.map(t => JSON.stringify(t)).join(',')}${innen ? ',' + innen : ''}]`;
    return snbtBauen([...teile.filter(([k]) => !weg.has(k)), ['Tags', neueTags], ['PersistenceRequired', '1b'], ...(team ? [['Team', JSON.stringify(team)]] : [])]);
}
