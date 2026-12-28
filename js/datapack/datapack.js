'use strict';

/* =====================================================================
 * Datapack erzeugen
 *
 * buildDatapack() liefert alle Dateien des Datapacks und die Prüfung vor dem Export:
 *   { files: [[pfad, inhalt], …], problems: [['err' | 'warn' | 'ok', text], …] }
 * Fehler ('err') blockieren den Export, Hinweise ('warn') nicht.
 *
 * Das Datapack ist reines Vanilla (Funktionen, Loot-Tables, Scoreboard, Marker) und
 * wird für die gewählte Version (Einstellungen) geschrieben – ab 1.21.5.
 * ===================================================================== */

// Alles, was sich zwischen den Versionen an der Befehlsschreibweise ändert, steht hier.
// (Ordnernamen seit 1.21 in der Einzahl.) Auf echten Servern geprüft: 1.21.5, 1.21.8–1.21.11, 26.1.2, 26.3.
const DP_VERSION = {
    functionDir: () => 'function',
    lootDir: () => 'loot_table',
    // Spielregeln: bis 1.21.10 camelCase, ab 1.21.11 snake_case; „pvp“ gibt es erst ab 1.21.9
    gamerule: key => {
        const r = GAMERULES[key];
        if (!r || (r.ab && !vAtLeast(r.ab))) return null;
        return vAtLeast('1.21.11') ? r.neu : r.alt;
    },
    // Feuer: früher An/Aus (doFireTick), ab 1.21.11 ein Radius (0 = aus, 128 = Standard)
    feuerWert: an => (vAtLeast('1.21.11') ? (an ? 128 : 0) : String(!!an)),
    // Wert einer Ja/Nein-Regel – „disableRaids“ hieß bis 1.21.10 andersherum (ab 1.21.11: „raids“); auf Servern geprüft
    regelWert: (key, an) => (key === 'feuer' ? DP_VERSION.feuerWert(an) : String(GAMERULES[key]?.umgekehrt && !vAtLeast('1.21.11') ? !an : !!an)),
    // Zeitangaben bei „worldborder set … <Zeit>“ und „warning time“: bis 1.21.10 Sekunden, ab 1.21.11 Ticks (mit „s“ = Sekunden)
    wbZeit: sek => (vAtLeast('1.21.11') ? `${Math.max(0, Math.round(sek))}s` : `${Math.max(0, Math.round(sek))}`)
};
const GAMERULES = {
    mobSpawn: { alt: 'doMobSpawning', neu: 'spawn_mobs', label: tr('Natürliches Mob-Spawnen') },
    zeit: { alt: 'doDaylightCycle', neu: 'advance_time', label: tr('Tag-Nacht-Wechsel') },
    wetter: { alt: 'doWeatherCycle', neu: 'advance_weather', label: tr('Wetterwechsel') },
    feuer: { alt: 'doFireTick', neu: 'fire_spread_radius_around_player', label: tr('Feuer breitet sich aus'), zahl: true },
    inventar: { alt: 'keepInventory', neu: 'keep_inventory', label: tr('Inventar nach dem Tod behalten') },
    regen: { alt: 'naturalRegeneration', neu: 'natural_health_regeneration', label: tr('Natürliche Regeneration') },
    pvp: { alt: 'pvp', neu: 'pvp', ab: '1.21.9', label: tr('PvP (Spieler können sich schaden)') },
    sofortRespawn: { alt: 'doImmediateRespawn', neu: 'immediate_respawn', label: tr('Sofort wiederbeleben (ohne Todesbildschirm)') },
    todesNachrichten: { alt: 'showDeathMessages', neu: 'show_death_messages', label: tr('Todesnachrichten im Chat') },
    griefing: { alt: 'mobGriefing', neu: 'mob_griefing', label: tr('Mobs verändern Blöcke (Creeper, Endermen …)') },
    fallschaden: { alt: 'fallDamage', neu: 'fall_damage', label: tr('Fallschaden') },
    feuerSchaden: { alt: 'fireDamage', neu: 'fire_damage', label: tr('Feuerschaden') },
    ertrinken: { alt: 'drowningDamage', neu: 'drowning_damage', label: tr('Ertrinken') },
    erfrieren: { alt: 'freezeDamage', neu: 'freeze_damage', label: tr('Erfrieren (Pulverschnee)') },
    tnt: { alt: 'tntExplodes', neu: 'tnt_explodes', label: tr('TNT explodiert') },
    phantome: { alt: 'doInsomnia', neu: 'spawn_phantoms', label: tr('Phantome') },
    patrouillen: { alt: 'doPatrolSpawning', neu: 'spawn_patrols', label: tr('Plünderer-Patrouillen') },
    raids: { alt: 'disableRaids', neu: 'raids', umgekehrt: true, label: tr('Überfälle (Raids) durch Böses Omen') },
    haendler: { alt: 'doTraderSpawning', neu: 'spawn_wandering_traders', label: tr('Fahrende Händler') },
    mobBeute: { alt: 'doMobLoot', neu: 'mob_drops', label: tr('Mobs lassen Beute fallen') },
    blockDrops: { alt: 'doTileDrops', neu: 'block_drops', label: tr('Abgebaute Blöcke droppen') },
    ortungsleiste: { alt: 'locatorBar', neu: 'locator_bar', ab: '1.21.6', label: tr('Ortungsleiste (zeigt, wo andere Spieler sind)') },
    erfolge: { alt: 'announceAdvancements', neu: 'show_advancement_messages', label: tr('Fortschritte im Chat') }
};

// Tags werden vorher in Kategorien, Regeln, Gebiete … übersetzt (welt/tags.js)
function buildDatapack() {
    return mitTags(u => {
        const { files, problems, knoepfe } = datapackBauen();
        return { files, problems: [...u.problems, ...problems], knoepfe };
    });
}
function datapackBauen() {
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
        problems.push(['err', tr`Datapacks erzeugt der Generator erst ab Minecraft ${DP_MIN_VERSION}. Wähle in den Einstellungen (Menü oben links) eine neuere Version.`]);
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
        // Pool je Platz (Ofen, Rüstungsständer, Braustand, Regal): je Platz eine eigene Loot-Table mit den Pools
        // dieses Platzes (<pfad>/zutat …), siehe datapack/loot.js
        if (typeSlots(t)) for (const [slot] of typeSlots(t)) {
            const pools = t.pools.filter(p => poolSlot(p, t.type) === slot);
            if (pools.length) add(`data/${ns}/${DP_VERSION.lootDir()}/${path}/${slot}.json`, tableJson({ ...t, path: `${path}/${slot}`, pools }) + '\n');
        }
    }

    // ---------- weitere Teile (Mobs, Gebiete, Loot-Stellen, Bausteine …) ----------
    // Jeder Teil kann eigene Dateien schreiben und Zeilen an die Kern-Funktionen anhängen (rt.hook.*).
    const rt = {
        add, problems, files, events: new Map(),
        hook: { objectives: [], load: [], vorbereiten: [], los: [], ablauf0: [], taktVor: [], takt: [], nachzuegler: [], stop: [], schedules: [], forceload: [], rundenende: [], endgueltig: [], ende: [], benutzt: [] }
    };
    for (const part of DATAPACK_PARTS) part(rt);
    if (datapackSupported()) {
        writeRuntime(rt);
        writePanelJson(rt);
        const eigene = (state.regeln || []).filter(r => r.an).flatMap(r => r.dann.filter(d => d.art === 'befehl').flatMap(eigeneBefehle));
        dateienPruefen(files, problems, new Set(eigene));
    }

    return { files: [...files.entries()], problems, knoepfe: rt.knoepfe || [] };
}

// Weitere Teile tragen sich hier ein: fn(rt) mit rt = { add, problems, files, hook }
const DATAPACK_PARTS = [];

/* =====================================================================
 * Laufzeit-Kern: Runde starten, Takt, Rundenende, stoppen
 *
 *  start                  Runde vorbereiten: Chunks laden (forceload), nach 2 s intern/los
 *  intern/los             Teilnehmer festlegen, Marker setzen, Rundenzeit 0, Regeln „Rundenstart“, Takt starten
 *  takt                   Prüfschleife alle 10 Ticks, nur während einer Runde
 *  intern/rundenende      Runde vorbei (Sieg, Zeitlimit oder Regel): nächste Runde der Serie oder stop
 *  intern/ende            Regeln „Runde endet“, bevor aufgeräumt wird
 *  intern/aufraeumen      alles anhalten, Event-Mobs und Marker entfernen, Chunks freigeben
 *  intern/benutzt         Prüfschleife in jedem Tick für Regeln „Item benutzt“ (nur, wenn es welche gibt)
 *  stop                   von Hand: aufräumen und eine Serie beenden
 *  intern/load            beim Laden/Neustart: Scoreboards anlegen, laufende Runde fortsetzen
 *
 * Zustand im Scoreboard <ns> (Spieler-Namen mit # sind unsichtbar):
 *  #laeuft 0 = aus, 1 = wird vorbereitet, 2 = läuft · #zeit Ticks seit Rundenstart · #runde Nummer in der Serie
 * Spieler-Status im Scoreboard <ns>.s: 1 = spielt, 2 = ausgeschieden, 3 = schaut zu (kam zu spät)
 * ===================================================================== */
const TAKT = 10;                                   // Ticks zwischen zwei Prüfungen
const dpObj = (name = '') => dpNamespace() + (name ? '.' + name : '');   // Scoreboards: <ns>, <ns>.s, <ns>.leben …
const sc = name => `#${name} ${dpObj()}`;          // Spieler-Name + Scoreboard für Befehle
const fnId = path => `${dpNamespace()}:${path}`;
const fnPath = path => `data/${dpNamespace()}/function/${path}.mcfunction`;
// Teilnehmer, die noch im Spiel sind (extra z. B. ',team=pvp_event.rot'; scores z. B. 'pvp_event.tode=1..')
const dpPlayers = (extra = '', scores = '') => `@a[scores={${dpObj('s')}=1${scores ? ',' + scores : ''}}${extra}]`;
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
    const O = dpObj(), S = dpObj('s');
    const objectives = [`scoreboard objectives add ${O} dummy`, `scoreboard objectives add ${S} dummy`, hook.objectives];

    // Funktions-Tag „load“: beim Laden des Datapacks und nach jedem Neustart
    add(`data/minecraft/tags/function/load.json`, JSON.stringify({ values: [fnId('intern/load')] }, null, 2) + '\n');
    add(fnPath('intern/load'), fnHeader(tr('Beim Laden des Datapacks: Scoreboard anlegen, laufende Runde fortsetzen')) + fnBody([
        objectives,
        `scoreboard players add ${sc('laeuft')} 0`,
        `scoreboard players add ${sc('runde')} 0`,
        hook.load,
        `execute if score ${sc('laeuft')} matches 2 run schedule function ${fnId('takt')} ${TAKT}t replace`,
        hook.benutzt.length ? `execute if score ${sc('laeuft')} matches 2 run schedule function ${fnId('intern/benutzt')} 1t replace` : null,
        `execute if score ${sc('laeuft')} matches 2 run ${tellAll(L('Eine Runde läuft noch – sie geht weiter. Beenden mit /function ' + ns + ':stop', 'A round is still running – it continues. Stop it with /function ' + ns + ':stop'), 'gray')}`,
        `execute if score ${sc('laeuft')} matches 1 run function ${fnId('intern/los')}`
    ]));

    add(fnPath('start'), fnHeader(tr('Runde starten')) + fnBody([
        `execute if score ${sc('laeuft')} matches 1.. run return run ${tellAll(L('Die Runde läuft bereits.', 'The round is already running.'), 'red')}`,
        objectives,
        `scoreboard players set ${sc('laeuft')} 1`,
        `scoreboard players add ${sc('runde')} 1`,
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
        hook.ende.length ? `scoreboard players set ${sc('ende')} 0` : null,
        `scoreboard players set ${sc('zeit')} 0`,
        // Teilnehmer: alle Spieler, die jetzt online sind (der Status gilt auch für Spieler, die gerade offline sind)
        `scoreboard players reset * ${S}`,
        `scoreboard players set @a ${S} 1`,
        // jetzt sind die Chunks geladen: Reste einer abgebrochenen Runde dort entfernen
        removeEntities(`@e[tag=${ns},type=!player]`),
        hook.los,
        hook.ablauf0,
        hook.benutzt.length ? `schedule function ${fnId('intern/benutzt')} 1t replace` : null,
        `schedule function ${fnId('takt')} ${TAKT}t replace`
    ]));

    add(fnPath('takt'), fnHeader(tr`Prüfschleife alle ${TAKT} Ticks, solange die Runde läuft`) + fnBody([
        `execute unless score ${sc('laeuft')} matches 2 run return 0`,
        `scoreboard players add ${sc('zeit')} ${TAKT}`,
        `execute store result score ${sc('alle')} if entity @e[tag=${ns}_mob]`,
        // Wer erst während der Runde kommt (keinen Status hat)
        `execute as @a unless score @s ${S} matches 1.. run function ${fnId('intern/nachzuegler')}`,
        hook.taktVor,
        hook.takt,
        `execute if score ${sc('laeuft')} matches 2 run schedule function ${fnId('takt')} ${TAKT}t replace`
    ]));
    add(fnPath('intern/nachzuegler'), fnHeader(tr('Spieler kommt während der Runde dazu')) + fnBody(
        hook.nachzuegler.length ? hook.nachzuegler : [`scoreboard players set @s ${S} 1`]));

    // Ereignisse („Welle 2 von Burg besiegt“): je Ereignis eine Funktion mit allen Reaktionen
    for (const [key, lines] of rt.events) add(fnPath(`intern/ereignis/${key}`), fnHeader(tr`Ereignis ${key}`) + fnBody(lines));

    // Regeln „Runde endet“: laufen, solange noch alles steht (#ende: nicht noch einmal, falls eine Aktion selbst stoppt)
    if (hook.ende.length) add(fnPath('intern/ende'), fnHeader(tr('Die Runde endet: Regeln dafür, bevor aufgeräumt wird')) + fnBody([
        `scoreboard players set ${sc('ende')} 1`,
        hook.ende,
        `scoreboard players set ${sc('ende')} 0`
    ]));
    // Benutzte Items: in jedem Tick, solange die Runde läuft
    if (hook.benutzt.length) {
        add(fnPath('intern/benutzt'), fnHeader(tr('Prüfschleife in jedem Tick: Hat jemand ein Item benutzt?')) + fnBody([
            `execute unless score ${sc('laeuft')} matches 2 run return 0`,
            hook.benutzt,
            `execute if score ${sc('laeuft')} matches 2 run schedule function ${fnId('intern/benutzt')} 1t replace`
        ]));
    }
    add(fnPath('intern/aufraeumen'), fnHeader(tr('Alles anhalten, Event-Mobs und Marker entfernen, Chunks freigeben')) + fnBody([
        hook.ende.length ? `execute if score ${sc('laeuft')} matches 2 unless score ${sc('ende')} matches 1 run function ${fnId('intern/ende')}` : null,
        hook.benutzt.length ? `schedule clear ${fnId('intern/benutzt')}` : null,
        `schedule clear ${fnId('takt')}`,
        `schedule clear ${fnId('intern/los')}`,
        hook.schedules.map(f => `schedule clear ${fnId(f)}`),
        hook.stop,
        removeEntities(`@e[tag=${ns},type=!player]`),
        hook.forceload.map(f => f.remove),
        `scoreboard players set ${sc('laeuft')} 0`
    ]));
    add(fnPath('intern/rundenende'), fnHeader(tr('Runde vorbei: nächste Runde der Serie oder Schluss')) + fnBody([
        hook.rundenende,
        `function ${fnId('stop')}`
    ]));
    add(fnPath('stop'), fnHeader(tr('Runde stoppen: alles anhalten, Event-Mobs entfernen')) + fnBody([
        `function ${fnId('intern/aufraeumen')}`,
        hook.endgueltig,
        `scoreboard players set ${sc('runde')} 0`,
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

/* ---------- panel.json: Knöpfe im Minecraft Server Panel (Format: docs/PANEL-SCHNITTSTELLE.md) ----------
 * Liegt neben pack.mcmeta, Minecraft ignoriert sie. Schlüssel immer deutsch, Texte in der Sprache der Ansagen. */
const PANEL_MAX = 200;      // Grenze im Panel (app/datapacks.py); ältere Panels zeigen nur die ersten 20
// Alle Knöpfe, die es geben könnte, das Wichtigste zuerst: [{ gruppe, name, funktion, … }]
function panelKnoepfe(rt) {
    const fns = new Set();
    for (const path of rt.files.keys()) {
        const m = path.match(/^data\/([^/]+)\/function\/(.+)\.mcfunction$/);
        if (m) fns.add(`${m[1]}:${m[2]}`);
    }
    const alle = [];
    let gruppe = '';
    const knopf = (name, path, extra = {}) => {
        if (fns.has(fnId(path))) alle.push({ name: String(name).slice(0, 60), funktion: fnId(path), ...extra, gruppe });
    };
    gruppe = L('Runde', 'Round');
    knopf(L('Runde starten', 'Start round'), 'start', {
        beschreibung: L('Startet die Runde und ihre Regeln', 'Starts the round and its rules'),
        bestaetigen: L('Neue Runde starten?', 'Start a new round?')
    });
    knopf(L('Runde stoppen', 'Stop round'), 'stop', {
        bestaetigen: L('Runde stoppen und alle Event-Mobs entfernen?', 'Stop the round and remove all event mobs?'), gefaehrlich: true
    });
    gruppe = L('Loot', 'Loot');
    knopf(L('Loot befüllen', 'Fill loot'), 'loot/befuellen', { beschreibung: L('Alle Loot-Stellen befüllen', 'Fill all loot spots') });
    knopf(L('Loot leeren', 'Clear loot'), 'loot/leeren', {
        bestaetigen: L('Alle Loot-Stellen leeren?', 'Clear all loot spots?'), gefaehrlich: true
    });
    gruppe = L('Mobs', 'Mobs');
    knopf(L('Mob-Plan anwenden', 'Apply mob plan'), 'mobplan/welt', {
        beschreibung: L('Einmalige Änderungen an den Mobs der Welt (entfernen, ersetzen, nie verschwinden) – passiert sonst beim nächsten Start', 'One-time changes to the mobs of the world – otherwise done at the next start')
    });
    knopf(L('Mob-Spawning an', 'Mob spawning on'), 'spawn/an', { beschreibung: L('Mobs, die immer erscheinen (auch ohne Runde), einschalten', 'Turn on the mobs that always spawn (even without a round)') });
    knopf(L('Mob-Spawning aus', 'Mob spawning off'), 'spawn/aus', { bestaetigen: L('Mob-Spawning ausschalten und diese Mobs entfernen?', 'Turn off mob spawning and remove these mobs?'), gefaehrlich: true });
    gruppe = L('Loot', 'Loot');
    for (const k of state.welt.kategorien || []) {
        if (k.teil) continue;      // Teil eines Tags mit mehreren Loot-Wirkungen: Der Knopf gilt für alle zusammen
        knopf(L(`${k.name || k.id} nachfüllen`, `Refill ${k.name || k.id}`), `loot/kategorie/${k.id}`);
    }
    // Regeln „nur per Knopf“
    gruppe = L('Regeln', 'Rules');
    for (const r of state.regeln || []) {
        if (r.an && r.wenn.art === 'knopf') knopf(r.name || r.id, `regeln/${r.id}/ausloesen`, { beschreibung: regelSummary(r).slice(0, 200) });
    }
    gruppe = L('Gebiete', 'Areas');
    for (const g of state.welt.gebiete || []) {
        knopf(L(`${g.name || g.id}: Welle auslösen`, `${g.name || g.id}: trigger wave`), `gebiete/${g.id}/ausloesen`, {
            beschreibung: L('Startet das Gebiet oder, wenn es schon läuft, die nächste Welle', 'Starts the area or, if it is already running, the next wave')
        });
    }
    // Test-Hilfen (datapack/test.js)
    if (testAn()) {
        gruppe = L('Test', 'Test');
        knopf(L('Test: Protokoll an', 'Test: log on'), 'test/an', { beschreibung: L('Zeigt allen im Chat, welche Regel wann auslöst', 'Shows everyone in chat which rule triggers when') });
        knopf(L('Test: Protokoll aus', 'Test: log off'), 'test/aus');
        for (const r of state.regeln || []) {
            if (r.an && r.wenn.art !== 'knopf') knopf(`Test: ${regelName(r)}`, `test/regel/${r.id}`, { beschreibung: L('Regel jetzt auslösen, ohne ihre Bedingungen', 'Trigger the rule now, ignoring its conditions') });
        }
    }
    return alle;
}
// Abgewählte Knöpfe stehen mit ihrem Pfad ohne Namespace in state.datapack.panelOhne
const panelPfad = k => k.funktion.slice(k.funktion.indexOf(':') + 1);
function writePanelJson(rt) {
    rt.knoepfe = panelKnoepfe(rt);
    const ohne = new Set(state.datapack.panelOhne || []);
    const aktionen = rt.knoepfe.filter(k => !ohne.has(panelPfad(k)));
    if (aktionen.length > PANEL_MAX) {
        rt.problems.push(['warn', tr`panel.json: Das Server-Panel zeigt höchstens ${PANEL_MAX} Knöpfe – ${aktionen.length - PANEL_MAX} bekommen keinen. Unten bei „Knöpfe im Server-Panel“ kannst du auswählen, welche du brauchst.`]);
        aktionen.length = PANEL_MAX;
    }
    rt.add('panel.json', JSON.stringify({ aktionen }, null, 2) + '\n');
}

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
    mobsMerken();
    saveState();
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
