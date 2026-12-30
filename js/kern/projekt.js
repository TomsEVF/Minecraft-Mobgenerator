'use strict';

/* =====================================================================
 * Projektmodell (Format 2)
 *
 * Ein Projekt enthält alles für ein Datapack:
 *   datapack     Name, Namespace, Beschreibung, Sprache der Ansagen
 *   lootTables   wie bisher (im Code: state.tables)
 *   mobs         Mob-Vorlagen [{ id, name, mob, varianten, event }]
 *   spiel        Spiel-Einstellungen für die ganze Runde (Teams, Kit, Regeln, Sieg, Zeitlimit …)
 *   bausteine    Spielbausteine für Zeitpunkte [{ id, typ, name, … }]
 *   welt         Weltmodell (Kurzinfo; die Daten in IndexedDB, in der Datei als modellZip), Loot-Stellen,
 *                Tags (welt/tags.js), Spawn-Gebiete, Räume, Biome als Orte (welt/biome.js), Zonen und Notizen
 *   regeln       Logik der Runde: Ort · Wenn · Nur wenn · Dann · Wie oft (datapack/regeln.js)
 *   geschichte   Hintergrundgeschichte und die Ideen und Entwürfe daraus (geschichte/geschichte.js) – nur im Projekt
 *   vergleich    eigene Punkte, Stufen und Einstellungen der Seite „Vergleich“ (vergleich/werte.js) – nur im Projekt
 *
 * Alles liegt im selben Zustand `state` aus loot/loot.js und wird mit ihm im Browser gespeichert.
 * Verweise laufen über IDs: Tag → Loot-Table (state.tables[].id), Welle → Mob (mobs[].id),
 * Regel → Baustein, Gebiet, Raum, Zone, Biom. Umbenennen bricht so nichts.
 * Ältere Projekte hatten eine Zeitleiste („ablauf“) und Auslöser je Gebiet – beim Laden werden daraus Regeln.
 *
 * Alte Projektdateien (*.lootproject.json, app „loot-table-builder“) lassen sich weiter öffnen;
 * gespeichert wird immer im Format 2 (*.datapack.json).
 * ===================================================================== */
const PROJECT_FORMAT = 2;
const DP_MIN_VERSION = '1.21.5';
const NS_RE = /^[a-z0-9_.-]+$/;

function newDatapackSettings() {
    return { name: 'PvP-Event', namespace: 'pvp_event', beschreibung: '', sprache: LANG, testhilfen: false, panelOhne: [] };
}

function newWelt() {
    return { modell: null, lootStellen: [], kategorien: [], gruppenVorgabe: {}, ausblenden: { arten: [], leer: [] }, gebiete: [], raeume: [], biome: [], tags: [], mobTags: {}, filter: [], raumAnzeige: false, ortsname: newOrtsname(), planung: [], maxMobs: 60, mobplan: null, aufstellenImmer: false };
}

function newGeschichte() {
    return { text: '', wunsch: '', arten: ['ort', 'mob', 'loot', 'ereignis'], menge: 'mittel', ideen: [] };
}

function newMobEntry(mobState, name = '') {
    return {
        id: '', name, mob: mobState,
        varianten: [],
        // Voreinstellungen für Event-Mobs (abschaltbar)
        event: { persistent: true, noPickup: true, team: '', boss: newBoss() }
    };
}

/* ---------- Helfer ---------- */
// Anzeigename → ID für Funktionen und Verweise (a–z, 0–9, _)
function slugify(s, fallback = 'x') {
    const out = String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/ß/g, 'ss').replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    return out || fallback;
}
// freie ID in einer Liste ({ id }) finden: burg, burg_2, burg_3 …
function uniqueId(list, base, self = null) {
    base = slugify(base);
    let id = base;
    for (let n = 2; list.some(x => x !== self && x.id === id); n++) id = `${base}_${n}`;
    return id;
}

const dpNamespace = () => {
    const ns = state.datapack?.namespace;
    return ns && NS_RE.test(ns) ? ns : 'pvp_event';
};
// Namespace einer Loot-Table: leer = der des Projekts (Datapack-Einstellungen)
const tableNs = t => t.namespace || dpNamespace();
// Loot-Table mit aufgelöstem Namespace (für den Export)
const resolvedTable = t => ({ ...t, namespace: tableNs(t) });

const datapackSupported = () => versionIndex() >= versionIndex(DP_MIN_VERSION);

/* ---------- Laden / Auffüllen ---------- */
// Projektteile in den Zustand übernehmen (fehlende Felder mit Standardwerten)
function hydrateProject(target, src = {}) {
    target.datapack = withDefaults(newDatapackSettings(), src.datapack || {});
    if (!['de', 'en'].includes(target.datapack.sprache)) target.datapack.sprache = LANG;
    target.mobs = (Array.isArray(src.mobs) ? src.mobs : []).filter(e => e && e.mob && e.mob.id).map(hydrateMobEntry);
    // doppelte oder fehlende IDs reparieren
    const seen = [];
    target.mobs.forEach(e => { e.id = uniqueId(seen, e.id || e.name || e.mob.id); seen.push(e); });
    target.currentMob = target.mobs.some(e => e.id === src.currentMob) ? src.currentMob : (target.mobs[0]?.id || null);
    target.bausteine = (Array.isArray(src.bausteine) ? src.bausteine : []).map(b => (typeof hydrateBlock === 'function' ? hydrateBlock(b) : b)).filter(Boolean);
    target.currentBlock = target.bausteine.some(b => b.id === src.currentBlock) ? src.currentBlock : (target.bausteine[0]?.id || null);
    target.welt = withDefaults(newWelt(), src.welt || {});
    // frühere Kartenbilder (Bild-Import, Karten-Export mit Ebenen) gibt es nicht mehr – ersetzt durch das Weltmodell
    delete target.welt.karte; delete target.welt.kartenExport; delete target.welt.hoehlen; delete target.welt.modellZip;
    if (target.welt.modell && (typeof target.welt.modell !== 'object' || !Number.isFinite(+target.welt.modell.x1))) target.welt.modell = null;
    if (typeof newKategorie === 'function') target.welt.kategorien = target.welt.kategorien.filter(k => k && k.id).map(k => withDefaults(newKategorie(), k));
    target.welt.lootStellen = target.welt.lootStellen.filter(s => s && Number.isFinite(+s.x));
    // Planungs-Elemente der Karte (Notizen, Zonen, Wege) – nur im Projekt, nicht im Datapack
    target.welt.planung = (Array.isArray(target.welt.planung) ? target.welt.planung : []).filter(n => n && ['notiz', 'zone', 'weg'].includes(n.typ))
        .map(n => ({ ...n, id: n.id || uid(), dim: n.dim || 'minecraft:overworld', punkte: n.typ === 'weg' ? (n.punkte || []) : undefined,
            // Zonen: Höhe von … bis (leer = ganze Höhe) und Spawnplätze darin (aus dem Weltmodell)
            ...(n.typ === 'zone' ? { yVon: n.yVon ?? '', yBis: n.yBis ?? '', info: String(n.info || ''), gefahr: n.gefahr ?? '', ohneName: !!n.ohneName, plaetzeZahl: n.plaetzeZahl ?? '', plaetze: Array.isArray(n.plaetze) ? n.plaetze : [] } : {}) }));
    if (!target.welt.gruppenVorgabe || typeof target.welt.gruppenVorgabe !== 'object' || Array.isArray(target.welt.gruppenVorgabe)) target.welt.gruppenVorgabe = {};
    const ab = target.welt.ausblenden;
    target.welt.ausblenden = { arten: Array.isArray(ab?.arten) ? ab.arten : [], leer: Array.isArray(ab?.leer) ? ab.leer : [] };
    if (typeof hydrateGebiet === 'function') target.welt.gebiete = target.welt.gebiete.filter(g => g && typeof g === 'object').map(hydrateGebiet);
    if (typeof hydrateRaum === 'function') {
        const raeume = (Array.isArray(target.welt.raeume) ? target.welt.raeume : []).filter(r => r && typeof r === 'object').map(hydrateRaum);
        raeume.forEach((r, i) => { r.id = uniqueId(raeume.slice(0, i), r.id || r.name || 'raum'); });
        target.welt.raeume = raeume;
    }
    target.welt.raumAnzeige = !!target.welt.raumAnzeige;
    target.welt.aufstellenImmer = !!target.welt.aufstellenImmer;
    // Biome als Orte (welt/biome.js)
    if (typeof hydrateBiome === 'function') target.welt.biome = hydrateBiome(target.welt.biome);
    // Mob-Plan (welt/mobs.js): was mit den gescannten Entities passiert, und neue Mobs von der Karte
    if (typeof hydrateMobplan === 'function') target.welt.mobplan = hydrateMobplan(target.welt.mobplan);
    // Tags (welt/tags.js); Kategorien und „ausblenden nach Art“ aus älteren Projekten werden zu Tags
    if (typeof hydrateTags === 'function') hydrateTags(target.welt);
    // alte Zeitleiste: nur noch zum Umstellen (Spiel-Einstellungen, dann Regeln)
    target.ablauf = (Array.isArray(src.ablauf) ? src.ablauf : []).filter(a => a && a.aktion)
        .map(a => ({ wann: 'zeit', bei: 0, ereignis: '', baustein: '', phase: '', gebiet: '', ...a }));
    // Spiel-Einstellungen; ältere Projekte hatten sie als Bausteine im Ablauf
    if (typeof hydrateSpiel === 'function') target.spiel = src.spiel ? hydrateSpiel(src.spiel) : migrateSpiel(target);
    if (typeof hydrateRegel === 'function') {
        const regeln = (Array.isArray(src.regeln) ? src.regeln : []).filter(r => r && typeof r === 'object').map(hydrateRegel);
        regeln.forEach((r, i) => { r.id = uniqueId(regeln.slice(0, i), r.id || r.name || 'regel'); });
        target.regeln = regeln;
        const vorher = regeln.length;
        regelnMigrieren(target);
        if (target.regeln.length > vorher) regelMigration.push(target.regeln.length - vorher);
    }
    delete target.ablauf;
    target.geschichte = hydrateGeschichte(src.geschichte);
    target.vergleich = hydrateVergleich(src.vergleich);
    return target;
}

function hydrateMobEntry(e) {
    const out = withDefaults(newMobEntry(null), e);
    out.mob = withDefaults(newMobState(e.mob.id), e.mob);
    out.varianten = Array.isArray(e.varianten) ? e.varianten : [];
    return out;
}

/* ---------- Speichern als Datei ---------- */
function projectJson() {
    return {
        app: 'datapack-generator',
        format: PROJECT_FORMAT,
        version: state.version,
        datapack: state.datapack,
        lootTables: state.tables,
        currentTable: state.current,
        mobs: state.mobs,
        currentMob: state.currentMob,
        spiel: state.spiel,
        bausteine: state.bausteine,
        // das Weltmodell liegt nicht im Browser-Speicher, sondern in IndexedDB – in die Datei kommt die ZIP (Base64)
        welt: { ...state.welt, modellZip: state.welt.modell && typeof wmFuerDatei === 'function' ? wmFuerDatei() : undefined },
        regeln: state.regeln,
        geschichte: state.geschichte,
        vergleich: state.vergleich
    };
}

function projectFileName() {
    return `${dpNamespace()}.datapack.json`;
}

function saveProjectFile() {
    if (typeof syncMobEntry === 'function') syncMobEntry();
    downloadFile(projectFileName(), JSON.stringify(projectJson(), null, 2));
}

const isFormat2 = json => json && json.format === PROJECT_FORMAT && Array.isArray(json.lootTables);

// Hat das aktuelle Projekt Inhalte, die beim Ersetzen verloren gingen?
function projectHasContent() {
    return state.tables.some(t => t.pools.some(p => p.entries.length)) || state.mobs.length > 1 ||
        state.bausteine.length > 0 || state.welt.lootStellen.length > 0 || state.welt.gebiete.length > 0 || (state.welt.raeume || []).length > 0 ||
        state.welt.kategorien.length > 0 || (state.welt.tags || []).length > 0 || (state.welt.biome || []).length > 0 || (state.regeln || []).length > 0 ||
        !!state.geschichte?.text.trim() || (state.geschichte?.ideen || []).length > 0;
}

// Projektdatei im Format 2 öffnen (ersetzt das aktuelle Projekt)
function applyProject(json, ask = true) {
    if (ask && projectHasContent() && !confirm(tr`Projekt „${json.datapack?.name || '?'}“ öffnen?\n\nDein aktuelles Projekt wird dabei ersetzt. Speichere es vorher, wenn du es behalten willst.`)) return false;
    setVersion(json.version || state.version);
    // eingebettetes Weltmodell herausnehmen und laden (in IndexedDB ablegen)
    const modellZip = json.welt?.modellZip || null;
    if (typeof wmAusDatei === 'function') wmAusDatei(json.welt?.modell ? modellZip : null);
    state.tables = (json.lootTables || []).map(hydrate);
    if (!state.tables.length) state.tables.push(newTable());
    state.current = state.tables.some(t => t.id === json.currentTable) ? json.currentTable : state.tables[0].id;
    hydrateProject(state, json);
    if (!state.mobs.length) addMobEntry(newMobState(), false);
    if (typeof setMobFromEntry === 'function') setMobFromEntry();
    tagsNeu();
    verlaufLeeren();
    saveState();
    toast(tr`Projekt geladen – ${state.tables.length} Loot-Table(s), ${state.mobs.length} Mob(s)`);
    noteMigratedDisplay();
    noteSpielMigration();
    noteRegelMigration();
    return true;
}

// Hinweis, wenn aus Ablauf und Gebiets-Auslösern Regeln wurden
const regelMigration = [];
function noteRegelMigration() {
    if (!regelMigration.length) return;
    const n = regelMigration.reduce((a, b) => a + b, 0);
    regelMigration.length = 0;
    toast(tr`Aus dem Ablauf und den Auslösern der Gebiete wurden ${n} Regeln (Runde → Regeln).`);
}

/* ---------- Neues Projekt, Kopie ---------- */
// Leeres Projekt anfangen (fragt vorher, ob gespeichert werden soll)
function newProject() {
    const go = save => {
        if (save) saveProjectFile();
        m.close();
        applyProject({ format: PROJECT_FORMAT, version: state.version, lootTables: [], datapack: { sprache: state.datapack.sprache } }, false);
        if (typeof mapUI !== 'undefined') Object.assign(mapUI, { sel: new Set(), vb: null, stufe: 0, weg: null, mess: null });
        syncVersionSelect();
        renderAllViews();
        toast(tr('Neues Projekt angelegt'));
    };
    const m = openModal({
        title: tr('Neues Projekt'),
        body: h('p', null, projectHasContent()
            ? tr('Das aktuelle Projekt wird dabei geleert – Loot-Tables, Mobs, Bausteine, Spiel-Einstellungen, Karte und Loot-Stellen. Willst du es vorher als Datei sichern?')
            : tr('Ein leeres Projekt anfangen?')),
        foot: [h('button', { class: 'btn', onclick: () => m.close() }, tr('Abbrechen')),
            projectHasContent() ? h('button', { class: 'btn', onclick: () => go(false) }, tr('Ohne Speichern leeren')) : null,
            h('button', { class: 'btn btn-primary', onclick: () => go(projectHasContent()) }, projectHasContent() ? tr('Speichern und neu') : tr('Neu anfangen'))].filter(Boolean)
    });
}
// Kopie mit anderem Namen und Namespace als Datei speichern – das offene Projekt bleibt, wie es ist
function saveProjectCopy() {
    const name = prompt(tr('Name der Kopie (daraus wird auch der Namespace des Datapacks):'), `${state.datapack.name} 2`);
    if (!name || !name.trim()) return;
    if (typeof syncMobEntry === 'function') syncMobEntry();
    const json = projectJson();
    json.datapack = { ...json.datapack, name: name.trim(), namespace: slugify(name, 'pvp_event') };
    downloadFile(`${json.datapack.namespace}.datapack.json`, JSON.stringify(json, null, 2));
    toast(tr`Kopie „${json.datapack.name}“ gespeichert (Namespace ${json.datapack.namespace})`);
}

/* ---------- Mob-Vorlagen ---------- */
const mobEntryById = id => state.mobs.find(e => e.id === id);
const currentMobEntry = () => mobEntryById(state.currentMob) || state.mobs[0];

function mobEntryLabel(e) {
    return e.name || e.mob?.name?.text || MOB_BY_ID.get(e.mob?.id)?.de || e.mob?.id || e.id;
}

function addMobEntry(mobState, select = true, name = '') {
    const e = newMobEntry(mobState, name);
    e.id = uniqueId(state.mobs, name || mobState.name?.text || mobState.id);
    state.mobs.push(e);
    if (select || !state.currentMob) state.currentMob = e.id;
    return e;
}

/* ---------- Wo wird etwas verwendet? ---------- */
// Liste lesbarer Stellen, an denen eine Loot-Table benutzt wird
function lootTableUsage(tableIdInternal) {
    const out = [];
    const uses = src => src && src.mode === 'library' && src.value === tableIdInternal;
    for (const e of state.mobs || []) {
        if (uses(e.mob.loot)) out.push(tr`Mob „${mobEntryLabel(e)}“ (Drops)`);
        if (uses(e.mob.chest)) out.push(tr`Mob „${mobEntryLabel(e)}“ (Truhe)`);
        for (const v of e.varianten || []) if (uses(v.loot)) out.push(tr`Mob „${mobEntryLabel(e)}“, Variante „${v.name}“ (Drops)`);
    }
    for (const t of state.welt?.tags || []) if (t.tut.some(w => w.art === 'loot' && uses(w.lootTable))) out.push(tr`Tag „${t.name}“`);
    for (const k of state.welt?.kategorien || []) if (uses(k.lootTable)) out.push(tr`Tag „${k.name}“`);
    for (const g of state.welt?.gebiete || []) {
        if (g.belohnung?.art && g.belohnung.art !== 'kategorie' && uses(g.belohnung.lootTable)) out.push(tr`Gebiet „${g.name}“ (Belohnung)`);
    }
    return out;
}
