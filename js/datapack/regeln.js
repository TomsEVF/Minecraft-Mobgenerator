'use strict';

/* =====================================================================
 * Regeln – das eine Logiksystem der Runde (ersetzt den Ablauf und die Auslöser der Gebiete)
 *
 *   Ort        überall · Raum · Bereich eines Spawn-Gebiets · Zone von der Karte · Biom · um einen Punkt
 *   Wenn       Rundenstart · Zeitpunkt · alle … s · Ereignis · betritt · verlässt · leer seit … ·
 *              solange jemand da ist · Glocke · Knopf/Hebel/Druckplatte · nur per Knopf im Panel ·
 *              Spieler stirbt · Spieler tötet · Item benutzt · ein Mob dieses Datapacks ist tot · Runde endet
 *   Nur wenn   Spieler im Ort ≥ n · Rundenzeit · andere Regel (nicht) ausgelöst · Zufall · Team im Ort
 *   Dann       Wellen starten · Mobs spawnen · Loot · Baustein · Nachricht · Ton · Effekt · Leben · Block · Befehl · Runde beenden
 *   Wie oft    einmal je Runde · jedes Mal (mit Abkühlzeit)
 *
 * Funktionen je Regel (P = regeln/<id>):
 *   P/ausloesen     prüft „Wie oft“ und „Nur wenn“, dann P/dann (auch von Hand: Panel-Knopf, /function)
 *   P/dann          die Aktionen nacheinander
 *   P/pruefen       im Takt, wenn der Auslöser Spieler im Ort, eine Glocke oder einen Schalter beobachtet
 *   P/von           wie ausloesen, aber von einem Spieler (oder Mob) ausgeführt: Er trägt so lange das Tag <ns>_ausl
 *                   (Ziel „Auslöser“); eigene Befehle laufen als er und an seiner Stelle (@s, ~ ~ ~)
 *   P/tod, P/im_ort     Spieler stirbt: liegt die Todesstelle im Ort?
 *   P/begleiter, P/los  bestimmter Mob ist tot: Ein Marker reitet auf dem Mob mit. Sitzt er allein da, ist der Mob tot –
 *                   sind beide nur nicht geladen, gibt es den Marker auch nicht. Entfernt das Datapack selbst Mobs, schickt
 *                   es sie vorher tief unter die Welt (removeEntities); dort zählt es nicht.
 *   P/m<j>, P/ort, P/hier   Mobs spawnen (Aktion j) – Ort-Suche wie bei den Gebieten (writeOrtSuche)
 * Zustand: #r.<id>.n (wie oft ausgelöst), .cd (Abkühlung, Ticks), .da/.da0 (Spieler im Ort jetzt/vorher),
 *          .t (Zeitzähler), .s/.s0 (Schalter an jetzt/vorher)
 * Jede Regel ist selbst ein Ereignis (regel_<id>), auf das andere Regeln reagieren können.
 * Die Oberfläche steht in zusammenbau/regeln.js, auf der Karte in karte/regeln.js.
 * ===================================================================== */

const REGEL_ORTE = [
    ['ueberall', tr('Überall')],
    ['raum', tr('Raum')],
    ['gebiet', tr('Bereich eines Spawn-Gebiets')],
    ['zone', tr('Bereich von der Karte')],
    ['biom', tr('Biom')],
    ['punkt', tr('Um einen Punkt')]
];
// [art, Text, braucht einen Ort mit Spielern]
const REGEL_WENN = [
    ['start', tr('Rundenstart')],
    ['zeit', tr('Zeitpunkt in der Runde')],
    ['alle', tr('Alle paar Sekunden')],
    ['ereignis', tr('Ereignis')],
    ['betritt', tr('Jemand betritt den Ort'), true],
    ['verlaesst', tr('Der Letzte verlässt den Ort'), true],
    ['leer', tr('Der Ort ist eine Weile leer'), true],
    ['da', tr('Solange jemand im Ort ist'), true],
    ['glocke', tr('Jemand läutet eine Glocke im Ort')],
    ['schalter', tr('Knopf, Hebel oder Druckplatte')],
    ['tod', tr('Ein Spieler stirbt')],
    ['kill', tr('Ein Spieler tötet einen Spieler')],
    ['benutzt', tr('Ein Spieler benutzt ein Item')],
    ['mobtot', tr('Ein bestimmter Mob ist tot')],
    ['ende', tr('Die Runde endet oder wird gestoppt')],
    ['knopf', tr('Nur per Knopf im Panel / Befehl')]
];
const REGEL_DURCH = [['', tr('egal woran')], ['spieler', tr('durch einen Spieler')], ['monster', tr('durch Monster oder Unfall')]];
const REGEL_NUR = [
    ['spieler', tr('Mindestens … Spieler im Ort')],
    ['zeit', tr('Rundenzeit zwischen …')],
    ['regel', tr('Andere Regel schon ausgelöst')],
    ['nicht_regel', tr('Andere Regel noch nicht ausgelöst')],
    ['zufall', tr('Zufall')],
    ['team', tr('Ein Spieler aus Team … im Ort')]
];
// [art, Text, Icon]
const REGEL_DANN = [
    ['wellen', tr('Wellen eines Spawn-Gebiets starten'), 'zombie_head'],
    ['mobs', tr('Mobs spawnen'), 'spawner'],
    ['loot', tr('Loot befüllen oder leeren'), 'chest'],
    ['baustein', tr('Baustein ausführen'), 'command_block'],
    ['nachricht', tr('Nachricht oder Titel'), 'oak_sign'],
    ['ton', tr('Ton abspielen'), 'note_block'],
    ['effekt', tr('Effekt geben'), 'potion'],
    ['leben', tr('Leben ändern'), 'totem_of_undying'],
    ['block', tr('Block setzen (z. B. Tür, Tor)'), 'iron_door'],
    ['befehl', tr('Eigener Befehl'), 'repeating_command_block'],
    ['stop', tr('Runde beenden'), 'red_bed']
];
const REGEL_WIE_OFT = [['einmal', tr('Einmal je Runde')], ['immer', tr('Jedes Mal')]];
// Auslöser: wer die Regel ausgelöst hat (wer stirbt, tötet, das Item benutzt, läutet, den Ort betritt; bei Boss-Schwellen der Mob)
const REGEL_WER = [['alle', tr('alle Spieler')], ['ort', tr('Spieler im Ort')], ['ausloeser', tr('der Auslöser')], ['andere', tr('alle außer dem Auslöser')]];
const REGEL_LEBEN = [['setzen', tr('setzen auf')], ['geben', tr('dazugeben')], ['nehmen', tr('abziehen')]];
const REGEL_FORM = [['titel', tr('Titel')], ['chat', tr('Chat')], ['actionbar', tr('Actionbar')]];

function newRegel(extra = {}) {
    return {
        id: '', name: '', an: true,
        ort: { art: 'ueberall', raum: '', gebiet: '', zone: '', biom: '', punkt: { x: '', y: '', z: '' }, radius: 8, dimension: 'minecraft:overworld', yVon: '', yBis: '' },
        wenn: { art: 'zeit', zeit: 60, alle: 60, ab: 0, ereignis: '', leer: 30, da: 10, pos: { x: '', y: '', z: '' },
            durch: '', item: 'goat_horn', itemName: '', verbrauchen: false, mob: '', vanilla: '', variante: '' },
        nur: [],
        dann: [],
        wieOft: { art: 'einmal', abkuehlung: 0 },
        ...extra
    };
}
const newNur = (art = 'spieler') => ({ art, min: 1, von: 0, bis: '', regel: '', prozent: 50, team: '' });
const newDann = (art = 'nachricht') => ({
    art, gebiet: '', mob: '', vanilla: '', variante: '', anzahl: 3, modus: 'fuellen', kategorie: '', baustein: '', phase: '',
    text: { de: '', en: '' }, form: 'titel', wer: 'alle', farbe: 'gold', ton: 'entity.wither.spawn',
    effekt: 'speed', sekunden: 10, staerke: 1, pos: { x: '', y: '', z: '' }, block: 'minecraft:air', befehl: '',
    lebenArt: 'setzen', leben: 1
});

function hydrateRegel(r) {
    const out = withDefaults(newRegel(), r || {});
    out.nur = (Array.isArray(r?.nur) ? r.nur : []).filter(x => x && x.art).map(x => withDefaults(newNur(x.art), x));
    out.dann = (Array.isArray(r?.dann) ? r.dann : []).filter(x => x && x.art).map(x => withDefaults(newDann(x.art), x));
    out.an = out.an !== false;
    return out;
}

const regelById = id => (state.regeln || []).find(r => r.id === id);
// Neue Regel mit freier ID anhängen
function regelAnlegen(extra = {}, name = '') {
    const r = hydrateRegel(newRegel(extra));
    r.name = name;
    r.id = uniqueId(state.regeln, name || 'regel');
    state.regeln.push(r);
    return r;
}
// Regel „wer den Bereich betritt (läutet …), startet die Wellen“ für ein neues Gebiet
function regelFuerGebiet(g, wenn = 'betritt') {
    if (g.ausloeser.art === 'takt' || wenn === 'knopf') return null;
    return regelAnlegen({
        ort: wenn === 'zeit' ? newRegel().ort : { ...newRegel().ort, art: 'gebiet', gebiet: g.id },
        wenn: { ...newRegel().wenn, art: wenn, zeit: 300 },
        dann: [{ ...newDann('wellen'), gebiet: g.id }]
    }, tr`${g.name || g.id} starten`);
}
const wennBrauchtOrt = art => !!REGEL_WENN.find(w => w[0] === art)?.[2];
const zoneById = id => (state.welt.planung || []).find(n => n.id === id && n.typ === 'zone');

// Ereignisse, auf die Regeln reagieren können: [key, Text]
function regelEvents() {
    const out = [];
    for (const g of state.welt.gebiete || []) {
        if (g.vorlage) continue;
        g.wellen.forEach((w, i) => out.push([`${g.id}_w${i + 1}`, tr`${g.name || g.id}: Welle ${i + 1} besiegt`]));
        if (g.ausloeser.art !== 'takt' && g.wellen.length) out.push([`${g.id}_fertig`, tr`${g.name || g.id}: alle Wellen besiegt`]);
    }
    for (const e of state.mobs || []) for (const p of bossSchwellen(e)) out.push([bossEreignis(e, p), tr`${mobEntryLabel(e)}: nur noch ${p} % Leben`]);
    for (const b of state.bausteine || []) if (b.typ === 'countdown') out.push([`countdown_${b.id}`, tr`Countdown „${b.name}“ fertig`]);
    if (state.spiel?.sieg?.an) out.push(['sieg', tr('Runde gewonnen')]);
    if (state.spiel?.start?.an) out.push(['start_alle_gelandet', tr('Startpaket: alle gelandet')], ['start_pvp', tr('Startpaket: PvP an')]);
    for (const r of state.regeln || []) out.push([`regel_${r.id}`, tr`Regel „${regelName(r)}“ ausgelöst`]);
    return out;
}
const regelEventText = key => (regelEvents().find(e => e[0] === key) || ['', key || '?'])[1];

// Phasen der Weltgrenze für die Auswahl „Baustein ausführen“
function borderPhases(b) {
    return [['', tr('Startgröße setzen')], ['alle', tr('Startgröße + alle Phasen nacheinander')],
        ...b.phasen.map((p, i) => [String(i + 1), tr`Phase ${i + 1}: auf ${p.groesse} in ${p.dauer} s`])];
}

/* ---------- Texte ---------- */
const kq = v => isNum(v) ? N(v) : '?';   // Koordinate für Texte (0 ist eine gültige Koordinate)
const fmtUhr = s => { s = Math.max(0, Math.round(num(s, 0))); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function ortText(o) {
    if (o.art === 'raum') return tr`Raum „${raumById(o.raum)?.name || o.raum || '?'}“`;
    if (o.art === 'gebiet') return tr`Bereich „${gebietById(o.gebiet)?.name || o.gebiet || '?'}“`;
    if (o.art === 'zone') return tr`Bereich „${zoneById(o.zone)?.text || o.zone || '?'}“`;
    if (o.art === 'biom') return tr`Biom „${biomById(o.biom) ? biomOrtName(biomById(o.biom)) : o.biom || '?'}“`;
    if (o.art === 'punkt') return tr`um ${kq(o.punkt.x)} ${kq(o.punkt.y)} ${kq(o.punkt.z)} (${o.radius} Blöcke)`;
    return tr('überall');
}
const imOrtText = r => (r.ort.art === 'ueberall' ? '' : ` (${ortText(r.ort)})`);
// Mob einer Regel (Auslöser „Mob ist tot“, Aktion „Mobs spawnen“): Vorlage, Variante oder normaler Mob
const regelMobText = x => {
    if (x.vanilla) return MOB_BY_ID.get(x.vanilla)?.de || x.vanilla;
    const e = mobEntryById(x.mob), v = e?.varianten.find(q => q.id === x.variante);
    return e ? mobEntryLabel(e) + (v ? ` (${v.name || v.id})` : '') : '?';
};
function wennText(r) {
    const w = r.wenn;
    switch (w.art) {
        case 'start': return tr('beim Rundenstart');
        case 'zeit': return tr`nach ${fmtUhr(w.zeit)}`;
        case 'alle': return num(w.ab, 0) > 0 ? tr`alle ${w.alle} s ab ${fmtUhr(w.ab)}` : tr`alle ${w.alle} s`;
        case 'ereignis': return tr`bei „${regelEventText(w.ereignis)}“`;
        case 'betritt': return tr`wenn jemand ${ortText(r.ort)} betritt`;
        case 'verlaesst': return tr`wenn der Letzte ${ortText(r.ort)} verlässt`;
        case 'leer': return tr`wenn ${ortText(r.ort)} ${w.leer} s leer ist`;
        case 'da': return tr`alle ${w.da} s, solange jemand in ${ortText(r.ort)} ist`;
        case 'glocke': return r.ort.art === 'ueberall' ? tr('wenn jemand eine Glocke läutet') : tr`wenn jemand in ${ortText(r.ort)} eine Glocke läutet`;
        case 'schalter': return tr`wenn der Schalter bei ${kq(w.pos.x)} ${kq(w.pos.y)} ${kq(w.pos.z)} angeht`;
        case 'knopf': return tr('per Knopf im Panel');
        case 'tod': return `${w.durch === 'spieler' ? tr('wenn ein Spieler einen anderen tötet (er stirbt)') : w.durch === 'monster' ? tr('wenn ein Spieler durch Monster oder Unfall stirbt') : tr('wenn ein Spieler stirbt')}${imOrtText(r)}`;
        case 'kill': return tr('wenn ein Spieler einen anderen tötet') + imOrtText(r);
        case 'benutzt': return tr`wenn ein Spieler ${w.itemName ? `„${w.itemName}“` : itemName(w.item)} benutzt` + imOrtText(r);
        case 'mobtot': return tr`wenn ${regelMobText(w)} tot ist` + imOrtText(r);
        case 'ende': return tr('wenn die Runde endet');
    }
    return w.art;
}
function dannText(d) {
    switch (d.art) {
        case 'wellen': return d.gebiet === '#hier' ? tr('Wellen dieses Tags') : tr`Wellen „${gebietById(d.gebiet)?.name || d.gebiet || '?'}“`;
        case 'mobs': {
            const name = d.vanilla ? (MOB_BY_ID.get(d.vanilla)?.de || d.vanilla) : (mobEntryById(d.mob) ? mobEntryLabel(mobEntryById(d.mob)) : '?');
            return `${Math.max(1, Math.round(num(d.anzahl, 1)))}× ${name}`;
        }
        case 'loot': {
            const k = (state.welt.kategorien || []).find(x => x.id === d.kategorie) || tagById(d.kategorie);
            return d.modus === 'leeren' ? (k ? tr`${k.name} leeren` : tr('Loot leeren')) : (k ? tr`${k.name} befüllen` : tr('Loot befüllen'));
        }
        case 'baustein': {
            const b = blockById(d.baustein);
            if (!b) return tr`Baustein fehlt: ${d.baustein || '?'}`;
            if (b.typ === 'weltgrenze') return `${b.name} – ${(borderPhases(b).find(p => p[0] === String(d.phase || '')) || ['', '?'])[1]}`;
            return b.name;
        }
        case 'nachricht': return `„${pick(d.text) || '…'}“`;
        case 'ton': return tr`Ton ${d.ton}`;
        case 'effekt': return tr`Effekt ${d.effekt}`;
        case 'leben': return d.lebenArt === 'geben' ? tr`${d.leben} Leben dazu` : d.lebenArt === 'nehmen' ? tr`${d.leben} Leben abziehen` : tr`Leben auf ${d.leben}`;
        case 'block': return tr`${d.block} bei ${kq(d.pos.x)} ${kq(d.pos.y)} ${kq(d.pos.z)}`;
        case 'befehl': return `/${String(d.befehl || '').split('\n')[0].replace(/^\//, '').slice(0, 40)}`;
        case 'stop': return tr('Runde beenden');
    }
    return d.art;
}
const regelName = r => r.name || r.id;
function regelSummary(r) {
    const dann = r.dann.length ? r.dann.map(dannText).join(', ') : tr('nichts');
    return `${wennText(r)} → ${dann}`;
}

/* ---------- Ort: Selektoren und Fläche ---------- */
// Rechteck des Orts { x1, z1, x2, z2, y1, y2 } (für Karte und forceload) oder null
function regelOrtBox(o) {
    const [ymin, ymax] = DIM_Y[o.dimension] || [-64, 320];
    const yr = () => {
        // eigene Höhe der Regel, sonst die des Bereichs
        const z = o.art === 'zone' ? zoneById(o.zone) : null;
        const y1 = isNum(o.yVon) ? N(o.yVon) : isNum(z?.yVon) ? N(z.yVon) : ymin, y2 = isNum(o.yBis) ? N(o.yBis) : isNum(z?.yBis) ? N(z.yBis) : ymax;
        return { y1: Math.min(y1, y2), y2: Math.max(y1, y2) };
    };
    if (o.art === 'raum') { const b = raumBox(raumById(o.raum)); return b ? { ...b, y1: b.y1 - 1, y2: b.y2 + 1 } : null; }
    if (o.art === 'gebiet') { const g = gebietById(o.gebiet); return g ? triggerBox(g) : null; }
    if (o.art === 'zone') {
        const n = zoneById(o.zone);
        if (!n) return null;
        if (n.form === 'kreis') {
            if (![n.x, n.z, n.r].every(isNum)) return null;
            const r = Math.round(N(n.r));
            return { x1: Math.floor(N(n.x)) - r, x2: Math.floor(N(n.x)) + r, z1: Math.floor(N(n.z)) - r, z2: Math.floor(N(n.z)) + r, ...yr() };
        }
        if (![n.x1, n.z1, n.x2, n.z2].every(isNum)) return null;
        return { x1: Math.floor(Math.min(N(n.x1), N(n.x2))), x2: Math.floor(Math.max(N(n.x1), N(n.x2))), z1: Math.floor(Math.min(N(n.z1), N(n.z2))), z2: Math.floor(Math.max(N(n.z1), N(n.z2))), ...yr() };
    }
    if (o.art === 'punkt') {
        if (![o.punkt.x, o.punkt.y, o.punkt.z].every(isNum)) return null;
        const r = Math.max(1, Math.round(num(o.radius, 8)));
        return { x1: N(o.punkt.x) - r, x2: N(o.punkt.x) + r, z1: N(o.punkt.z) - r, z2: N(o.punkt.z) + r, y1: N(o.punkt.y) - r, y2: N(o.punkt.y) + r };
    }
    return null;
}
const regelOrtDim = o => (o.art === 'raum' ? 'minecraft:overworld' : o.art === 'gebiet' ? (gebietById(o.gebiet)?.dimension || 'minecraft:overworld') : o.art === 'biom' ? (biomById(o.biom)?.dim || 'minecraft:overworld') : o.dimension);

// Spieler im Ort: { pre (execute-Teil davor: Dimension, Position), sel(scores, extra), vorher (Befehle, die Tags setzen) }
function regelOrtSpieler(r) {
    const o = r.ort, ns = dpNamespace();
    const args = (scores, extra) => `${scores ? `,scores={${scores}}` : ''}${extra || ''}`;
    if (o.art === 'raum' || (o.art === 'gebiet' && gebietById(o.gebiet)?.art === 'raum')) {
        const id = o.art === 'raum' ? o.raum : gebietById(o.gebiet).raum;
        return { pre: '', sel: (scores = '', extra = '') => `@a[scores={${dpObj('raum')}=${raumNummer(id)}${scores ? ',' + scores : ''}}${extra},gamemode=!spectator]`, vorher: [] };
    }
    const dim = regelOrtDim(o);
    if (o.art === 'biom') {
        const T = `${ns}_r_${r.id}`;
        return { pre: '', sel: (scores = '', extra = '') => `@a[tag=${T},gamemode=!spectator${args(scores, extra)}]`, vorher: biomSpielerTaggen(biomById(o.biom), T) };
    }
    if (o.art === 'punkt') {
        const p = o.punkt, R = Math.max(1, Math.round(num(o.radius, 8)));
        return { pre: `in ${dim} positioned ${N(p.x) + 0.5} ${N(p.y)} ${N(p.z) + 0.5} `, sel: (scores = '', extra = '') => `@a[distance=..${R},gamemode=!spectator${args(scores, extra)}]`, vorher: [] };
    }
    const b = regelOrtBox(o);
    if (o.art === 'zone' && zoneById(o.zone)?.form === 'kreis') {
        // Kreis: erst alle im umgebenden Quader, dann waagerechter Abstand zur Mitte (positioned mx ~ mz: Höhe des Spielers)
        const n = zoneById(o.zone), T = `${ns}_r_${r.id}`;
        return {
            pre: '', sel: (scores = '', extra = '') => `@a[tag=${T},gamemode=!spectator${args(scores, extra)}]`,
            vorher: [`tag @a remove ${T}`,
                `execute in ${dim} as ${boxSelector(b)} at @s positioned ${N(n.x) + 0.5} ~ ${N(n.z) + 0.5} if entity @s[distance=..${Math.round(N(n.r))}] run tag @s add ${T}`]
        };
    }
    if (b) return { pre: `in ${dim} `, sel: (scores = '', extra = '') => boxSelector(b, args(scores, extra)), vorher: [] };
    return { pre: '', sel: (scores = '', extra = '') => `@a[gamemode=!spectator${args(scores, extra)}]`, vorher: [] };
}

// Wo erscheinen Mobs einer Regel? (für writeOrtSuche) – null bei „überall“
function regelSpawnSpec(o) {
    const dim = regelOrtDim(o);
    if (o.art === 'raum') return { art: 'raum', dim, raum: o.raum };
    if (o.art === 'gebiet') {
        const g = gebietById(o.gebiet);
        return g ? { art: g.art, dim, marker: `${dpNamespace()}_sp_${g.id}`, box: spawnBox(g), kreis: g.kreis, raum: g.raum } : null;
    }
    if (o.art === 'zone') {
        const n = zoneById(o.zone);
        if (!n) return null;
        const plaetze = n.plaetze?.length ? { id: 'z_' + slugify(n.id), liste: n.plaetze } : null;
        return n.form === 'kreis' ? { art: 'kreis', dim, box: regelOrtBox(o), kreis: { x: n.x, z: n.z, r: n.r }, plaetze } : { art: 'rechteck', dim, box: regelOrtBox(o), plaetze };
    }
    if (o.art === 'punkt') return { art: 'punkt', dim, punkt: o.punkt };
    if (o.art === 'biom') return { art: 'biom', dim, biom: o.biom };
    return null;
}

// Für andere Teile: normale Mobs aus Regeln, Räume mit Spawnplätzen, braucht es die Raum-Erkennung?
const aktiveRegeln = () => (state.regeln || []).filter(r => r.an);
const regelVanillaMobs = () => aktiveRegeln().flatMap(r => r.dann.filter(d => d.art === 'mobs' && d.vanilla).map(d => d.vanilla));
const regelnMitMobs = () => aktiveRegeln().some(r => r.dann.some(d => d.art === 'mobs'));
const regelRaeumeMitMobs = () => new Set(aktiveRegeln().filter(r => r.ort.art === 'raum' && r.dann.some(d => d.art === 'mobs')).map(r => r.ort.raum));
const regelnBrauchenRaeume = () => aktiveRegeln().some(r => r.ort.art === 'raum');
// „Leben setzen“ für alle Spieler: braucht den Abgleich in spiel/sieg/leben_soll
const lebenFuerAlle = () => aktiveRegeln().some(r => r.dann.some(d => d.art === 'leben' && d.lebenArt === 'setzen' && d.wer === 'alle'));
/* Wer löst die Regel aus? 'spieler', 'mob' oder '' (niemand Bestimmtes) – reagiert sie auf eine andere Regel, zählt deren Auslöser */
function regelAusloeser(r, gesehen = new Set()) {
    if (['tod', 'kill', 'benutzt', 'betritt', 'glocke'].includes(r.wenn.art)) return 'spieler';
    if (r.wenn.art !== 'ereignis' || gesehen.has(r.id)) return '';
    const ev = String(r.wenn.ereignis || '');
    if ((state.mobs || []).some(e => bossSchwellen(e).some(p => bossEreignis(e, p) === ev))) return 'mob';
    const vor = ev.startsWith('regel_') && regelById(ev.slice(6));
    return vor ? regelAusloeser(vor, gesehen.add(r.id)) : '';
}
const auslTag = () => `${dpNamespace()}_ausl`;
// Braucht die Regel (oder eine, die auf sie reagiert) den Auslöser? Sonst fallen die Tags weg
function auslNoetig(r, gesehen = new Set()) {
    if (gesehen.has(r.id)) return false;
    gesehen.add(r.id);
    return r.dann.some(d => ['ausloeser', 'andere'].includes(d.wer)) || aktiveRegeln().some(x => x.wenn.art === 'ereignis' && x.wenn.ereignis === `regel_${r.id}` && auslNoetig(x, gesehen));
}
// Welche Bausteine rufen Regeln auf?
const blocksInRegeln = () => new Set((state.regeln || []).flatMap(r => r.dann.filter(d => d.art === 'baustein').map(d => d.baustein)));

/* ---------- Prüfung ---------- */
const BLOCK_RE = /^#?[a-z0-9_.-]+(:[a-z0-9_./-]+)?(\[[^\]]*\])?(\{.*\})?$/;
const EFFEKT_RE = /^[a-z0-9_.-]+(:[a-z0-9_./-]+)?$/;

function checkRegel(r, problems) {
    const L0 = tr`Regel „${regelName(r)}“`;
    const err = m => problems.push(['err', `${L0}: ${m}`]);
    const warn = m => problems.push(['warn', `${L0}: ${m}`]);
    if (!/^[a-z0-9_]+$/.test(r.id)) err(tr`Die ID „${r.id}“ darf nur a–z, 0–9 und _ enthalten.`);
    const o = r.ort, w = r.wenn;
    // Ort
    if (o.art === 'raum') {
        const raum = raumById(o.raum);
        if (!raum) err(tr('Ort: Kein Raum gewählt (oder der Raum wurde gelöscht).'));
        else if (!raum.quader.length) err(tr`Ort: Der Raum „${raum.name}“ hat keine Fläche.`);
    }
    if (o.art === 'gebiet' && !gebietById(o.gebiet)) err(tr('Ort: Kein Spawn-Gebiet gewählt (oder es wurde gelöscht).'));
    if (o.art === 'zone' && !regelOrtBox(o)) err(tr('Ort: Kein Bereich gewählt (oder er wurde gelöscht).'));
    if (o.art === 'biom' && !biomById(o.biom)) err(tr('Ort: Kein Biom gewählt (oder es wurde gelöscht).'));
    if (o.art === 'punkt' && ![o.punkt.x, o.punkt.y, o.punkt.z].every(isNum)) err(tr('Ort: Der Punkt hat keine vollständigen Koordinaten.'));
    // Wenn
    if (wennBrauchtOrt(w.art) && o.art === 'ueberall') err(tr('Wenn: Dieser Auslöser braucht einen Ort (Raum, Spawn-Gebiet, Bereich, Biom oder Punkt).'));
    if (w.art === 'zeit' && !isNum(w.zeit)) err(tr('Wenn: Keine Zeit angegeben.'));
    if (w.art === 'alle' && !(num(w.alle, 0) >= 1)) err(tr('Wenn: „Alle … Sekunden“ braucht mindestens 1 Sekunde.'));
    if (w.art === 'ereignis') {
        if (!regelEvents().some(e => e[0] === w.ereignis)) err(tr`Wenn: Das Ereignis „${w.ereignis || '?'}“ gibt es nicht (mehr).`);
        if (w.ereignis === `regel_${r.id}`) err(tr('Wenn: Eine Regel kann nicht auf sich selbst reagieren.'));
    }
    if (w.art === 'schalter' && ![w.pos.x, w.pos.y, w.pos.z].every(isNum)) err(tr('Wenn: Die Stelle des Schalters hat keine vollständigen Koordinaten.'));
    if (w.art === 'benutzt') {
        const id = strip(String(w.item || ''));
        if (!ITEMS.has(id)) err(tr`Wenn: Das Item „${w.item || '?'}“ gibt es nicht.`);
        else if (!availIn('items', id)) err(tr`Wenn: „${itemName(id)}“ gibt es ${missingIn('items', id)}.`);
    }
    if (w.art === 'mobtot') {
        const e = w.vanilla ? null : mobEntryById(w.mob);
        if (w.vanilla ? !MOB_BY_ID.has(w.vanilla) : !e) err(tr('Wenn: Es ist kein Mob gewählt.'));
        else if (e && w.variante && !e.varianten.some(v => v.id === w.variante)) err(tr`Wenn: ${mobEntryLabel(e)} hat keine Variante „${w.variante}“.`);
    }
    if (w.art === 'ende') {
        if (r.dann.some(d => d.art === 'stop')) err(tr('Sie reagiert auf das Rundenende und kann die Runde nicht selbst beenden.'));
        if (r.dann.some(d => ['mobs', 'wellen'].includes(d.art))) warn(tr('Mobs, die sie spawnt, werden gleich danach wieder entfernt – die Runde ist vorbei.'));
    }
    const ausl = regelAusloeser(r);
    // Nur wenn
    for (const c of r.nur) {
        if ((c.art === 'regel' || c.art === 'nicht_regel') && (!regelById(c.regel) || c.regel === r.id)) err(tr('Nur wenn: Keine andere Regel gewählt.'));
        if (c.art === 'team' && !allTeams().some(x => x.t.id === c.team)) err(tr('Nur wenn: Das Team gibt es nicht (Spiel-Einstellungen → Spielmodus Teams).'));
        if (c.art === 'zeit' && isNum(c.von) && isNum(c.bis) && N(c.bis) < N(c.von)) err(tr('Nur wenn: Die Rundenzeit „bis“ liegt vor „von“.'));
    }
    // Dann
    if (!r.dann.length) warn(tr('Sie tut nichts (keine Aktion unter „Dann“).'));
    r.dann.forEach((d, j) => {
        const A = tr`Aktion ${j + 1}`;
        if (d.art === 'wellen' && !gebietById(d.gebiet)) err(tr`${A}: Kein Spawn-Gebiet gewählt.`);
        if (d.art === 'mobs') {
            if (o.art === 'ueberall') err(tr`${A}: Mobs brauchen einen Ort (Raum, Spawn-Gebiet, Bereich, Biom oder Punkt).`);
            if (o.art === 'zone' && zoneById(o.zone) && zoneHatHoehe(zoneById(o.zone)) && !zoneById(o.zone).plaetze?.length) warn(tr`${A}: Der Bereich ist in der Höhe begrenzt, hat aber keine Spawnplätze – die Mobs erscheinen auf der Oberfläche darüber.`);
            if (o.art === 'raum' && raumById(o.raum) && !raumById(o.raum).plaetze.length) warn(tr`${A}: Der Raum hat keine Spawnplätze – die Mobs erscheinen auf der Oberfläche darüber.`);
            if (d.vanilla) {
                const md = MOB_BY_ID.get(d.vanilla);
                if (!md) err(tr`${A}: Den Mob „${d.vanilla}“ gibt es nicht.`);
                else if (!mobAvailable(md)) err(tr`${A}: ${md.de} gibt es in ${versionLabel()} nicht.`);
            } else {
                const e = mobEntryById(d.mob);
                if (!e) err(tr`${A}: Keine Mob-Vorlage gewählt.`);
                else if (d.variante && !e.varianten.some(v => v.id === d.variante)) err(tr`${A}: ${mobEntryLabel(e)} hat keine Variante „${d.variante}“.`);
            }
        }
        if (d.art === 'loot') {
            if (!(state.welt.kategorien || []).length) err(tr`${A}: Es gibt noch keinen Tag, der Loot verteilt.`);
            else if (d.kategorie && !state.welt.kategorien.some(k => k.id === d.kategorie)) err(tr`${A}: Den Loot-Tag gibt es nicht (mehr).`);
        }
        if (d.art === 'baustein') {
            const b = blockById(d.baustein);
            if (!b) err(tr`${A}: Der Baustein „${d.baustein || '?'}“ fehlt.`);
            else if (b.typ === 'weltgrenze' && d.phase && d.phase !== 'alle' && !b.phasen[N(d.phase) - 1]) err(tr`${A}: ${b.name} hat keine Phase ${d.phase}.`);
        }
        if (['nachricht', 'ton', 'effekt', 'leben'].includes(d.art) && ['ausloeser', 'andere'].includes(d.wer)) {
            if (!ausl) err(tr`${A}: Bei „${wennText(r)}“ gibt es keinen Auslöser – wähle „alle Spieler“.`);
            else if (ausl === 'mob' && (d.wer === 'andere' || !['effekt', 'ton'].includes(d.art))) err(tr`${A}: Der Auslöser ist hier ein Mob – das geht nur mit Effekt oder Ton.`);
        }
        if (d.art === 'leben') {
            if (!state.spiel?.sieg?.an) err(tr`${A}: Leben gibt es nur mit eingeschalteter Siegbedingung.`);
            if (!(num(d.leben, 0) >= 1)) err(tr`${A}: Die Zahl der Leben fehlt (mindestens 1).`);
        }
        if (d.art === 'nachricht' && !pick(d.text)) err(tr`${A}: Die Nachricht ist leer.`);
        if (d.art === 'effekt' && !EFFEKT_RE.test(d.effekt || '')) err(tr`${A}: „${d.effekt}“ ist kein Effekt.`);
        if (d.art === 'ton' && !EFFEKT_RE.test(d.ton || '')) err(tr`${A}: „${d.ton}“ ist kein Ton.`);
        if (d.art === 'block') {
            if (![d.pos.x, d.pos.y, d.pos.z].every(isNum)) err(tr`${A}: Die Position hat keine vollständigen Koordinaten.`);
            if (!BLOCK_RE.test(String(d.block || '').trim())) err(tr`${A}: „${d.block}“ ist kein Block.`);
        }
        if (d.art === 'befehl' && !String(d.befehl || '').trim()) err(tr`${A}: Der Befehl ist leer.`);
        if (d.art === 'befehl') for (const z of eigeneBefehle(d)) { const e = befehlGemerkt(z); if (e) err(`${A}: ${befehlFehlerText(z, e)}`); }
        if (d.art === 'befehl' && /(^|\n)\s*\/?(stop|reload|op|deop|ban)\b/.test(d.befehl)) warn(tr`${A}: Der Befehl wirkt auf den ganzen Server – sicher?`);
    });
    const box = regelOrtBox(o);
    if (box && r.dann.some(d => d.art === 'mobs') && o.art !== 'gebiet') {
        const f = forceloadCmds(regelOrtDim(o), box.x1, box.z1, box.x2, box.z2);
        if (f.chunks > 256) err(tr`Der Ort ist ${f.chunks} Chunks groß – zum Spawnen bleibt er geladen, Minecraft schafft höchstens 256. Nimm einen kleineren Ort.`);
        else if (f.chunks > 64) warn(tr`Der Ort ist ${f.chunks} Chunks groß und bleibt zum Spawnen während der Runde geladen. Das kostet Serverleistung.`);
    }
}

/* ---------- Datapack ---------- */
DATAPACK_PARTS.push(rt => {
    if (!datapackSupported()) return;
    const regeln = state.regeln || [];
    const ids = new Set(), ok = [];
    for (const r of regeln) {
        if (!r.an) continue;
        if (ids.has(r.id)) { rt.problems.push(['err', tr`Zwei Regeln haben die ID „${r.id}“.`]); continue; }
        ids.add(r.id);
        const before = rt.problems.filter(p => p[0] === 'err').length;
        checkRegel(r, rt.problems);
        if (rt.problems.filter(p => p[0] === 'err').length === before) ok.push(r);
    }
    // „Nur wenn: andere Regel …“ braucht deren Zähler – auch wenn sie aus ist
    for (const r of regeln) rt.hook.los.push(`scoreboard players set ${sc(`r.${r.id}.n`)} 0`);
    for (const r of ok) writeRegel(rt, r);
    // Glocke läuten: Statistik zählen, nach allen Regeln zurücksetzen
    if (ok.some(r => r.wenn.art === 'glocke')) {
        rt.hook.objectives.push(`scoreboard objectives add ${dpObj('glocke')} minecraft.custom:minecraft.bell_ring`);
        rt.hook.los.push(`scoreboard players reset * ${dpObj('glocke')}`);
        rt.hook.takt.push(`scoreboard players reset * ${dpObj('glocke')}`);
    }
    if (ok.some(r => r.wenn.art === 'schalter')) {
        rt.add(`data/${dpNamespace()}/tags/block/schalter.json`, JSON.stringify({
            values: ['#minecraft:buttons', 'minecraft:lever', '#minecraft:wooden_pressure_plates', 'minecraft:stone_pressure_plate', 'minecraft:polished_blackstone_pressure_plate']
        }, null, 2) + '\n');
    }
    // Hinweise
    if (!regeln.length) rt.problems.push(['warn', tr('Es gibt noch keine Regeln – beim Start passiert außer den Spiel-Einstellungen nichts.')]);
    const regelnAus = state.spiel?.regeln?.an && state.spiel.regeln.werte.mobSpawn === 'aus';
    if (((state.welt.gebiete || []).length || regelnMitMobs() || (state.welt.spawns || []).some(s => s.w.mobs.length)) && !regelnAus) {
        rt.problems.push(['warn', tr('Es gibt Spawn-Gebiete oder Regeln mit Mobs, aber natürliches Mob-Spawnen ist in der Runde nicht ausgeschaltet. Stell in den Spiel-Einstellungen unter „Spielregeln“ „Natürliches Mob-Spawnen“ auf „aus“.')]);
    }
    for (const g of state.welt.gebiete || []) {
        if (g.ausloeser.art === 'takt') continue;
        if (!regeln.some(r => r.an && r.dann.some(d => d.art === 'wellen' && d.gebiet === g.id))) {
            rt.problems.push(['warn', tr`Gebiet „${g.name || g.id}“: Keine Regel startet seine Wellen – es geht nur per Knopf im Panel los.`]);
        }
    }
});

// Eigene Befehle einer Aktion: je Zeile einer, ohne führenden Schrägstrich
const eigeneBefehle = d => String(d.befehl || '').split('\n').map(l => l.trim().replace(/^\//, '')).filter(Boolean);

// Befehl(e) einer Aktion
function regelDannCmds(rt, r, d, j, ort) {
    const P = `regeln/${r.id}`;
    const ziel = d.wer === 'ausloeser' ? `@${regelAusloeser(r) === 'mob' ? 'e' : 'a'}[tag=${auslTag()}]` : d.wer === 'andere' ? `@a[tag=!${auslTag()}]` : '@a';
    const wer = (cmd, at = false) => (d.wer === 'ort' && r.ort.art !== 'ueberall'
        ? [...ort.vorher, `execute ${ort.pre}as ${ort.sel()}${at ? ' at @s' : ''} run ${cmd}`]
        : (at ? `execute as ${ziel} at @s run ${cmd}` : cmd.replace('@s', ziel)));
    switch (d.art) {
        case 'wellen': return `function ${fnId(`gebiete/${d.gebiet}/starten`)}`;
        case 'mobs': return `function ${fnId(`${P}/m${j}`)}`;
        case 'loot':
            if (d.modus === 'leeren') return `function ${fnId(d.kategorie ? `loot/kategorie/${d.kategorie}/leeren` : 'loot/leeren')}`;
            return `function ${fnId(d.kategorie ? `loot/kategorie/${d.kategorie}` : 'loot/befuellen')}`;
        case 'baustein': {
            const b = blockById(d.baustein);
            if (b.typ === 'weltgrenze' && d.phase === 'alle') return `function ${fnId(`bausteine/${b.id}/alle`)}`;
            if (b.typ === 'weltgrenze' && d.phase) return `function ${fnId(`bausteine/${b.id}/phase_${N(d.phase)}`)}`;
            return `function ${fnId(`bausteine/${b.id}`)}`;
        }
        case 'nachricht': {
            const t = textComp(pick(d.text), d.farbe || 'gold');
            if (d.form === 'chat') return wer(`tellraw @s [${chatPrefix()},${t}]`);
            if (d.form === 'actionbar') return wer(`title @s actionbar ${t}`);
            return wer(`title @s title ${t}`);
        }
        case 'ton': return d.wer === 'ausloeser' && regelAusloeser(r) === 'mob' ? `execute at ${ziel} run playsound ${nsId(d.ton)} master @a ~ ~ ~ 2 1` : wer(`playsound ${nsId(d.ton)} master @s ~ ~ ~ 1 1`, true);
        case 'effekt': return wer(`effect give @s ${nsId(d.effekt)} ${Math.max(1, Math.round(num(d.sekunden, 10)))} ${Math.max(0, Math.round(num(d.staerke, 1)) - 1)}`);
        case 'leben': {
            // nur wer noch im Spiel ist
            const LE = dpObj('leben'), S = dpObj('s'), n = Math.max(1, Math.round(num(d.leben, 1)));
            const imOrt = d.wer === 'ort' && r.ort.art !== 'ueberall';
            const sel = imOrt ? ort.sel(`${S}=1`) : d.wer === 'ausloeser' ? `@a[tag=${auslTag()},scores={${S}=1}]` : d.wer === 'andere' ? `@a[tag=!${auslTag()},scores={${S}=1}]` : dpPlayers();
            const auf = cmd => [...(imOrt ? ort.vorher : []), imOrt && ort.pre ? `execute ${ort.pre}run ${cmd}` : cmd];
            if (d.lebenArt === 'geben') return auf(`scoreboard players add ${sel} ${LE} ${n}`);
            if (d.lebenArt === 'nehmen') return [auf(`scoreboard players remove ${sel} ${LE} ${n}`), `execute as ${dpPlayers('', `${LE}=..0`)} run ${fnIdCall('spiel/sieg/raus')}`];
            return d.wer === 'alle' ? [`scoreboard players set ${sc('leben_soll')} ${n}`, `scoreboard players add ${sc('leben_nr')} 1`, fnIdCall('spiel/sieg/leben_soll')]
                : auf(`scoreboard players set ${sel} ${LE} ${n}`);
        }
        case 'block': return `execute in ${regelOrtDim(r.ort)} run setblock ${N(d.pos.x)} ${N(d.pos.y)} ${N(d.pos.z)} ${String(d.block).trim()}`;
        case 'befehl': return eigeneBefehle(d);
        case 'stop': return `function ${fnId('intern/rundenende')}`;
    }
    return null;
}

// P/im_ort: Liegt die Stelle #tx #ty #tz (Dimension schon geprüft) im Ort der Regel? → #im 1
function writeImOrt(add, r) {
    const o = r.ort, ja = `run scoreboard players set ${sc('im')} 1`;
    const im = (b, y1 = b.y1, y2 = b.y2) => `if score ${sc('tx')} matches ${Math.floor(b.x1)}..${Math.floor(b.x2)} if score ${sc('tz')} matches ${Math.floor(b.z1)}..${Math.floor(b.z2)} if score ${sc('ty')} matches ${Math.floor(y1)}..${Math.floor(y2)}`;
    const quader = (b, y1, y2) => `execute ${im(b, y1, y2)} ${ja}`;
    // Abstand zur Mitte im Quadrat (Kreis ohne, Kugel mit Höhe); erst der Quader – weit weg läuft das Quadrat über
    const rund = (b, m, R, achsen) => [`scoreboard players set ${sc('td')} 0`, `execute ${im(b)} run scoreboard players set ${sc('td')} 1`, `execute if score ${sc('td')} matches 0 run return 0`,
        `scoreboard players set ${sc('t2')} 0`,
        achsen.map(a => [`scoreboard players operation ${sc('td')} = ${sc('t' + a)}`, addConst(sc('td'), -Math.floor(N(m[a]))), `scoreboard players operation ${sc('td')} *= ${sc('td')}`, `scoreboard players operation ${sc('t2')} += ${sc('td')}`]),
        `execute unless score ${sc('t2')} matches ..${R * R} run return 0`];
    const g = o.art === 'gebiet' ? gebietById(o.gebiet) : null, z = o.art === 'zone' ? zoneById(o.zone) : null;
    const raum = o.art === 'raum' ? raumById(o.raum) : g?.art === 'raum' ? raumById(g.raum) : null;
    const box = regelOrtBox(o);
    let lines;
    if (o.art === 'biom') {
        const y = biomHoehe(biomById(o.biom));
        lines = [['x', 'y', 'z'].map(a => `execute store result storage ${dpNamespace()}:tmp stelle.${a} int 1 run scoreboard players get ${sc('t' + a)}`),
            `execute if score ${sc('ty')} matches ${y.y1}..${y.y2} run function ${fnId(`regeln/${r.id}/im_biom`)} with storage ${dpNamespace()}:tmp stelle`];
        add('im_biom', tr('Stelle im Biom?'), [`$execute positioned $(x) $(y) $(z) ${biomIf(biomById(o.biom))} ${ja}`]);
    } else if (raum) lines = raum.quader.map(b => quader(b, b.y1 - 1, b.y2 + 1));
    else if (o.art === 'punkt') {
        const R = Math.max(1, Math.round(num(o.radius, 8))), p = o.punkt, x = N(p.x), y = N(p.y), zz = N(p.z);
        lines = [rund({ x1: x - R, x2: x + R, y1: y - R, y2: y + R, z1: zz - R, z2: zz + R }, p, R, ['x', 'y', 'z']), ja.slice(4)];
    } else if (z?.form === 'kreis') lines = [rund(box, z, Math.round(N(z.r)), ['x', 'z']), ja.slice(4)];
    else lines = [quader(box)];
    add('im_ort', tr('Liegt die Stelle #tx #ty #tz im Ort?'), lines);
}

function writeRegel(rt, r) {
    const P = `regeln/${r.id}`;
    const s = x => sc(`r.${r.id}.${x}`);
    const add = (path, what, lines) => rt.add(fnPath(`${P}/${path}`), fnHeader(tr`Regel „${regelName(r)}“: ${what}`) + fnBody(lines));
    const call = path => `function ${fnId(`${P}/${path}`)}`;
    const T = sec => Math.max(0, Math.round(num(sec, 0) * 20));
    // auf ganze Takte gerundet (die Rundenzeit zählt in Schritten von TAKT), mindestens ein Takt
    const TT = sec => Math.max(TAKT, Math.round(num(sec, 0) * 20 / TAKT) * TAKT);
    const w = r.wenn, o = r.ort;
    const ort = regelOrtSpieler(r);
    const abk = r.wieOft.art === 'immer' ? T(r.wieOft.abkuehlung) : 0;

    // ---------- Zustand zu Rundenbeginn ----------
    rt.hook.los.push(`scoreboard players set ${s('cd')} 0`, `scoreboard players set ${s('da')} 0`, `scoreboard players set ${s('s')} 0`,
        `scoreboard players set ${s('t')} ${w.art === 'alle' ? TT(w.alle) : w.art === 'da' ? TT(w.da) : 0}`);
    if (abk) rt.hook.takt.push(`execute if score ${s('cd')} matches 1.. run scoreboard players remove ${s('cd')} ${TAKT}`);
    // Mobs an entfernten Orten: Chunks während der Runde laden (Gebiete laden ihren Bereich selbst)
    const box = regelOrtBox(o);
    if (box && o.art !== 'gebiet' && r.dann.some(d => d.art === 'mobs')) rt.hook.forceload.push(forceloadCmds(regelOrtDim(o), box.x1, box.z1, box.x2, box.z2));
    for (const d of r.dann) if (d.art === 'block') rt.hook.forceload.push(forceloadCmds(regelOrtDim(o), N(d.pos.x), N(d.pos.z), N(d.pos.x), N(d.pos.z)));

    // ---------- Auslösen ----------
    // Jede Bedingung: { vorher (Befehle), nein (execute-Teil, der zutrifft, wenn sie NICHT erfüllt ist) }
    const nur = r.nur.map(c => {
        switch (c.art) {
            case 'spieler': return { vorher: [...ort.vorher, `execute ${ort.pre}store result score ${sc('rq')} if entity ${ort.sel()}`],
                nein: `unless score ${sc('rq')} matches ${Math.max(1, Math.round(num(c.min, 1)))}..` };
            case 'zeit': {
                const von = isNum(c.von) ? T(c.von) : '', bis = isNum(c.bis) ? T(c.bis) : '';
                return von === '' && bis === '' ? null : { nein: `unless score ${sc('zeit')} matches ${von}..${bis}` };
            }
            case 'regel': return { nein: `unless score ${sc(`r.${c.regel}.n`)} matches 1..` };
            case 'nicht_regel': return { nein: `if score ${sc(`r.${c.regel}.n`)} matches 1..` };
            case 'zufall': return { vorher: [`execute store result score ${sc('rq')} run random value 1..100`],
                nein: `unless score ${sc('rq')} matches ..${Math.max(0, Math.min(100, Math.round(num(c.prozent, 50))))}` };
            case 'team': {
                const t = allTeams().find(x => x.t.id === c.team);
                return { vorher: ort.vorher, nein: `${ort.pre}unless entity ${ort.sel('', `,team=${teamId(t.b, t.t)}`)}` };
            }
        }
        return null;
    }).map((b, i) => b && [b.vorher || [],
        testAn() ? `execute ${b.nein} run ${testZeile(L(`„${regelName(r)}“ nicht ausgelöst – nur wenn: ${nurText(r.nur[i])}`, `“${regelName(r)}” not triggered – only if: ${nurText(r.nur[i])}`), 'dark_gray')}` : null,
        `execute ${b.nein} run return 0`]);
    const hoert = (state.regeln || []).some(x => x.an && x.wenn.art === 'ereignis' && x.wenn.ereignis === `regel_${r.id}`);
    const los = [
        `scoreboard players add ${s('n')} 1`,
        abk ? `scoreboard players set ${s('cd')} ${abk}` : null,
        call('dann'),
        hoert ? dpEvent(rt, `regel_${r.id}`) : null
    ];
    add('ausloesen', tr('Auslösen: wie oft? nur wenn? dann'), [
        `execute unless score ${sc('laeuft')} matches 2 run return 0`,
        r.wieOft.art === 'einmal' ? `execute if score ${s('n')} matches 1.. run return 0` : null,
        abk ? `execute if score ${s('cd')} matches 1.. run return 0` : null,
        testAn() ? testZeitCmd() : null,
        nur,
        testAn() ? testZeile(L(`„${regelName(r)}“ ausgelöst`, `“${regelName(r)}” triggered`), 'green') : null,
        los
    ]);
    if (testAn()) rt.add(fnPath(`test/regel/${r.id}`), fnHeader(tr`Test-Hilfe: Regel „${regelName(r)}“ jetzt auslösen (ohne Bedingungen)`) + fnBody([
        `execute unless score ${sc('laeuft')} matches 2 run tellraw ${testSpieler()} [${textComp('[Test] ', 'aqua')},${textComp(L('Es läuft keine Runde – erst starten.', 'No round is running – start one first.'), 'red')}]`,
        `execute unless score ${sc('laeuft')} matches 2 run return 0`,
        testZeitCmd(),
        testZeile(L(`„${regelName(r)}“ von Hand ausgelöst`, `“${regelName(r)}” triggered by hand`), 'green'),
        los
    ]));
    // Item verbrauchen: erst hier, damit es bei „einmal“ oder in der Abkühlzeit nicht umsonst weg ist
    const itemId = strip(String(w.item || '')), nimm = w.art === 'benutzt' && w.verbrauchen;
    add('dann', tr('Aktionen'), [nimm ? `execute as @a[tag=${auslTag()}] run ${call('verbrauchen')}` : null, r.dann.map((d, j) => regelDannCmds(rt, r, d, j, ort))]);
    if (nimm) add('verbrauchen', tr('Ein Stück des benutzten Items wegnehmen (@s)'), ['mainhand', 'offhand'].map(hand =>
        `execute if items entity @s weapon.${hand} minecraft:${itemId} run return run item modify entity @s weapon.${hand} {${state.fmt === 'modern' ? 'type' : 'function'}:"minecraft:set_count",count:-1,add:true}`));

    // ---------- Wann ----------
    const pr = [], AUS = auslTag();
    // von einem Spieler ausgelöst: Tag, auslösen, Tag weg
    const von = () => { add('von', tr('Auslösen durch @s'), [`tag @s add ${AUS}`, call('ausloesen'), `tag @s remove ${AUS}`]); return call('von'); };
    // von allen, auf die der Selektor passt, gemeinsam (ein Mal auslösen)
    const gemeinsam = (scores = '') => (auslNoetig(r) ? [`execute ${ort.pre}run tag ${ort.sel(scores)} add ${AUS}`, call('ausloesen'), `tag @a remove ${AUS}`] : [call('ausloesen')]);
    const zaehlen = () => pr.push(...ort.vorher, `scoreboard players operation ${s('da0')} = ${s('da')}`,
        `execute ${ort.pre}store result score ${s('da')} if entity ${ort.sel()}`);
    switch (w.art) {
        case 'start': rt.hook.ablauf0.push(call('ausloesen')); break;
        case 'zeit': {
            const t = Math.round(T(w.zeit) / TAKT) * TAKT;
            if (t === 0) rt.hook.ablauf0.push(call('ausloesen'));
            else rt.hook.takt.push(`execute if score ${sc('zeit')} matches ${t} run ${call('ausloesen')}`);
            break;
        }
        case 'alle': {
            const per = TT(w.alle);
            rt.hook.takt.push(`execute if score ${sc('zeit')} matches ${T(w.ab)}.. run ${call('pruefen')}`);
            pr.push(`scoreboard players add ${s('t')} ${TAKT}`,
                `execute if score ${s('t')} matches ${per}.. run ${call('jetzt')}`);
            add('jetzt', tr('Zeit ist um: Zähler auf 0, auslösen'), [`scoreboard players set ${s('t')} 0`, call('ausloesen')]);
            break;
        }
        case 'ereignis': dpEvent(rt, w.ereignis, [call('ausloesen')]); break;
        case 'betritt':
            zaehlen();
            if (auslNoetig(r)) add('betreten', tr('Auslösen durch alle, die jetzt im Ort sind'), gemeinsam());
            pr.push(`execute if score ${s('da')} matches 1.. if score ${s('da0')} matches 0 run ${call(auslNoetig(r) ? 'betreten' : 'ausloesen')}`);
            break;
        case 'verlaesst': zaehlen(); pr.push(`execute if score ${s('da')} matches 0 if score ${s('da0')} matches 1.. run ${call('ausloesen')}`); break;
        case 'leer': {
            const t = TT(w.leer);
            zaehlen();
            pr.push(`execute if score ${s('da')} matches 1.. run scoreboard players set ${s('t')} 0`,
                `execute if score ${s('da')} matches 0 run scoreboard players add ${s('t')} ${TAKT}`,
                `execute if score ${s('t')} matches ${t} run ${call('ausloesen')}`);
            break;
        }
        case 'da': {
            const per = TT(w.da);
            zaehlen();
            pr.push(`execute if score ${s('da')} matches 0 run scoreboard players set ${s('t')} ${per}`,
                `execute if score ${s('da')} matches 1.. if score ${s('t')} matches ${per}.. run ${call('jetzt')}`,
                `execute if score ${s('da')} matches 1.. run scoreboard players add ${s('t')} ${TAKT}`);
            add('jetzt', tr('Zeit ist um: Zähler auf 0, auslösen'), [`scoreboard players set ${s('t')} 0`, call('ausloesen')]);
            break;
        }
        case 'glocke': pr.push(...ort.vorher, `execute ${ort.pre}if entity ${ort.sel(`${dpObj('glocke')}=1..`)} run ${call(auslNoetig(r) ? 'gelaeutet' : 'ausloesen')}`);
            if (auslNoetig(r)) add('gelaeutet', tr('Auslösen durch alle, die gerade geläutet haben'), gemeinsam(`${dpObj('glocke')}=1..`));
            break;
        case 'schalter': {
            const p = w.pos;
            pr.push(`scoreboard players operation ${s('s0')} = ${s('s')}`,
                `execute in ${regelOrtDim(o)} store success score ${s('s')} if block ${N(p.x)} ${N(p.y)} ${N(p.z)} #${dpNamespace()}:schalter[powered=true]`,
                `execute if score ${s('s')} matches 1 if score ${s('s0')} matches 0 run ${call('ausloesen')}`);
            break;
        }
    }
    // Spieler stirbt / tötet / benutzt etwas (Zähler: datapack/tode.js), Mob ist tot, Runde endet
    const imOrt = o.art !== 'ueberall';
    switch (w.art) {
        case 'tod': {
            const wer = dpPlayers('', `${dpObj('gestorben')}=1..${w.durch ? `,${dpObj('durch')}=${w.durch === 'spieler' ? 1 : 0}` : ''}`);
            von();
            rt.hook.taktVor.push(`execute as ${wer} at @s run ${call(imOrt ? 'tod' : 'von')}`);
            if (imOrt) {
                writeImOrt(add, r);
                // Todesstelle statt Position: Wer sofort wiederbelebt wird, steht schon woanders
                add('tod', tr('Ein Spieler (@s) ist gestorben: im Ort?'), [
                    `scoreboard players set ${sc('im')} 0`,
                    `data modify storage ${dpNamespace()}:tmp tod set from entity @s LastDeathLocation`,
                    ['x', 'y', 'z'].map((a, i) => `execute store result score ${sc('t' + a)} run data get storage ${dpNamespace()}:tmp tod.pos[${i}]`),
                    `execute if data storage ${dpNamespace()}:tmp tod{dimension:${q(regelOrtDim(o))}} in ${regelOrtDim(o)} run ${call('im_ort')}`,
                    `execute if score ${sc('im')} matches 1 run ${call('von')}`
                ]);
            }
            break;
        }
        case 'kill': von(); rt.hook.takt.push(...ort.vorher, `execute ${ort.pre}as ${imOrt ? ort.sel(`${dpObj('getoetet')}=1..`) : `@a[scores={${dpObj('getoetet')}=1..}]`} at @s run ${call('von')}`); break;
        case 'benutzt': {
            const B = `${benutztObj(itemId)}=1..`, HT = `${dpNamespace()}_h_${r.id}`, name = String(w.itemName || '').trim();
            von();
            // der Name zählt, wie er im Tick davor war – das letzte Stück ist nach dem Benutzen schon weg
            rt.hook.benutzt.unshift(...(imOrt ? ort.vorher : []), `execute ${ort.pre}as ${imOrt ? ort.sel(B, name ? `,tag=${HT}` : '') : `@a[scores={${B}}${name ? `,tag=${HT}` : ''}]`} at @s run ${call('von')}`,
                ...(name ? [`tag @a[tag=${HT}] remove ${HT}`, `execute as @a if items entity @s weapon.* minecraft:${itemId} run ${call('in_der_hand')}`] : []));
            if (name) {
                rt.hook.stop.push(`tag @a remove ${HT}`);
                const it = n => `{id:"minecraft:${itemId}",components:{"minecraft:custom_name":${n}}}`;
                add('in_der_hand', tr`Hält @s ein Item mit dem Namen „${name}“?`, [`{text:${q(name)}}`, q(name)].flatMap(n =>
                    [`SelectedItem:${it(n)}`, `equipment:{offhand:${it(n)}}`].map(x => `execute if entity @s[nbt={${x}}] run return run tag @s add ${HT}`)));
            }
            break;
        }
        case 'mobtot': {
            const ns = dpNamespace(), BT = `${ns}_bgl_${r.id}`, DA = `${ns}_mit_${r.id}`;
            const ziel = w.vanilla ? `mob_vanilla_${w.vanilla}` : w.variante ? evTag.variante(w.mob, w.variante) : evTag.of(w.mob);
            rt.hook.takt.push(`execute as @e[tag=${ziel},tag=!${DA},type=!minecraft:marker] at @s run ${call('begleiter')}`,
                `execute as @e[type=minecraft:marker,tag=${BT}] at @s run ${call('mob_weg')}`);
            add('begleiter', tr('Marker auf den Mob (@s) setzen – bleibt er allein zurück, ist der Mob tot'), [
                `tag @s add ${DA}`,
                `summon minecraft:marker ~ ~ ~ {Tags:[${q(ns)},${q(BT)},${q(ns + '_bgl_neu')}]}`,
                `ride @e[type=minecraft:marker,tag=${ns}_bgl_neu,limit=1,sort=nearest] mount @s`,
                `tag @e[type=minecraft:marker,tag=${ns}_bgl_neu] remove ${ns}_bgl_neu`
            ]);
            rt.hook.los.unshift(`tag @e[tag=${DA}] remove ${DA}`);
            rt.hook.stop.push(`tag @e[tag=${DA}] remove ${DA}`);
            if (imOrt) writeImOrt(add, r);
            add('mob_weg', tr('Marker (@s): Lebt sein Mob noch?'), [
                'execute on vehicle run return 0',
                // vom Datapack selbst entfernt (removeEntities)
                `execute store result score ${sc('ty')} run data get entity @s Pos[1]`,
                `execute if score ${sc('ty')} matches ..-500 run return run kill @s`,
                imOrt ? [`scoreboard players set ${sc('im')} 0`,
                    ['x', 'y', 'z'].map((a, i) => `execute store result score ${sc('t' + a)} run data get entity @s Pos[${i}]`),
                    `execute if dimension ${regelOrtDim(o)} run ${call('im_ort')}`,
                    `execute if score ${sc('im')} matches 1 run ${call('ausloesen')}`] : call('ausloesen'),
                'kill @s'
            ]);
            break;
        }
        case 'ende': rt.hook.ende.push(call('ausloesen')); break;
    }
    if (pr.length) {
        add('pruefen', tr('Prüfung im Takt'), pr);
        if (w.art !== 'alle') rt.hook.takt.push(call('pruefen'));
    }

    // ---------- Mobs ----------
    const mobs = r.dann.map((d, j) => [d, j]).filter(([d]) => d.art === 'mobs');
    if (mobs.length) {
        const ns = dpNamespace();
        for (const [d, j] of mobs) {
            add(`m${j}`, tr`Aktion ${j + 1}: ${dannText(d)} spawnen`, [`scoreboard players set ${sc('rm')} ${Math.max(1, Math.round(num(d.anzahl, 1)))}`, call(`m${j}/naechster`)]);
            add(`m${j}/naechster`, tr`Aktion ${j + 1}: nächsten Mob spawnen`, [
                `scoreboard players remove ${sc('rm')} 1`,
                `scoreboard players set ${sc('ok')} 0`,
                `scoreboard players set ${sc('gw')} ${j}`,
                call('ort'),
                `execute if score ${sc('rm')} matches 1.. run ${call(`m${j}/naechster`)}`
            ]);
        }
        add('hier', tr('Hier den Mob der laufenden Aktion beschwören und markieren'), [
            `scoreboard players set ${sc('ok')} 1`,
            `tag @e[tag=${ns}_neu] remove ${ns}_neu`,
            mobs.map(([d, j]) => {
                let fn;
                if (d.vanilla) fn = fnId(`mobs/vanilla/${d.vanilla}`);
                else {
                    const e = mobEntryById(d.mob);
                    fn = mobFnId(e, d.variante ? e.varianten.find(v => v.id === d.variante) : null);
                }
                return `execute if score ${sc('gw')} matches ${j} run function ${fn}`;
            }),
            `tag @e[tag=${ns}_neu] add regel_${r.id}`,
            `tag @e[tag=${ns}_neu] remove ${ns}_neu`,
            `scoreboard players add ${sc('alle')} 1`
        ]);
        const spec = regelSpawnSpec(o);
        if (spec.plaetze) rt.hook.los.push(plaetzeCmd(spec.plaetze.id, spec.plaetze.liste));
        // im Biom: rund um einen Spieler, der gerade dort ist
        if (spec.art === 'biom') Object.assign(spec, { sel: ort.sel(), vorher: ort.vorher, typen: mobs.map(([d]) => mobTypVon(d)) });
        writeOrtSuche(add, call, P, spec, '');
    }
}

/* ---------- Alte Projekte: Ablauf und Auslöser der Gebiete → Regeln ---------- */
// target.ablauf (alte Zeitleiste) und g.ausloeser (betreten, naehe, zeit, ereignis, glocke) werden zu Regeln.
function regelnMigrieren(target) {
    const regeln = target.regeln;
    const neu = (name, extra) => {
        const r = hydrateRegel(newRegel(extra));
        r.name = name;
        r.id = uniqueId(regeln, name || 'regel');
        regeln.push(r);
        return r;
    };
    const kats = [...(target.welt?.kategorien || []), ...(target.welt?.tags || []).filter(t => t.tut.some(w => w.art === 'loot'))];
    // Ablauf: je Zeitpunkt / Ereignis eine Regel mit den Aktionen in ihrer Reihenfolge
    const gruppen = new Map();
    for (const a of target.ablauf || []) {
        if (!a || !a.aktion) continue;
        const key = a.wann === 'ereignis' ? `e:${a.ereignis}` : `t:${Math.max(0, Math.round(num(a.bei, 0)))}`;
        if (!gruppen.has(key)) gruppen.set(key, []);
        gruppen.get(key).push(a);
    }
    for (const [key, list] of gruppen) {
        const dann = list.map(a => {
            if (a.aktion === 'baustein') return { ...newDann('baustein'), baustein: a.baustein || '', phase: a.phase || '' };
            if (a.aktion === 'loot_fuellen') return newDann('loot');
            if (a.aktion === 'loot_leeren') return { ...newDann('loot'), modus: 'leeren' };
            if (a.aktion === 'gebiet') return { ...newDann('wellen'), gebiet: a.gebiet || '' };
            if (a.aktion === 'stop') return newDann('stop');
            return null;
        }).filter(Boolean);
        if (!dann.length) continue;
        if (key.startsWith('e:raum_')) {
            const raum = key.slice(7);
            neu(tr`Raum ${raum} betreten`, { ort: { ...newRegel().ort, art: 'raum', raum }, wenn: { ...newRegel().wenn, art: 'betritt' }, dann });
        } else if (key.startsWith('e:')) {
            neu(tr`Bei ${key.slice(2)}`, { wenn: { ...newRegel().wenn, art: 'ereignis', ereignis: key.slice(2) }, dann });
        } else {
            const t = +key.slice(2);
            neu(t === 0 ? tr('Rundenstart') : tr`Nach ${fmtUhr(t)}`, { wenn: { ...newRegel().wenn, art: t === 0 ? 'start' : 'zeit', zeit: t }, dann });
        }
    }
    if (gruppen.size && !kats.length) for (const r of regeln) r.dann = r.dann.filter(d => d.art !== 'loot');
    // Auslöser der Gebiete
    for (const g of target.welt?.gebiete || []) {
        const a = g.ausloeser || {};
        const art = a.art;
        if (art !== 'takt' && art !== 'regel' && art) {
            const dann = [{ ...newDann('wellen'), gebiet: g.id }];
            const wieOft = a.wiederholen ? { art: 'immer', abkuehlung: num(a.abkuehlung, 60) } : { art: 'einmal', abkuehlung: 0 };
            const ortGebiet = { ...newRegel().ort, art: 'gebiet', gebiet: g.id };
            const name = tr`${g.name || g.id} starten`;
            if (art === 'betreten') neu(name, { ort: ortGebiet, wenn: { ...newRegel().wenn, art: 'betritt' }, dann, wieOft });
            if (art === 'glocke') neu(name, { ort: ortGebiet, wenn: { ...newRegel().wenn, art: 'glocke' }, dann, wieOft });
            if (art === 'naehe') {
                neu(name, {
                    ort: { ...newRegel().ort, art: 'punkt', dimension: g.dimension, punkt: { x: a.punkt?.x ?? '', y: a.punkt?.y ?? '', z: a.punkt?.z ?? '' }, radius: num(a.radius, 16) },
                    wenn: { ...newRegel().wenn, art: 'betritt' }, dann, wieOft
                });
            }
            if (art === 'zeit') neu(name, { wenn: { ...newRegel().wenn, art: 'zeit', zeit: num(a.zeit, 300) }, dann, wieOft });
            if (art === 'ereignis' && a.ereignis?.gebiet) {
                neu(name, { wenn: { ...newRegel().wenn, art: 'ereignis', ereignis: `${a.ereignis.gebiet}_w${Math.max(1, Math.round(num(a.ereignis.welle, 1)))}` }, dann, wieOft });
            }
        }
        // nur noch Modus und Bereich behalten
        g.ausloeser = { art: art === 'takt' ? 'takt' : 'regel', rand: a.rand ?? 8, yVon: a.yVon ?? '', yBis: a.yBis ?? '', takt: a.takt ?? 20 };
    }
    return regeln;
}
