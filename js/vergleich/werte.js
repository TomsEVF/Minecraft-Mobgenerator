'use strict';

/* =====================================================================
 * Vergleich – der Maßstab: was ein Item, eine Ausrüstung, ein Mob wert ist
 *
 * Alles wird in Punkten gemessen, und Punkte sind Verhältnisse: 40 Punkte mehr heißt etwa 2,7-mal so stark
 * (Faktor = e^(Punkte / 40)). Darum darf man Angriff, Schutz und Heilung zusammenzählen:
 *   Angriff   40 · ln(Schaden je Sekunde / 2), 2 = mit der Faust
 *   Schutz    40 · ln(wie viel länger man lebt): Rüstung, Rüstungshärte, Schutz-Verzauberungen, Schild
 *   Heilung   40 · ln((20 + geheilte Lebenspunkte) / 20)
 *   Nutzen    feste Punkte für alles, was nicht direkt kämpft (Enderperle, Windkugel, Eimer …)
 * Es sind Schätzungen aus den Werten von Minecraft, keine Simulation: Können, Gelände und Glück zählen nicht mit.
 *
 * Was nicht passt, ändert man je Projekt: state.vergleich.werte[Schlüssel] = Punkte des Items ohne Verzauberung
 * (Schlüssel: Item-ID, bei Tränken „potion:strong_healing“), state.vergleich.mobWerte[ID] = Punkte des Mobs.
 * ===================================================================== */
const VG_REGELN = { kits: true, loot: true, drops: true, wellen: true, toleranz: 25, truhen: 8, gegner: 6, spieler: 1, gut: 2 };
const newVergleich = () => ({ werte: {}, mobWerte: {}, stufen: {}, regeln: { ...VG_REGELN } });
function hydrateVergleich(v) {
    const out = newVergleich(), karte = (o, lo, hi) => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).filter(([k, x]) => k !== '__proto__' && x !== '' && x !== null && Number.isFinite(+x)).map(([k, x]) => [k, Math.max(lo, Math.min(hi, +x))]));
    out.werte = karte(v?.werte, 0, 400);
    out.mobWerte = karte(v?.mobWerte, 0, 400);
    out.stufen = Object.fromEntries(Object.entries(karte(v?.stufen, 1, 4)).map(([k, x]) => [k, Math.round(x)]));
    for (const [k, std] of Object.entries(VG_REGELN)) {
        const x = v?.regeln?.[k];
        if (typeof std === 'boolean') { if (typeof x === 'boolean') out.regeln[k] = x; } else out.regeln[k] = vgGrenze(k, x);
    }
    return out;
}
const VG_GRENZEN = { toleranz: [5, 200], truhen: [1, 200], gegner: [0, 200], spieler: [1, 20], gut: [1, 5] };
const vgGrenze = (k, x) => { const [lo, hi] = VG_GRENZEN[k], n = num(x, VG_REGELN[k]); return Math.max(lo, Math.min(hi, k === 'gut' ? n : Math.round(n))); };

const VG_K = 40;
const vgPunkte = faktor => VG_K * Math.log(Math.max(1e-6, faktor));
const vgFaktor = punkte => Math.exp(punkte / VG_K);

/* ---------- Items ---------- */
const VG_TEMPO = { sword: 1.6, pickaxe: 1.2, shovel: 1 };
const VG_AXT = { wooden: .8, stone: .8, copper: .8, iron: .9 };
const VG_RUESTUNG = { leather: [1, 3, 2, 1, 0], golden: [2, 5, 3, 1, 0], copper: [2, 4, 3, 1, 0], chainmail: [2, 5, 4, 1, 0], iron: [2, 6, 5, 2, 0], diamond: [3, 8, 6, 3, 2], netherite: [3, 8, 6, 3, 3], turtle: [2, 0, 0, 0, 0] };
const VG_PLAETZE = [['helmet', 'head', .15], ['chestplate', 'chest', .4], ['leggings', 'legs', .3], ['boots', 'feet', .15]];
// Lebenspunkte, die ein Stück bringt. stark: im Kampf sofort nützlich · essen: füllt nur nach
const VG_STARK = { golden_apple: 8, enchanted_golden_apple: 36, totem_of_undying: 24 };
const VG_ESSEN = { cooked_beef: 2.5, cooked_porkchop: 2.5, golden_carrot: 3, rabbit_stew: 3, cooked_mutton: 2, cooked_chicken: 2, cooked_salmon: 2, bread: 1.5, baked_potato: 1.5, cooked_cod: 1.5, cooked_rabbit: 1.5, mushroom_stew: 1.8, beetroot_soup: 1.8, suspicious_stew: 1.8, pumpkin_pie: 1.6, honey_bottle: 1.2, apple: 1, cake: 3, beef: .7, porkchop: .7, mutton: .5, chicken: .5, rabbit: .6, cod: .4, salmon: .4, carrot: .8, potato: .3, beetroot: .3, melon_slice: .5, sweet_berries: .5, glow_berries: .5, cookie: .4, dried_kelp: .3 };
const VG_TRANK_HEIL = { healing: 4, strong_healing: 8, regeneration: 12, strong_regeneration: 12, long_regeneration: 14 };
const VG_TRANK = { swiftness: 5, strength: 11, fire_resistance: 3, invisibility: 6, night_vision: 1, leaping: 2, slow_falling: 2, water_breathing: 1, turtle_master: 8, harming: 7, poison: 6, weakness: 5, slowness: 5, infested: 1, oozing: 1, weaving: 2, wind_charged: 2, luck: 1 };
const VG_NUTZEN = { ender_pearl: 5, wind_charge: 1, elytra: 12, firework_rocket: .5, tnt: 3, tnt_minecart: 5, end_crystal: 7, respawn_anchor: 5, cobweb: 1.5, water_bucket: 4, lava_bucket: 6, powder_snow_bucket: 2, bucket: 1, milk_bucket: 2, flint_and_steel: 3, fire_charge: 1.5, fishing_rod: 3, snowball: .15, egg: .15, compass: 1, recovery_compass: 1, spyglass: 1, clock: .3, goat_horn: .3, lead: .3, saddle: 2, shears: .5, brush: .3, name_tag: .3, chorus_fruit: 1.5,
    emerald: .5, diamond: 4, netherite_ingot: 14, netherite_scrap: 4, ancient_debris: 4, netherite_upgrade_smithing_template: 8, iron_ingot: 1.2, gold_ingot: .8, copper_ingot: .4, iron_block: 9, gold_block: 6, diamond_block: 25, emerald_block: 4, copper_block: 3, coal: .2, lapis_lazuli: .15, redstone: .1, quartz: .1, amethyst_shard: .1, experience_bottle: .5, blaze_rod: 1, blaze_powder: .6, nether_wart: .3, string: .15, leather: .3, flint: .1, stick: .05, feather: .05, obsidian: .6, anvil: 3, enchanting_table: 4, brewing_stand: 2, ender_chest: 3, shulker_box: 3, red_bed: 1, scaffolding: .2, ladder: .1, nether_star: 5, heart_of_the_sea: 1, bone: .05, paper: .05, gunpowder: .3, written_book: 0, book: .2 };
const VG_PFEILE = { arrow: 1, spectral_arrow: 1.15, tipped_arrow: 1.5 };

const vgSchluessel = it => { const id = strip(it.id); return POTION_ITEMS.has(id) && it.potion ? `${id}:${it.potion}` : id; };
const vgSchluesselName = k => { const [id, t] = k.split(':'); return itemName(id) + (t ? ` (${POTIONS.get(t) || t})` : ''); };

// Grundwert eines Items ohne Verzauberung: { art, platz, punkte }
// art: nah | fern | schutz | stark | essen | pfeil | nutzen
function vgGrund(it) {
    const id = strip(it.id), stoff = id.split('_')[0], form = id.split('_').pop();
    if (id === 'mace') return { art: 'nah', punkte: vgPunkte(11 / 2) };
    if (id === 'trident') return { art: 'nah', punkte: vgPunkte(9 * 1.1 / 2) };
    if (stoff in VG_RUESTUNG || form === 'spear') {
        const schaden = WAFFEN_SCHADEN[id], p = VG_PLAETZE.findIndex(x => x[0] === form);
        if (p >= 0 && VG_RUESTUNG[stoff]) return { art: 'schutz', platz: VG_PLAETZE[p][1], punkte: 1.9 * VG_RUESTUNG[stoff][p] + 1.7 * VG_RUESTUNG[stoff][4] };
        if (form === 'spear' && schaden !== undefined) return { art: 'nah', punkte: vgPunkte((1 + (WAFFEN_SCHADEN[stoff + '_sword'] ?? schaden + 2)) * 1.6 * .85 / 2) };
    }
    if (WAFFEN_SCHADEN[id] !== undefined) return { art: 'nah', punkte: vgPunkte((1 + WAFFEN_SCHADEN[id]) * (form === 'axe' ? VG_AXT[stoff] || 1 : VG_TEMPO[form] || 1) / 2) };
    if (id === 'bow') return { art: 'fern', punkte: vgPunkte(4 / 2) };
    if (id === 'crossbow') return { art: 'fern', punkte: vgPunkte(3.8 / 2) };
    if (id === 'shield') return { art: 'schutz', platz: 'offhand', punkte: 10 };
    if (VG_PFEILE[id]) return { art: 'pfeil', punkte: .15 * VG_PFEILE[id] + (id === 'tipped_arrow' ? .5 : 0) };
    if (POTION_ITEMS.has(id)) {
        const t = String(it.potion || ''), heil = VG_TRANK_HEIL[t];
        if (heil) return { art: 'stark', punkte: vgPunkte((20 + heil * (id === 'potion' ? 1 : .8)) / 20) };
        const mal = t.startsWith('strong_') ? 1.4 : t.startsWith('long_') ? 1.2 : 1;
        return { art: 'nutzen', punkte: (VG_TRANK[t.replace(/^(strong|long)_/, '')] || 0) * mal };
    }
    if (VG_STARK[id]) return { art: 'stark', punkte: vgPunkte((20 + VG_STARK[id]) / 20) };
    if (VG_ESSEN[id]) return { art: 'essen', punkte: vgPunkte((20 + VG_ESSEN[id]) / 20) };
    if (id === 'enchanted_book') return { art: 'nutzen', punkte: 3 };
    if (id in VG_NUTZEN) return { art: 'nutzen', punkte: VG_NUTZEN[id] };
    return { art: 'nutzen', punkte: itemInfo(id)?.block ? .05 : .1 };
}
// Punkte, die eine Verzauberung dazugibt (je Art des Items)
const VG_ENCH_NAH = { sharpness: l => .5 * l + .5, fire_aspect: l => 1.2 * l, smite: l => .4 * l, bane_of_arthropods: l => .1 * l, density: l => .8 * l, breach: l => .8 * l, impaling: l => .4 * l, lunge: l => .5 * l };
const VG_ENCH_SCHUTZ = { protection: 1.7, projectile_protection: .7, fire_protection: .4, blast_protection: .4, thorns: 1.2, feather_falling: .4, respiration: .1, depth_strider: .3, soul_speed: .3, swift_sneak: .3 };
function vgEnch(art, ench, grund) {
    let p = 0;
    for (const e of ench || []) {
        const id = strip(e.id), l = num(e.lvl, 1);
        if (ENCH.get(id)?.curse || /_curse$/.test(id)) { p -= 1; continue; }
        if (art === 'nah') p += VG_ENCH_NAH[id] ? vgPunkte(1 + VG_ENCH_NAH[id](l) * 1.5 / (2 * vgFaktor(grund))) : id === 'knockback' ? l : id === 'unbreaking' || id === 'mending' || id === 'looting' ? .5 : .3;
        else if (art === 'fern') p += id === 'power' ? vgPunkte(1 + .25 * (l + 1)) : id === 'quick_charge' ? 6 * l : id === 'infinity' ? 5 : id === 'flame' || id === 'multishot' ? 5 : id === 'punch' || id === 'piercing' ? 2 * l : .3;
        else if (art === 'schutz') p += VG_ENCH_SCHUTZ[id] !== undefined ? VG_ENCH_SCHUTZ[id] * l : .3;
        else if (art === 'nutzen') p += .8 * l;
    }
    return p;
}
// Zufällige Verzauberungen: im Mittel so viele Punkte. stufen: wie am Zaubertisch mit so vielen Erfahrungsstufen, 0 = genau eine zufällige
const vgZufall = (art, stufen) => ({ nah: stufen ? .35 * stufen : 3, fern: stufen ? .7 * stufen : 6, schutz: stufen ? .15 * stufen : 1.5 }[art] ?? (stufen ? .2 * stufen : 3));
// Item → { id, art, platz, grund, punkte (ein Stück mit Verzauberung), zahl }. zufall: Stufen für zufällige Verzauberungen,
// fest: Punkte schon ausgerechnet (vgTypisch)
function vgItem(it) {
    const roh = vgGrund(it), mitZufall = it.zufall !== undefined && it.zufall !== null && (['nah', 'fern', 'schutz'].includes(roh.art) || strip(it.id) === 'enchanted_book'), eigen = state.vergleich?.werte[vgSchluessel(it)], grund = eigen ?? roh.punkte;
    return { id: strip(it.id), art: roh.art, platz: roh.platz, grund, eigen: eigen !== undefined, punkte: it.fest ?? Math.max(0, grund + (grund ? vgEnch(roh.art, it.ench, grund) + (mitZufall ? vgZufall(roh.art, it.zufall) : 0) : 0)), zahl: Math.max(0, num(it.count, 1)), unendlich: (it.ench || []).some(e => strip(e.id) === 'infinity') };
}

/* ---------- Ausrüstung ---------- */
// Dauerhafte und lange Effekte eines Kits
function vgEffekte(l) {
    const e = { dps: 0, schutz: 0, heil: 0, nutzen: 0 };
    for (const x of l || []) {
        const id = strip(x.id), s = Math.max(1, num(x.stufe ?? x.level, 1)), mal = x.unendlich || x.infinite || num(x.sekunden ?? x.seconds, 30) >= 120 ? 1 : .4;
        if (id === 'strength') e.dps += 3 * s * 1.6 * mal;
        else if (id === 'resistance') e.schutz += vgPunkte(1 / (1 - Math.min(.8, .2 * s))) * mal;
        else if (id === 'health_boost' || id === 'absorption') e.heil += 4 * s * (id === 'absorption' ? 1 : mal);
        else if (id === 'regeneration') e.heil += 10 * s * mal;
        else e.nutzen += ({ speed: 5, jump_boost: 2, fire_resistance: 3, invisibility: 7, night_vision: 1, slow_falling: 1, haste: 2, slowness: -5, weakness: -8, poison: -5, wither: -8, blindness: -6, darkness: -4, mining_fatigue: -4, hunger: -2, nausea: -2 }[id] || 0) * s * mal;
    }
    return e;
}
// Alles, was man trägt → { dps, schutz, heil, nutzen, punkte: { angriff, schutz, heilung, nutzen }, summe }
// Von jedem Platz zählt nur das Beste; Heilung und Nutzen werden mit jedem weiteren Stück weniger wert.
function vgAusruestung(items, effekte = []) {
    const e = vgEffekte(effekte), platz = {}, stark = [], nutz = new Map();
    let nah = 2, fern = 0, pfeile = 0, unendlich = false, essen = 0;
    for (const it of items) {
        const v = vgItem(it);
        if (!v.zahl) continue;
        if (v.art === 'nah') nah = Math.max(nah, 2 * vgFaktor(v.punkte));
        else if (v.art === 'fern') { const d = 2 * vgFaktor(v.punkte); if (d > fern) fern = d; unendlich ||= v.unendlich; } else if (v.art === 'schutz') platz[v.platz] = Math.max(platz[v.platz] || 0, v.punkte);
        else if (v.art === 'stark') stark.push([20 * (vgFaktor(v.punkte) - 1), v.zahl]);
        else if (v.art === 'essen') essen += 20 * (vgFaktor(v.punkte) - 1) * v.zahl;
        else {
            if (v.art === 'pfeil') pfeile += v.zahl;
            const k = vgSchluessel(it), a = nutz.get(k) || { punkte: v.punkte, zahl: 0 };
            a.punkte = Math.max(a.punkte, v.punkte); a.zahl += v.zahl;
            nutz.set(k, a);
        }
    }
    let heil = Math.min(10, essen) + e.heil, frei = 8;
    for (const [hp, n] of stark.sort((a, b) => b[0] - a[0])) for (let i = 0; i < n && frei > 0; i++, frei--) heil += hp * (frei > 5 ? 1 : .5);
    const f = unendlich ? fern : fern * Math.min(1, pfeile / 16);
    const dps = Math.max(nah, f) + .4 * Math.min(nah, f) * (f ? 1 : 0) + e.dps;
    const schutz = Object.values(platz).reduce((a, b) => a + b, 0) + e.schutz;
    const nutzen = Math.max(-40, [...nutz.values()].reduce((a, x) => a + Math.min(20, x.punkte * x.zahl ** .7), 0) + e.nutzen);
    const punkte = { angriff: vgPunkte(dps / 2), schutz, heilung: vgPunkte((20 + heil) / 20), nutzen };
    return { dps, schutz, heil, nutzen, punkte, summe: punkte.angriff + punkte.schutz + punkte.heilung + punkte.nutzen };
}

// Niveau: wie gut ist die Ausrüstung, unabhängig davon, welches Teil es ist (volle Rüstung aus diesem Stoff gerechnet)
// Leder etwa 13, Kette 24, Eisen 28, Diamant 50
function vgNiveau(v) {
    if (v.art === 'nah') return Math.max(0, (v.punkte - 40) * 1.3);
    if (v.art === 'fern') return Math.max(0, 12 + (v.punkte - 28) * 1.3);
    if (v.art === 'schutz') { const p = VG_PLAETZE.find(x => x[1] === v.platz); return p ? v.grund / p[2] + (v.punkte - v.grund) * 4 : 20; }
    return null;
}

/* ---------- Loot-Tables ---------- */
const vgChance = o => {
    const l = (o.conditions || []).map(c => { const p = c.type === 'random_chance' ? num(c.p?.chance) / 100 : c.type === 'random_looting' ? num(c.p?.base) / 100 : null; return p === null ? 1 : Math.max(0, Math.min(1, c.invert ? 1 - p : p)); });
    return !l.length ? 1 : o.condMode === 'any' ? 1 - l.reduce((a, p) => a * (1 - p), 1) : l.reduce((a, p) => a * p, 1);
};
// Was eine Loot-Table liefert: [{ it, p = Chance je Truhe, erw = erwartete Stapel je Truhe }]
function vgFunde(t, tiefe = 0) {
    const out = [];
    for (const pool of t.pools) {
        const c = vgChance(pool), min = Math.max(0, Math.round(num(pool.rolls.min, 1))), max = Math.max(min, Math.round(num(pool.rolls.max, min)));
        const l = pool.entries.map(e => [e, Math.max(1, num(e.weight, 1)) * vgChance(e)]), summe = l.reduce((a, x) => a + x[1], 0);
        if (!summe) continue;
        for (const [e, w] of l) {
            if (e.kind === 'empty' || !w) continue;
            const q = w / summe, erw = c * (min + max) / 2 * q;
            let p = 0;
            for (let n = min; n <= max; n++) p += 1 - (1 - q) ** n;
            p = c * p / (max - min + 1);
            if (e.kind === 'loot_table') {
                const u = tiefe < 3 && state.tables.find(x => tableId(x) === e.name || tableId(x) === 'minecraft:' + e.name || x.id === e.name);
                if (u) for (const f of vgFunde(u, tiefe + 1)) out.push({ it: f.it, p: p * f.p, erw: erw * f.erw });
                continue;
            }
            const id = e.kind === 'tag' ? ITEM_TAGS.get(strip(e.name)) : strip(e.name);
            if (!id || !ITEMS.has(strip(id))) continue;
            const m = e.ench.mode, lvl = m === 'fixed' ? e.ench.list.map(x => ({ id: x.id, lvl: (num(x.min, 1) + num(x.max, num(x.min, 1))) / 2 })) : [];
            out.push({ it: { id: strip(id), count: (num(e.count.min, 1) + num(e.count.max, num(e.count.min, 1))) / 2, ench: lvl, potion: e.potion || '', zufall: m === 'random' ? 0 : m === 'levels' ? (num(e.ench.levels.min, 5) + num(e.ench.levels.max, 30)) / 2 : null }, p, erw });
        }
    }
    return out;
}
// Was hat jemand im Mittel, nachdem er sich aus den Quellen bedient hat? quellen: [{ funde, mal }], vorher: Items davor
// Je Platz die erwarteten Punkte des besten Teils (fest) und dazu das Teil, das dem am nächsten kommt. Verbrauchbares im Mittel
function vgTypisch(quellen, vorher = []) {
    const alt = new Map();
    for (const it of vorher) { const v = vgItem(it), k = v.art + (v.platz || ''); alt.set(k, Math.max(alt.get(k) || 0, v.punkte)); }
    const teile = new Map(), menge = new Map();
    for (const { funde, mal } of quellen) for (const f of funde) {
        const v = vgItem(f.it);
        if (['nah', 'fern', 'schutz'].includes(v.art)) {
            const k = v.art + (v.platz || '');
            if (!teile.has(k)) teile.set(k, []);
            teile.get(k).push([v.punkte, f.it, Math.min(.999, f.p), mal]);
        } else { const k = vgSchluessel(f.it), a = menge.get(k) || { it: f.it, n: 0 }; a.n += f.erw * f.it.count * mal; menge.set(k, a); }
    }
    const out = [];
    for (const [k, l] of teile) {
        const da = alt.get(k) || 0;
        let nicht = 1, fest = 0;
        for (const [punkte, , p, mal] of l.sort((a, b) => b[0] - a[0])) {
            if (punkte <= da) break;
            const neu = nicht * (1 - p) ** mal;
            fest += (nicht - neu) * punkte;
            nicht = neu;
        }
        fest += nicht * da;
        if (fest > da) out.push({ ...l.reduce((a, x) => (Math.abs(x[0] - fest) < Math.abs(a[0] - fest) ? x : a))[1], count: 1, fest });
    }
    for (const { it, n } of menge.values()) if (Math.round(n) >= 1) out.push({ ...it, count: Math.min(64, Math.round(n)) });
    return out;
}

/* ---------- Mobs ---------- */
// Schaden je Sekunde bei normaler Schwierigkeit, wenn er nicht einfach zuschlägt. bogen: gilt nur mit Bogen/Armbrust in der Hand
const VG_MOB = { skeleton: { dps: 2, bogen: 1 }, stray: { dps: 2.3, bogen: 1 }, bogged: { dps: 2.2, bogen: 1 }, parched: { dps: 2, bogen: 1 }, pillager: { dps: 2, bogen: 1 }, illusioner: { dps: 2.6, bogen: 1 }, blaze: { dps: 4 }, ghast: { dps: 4 }, witch: { dps: 3 }, evoker: { dps: 5 }, breeze: { dps: 2.5 }, shulker: { dps: 2 }, guardian: { dps: 2.5 }, elder_guardian: { dps: 4 }, creeper: { dps: 0, knall: 22 }, wither: { dps: 12 }, ender_dragon: { dps: 10 }, llama: { dps: .5 }, trader_llama: { dps: .5 }, snow_golem: { dps: 0 }, giant: { dps: 0 } };
const VG_SCHWER = { easy: .65, hard: 1.5 };
const vgHarmlos = md => !md || ['passive', 'other'].includes(md.cat);
// Mob-Zustand → { hp, dps, fern, knall, harmlos, punkte }
function vgMobZustand(m, eigen) {
    const md = MOB_BY_ID.get(m.id), at = n => { const a = m.attrs.find(x => shortAttr(x.id) === n && x.base !== ''); return a ? num(a.base) : null; };
    const st = attrDefault(md || {}, 'max_health') ?? 20;
    let hp = m.health !== '' && num(m.health) > 0 ? num(m.health) : at('max_health') ?? st;
    let dps = 0, fern = false, knall = 0;
    const fx = vgEffekte((m.effects || []).map(x => ({ ...x, infinite: true })));
    const extra = VG_MOB[m.id], hand = m.equip.mainhand?.id ? strip(m.equip.mainhand.id) : '', bogen = hand === 'bow' || hand === 'crossbow';
    if (['slime', 'magma_cube'].includes(m.id) && m.health === '') {
        const s = Math.max(1, num(m.spec?.Size, 1) + 1);
        hp = s * s * 2; dps = s + (m.id === 'magma_cube' ? 2 : 0);
    } else if (!vgHarmlos(md) || at('attack_damage') !== null) {
        if (extra && (!extra.bogen || !hand || bogen)) {
            dps = extra.dps; fern = !!extra.dps; knall = extra.knall || 0;
            const kraft = (m.equip.mainhand?.ench || []).find(e => strip(e.id) === 'power');
            if (kraft) dps *= 1 + .25 * (num(kraft.lvl, 1) + 1);
        } else dps = (at('attack_damage') ?? attrDefault(md || {}, 'attack_damage') ?? 0) + (m.schadenGesamt ? 0 : waffenSchaden(m));
    }
    const schwer = VG_SCHWER[state.spiel?.regeln?.schwierigkeit] || 1;
    dps = vgHarmlos(md) && !dps ? 0 : (dps + (dps ? fx.dps / 1.6 : 0)) * schwer; knall *= schwer;
    const schutz = 1.9 * (at('armor') ?? attrDefault(md || {}, 'armor') ?? 0) + 1.7 * (at('armor_toughness') ?? 0) + fx.schutz + ['head', 'chest', 'legs', 'feet'].reduce((a, s) => a + (m.equip[s]?.id ? vgItem(m.equip[s]).punkte : 0), 0);
    hp = (hp + fx.heil) * vgFaktor(schutz);
    const harmlos = !dps && !knall, roh = harmlos ? 0 : Math.max(0, vgPunkte(hp / 20 * Math.max(.5, dps + knall / 8)));
    if (harmlos || eigen === undefined) return { hp, dps, fern, knall, harmlos, punkte: roh, roh };
    const f = Math.sqrt(vgFaktor(eigen - roh));      // selbst eingestellt: Leben und Schaden gleich stark angepasst
    return { hp: hp * f, dps: dps * f, fern, knall: knall * f, harmlos, punkte: eigen, roh };
}
// Verweis { mob, vanilla, variante } → Werte, samt Reitern; null, wenn es ihn nicht gibt
function vgMob(x) {
    const e = x.vanilla ? null : mobEntryById(x.mob), id = x.vanilla ? strip(x.vanilla) : e?.mob.id;
    if (!id) return null;
    const m = e ? applyVariant(e.mob, e.varianten.find(v => v.id === x.variante)) : newMobState(id);
    const w = vgMobZustand(m, state.vergleich?.mobWerte[e ? e.id : 'minecraft:' + id]);
    w.reiter = (m.passengers || []).map(p => vgMobZustand(newMobState(strip(p.id)))).filter(r => !r.harmlos);
    return w;
}

/* ---------- Kampf ---------- */
// wellen: [[{ w: Werte, n }]] gegen eine Ausrüstung → { zeit, schaden, last }
// last = Schaden im Verhältnis zu dem, was man aushält: bis 1 schafft man es, 2 heißt doppelt so viel wie man verträgt
function vgKampf(wellen, aus, { spieler = 1, max = 60 } = {}) {
    const treffer = .7, abbekommen = .5;
    let zeit = 0, d = 0;
    for (const welle of wellen) {
        const l = [];
        for (const { w, n } of welle) for (let i = 0; i < Math.min(150, Math.round(n)); i++) for (const x of [w, ...(w.reiter || [])]) if (!x.harmlos) l.push(x);
        l.sort((a, b) => b.dps / b.hp - a.dps / a.hp);
        l.forEach((x, i) => {
            const t = x.hp / (aus.dps * treffer * spieler);
            let nah = 3 * spieler, summe = 0;
            for (const y of l.slice(i, i + Math.max(1, max))) if (y.fern || nah-- > 0) summe += y.dps;
            zeit += t; d += summe * abbekommen * t + x.knall * abbekommen;
        });
        if (l.length) zeit += 3;
    }
    const je = d / spieler / vgFaktor(aus.schutz);
    return { zeit, schaden: je, last: Math.max(je * .5, je - .35 * zeit) / (20 + aus.heil) };
}
