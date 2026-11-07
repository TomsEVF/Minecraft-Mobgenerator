'use strict';

/* =====================================================================
 * Datapack erzeugen
 *
 * buildDatapack() liefert alle Dateien des Datapacks und die Prüfung vor dem Export:
 *   { files: [[pfad, inhalt], …], problems: [['err' | 'warn' | 'ok', text], …] }
 * Fehler ('err') blockieren den Export, Hinweise ('warn') nicht.
 *
 * Das Datapack ist reines Vanilla (Funktionen, Loot-Tables, Scoreboard, Marker) und
 * wird für die oben gewählte Version geschrieben – ab 1.21.5.
 * ===================================================================== */

// Alles, was sich zwischen den Versionen an der Befehlsschreibweise ändert, steht hier.
// (Ordnernamen seit 1.21 in der Einzahl.)
const DP_VERSION = {
    functionDir: () => 'function',
    lootDir: () => 'loot_table'
};

function datapackFolder() {
    return `data/${dpNamespace()}`;
}

function buildDatapack() {
    if (typeof syncMobEntry === 'function') syncMobEntry();
    const problems = [];
    const files = new Map();
    const add = (path, content) => {
        if (files.has(path)) problems.push(['err', tr`Die Datei ${path} würde doppelt entstehen.`]);
        files.set(path, content);
    };
    const dp = state.datapack;

    // ---------- Grundprüfungen ----------
    if (!datapackSupported()) {
        problems.push(['err', tr`Datapacks erzeugt der Generator erst ab Minecraft ${DP_MIN_VERSION}. Wähle oben eine neuere Version.`]);
    }
    if (!NS_RE.test(dp.namespace || '')) problems.push(['err', tr('Datapack-Einstellungen: Der Namespace darf nur a–z, 0–9, _ . - enthalten.')]);
    else if (dp.namespace === 'minecraft') problems.push(['err', tr('Datapack-Einstellungen: Der Namespace „minecraft“ ist für Minecraft selbst reserviert – nimm einen eigenen, z. B. pvp_event.')]);
    if (!String(dp.name || '').trim()) problems.push(['warn', tr('Datapack-Einstellungen: Gib dem Datapack einen Namen.')]);

    // ---------- pack.mcmeta ----------
    add('pack.mcmeta', packMcmeta(String(dp.beschreibung || '').trim() || String(dp.name || '').trim() || dpNamespace()) + '\n');

    // ---------- Loot-Tables ----------
    const seen = new Map();
    for (const t of state.tables) {
        const id = tableId(t);
        if (seen.has(id)) { problems.push(['err', tr`Zwei Loot-Tables heißen „${id}“ – gib einer einen anderen Pfad.`]); continue; }
        seen.set(id, t);
        for (const [cls, msg] of validate(t)) {
            if (cls === 'ok') continue;
            problems.push([cls, tr`Loot-Table ${id}: ${msg}`]);
        }
        const [ns, path] = [tableNs(t), t.path];
        add(`data/${ns}/${DP_VERSION.lootDir()}/${path}.json`, tableJson(t) + '\n');
    }

    // ---------- weitere Teile (Mobs, Gebiete, Loot-Stellen, Bausteine …) ----------
    // Jeder Teil kann eigene Dateien schreiben und Zeilen an die Kern-Funktionen anhängen (rt.hook.*).
    const rt = { add, problems, files, hook: { load: [], vorbereiten: [], los: [], takt: [], stop: [], forceload: [] }, events: new Map() };
    for (const part of DATAPACK_PARTS) part(rt);
    if (datapackSupported()) writeRuntime(rt);

    return { files: [...files.entries()], problems };
}

// Weitere Teile tragen sich hier ein: fn(rt) mit rt = { add, problems, files, hook }
const DATAPACK_PARTS = [];

/* =====================================================================
 * Laufzeit-Kern: Runde starten, Takt, stoppen
 *
 *  start                  Runde vorbereiten: Chunks laden (forceload), nach 2 s intern/los
 *  intern/los             Marker setzen, Zustände zurücksetzen, Rundenzeit 0, Takt starten
 *  takt                   Prüfschleife alle 10 Ticks, nur während einer Runde
 *  stop                   alles anhalten, Event-Mobs und Marker entfernen, Chunks freigeben
 *  intern/load            beim Laden/Neustart: Scoreboard anlegen, laufende Runde fortsetzen
 *
 * Zustand im Scoreboard <ns> (Spieler-Namen mit # sind unsichtbar):
 *  #laeuft 0 = aus, 1 = wird vorbereitet, 2 = läuft · #zeit Ticks seit Rundenstart
 * ===================================================================== */
const TAKT = 10;                                   // Ticks zwischen zwei Prüfungen
const dpObj = () => dpNamespace();                 // Name des Scoreboards
const sc = name => `#${name} ${dpObj()}`;          // Spieler-Name + Scoreboard für Befehle
const fnId = path => `${dpNamespace()}:${path}`;
const fnPath = path => `data/${dpNamespace()}/function/${path}.mcfunction`;
// Texte, die Spieler im Spiel lesen – in der Sprache aus den Datapack-Einstellungen
const L = (de, en) => (state.datapack.sprache === 'en' ? en : de);
const pick = t => (t && typeof t === 'object' ? (state.datapack.sprache === 'en' ? (t.en || t.de) : (t.de || t.en)) || '' : String(t || ''));
// Textkomponente (SNBT, ab 1.21.5) mit Farbe
const textComp = (text, color, extra = '') => `{text:${JSON.stringify(String(text))}${color ? `,color:${JSON.stringify(color)}` : ''}${extra}}`;
const chatPrefix = () => textComp(`[${String(state.datapack.name || dpNamespace()).trim()}] `, 'gold');
const tellAll = (text, color = 'yellow', target = '@a') => `tellraw ${target} [${chatPrefix()},${textComp(text, color)}]`;
// Entities ohne Beute entfernen: erst in die Tiefe teleportieren, dann töten (Drops fallen ins Leere)
const removeEntities = sel => [`execute as ${sel} at @s run tp @s ~ -1000 ~`, `kill ${sel}`];
// Ereignis-Funktion registrieren (Reaktionen hängen andere Teile an) und ihren Aufruf liefern
function dpEvent(rt, key, lines = []) {
    if (!rt.events.has(key)) rt.events.set(key, []);
    rt.events.get(key).push(...lines);
    return `function ${fnId('intern/ereignis/' + key)}`;
}
// Konstante zu einem Score addieren (auch negativ)
const addConst = (holder, v) => (v >= 0 ? `scoreboard players add ${holder} ${v}` : `scoreboard players remove ${holder} ${-v}`);

function writeRuntime(rt) {
    const { add, hook } = rt;
    const ns = dpNamespace();
    const O = dpObj();

    // Funktions-Tag „load“: beim Laden des Datapacks und nach jedem Neustart
    add(`data/minecraft/tags/function/load.json`, JSON.stringify({ values: [fnId('intern/load')] }, null, 2) + '\n');
    add(fnPath('intern/load'), fnHeader(tr('Beim Laden des Datapacks: Scoreboard anlegen, laufende Runde fortsetzen')) + fnBody([
        `scoreboard objectives add ${O} dummy`,
        `scoreboard players add ${sc('laeuft')} 0`,
        hook.load,
        `execute if score ${sc('laeuft')} matches 2 run schedule function ${fnId('takt')} ${TAKT}t replace`,
        `execute if score ${sc('laeuft')} matches 2 run ${tellAll(L('Eine Runde läuft noch – sie geht weiter. Beenden mit /function ' + ns + ':stop', 'A round is still running – it continues. Stop it with /function ' + ns + ':stop'), 'gray')}`,
        `execute if score ${sc('laeuft')} matches 1 run function ${fnId('intern/los')}`
    ]));

    add(fnPath('start'), fnHeader(tr('Runde starten')) + fnBody([
        `execute if score ${sc('laeuft')} matches 1.. run return run ${tellAll(L('Die Runde läuft bereits.', 'The round is already running.'), 'red')}`,
        `scoreboard objectives add ${O} dummy`,
        `scoreboard players set ${sc('laeuft')} 1`,
        // Reste einer abgebrochenen Runde entfernen (nur geladene)
        removeEntities(`@e[tag=${ns},type=!player]`),
        hook.forceload.map(f => f.add),
        hook.vorbereiten,
        tellAll(L('Die Runde wird vorbereitet …', 'Preparing the round …')),
        // ab 26.x sind Chunks erst einige Ticks nach forceload geladen
        `schedule function ${fnId('intern/los')} 40t replace`
    ]));

    add(fnPath('intern/los'), fnHeader(tr('Runde beginnt (2 Sekunden nach dem Start)')) + fnBody([
        `scoreboard players set ${sc('laeuft')} 2`,
        `scoreboard players set ${sc('zeit')} 0`,
        // jetzt sind die Chunks geladen: Reste einer abgebrochenen Runde dort entfernen
        removeEntities(`@e[tag=${ns},type=!player]`),
        hook.los,
        `schedule function ${fnId('takt')} ${TAKT}t replace`
    ]));

    add(fnPath('takt'), fnHeader(tr`Prüfschleife alle ${TAKT} Ticks, solange die Runde läuft`) + fnBody([
        `execute unless score ${sc('laeuft')} matches 2 run return 0`,
        `scoreboard players add ${sc('zeit')} ${TAKT}`,
        `execute store result score ${sc('alle')} if entity @e[tag=${ns}_mob]`,
        hook.takt,
        `execute if score ${sc('laeuft')} matches 2 run schedule function ${fnId('takt')} ${TAKT}t replace`
    ]));

    // Ereignisse („Welle 2 von Burg besiegt“): je Ereignis eine Funktion mit allen Reaktionen
    for (const [key, lines] of rt.events) add(fnPath(`intern/ereignis/${key}`), fnHeader(tr`Ereignis ${key}`) + fnBody(lines));

    add(fnPath('stop'), fnHeader(tr('Runde stoppen: alles anhalten, Event-Mobs entfernen')) + fnBody([
        `schedule clear ${fnId('takt')}`,
        `schedule clear ${fnId('intern/los')}`,
        hook.stop,
        removeEntities(`@e[tag=${ns},type=!player]`),
        hook.forceload.map(f => f.remove),
        `scoreboard players set ${sc('laeuft')} 0`,
        tellAll(L('Die Runde ist beendet.', 'The round has ended.'))
    ]));
}

/* ---------- Chunks laden (forceload) ---------- */
// Rechteck in Blöcken → forceload-Befehle (Minecraft lädt höchstens 256 Chunks pro Befehl)
function forceloadCmds(dim, x1, z1, x2, z2) {
    const [ax, bx] = [Math.min(x1, x2), Math.max(x1, x2)].map(Math.floor);
    const [az, bz] = [Math.min(z1, z2), Math.max(z1, z2)].map(Math.floor);
    const chunks = (Math.floor(bx / 16) - Math.floor(ax / 16) + 1) * (Math.floor(bz / 16) - Math.floor(az / 16) + 1);
    const pre = `execute in ${dim} run forceload`;
    return { add: `${pre} add ${ax} ${az} ${bx} ${bz}`, remove: `${pre} remove ${ax} ${az} ${bx} ${bz}`, chunks };
}

const DIMENSIONS = [['minecraft:overworld', tr('Oberwelt')], ['minecraft:the_nether', tr('Nether')], ['minecraft:the_end', tr('Ende')]];
const DIM_Y = { 'minecraft:overworld': [-64, 320], 'minecraft:the_nether': [0, 256], 'minecraft:the_end': [0, 256] };

function datapackFileName() {
    return `${dpNamespace()}.zip`;
}

function downloadDatapack() {
    const { files, problems } = buildDatapack();
    const errs = problems.filter(p => p[0] === 'err');
    if (errs.length) {
        alert(tr('Das Datapack hat noch Fehler und wird nicht erzeugt:\n\n') + errs.map(p => '• ' + p[1]).join('\n'));
        return false;
    }
    const blob = Zip.build(files);
    const a = h('a', { href: URL.createObjectURL(blob), download: datapackFileName() });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(tr`${datapackFileName()} heruntergeladen – ${files.length} Dateien`);
    return true;
}

/* ---------- Hilfen für Funktionsdateien ---------- */
// Kopfzeile jeder erzeugten .mcfunction
function fnHeader(what) {
    return `# ${what}\n# ${tr`erstellt mit Minecraft Tools (${versionLabel()})`}\n`;
}
// Liste von Befehlen → Dateiinhalt (ohne führenden „/“, leere Einträge fallen weg)
function fnBody(lines) {
    return lines.flat(Infinity).filter(l => l != null && l !== false && l !== '').map(l => String(l).replace(/^\//, '')).join('\n') + '\n';
}
