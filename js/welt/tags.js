'use strict';

/* =====================================================================
 * Tags, Orte und Filter (reine Logik, ohne Oberfläche)
 *
 * Ein Tag klebt an Dingen (Loot-Stellen, gescannte Mobs) und an Orten (Räume, Zonen, Spawn-Gebiete) und sagt, was mit
 * ihnen passiert. state.welt.tags – die Reihenfolge zählt:
 *   { id, name, farbe, versteckt, orte: [ortKey], auto: [filter], tut: [wirkung] }
 * Von Hand vergeben steht am Ding selbst: s.tags / s.ohneTags an der Loot-Stelle (überlebt so den CSV-Abgleich),
 * state.welt.mobTags[uuid] = { mit, ohne } beim Mob. „ohne“ nimmt einen Tag weg, der sonst über Ort oder Filter käme.
 *
 * Wirkungen (tag.tut):
 *   loot    { arten, lootTable, befuellung, nachfuellen, wann, zeit, oft }   Stellen befüllen
 *   deko    { arten }                                                        nur Deko: wird nie befüllt
 *   mob     { was: bleibt|neu|ersetzen|entfernen, mob, vanilla, variante, zurueck }   Entscheidung im Mob-Plan
 *   regel   { name, wenn, nur, dann, wieOft }                                eine Regel an jedem Ort mit dem Tag
 *   wellen  { gebiet, wenn, zeit }                                           die Wellen einer Vorlage an jedem Ort
 *   spawn   { mobs, max, je, takt, … }                                       Mobs erscheinen laufend (datapack/spawns.js)
 *
 * Das Genauere gewinnt: von Hand vor Ort vor automatisch, der innere Ort vor dem äußeren, sonst der Tag weiter oben.
 *
 * Fürs Datapack (und die Prüfung) übersetzt tagsUebersetzen() die Tags in das, was der Generator schon kann: Kategorien,
 * ausgeblendete Stellen, Entscheidungen im Mob-Plan, Spawn-Gebiete und Regeln. mitTags(fn) legt diese Fassung nur für
 * die Dauer von fn unter state – am Projekt ändert sich nichts.
 *
 * Orte: Räume (r~id), Zonen (n~id), Spawn-Gebiete (g~id) und Biome (b~id, welt/biome.js). Orte dürfen ineinander und übereinander liegen. Wer in wem
 * liegt, ergibt sich aus der Lage samt Höhe. Zonen haben dafür yVon / yBis (leer = ganze Höhe).
 * ===================================================================== */

const TAG_FARBEN = ['#62c2a4', '#e06c5b', '#5aa7dd', '#a785e0', '#e9b949', '#e39a4a', '#7fb968', '#d97ba6', '#8d9691'];
const TAG_WIRKUNGEN = [
    ['loot', tr('Loot'), 'chest', tr('Was hineinkommt und wann')],
    ['deko', tr('Nur Deko'), 'flower_pot', tr('Wird nie befüllt')],
    ['mob', tr('Mobs'), 'name_tag', tr('Bleiben, jede Runde neu, ersetzen, entfernen')],
    ['regel', tr('Etwas passiert'), 'lightning_rod', tr('An jedem Ort mit diesem Tag: wenn … dann …')],
    ['spawn', tr('Mob-Spawning'), 'zombie_spawn_egg', tr('Welche Mobs dort laufend erscheinen und wie viele')],
    ['wellen', tr('Mob-Wellen'), 'spawner', tr('Wellen an jedem Ort mit diesem Tag')]
];
const LOOT_WANN = [
    ['start', tr('zum Rundenstart')],
    ['zeit', tr('nach einer Zeit')],
    ['betritt', tr('wenn jemand den Ort betritt')],
    ['aus', tr('nur durch eine Regel oder den Knopf')]
];
const WELLEN_WENN = [
    ['betritt', tr('wenn jemand den Ort betritt')],
    ['glocke', tr('wenn dort eine Glocke läutet')],
    ['zeit', tr('nach einer Zeit')],
    ['start', tr('zum Rundenstart')],
    ['knopf', tr('nur durch eine Regel oder den Knopf')]
];

/* ---------- Modell ---------- */
function newFilter(extra = {}) {
    return { arten: [], tags: [], ohneTag: false, orte: [], scan: '', yVon: '', yBis: '', text: '', status: [], mob: [], ausschnitt: false, ...extra };
}
function newWirkung(art = 'loot') {
    const id = uid();
    switch (art) {
        case 'loot': return { id, art, arten: [], lootTable: { mode: 'library', value: '' }, befuellung: 'vanilla', nachfuellen: { an: false, nach: 600, wiederholen: false }, wann: 'start', zeit: 300, oft: 'einmal' };
        case 'deko': return { id, art, arten: [] };
        case 'mob': return { id, art, was: 'neu', mob: '', vanilla: '', variante: '', zurueck: false, team: '' };
        case 'regel': { const r = newRegel(); return { id, art, name: '', wenn: { ...r.wenn, art: 'betritt' }, nur: [], dann: [], wieOft: r.wieOft }; }
        case 'wellen': return { id, art, gebiet: '', wenn: 'betritt', zeit: 300 };
        case 'spawn': return { id, art, ...newSpawn() };
    }
    return null;
}
function newTag(name = '') {
    return { id: '', name, farbe: TAG_FARBEN[0], versteckt: false, orte: [], auto: [], tut: [] };
}
function hydrateFilter(f) {
    const out = { ...newFilter(), ...(f && typeof f === 'object' ? f : {}) };
    for (const k of ['arten', 'tags', 'orte', 'status', 'mob']) if (!Array.isArray(out[k])) out[k] = [];
    return out;
}
function hydrateWirkung(w) {
    const leer = w && newWirkung(w.art);
    if (!leer) return null;
    const out = withDefaults(leer, w);
    if (w.art === 'regel') {
        const r = hydrateRegel({ wenn: w.wenn, nur: w.nur, dann: w.dann, wieOft: w.wieOft });
        Object.assign(out, { wenn: r.wenn, nur: r.nur, dann: r.dann, wieOft: r.wieOft });
    }
    if (w.art === 'spawn') out.mobs = (Array.isArray(w.mobs) ? w.mobs : []).filter(x => x && typeof x === 'object').map(x => withDefaults(newSpawnMob(), x));
    if ('arten' in leer && !Array.isArray(out.arten)) out.arten = [];
    return out;
}
function hydrateTag(t) {
    const out = { ...newTag(), ...t };
    out.orte = Array.isArray(t.orte) ? t.orte.filter(x => typeof x === 'string') : [];
    out.auto = (Array.isArray(t.auto) ? t.auto : []).map(hydrateFilter);
    out.tut = (Array.isArray(t.tut) ? t.tut : []).map(hydrateWirkung).filter(Boolean);
    return out;
}
// Tags eines Projekts laden; Kategorien älterer Projekte werden zu Tags
function hydrateTags(welt) {
    const tags = (Array.isArray(welt.tags) ? welt.tags : []).filter(t => t && typeof t === 'object').map(hydrateTag);
    tags.forEach((t, i) => { t.id = uniqueId(tags.slice(0, i), t.id || t.name || 'tag'); });
    welt.tags = tags;
    const mt = {};
    for (const [u, e] of Object.entries(welt.mobTags && typeof welt.mobTags === 'object' ? welt.mobTags : {})) {
        const mit = Array.isArray(e?.mit) ? e.mit : [], ohne = Array.isArray(e?.ohne) ? e.ohne : [];
        if (mit.length || ohne.length) mt[u] = { mit, ohne };
    }
    welt.mobTags = mt;
    welt.filter = (Array.isArray(welt.filter) ? welt.filter : []).filter(f => f && f.name).map(f => ({ id: f.id || uid(), name: String(f.name), f: hydrateFilter(f.f) }));
    return kategorienZuTags(welt);
}

/* ---------- Ältere Projekte: Kategorien, „ganze Art zuordnen“ und „ausblenden nach Art“ → Tags ----------
 * Am Datapack ändert das nichts: gleiche IDs (loot/kategorie/<id>), befüllt wird weiter nur durch die Regeln. */
function kategorienZuTags(welt) {
    const kats = welt.kategorien || [], stellen = welt.lootStellen || [];
    const aus = welt.ausblenden || { arten: [], leer: [] };
    const regelAus = s => (aus.arten.includes(spotArt(s)) || (aus.leer.includes(spotArt(s)) && spotEmptyAtScan(s)));
    let n = 0;
    const dazu = (s, id) => { s.tags = [...new Set([...(s.tags || []), id])]; };
    const ohne = (s, id) => { s.ohneTags = [...new Set([...(s.ohneTags || []), id])]; };
    if (kats.length) {
        const neu = new Map();
        for (const k of kats) {
            const t = hydrateTag({ ...newTag(k.name || k.id), id: k.id, farbe: k.farbe });
            t.id = uniqueId(welt.tags, k.id);
            t.tut.push(hydrateWirkung({ art: 'loot', lootTable: k.lootTable, befuellung: k.befuellung, nachfuellen: k.nachfuellen, wann: 'aus' }));
            welt.tags.push(t);
            neu.set(k.id, t);
            n++;
        }
        for (const s of stellen) {
            const t = neu.get(s.kategorie);
            // ausgeblendet und zugeordnet: blieb bisher leer, also bleibt es so
            if (t) { dazu(s, t.id); if (typeof s.ausgeblendet !== 'boolean' && regelAus(s)) s.ausgeblendet = true; }
            s.kategorie = '';
        }
        for (const [gr, id] of Object.entries(welt.gruppenVorgabe || {})) {
            const t = neu.get(id);
            if (!t) continue;
            t.auto.push(newFilter({ arten: [gr] }));
            for (const s of stellen) if (spotArt(s) === gr && !(s.tags || []).includes(t.id)) ohne(s, t.id);
        }
        welt.kategorien = [];
    }
    welt.gruppenVorgabe = {};
    if (aus.arten.length || aus.leer.length) {
        const t = hydrateTag({ ...newTag(tr('Nur Deko')), farbe: '#8d9691', versteckt: true, tut: [{ art: 'deko' }] });
        t.id = uniqueId(welt.tags, 'nur_deko');
        if (aus.arten.length) t.auto.push(newFilter({ arten: [...aus.arten] }));
        if (aus.leer.length) t.auto.push(newFilter({ arten: [...aus.leer], scan: 'leer' }));
        welt.tags.push(t);
        // einzelne Ausnahmen („doch zeigen“) brauchen den Tag nicht mehr
        for (const s of stellen) if (s.ausgeblendet === false && regelAus(s)) { ohne(s, t.id); delete s.ausgeblendet; }
        welt.ausblenden = { arten: [], leer: [] };
        n++;
    }
    return n;
}

const tagById = id => (state.welt.tags || []).find(t => t.id === id);
function tagAnlegen(name = '', extra = {}) {
    const list = (state.welt.tags ||= []);
    const t = { ...newTag(name || tr`Tag ${list.length + 1}`), farbe: TAG_FARBEN[list.length % TAG_FARBEN.length], ...extra };
    t.id = uniqueId(list, t.name);
    list.push(t);
    tagsNeu();
    return t;
}
// Überall, wo die ID eines Tags steht (die Regeln in Tags eingeschlossen)
function tagVerweise(fn) {
    const w = state.welt;
    const liste = l => { const out = l.map(fn).filter(Boolean); l.splice(0, l.length, ...out); };
    for (const s of w.lootStellen) {
        for (const k of ['tags', 'ohneTags']) if (s[k]) { liste(s[k]); if (!s[k].length) delete s[k]; }
    }
    for (const [u, e] of Object.entries(w.mobTags || {})) { liste(e.mit); liste(e.ohne); if (!e.mit.length && !e.ohne.length) delete w.mobTags[u]; }
    for (const g of w.gebiete) if (g.belohnung.kategorie) g.belohnung.kategorie = fn(g.belohnung.kategorie) || '';
    const dann = l => l.forEach(d => { if (d.art === 'loot' && d.kategorie) d.kategorie = fn(d.kategorie) || ''; });
    for (const r of state.regeln || []) dann(r.dann);
    for (const t of w.tags) for (const x of t.tut) if (x.art === 'regel') dann(x.dann);
    for (const f of w.filter || []) liste(f.f.tags);
}
function tagUmbenennen(t, name) {
    const alt = t.id;
    t.name = name;
    t.id = uniqueId(state.welt.tags, name || 'tag', t);
    if (alt !== t.id) tagVerweise(id => (id === alt ? t.id : id));
    tagsNeu();
}
function tagLoeschen(t) {
    // Aktionen „Loot dieses Tags“ gehen mit – sonst würden sie plötzlich allen Loot meinen
    const weg = d => d.art === 'loot' && d.kategorie === t.id;
    for (const r of state.regeln || []) r.dann = r.dann.filter(d => !weg(d));
    for (const x of state.welt.tags) for (const w of x.tut) if (w.art === 'regel') w.dann = w.dann.filter(d => !weg(d));
    state.welt.tags = state.welt.tags.filter(x => x !== t);
    tagVerweise(id => (id === t.id ? '' : id));
    tagsNeu();
}
// Tags, die Loot verteilen (für Aktionen und Belohnungen) – dazu, falls vorhanden, Kategorien
const lootQuellen = () => [...(state.welt.tags || []).filter(t => t.tut.some(w => w.art === 'loot')), ...(state.welt.kategorien || [])];

/* ---------- Orte ---------- */
const OVERWORLD = 'minecraft:overworld';
const ortKey = (t, id) => t + '~' + id;
const zoneName = n => n.text || (n.form === 'kreis' ? tr('Kreis ohne Namen') : tr('Bereich ohne Namen'));
const zoneHatHoehe = n => isNum(n.yVon) || isNum(n.yBis);
// Zone als Quader { x1, z1, x2, z2, y1, y2 } mit ihrer eigenen Höhe – oder null
function zoneBox(n) {
    const [ymin, ymax] = DIM_Y[n.dim] || [-64, 320];
    const a = isNum(n.yVon) ? N(n.yVon) : ymin, b = isNum(n.yBis) ? N(n.yBis) : ymax;
    const y = { y1: Math.min(a, b), y2: Math.max(a, b) };
    if (n.form === 'kreis') {
        if (![n.x, n.z, n.r].every(isNum)) return null;
        const r = Math.round(N(n.r)), x = Math.floor(N(n.x)), z = Math.floor(N(n.z));
        return { x1: x - r, x2: x + r, z1: z - r, z2: z + r, ...y };
    }
    if (![n.x1, n.z1, n.x2, n.z2].every(isNum)) return null;
    return { x1: Math.floor(Math.min(N(n.x1), N(n.x2))), x2: Math.floor(Math.max(N(n.x1), N(n.x2))), z1: Math.floor(Math.min(N(n.z1), N(n.z2))), z2: Math.floor(Math.max(N(n.z1), N(n.z2))), ...y };
}
const imQuader = (b, x, y, z) => x >= b.x1 && x <= b.x2 && z >= b.z1 && z <= b.z2 && y >= b.y1 && y <= b.y2;

function orteBauen(welt) {
    const out = [];
    const dazu = (key, art, obj, name, farbe, dim, box, drin) => {
        if (!box) return;
        out.push({ key, art, obj, name, farbe, dim, box, enthaelt: drin || ((x, y, z) => imQuader(box, x, y, z)), eltern: null, tiefe: 0, kinder: [],
            groesse: (box.x2 - box.x1 + 1) * (box.z2 - box.z1 + 1) * (box.y2 - box.y1 + 1) });
    };
    for (const n of welt.planung || []) {
        if (n.typ !== 'zone') continue;
        const b = zoneBox(n);
        dazu(ortKey('n', n.id), 'zone', n, zoneName(n), n.farbe || '#8d9691', n.dim || OVERWORLD, b,
            n.form === 'kreis' && b ? (x, y, z) => y >= b.y1 && y <= b.y2 && Math.hypot(x - Math.floor(N(n.x)), z - Math.floor(N(n.z))) <= N(n.r) + 0.5 : null);
    }
    for (const r of welt.raeume || []) {
        const b = raumBox(r);
        dazu(ortKey('r', r.id), 'raum', r, r.name || r.id, r.farbe, OVERWORLD, b && { ...b, y1: b.y1 - 1, y2: b.y2 + 1 }, (x, y, z) => raumEnthaelt(r, x, y, z));
    }
    for (const g of welt.gebiete || []) {
        // „im Raum“ ist der Raum selbst, Vorlagen haben keinen Ort
        if (g.vorlage || g.art === 'raum') continue;
        const t = triggerBox(g), s = g.art === 'punkte' ? t : spawnBox(g);
        const b = t && s && { x1: Math.floor(s.x1), x2: Math.floor(s.x2), z1: Math.floor(s.z1), z2: Math.floor(s.z2), y1: t.y1, y2: t.y2 };
        dazu(ortKey('g', g.id), 'gebiet', g, g.name || g.id, g.farbe, g.dimension || OVERWORLD, b,
            g.art === 'kreis' && b ? (x, y, z) => y >= b.y1 && y <= b.y2 && Math.hypot(x - N(g.kreis.x), z - N(g.kreis.z)) <= N(g.kreis.r) + 0.5 : null);
    }
    // Biome liegen in keinem anderen Ort und enthalten keinen – alles andere ist genauer
    const biome = (welt.biome || []).map(biomOrt);
    // Wer liegt in wem? Der kleinste Ort, der mindestens neun Zehntel des anderen umschließt (Ränder dürfen etwas überstehen)
    const teil = (a1, a2, b1, b2) => Math.max(0, Math.min(a2, b2) - Math.max(a1, b1) + 1) / (a2 - a1 + 1);
    const sortiert = [...out].sort((a, b) => a.groesse - b.groesse);
    sortiert.forEach((o, i) => {
        const p = sortiert.slice(i + 1).find(q => q.dim === o.dim && q.groesse > o.groesse
            && teil(o.box.x1, o.box.x2, q.box.x1, q.box.x2) * teil(o.box.z1, o.box.z2, q.box.z1, q.box.z2) * teil(o.box.y1, o.box.y2, q.box.y1, q.box.y2) >= 0.9);
        if (p) { o.eltern = p.key; p.kinder.push(o.key); }
    });
    out.push(...biome);
    const idx = new Map(out.map(o => [o.key, o]));
    for (const o of out) for (let p = o.eltern; p; p = idx.get(p).eltern) o.tiefe++;
    return { liste: out, idx };
}

/* ---------- Dinge ---------- */
// Loot-Stellen und gescannte Mobs in einer Form; key ist der Verweis der Karte (l~… bzw. m~…)
function dingeBauen(welt) {
    const out = [];
    for (const s of welt.lootStellen || []) {
        out.push({ key: 'l~' + Csv.key(s), k: 'loot', art: spotArt(s), x: N(s.x), y: N(s.y), z: N(s.z), dim: s.dimension || OVERWORLD, obj: s });
    }
    for (const e of mobEintraege()) {
        out.push({ key: 'm~' + e.uuid, k: 'mob', art: 'mob:' + mobGruppe(e.typ), x: Math.floor(N(e.x)), y: Math.floor(num(e.y, 0)), z: Math.floor(N(e.z)), dim: MOBPLAN_DIM, obj: e });
    }
    return out;
}
const dingName = d => (d.k === 'mob' ? (d.obj.name || mobTypName(d.obj.typ)) : (d.obj.name || itemName(spotItem(d.obj))));
const dingIcon = d => (d.k === 'mob' ? mobBild(d.obj.typ) : spotItem(d.obj));

/* ---------- Filter ---------- */
// Merkmale eines Dings, die ein Filter abfragt: innerhalb eines Merkmals „oder“, zwischen Merkmalen „und“
const FILTER_STATUS = [['name', tr('mit eigenem Namen')], ['hand', tr('von Hand gesetzt')], ['neu', tr('neu seit dem letzten Import')], ['weg', tr('beim letzten Import verschwunden')], ['auf', tr('wird wieder aufgestellt')], ['aus', tr('ausgeblendet')]];
function dingStatus(d) {
    const s = d.obj, out = [];
    if (s.name) out.push('name');
    if (d.k === 'loot') {
        if (s.manuell) out.push('hand');
        if (s.status === 'neu') out.push('neu');
        if (s.status === 'weg') out.push('weg');
        if (s.fehlt) out.push('auf');
        if (s.ausgeblendet === true) out.push('aus');
    } else {
        if (s.fehlt) out.push('weg');
        if (mobVersteckt(s)) out.push('aus');
    }
    return out;
}
function dingText(d) {
    const s = d.obj;
    return (d.k === 'mob' ? `${s.typ} ${mobTypName(s.typ)} ${s.name || ''} ${(s.tags || []).join(' ')}` : `${s.block} ${itemName(spotItem(s))} ${s.name || ''} ${LOOT_ARTS[d.art].label}`)
        + ` ${d.x} ${d.y} ${d.z}`;
}
const filterLeer = f => !f.arten.length && !f.tags.length && !f.ohneTag && !f.orte.length && !f.scan && !isNum(f.yVon) && !isNum(f.yBis) && !String(f.text || '').trim()
    && !f.status.length && !f.mob.length && !f.ausschnitt;
/** Passt ein Ding zum Filter? kontext = { orte: Map, tags: d => [tagId] (ohne: Tag-Merkmale zählen nicht), vb: Ausschnitt }.
 *  ohne = Merkmal, das nicht zählt (für die Zahlen neben den Auswahlmöglichkeiten) */
function filterPasst(d, f, kontext, ohne = '') {
    if (ohne !== 'arten' && f.arten.length && !f.arten.some(a => a === d.art || a === d.k || (d.k === 'mob' && a === 'typ:' + d.obj.typ))) return false;
    if (f.scan && !(d.k === 'loot' && (f.scan === 'leer') === spotEmptyAtScan(d.obj) && (f.scan === 'leer' || !['', null, undefined].includes(d.obj.inhalt)))) return false;
    if (isNum(f.yVon) && d.y < N(f.yVon)) return false;
    if (isNum(f.yBis) && d.y > N(f.yBis)) return false;
    if (ohne !== 'orte' && f.orte.length && !f.orte.some(k => { const o = kontext.orte.get(k); return o && o.dim === d.dim && o.enthaelt(d.x, d.y, d.z); })) return false;
    if (ohne !== 'tags' && kontext.tags && (f.tags.length || f.ohneTag)) {
        const hat = kontext.tags(d);
        if (!(f.ohneTag && !hat.length) && !f.tags.some(t => hat.includes(t))) return false;
    }
    if (ohne !== 'status' && f.status.length) { const st = dingStatus(d); if (!f.status.some(x => st.includes(x))) return false; }
    if (ohne !== 'mob' && f.mob.length && !(d.k === 'mob' && f.mob.includes(kontext.mobArt ? kontext.mobArt(d) : mobArt(d.obj)))) return false;
    if (f.ausschnitt && kontext.vb && !(d.x >= kontext.vb.x && d.x <= kontext.vb.x + kontext.vb.w && d.z >= kontext.vb.z && d.z <= kontext.vb.z + kontext.vb.h)) return false;
    const text = String(f.text || '').trim().toLowerCase();
    if (text) { const t = (d.text ||= dingText(d).toLowerCase()); if (!text.split(/\s+/).every(w => t.includes(w))) return false; }
    return true;
}
// Was ein Filter sagt, als kurzer Satz (für automatische Zuordnung und gespeicherte Filter)
function artLabel(a) {
    if (a === 'loot') return tr('alle Loot-Stellen');
    if (a === 'mob') return tr('alle Mobs');
    if (a.startsWith('typ:')) return mobTypName(a.slice(4));
    if (a.startsWith('mob:')) return MOB_GRUPPEN.find(g => g[0] === a.slice(4))?.[1] || a;
    return LOOT_ARTS[a]?.label || a;
}
function filterText(f) {
    const idx = tagStand().orte.idx, teile = [];
    teile.push(f.arten.length ? f.arten.map(artLabel).join(', ') : tr('Alles'));
    if (f.scan) teile.push(f.scan === 'leer' ? tr('leer beim Scan') : tr('nicht leer beim Scan'));
    if (f.ohneTag) teile.push(tr('ohne Tag'));
    if (f.tags.length) teile.push(tr`mit Tag ${f.tags.map(t => tagById(t)?.name || t).join(', ')}`);
    if (f.orte.length) teile.push(tr`in ${f.orte.map(k => idx.get(k)?.name || '?').join(', ')}`);
    if (isNum(f.yVon) || isNum(f.yBis)) teile.push(isNum(f.yVon) && isNum(f.yBis) ? tr`Höhe ${f.yVon} bis ${f.yBis}` : isNum(f.yVon) ? tr`ab Höhe ${f.yVon}` : tr`bis Höhe ${f.yBis}`);
    if (String(f.text || '').trim()) teile.push(`„${f.text.trim()}“`);
    if (f.status.length) teile.push(f.status.map(s => FILTER_STATUS.find(x => x[0] === s)?.[1] || s).join(', '));
    if (f.mob.length) teile.push(f.mob.map(m => MOB_ENTSCHEIDUNGEN.find(x => x[0] === m)?.[1] || m).join(', '));
    if (f.ausschnitt) teile.push(tr('im Kartenausschnitt'));
    return teile.join(' · ');
}

/* ---------- Auswertung: Welches Ding hat welche Tags, und was gilt? ---------- */
const TAG_WEG = { hand: tr('von Hand'), ort: tr('über den Ort'), auto: tr('automatisch') };
let tagStandMerker = null;
// Nach jeder Änderung am Projekt (saveState ruft das auf)
function tagsNeu() { tagStandMerker = null; }
/** { dinge, idx, orte: { liste, idx }, tags: Map key → [{ tag, weg, ort }] (genauere zuerst),
 *    folge: Map key → { loot | deko | mob: { tag, wirkung, weg, ort } }, zahl: { tagId: Anzahl } } */
function tagStand(neu = false) {
    const w = state.welt, m = tagStandMerker;
    const scan = typeof weltEntities !== 'undefined' ? weltEntities : null, bd = biomDaten();
    if (!neu && m && m.welt === w && m.stellen === w.lootStellen && m.scan === scan && m.bd === bd) return m;
    const orte = orteBauen(w), dinge = dingeBauen(w);
    const tags = w.tags || [];
    const st = { welt: w, stellen: w.lootStellen, scan, bd, orte, dinge, idx: new Map(dinge.map(d => [d.key, d])), tags: new Map(), folge: new Map(), zahl: {} };
    const rang = new Map(tags.map((t, i) => [t.id, i]));
    // Orte mit Tags, die kleinsten zuerst
    const mitTag = orte.liste.map(o => ({ o, tags: tags.filter(t => t.orte.includes(o.key)) })).filter(x => x.tags.length).sort((a, b) => a.o.groesse - b.o.groesse);
    const kontext = { orte: orte.idx };
    for (const t of tags) st.zahl[t.id] = 0;
    for (const d of dinge) {
        const eigen = d.k === 'loot' ? d.obj : (w.mobTags || {})[d.obj.uuid] || {};
        const mit = (d.k === 'loot' ? eigen.tags : eigen.mit) || [], ohne = (d.k === 'loot' ? eigen.ohneTags : eigen.ohne) || [];
        const liste = [], da = new Set(ohne.filter(id => !mit.includes(id)));
        for (const id of [...mit].sort((a, b) => rang.get(a) - rang.get(b))) {
            const t = tags[rang.get(id)];
            if (t && !da.has(id)) { da.add(id); liste.push({ tag: t, weg: 'hand', ort: null }); }
        }
        for (const { o, tags: ot } of mitTag) {
            if (o.dim !== d.dim || !o.enthaelt(d.x, d.y, d.z)) continue;
            for (const t of ot) if (!da.has(t.id)) { da.add(t.id); liste.push({ tag: t, weg: 'ort', ort: o }); }
        }
        for (const t of tags) if (!da.has(t.id) && t.auto.some(f => filterPasst(d, f, kontext))) { da.add(t.id); liste.push({ tag: t, weg: 'auto', ort: null }); }
        if (!liste.length) continue;
        liste.forEach(x => st.zahl[x.tag.id]++);
        st.tags.set(d.key, liste);
        const f = {};
        for (const x of liste) {
            if (d.k === 'mob') { const wk = !f.mob && x.tag.tut.find(y => y.art === 'mob'); if (wk) f.mob = { ...x, wirkung: wk }; continue; }
            if (f.loot || f.deko) break;
            const wk = lootWirkungFuer(x.tag, d.art);
            if (wk) f[wk.art] = { ...x, wirkung: wk };
        }
        st.folge.set(d.key, f);
    }
    tagStandMerker = st;
    return st;
}
// Loot oder Deko eines Tags für eine Art: eine Wirkung nur für diese Art geht vor „alle Arten“
function lootWirkungFuer(t, art) {
    const l = t.tut.filter(w => (w.art === 'loot' || w.art === 'deko') && (!w.arten.length || w.arten.includes(art)));
    return l.find(w => w.arten.length) || l[0] || null;
}
const dingTags = key => tagStand().tags.get(key) || [];
const dingFolge = key => tagStand().folge.get(key) || {};
const spotDeko = s => !!dingFolge('l~' + Csv.key(s)).deko;
// Wird die Stelle von irgendetwas befüllt?
const spotHatLoot = s => !!dingFolge('l~' + Csv.key(s)).loot || (state.welt.kategorien || []).some(k => k.id === s.kategorie);
// Farbe auf der Karte: der Tag, der gilt, sonst der erste
const dingTag = key => { const f = dingFolge(key); return (f.loot || f.deko || f.mob || dingTags(key)[0])?.tag || null; };
// Auf der Karte weggeklappt: einzeln ausgeblendet oder der geltende Tag ist unsichtbar geschaltet
const dingVersteckt = d => (d.k === 'mob' ? mobVersteckt(d.obj) : d.obj.ausgeblendet === true) || (d.obj.ausgeblendet !== false && !!dingTag(d.key)?.versteckt);
// Alle Wirkungen auf ein Ding, auch die überstimmten: [{ tag, wirkung, weg, ort, gilt, von }]
function dingWirkungen(d) {
    const f = dingFolge(d.key), out = [];
    const sieger = d.k === 'mob' ? f.mob : (f.loot || f.deko);
    for (const x of dingTags(d.key)) {
        for (const w of x.tag.tut) {
            const passt = d.k === 'mob' ? w.art === 'mob' : (w.art === 'loot' || w.art === 'deko') && (!w.arten.length || w.arten.includes(d.art));
            if (passt) out.push({ ...x, wirkung: w, gilt: sieger?.wirkung === w, von: sieger?.tag || null });
        }
    }
    return out;
}

/* ---------- Vergeben ---------- */
// Einem Ding einen Tag geben (an) oder nehmen: von Hand steht nur, was sich nicht ohnehin aus Ort oder Filter ergibt
function dingTagSetzen(d, id, an = true) {
    let mit, ohne;
    if (d.k === 'loot') { mit = d.obj.tags || []; ohne = d.obj.ohneTags || []; } else ({ mit, ohne } = (state.welt.mobTags ||= {})[d.obj.uuid] || { mit: [], ohne: [] });
    mit = mit.filter(x => x !== id); ohne = ohne.filter(x => x !== id);
    if (an) mit.push(id);
    else if (tagVonSelbst(d, id)) ohne.push(id);
    if (d.k === 'loot') {
        if (mit.length) d.obj.tags = mit; else delete d.obj.tags;
        if (ohne.length) d.obj.ohneTags = ohne; else delete d.obj.ohneTags;
    } else if (mit.length || ohne.length) state.welt.mobTags[d.obj.uuid] = { mit, ohne };
    else delete state.welt.mobTags[d.obj.uuid];
}
// Bekäme das Ding den Tag auch ohne Handarbeit?
function tagVonSelbst(d, id) {
    const t = tagById(id), orte = tagStand().orte;
    if (!t) return false;
    return t.orte.some(k => { const o = orte.idx.get(k); return o && o.dim === d.dim && o.enthaelt(d.x, d.y, d.z); }) || t.auto.some(f => filterPasst(d, f, { orte: orte.idx }));
}
function ortTagSetzen(key, id, an = true) {
    const t = tagById(id);
    if (!t) return;
    t.orte = t.orte.filter(k => k !== key);
    if (an) t.orte.push(key);
}
const ortTags = key => (state.welt.tags || []).filter(t => t.orte.includes(key));
// Ort gelöscht oder durch einen anderen ersetzt (Räume zusammenfassen)
function ortVerweise(weg, neu = '') {
    const ersetze = l => [...new Set(l.map(k => (weg.has(k) ? neu : k)).filter(Boolean))];
    for (const t of state.welt.tags || []) { t.orte = ersetze(t.orte); for (const f of t.auto) f.orte = ersetze(f.orte); }
    for (const f of state.welt.filter || []) f.f.orte = ersetze(f.f.orte);
}

/* ---------- Übersetzen fürs Datapack ---------- */
const ortAlsRegelOrt = o => ({ ...newRegel().ort, dimension: o.dim, ...(o.art === 'raum' ? { art: 'raum', raum: o.obj.id } : o.art === 'zone' ? { art: 'zone', zone: o.obj.id } : o.art === 'biom' ? { art: 'biom', biom: o.obj.id } : { art: 'gebiet', gebiet: o.obj.id }) });
// Braucht eine Tag-Regel einen Ort? (sonst gilt sie einmal für die ganze Runde)
const tagRegelOrtsgebunden = w => wennBrauchtOrt(w.wenn.art) || ['glocke', 'tod', 'kill', 'benutzt', 'mobtot'].includes(w.wenn.art) || String(w.wenn.ereignis || '').startsWith('#') && w.wenn.art === 'ereignis'
    || w.nur.some(c => ['spieler', 'team'].includes(c.art)) || w.dann.some(d => d.art === 'mobs' || (d.art === 'wellen' && d.gebiet === '#hier') || (['nachricht', 'ton', 'effekt', 'leben'].includes(d.art) && d.wer === 'ort'));

// { welt, regeln, problems, herkunft: Map 'e~id' | 'g~id' → ortKey } – die übersetzte Fassung
function tagsUebersetzen() {
    const w = state.welt, st = tagStand(true), tags = w.tags || [];
    const problems = [], herkunft = new Map();
    const kategorien = [...(w.kategorien || [])], regeln = [...(state.regeln || [])];
    const gebiete = (w.gebiete || []).filter(g => !g.vorlage);
    const katVon = new Map();       // Loot-Stelle (key) → Kategorie-ID
    const startLoot = [];
    const regelDazu = (name, id, extra, ort) => {
        const r = hydrateRegel(newRegel(extra));
        r.name = name;
        r.id = uniqueId(regeln, id);
        regeln.push(r);
        if (ort) herkunft.set('e~' + r.id, ort.key);
        return r;
    };
    const W = (art, zeit) => ({ ...newRegel().wenn, art, zeit: num(zeit, 300) });

    // ---------- Loot: je Wirkung eine Kategorie (beim Betreten je Ort eine) ----------
    const belegt = [...tags, ...kategorien];
    for (const t of tags) {
        const wirkungen = t.tut.filter(x => x.art === 'loot');
        const gruppen = [];
        for (const x of wirkungen) {
            const treffer = st.dinge.filter(d => d.k === 'loot' && st.folge.get(d.key)?.loot?.wirkung === x);
            const kopf = x.arten.length ? `${t.name} (${x.arten.map(artLabel).join(', ')})` : t.name;
            if (x.wann !== 'betritt') { gruppen.push({ x, ort: null, name: kopf, dinge: treffer }); continue; }
            const jeOrt = new Map();
            for (const d of treffer) { const o = st.folge.get(d.key).loot.ort; if (!jeOrt.has(o)) jeOrt.set(o, []); jeOrt.get(o).push(d); }
            const lose = jeOrt.get(null);
            if (lose) problems.push(['warn', tr`Tag „${t.name}“: ${lose.length} Stellen hängen an keinem Ort mit diesem Tag – „wenn jemand den Ort betritt“ befüllt sie nicht.`]);
            if (!treffer.length) gruppen.push({ x, ort: null, name: kopf, dinge: [] });
            for (const [ort, dinge] of jeOrt) gruppen.push({ x, ort, name: ort ? `${kopf}: ${ort.name}` : kopf, dinge });
        }
        gruppen.forEach((g, i) => {
            const k = { id: gruppen.length === 1 ? t.id : uniqueId(belegt, `${t.id}_${i + 1}`), name: g.name, farbe: t.farbe, lootTable: g.x.lootTable, befuellung: g.x.befuellung, nachfuellen: g.x.nachfuellen, teil: gruppen.length > 1 };
            if (gruppen.length > 1) belegt.push(k);
            kategorien.push(k);
            g.id = k.id;
            g.dinge.forEach(d => katVon.set(d.key, k.id));
            const dann = [{ ...newDann('loot'), kategorie: k.id }];
            if (g.x.wann === 'start') startLoot.push(dann[0]);
            else if (g.x.wann === 'zeit') regelDazu(tr`Loot „${k.name}“ nach ${fmtUhr(g.x.zeit)}`, `loot_${k.id}`, { wenn: W('zeit', g.x.zeit), dann });
            else if (g.x.wann === 'betritt' && g.ort) {
                regelDazu(tr`Loot „${k.name}“ beim Betreten`, `loot_${k.id}`, { ort: ortAlsRegelOrt(g.ort), wenn: W('betritt'), dann, wieOft: { art: g.x.oft === 'immer' ? 'immer' : 'einmal', abkuehlung: 60 } }, g.ort);
            }
        });
        // mehrere Gruppen: loot/kategorie/<tag> ruft alle auf (für Regeln, Belohnungen und den Knopf im Panel)
        if (gruppen.length > 1) kategorien.push({ id: t.id, name: t.name, farbe: t.farbe, lootTable: { mode: 'library', value: '' }, befuellung: 'vanilla', nachfuellen: { an: false }, sammel: gruppen.map(g => g.id) });
    }
    if (startLoot.length) regelDazu(tr('Loot zum Rundenstart'), 'loot_rundenstart', { wenn: W('start'), dann: startLoot });

    const lootStellen = (w.lootStellen || []).map(s => {
        const key = 'l~' + Csv.key(s);
        return { ...s, kategorie: katVon.get(key) || s.kategorie || '', ausgeblendet: spotHidden(s) };
    });

    // ---------- Mobs: Entscheidungen, von Hand getroffene gehen vor ----------
    const plan = mobplan();
    const entscheid = { ...plan.entscheid };
    const gemeldet = new Set();
    for (const d of st.dinge) {
        const f = d.k === 'mob' && st.folge.get(d.key)?.mob;
        if (!f || entscheid[d.obj.uuid]) continue;
        const e = d.obj, x = f.wirkung;
        if (x.was === 'ersetzen' && !x.vanilla && !mobEntryById(x.mob)) {
            if (!gemeldet.has(x)) problems.push(['err', tr`Tag „${f.tag.name}“: Es ist kein Mob gewählt, durch den ersetzt wird.`]);
            gemeldet.add(x);
            continue;
        }
        if (x.was === 'neu' && !e.snbt) {
            if (!gemeldet.has(x)) problems.push(['warn', tr`Tag „${f.tag.name}“: Für manche Mobs fehlen die Daten aus dem Scan – sie bleiben unverändert.`]);
            gemeldet.add(x);
            continue;
        }
        entscheid[e.uuid] = { art: x.was, mob: x.mob, vanilla: x.vanilla, variante: x.variante, zurueck: x.zurueck, team: x.team || '', typ: e.typ, x: e.x, y: e.y, z: e.z, yaw: e.yaw || 0, pitch: e.pitch || 0, name: e.name || '',
            snbt: x.was === 'neu' ? e.snbt : undefined };
    }

    // ---------- Orte: Wellen und Regeln ----------
    for (const t of tags) {
        const orte = t.orte.map(k => st.orte.idx.get(k)).filter(Boolean);
        const hier = new Map();     // Ort → Gebiet der ersten Wellen-Wirkung
        t.tut.forEach((x, i) => {
            if (x.art !== 'wellen') return;
            const v = (w.gebiete || []).find(g => g.id === x.gebiet);
            if (!v) { problems.push(['err', tr`Tag „${t.name}“: Es sind keine Wellen gewählt.`]); return; }
            if (!orte.length) problems.push(['warn', tr`Tag „${t.name}“: Er klebt an keinem Ort – die Wellen „${v.name || v.id}“ erscheinen nirgends.`]);
            for (const o of orte) {
                const g = wellenAmOrt(v, o);
                g.name = `${v.name || v.id}: ${o.name}`;
                g.id = uniqueId([...gebiete, ...(w.gebiete || [])], `${t.id}_${slugify(o.name)}`);
                gebiete.push(g);
                herkunft.set('g~' + g.id, o.key);
                if (!hier.has(o)) hier.set(o, g);
                if (x.wenn === 'knopf' || g.ausloeser.art === 'takt') continue;
                const ganz = x.wenn === 'start' || x.wenn === 'zeit';
                regelDazu(tr`${g.name} starten`, `${t.id}_w${i + 1}_${slugify(o.name)}`, { ort: ganz ? newRegel().ort : ortAlsRegelOrt(o), wenn: W(x.wenn, x.zeit), dann: [{ ...newDann('wellen'), gebiet: g.id }] }, o);
            }
        });
        t.tut.forEach((x, i) => {
            if (x.art !== 'regel') return;
            const name = x.name || t.name, id = `${t.id}_${i + 1}`;
            const bauen = (r, o) => {
                const g = o && hier.get(o);
                if (r.wenn.art === 'ereignis' && g) r.wenn.ereignis = r.wenn.ereignis.replace(/^#/, g.id + '_');
                r.dann.forEach(d => { if (d.gebiet === '#hier') d.gebiet = g?.id || ''; });
                return r;
            };
            const teile = () => clone({ wenn: x.wenn, nur: x.nur, dann: x.dann, wieOft: x.wieOft });
            if (!tagRegelOrtsgebunden(x)) { regelDazu(name, id, teile()); return; }
            if (!orte.length) { problems.push(['warn', tr`Tag „${t.name}“: „${name}“ braucht einen Ort, aber der Tag klebt an keinem.`]); return; }
            for (const o of orte) regelDazu(`${name}: ${o.name}`, `${id}_${slugify(o.name)}`, bauen({ ...teile(), ort: ortAlsRegelOrt(o) }, o), o);
        });
    }
    // ---------- Orte: Mobs, die laufend erscheinen ----------
    const spawns = [];
    for (const t of tags) {
        const orte = t.orte.map(k => st.orte.idx.get(k)).filter(Boolean);
        t.tut.forEach(x => {
            if (x.art !== 'spawn') return;
            if (!orte.length) { problems.push(['warn', tr`Tag „${t.name}“: „Mob-Spawning“ braucht einen Ort oder ein Biom, aber der Tag klebt an keinem.`]); return; }
            for (const o of orte) spawns.push({ id: uniqueId(spawns, `${t.id}_${slugify(o.name)}`), name: `${t.name}: ${o.name}`, ort: o, w: x });
        });
    }
    const welt = { ...w, kategorien, lootStellen, gebiete, spawns, mobplan: { ...plan, entscheid } };
    return { welt, regeln, problems, herkunft };
}
// Wellen einer Vorlage an einen Ort setzen
function wellenAmOrt(v, o) {
    const g = clone(v);
    delete g.vorlage;
    g.dimension = o.dim;
    g.farbe = o.farbe;
    if (o.art === 'raum') { g.art = 'raum'; g.raum = o.obj.id; return g; }
    if (o.art === 'biom') { g.art = 'biom'; g.biom = o.obj.id; return g; }
    if (o.art === 'gebiet') {
        Object.assign(g, clone({ art: o.obj.art, punkte: o.obj.punkte, rechteck: o.obj.rechteck, kreis: o.obj.kreis }));
        g.ausloeser = { ...g.ausloeser, rand: o.obj.ausloeser.rand, yVon: o.obj.ausloeser.yVon, yBis: o.obj.ausloeser.yBis };
        return g;
    }
    const n = o.obj;
    if (n.form === 'kreis') { g.art = 'kreis'; g.kreis = { x: n.x, z: n.z, r: n.r }; } else { g.art = 'rechteck'; g.rechteck = { x1: o.box.x1, z1: o.box.z1, x2: o.box.x2, z2: o.box.z2 }; }
    g.ausloeser = { ...g.ausloeser, rand: 0, yVon: n.yVon ?? '', yBis: n.yBis ?? '' };
    if (n.plaetze?.length) g.plaetze = n.plaetze;
    else if (zoneHatHoehe(n)) g.ohnePlaetze = true;
    return g;
}

let mitTagsAktiv = null;
// fn mit der übersetzten Fassung ausführen; fn bekommt { problems, herkunft }
function mitTags(fn) {
    if (mitTagsAktiv) return fn(mitTagsAktiv);
    const welt = state.welt, regeln = state.regeln;
    const u = tagsUebersetzen();
    mitTagsAktiv = u;
    state.welt = u.welt;
    state.regeln = u.regeln;
    try { return fn(u); } finally { state.welt = welt; state.regeln = regeln; mitTagsAktiv = null; }
}

/* Das Datapack entfernt oder ersetzt Mobs in der Welt – im nächsten Scan fehlen sie dann. Damit der Tag sie weiter
 * kennt, merkt sich das Projekt beim Export die betroffenen Mobs (mobplan.gemerkt, siehe mobEintraege). */
function mobsMerken() {
    const st = tagStand(), g = (mobplan().gemerkt ||= {});
    let n = 0;
    for (const d of st.dinge) {
        const f = d.k === 'mob' && st.folge.get(d.key)?.mob;
        if (!f || !['neu', 'ersetzen', 'entfernen'].includes(f.wirkung.was)) continue;
        const { uuid, typ, x, y, z, yaw, pitch, name, tags, snbt } = d.obj;
        g[uuid] = { typ, x, y, z, yaw: yaw || 0, pitch: pitch || 0, name: name || '', tags: tags || [], snbt: snbt || '' };
        n++;
    }
    return n;
}
