'use strict';

/* =====================================================================
 * Spiel-Einstellungen – Datenmodell und Datapack-Funktionen
 *
 * Alles, was für die ganze Runde gilt, steht einmal in state.spiel und ist ab dem Rundenstart aktiv
 * (keine Regel nötig). Die Oberfläche steht in zusammenbau/spiel.js.
 *
 *   modus       Jeder gegen jeden oder Teams (+ Namensschilder, Kollision, Präfix)   spiel/teams
 *   runde       einzelne Runde oder Serie mit Punkten                                 spiel/runde
 *   kits        Startausrüstung, je Team möglich                                      spiel/kit_<n>
 *   regeln      Spielregeln, Schwierigkeit, Hunger, Spieler zurücksetzen              spiel/regeln
 *   sieg        Leben, Respawn (+ Schutz), Nachzügler, Sieger                          spiel/sieg/…
 *   schutzzeit  PvP erst nach X Sekunden                                               spiel/schutzzeit_ende
 *   zeitlimit   Runde endet nach X Minuten: nach Kills, unentschieden, Sudden Death   spiel/zeitlimit
 *   anzeige     Seitenleiste, Spielerliste, Bossbar mit Restzeit
 *   kills       Belohnung für Kills, Kopfgeld auf den besten Spieler (Fortschritte)  spiel/kill, spiel/kopfgeld
 *   ortung      Leuchten in Abständen oder Kompass auf den nächsten Gegner             spiel/ortung, spiel/kompass…
 *   verboten    Items, die in der Runde entfernt werden
 *   lobby       Lobby ohne Runde: Lobby-Punkt, Kit wählen und „bereit“ per /trigger, Start wenn alle bereit sind   lobby/…
 *   start       Startpaket: auf die (in der Welt gebauten) Startplattformen, Countdown, einmaliger Gleiter (unsichtbare
 *               Elytra), Landung → Kit und Landeschutz, PvP erst X s nachdem alle gelandet sind      spiel/start/…
 *
 * Früher waren Spielmodus/Teams, Rundenmodus, Kit, Spielregeln und Siegbedingung Bausteine im Ablauf –
 * alte Projekte werden beim Laden umgestellt (migrateSpiel).
 * ===================================================================== */

const SPIEL_BLOCK_TYPES = ['modus', 'runde', 'kit', 'regeln', 'sieg'];
const NAMETAG_OPTIONS = [['always', tr('für alle')], ['hideForOtherTeams', tr('nur fürs eigene Team')], ['hideForOwnTeam', tr('nur für Gegner')], ['never', tr('nie')]];
const COLLISION_OPTIONS = [['always', tr('mit allen')], ['pushOtherTeams', tr('nur mit Gegnern')], ['pushOwnTeam', tr('nur im eigenen Team')], ['never', tr('nie')]];
const DIFFICULTIES = [['', tr('unverändert')], ['peaceful', tr('Friedlich')], ['easy', tr('Einfach')], ['normal', tr('Normal')], ['hard', tr('Schwer')]];
const ANZEIGE_WERTE = [['', tr('nichts')], ['kills', tr('Kills')], ['tode', tr('Tode')], ['leben', tr('Leben (Siegbedingung)')], ['punkte', tr('Punkte (Serie)')], ['uebrig', tr('Übrige Spieler je Team')]];

function newSpiel() {
    const { id, typ, name, ...sieg } = newBlock('sieg');
    return {
        modus: { ...BLOCK_DEFAULTS.modus(), modus: 'ffa', namensschild: 'always', kollision: 'always', unsichtbareSehen: true, praefix: true },
        runde: { ...BLOCK_DEFAULTS.runde(), modus: 'einzeln' },
        kits: [],
        regeln: { an: true, ...BLOCK_DEFAULTS.regeln(), schwierigkeit: '', hunger: true },
        // offline: wer die Runde verlässt – 'raus' (scheidet nach offlineSek aus) oder 'frei' (zählt weiter, bis er zurückkommt)
        sieg: { an: true, ...sieg, schutzRespawn: 0, offline: 'raus', offlineSek: 60 },
        schutzzeit: { an: false, sekunden: 120 },
        zeitlimit: { an: false, minuten: 15, ende: 'suddendeath', leuchten: true, grenze: false, grenzeDim: '', groesse: 50, dauer: 60, keineRegen: false },
        anzeige: { seitenleiste: '', liste: '', bossbarZeit: true },
        kills: { an: false, heilen: true, items: [], effekte: [], kopfgeld: false, kopfgeldAb: 3, kopfgeldLeuchten: true, kopfgeldItems: [] },
        ortung: { art: '', ab: 10, alle: 60, dauer: 5 },
        verboten: { items: [] },
        lobby: { an: false, punkt: null, min: 2, countdown: 10, kitFenster: true, kitItem: true },
        // Startpaket: plattformen = ID eines Bausteins „Startplattformen“ (die Plattformen stehen schon in der Welt)
        start: { an: false, plattformen: '', countdown: 10, festhalten: true, abenteuer: true, gleiter: true, fallschirm: true,
            landeschutz: 5, kitNachLandung: true, pvpNach: 30, warten: 90 }
    };
}
// titel: Name des Kits in der Lobby (z. B. „Krieger“), info: Beschreibung im Auswahlfenster – beides zweisprachig
// wann: 'start' (Rundenstart, Landung, Nachzügler) · 'respawn' (nur dann, z. B. ein Notpaket) · 'beides'
const newSpielKit = () => { const { id, typ, name, ...k } = newBlock('kit'); return { ...k, titel: { de: '', en: '' }, info: { de: '', en: '' } }; };
const KIT_WANN = [['start', tr('Zum Start')], ['beides', tr('Zum Start und nach jedem Respawn')], ['respawn', tr('Nur nach dem Respawn')]];
const kitZumStart = k => k.wann !== 'respawn', kitZumRespawn = k => k.wann !== 'start';
// früher: Haken „auch nach jedem Respawn“ (beiRespawn)
function hydrateKit(k) {
    const { beiRespawn, ...out } = withDefaults(newSpielKit(), k);
    if (beiRespawn && out.wann === 'start') out.wann = 'beides';
    return out;
}

function hydrateSpiel(src) {
    const out = withDefaults(newSpiel(), src || {});
    out.kits = (Array.isArray(src?.kits) ? src.kits : []).map(hydrateKit);
    out.verboten.items = (out.verboten.items || []).filter(Boolean);
    return out;
}

// Alte Projekte: Bausteine Spielmodus/Teams, Rundenmodus, Kit, Spielregeln, Siegbedingung → state.spiel
const spielMigration = [];
function migrateSpiel(target) {
    const sp = newSpiel();
    // ganz neues Projekt (keine alten Bausteine): Vorgaben
    if (!(target.bausteine || []).length && !(target.ablauf || []).length) return sp;
    const used = new Set((target.ablauf || []).filter(a => a.aktion === 'baustein').map(a => a.baustein));
    const of = typ => (target.bausteine || []).filter(b => b.typ === typ);
    const pickBlock = typ => of(typ).find(b => used.has(b.id)) || null;
    const strip = ({ id, typ, name, ...rest }) => rest;
    const notes = [];
    const m = pickBlock('modus');
    if (m) { sp.modus = { ...sp.modus, ...strip(m) }; notes.push(m.name); }
    const r = pickBlock('runde');
    if (r) { sp.runde = { ...sp.runde, ...strip(r) }; notes.push(r.name); }
    sp.kits = of('kit').filter(k => used.has(k.id)).map(k => { notes.push(k.name); return hydrateKit(strip(k)); });
    const g = pickBlock('regeln');
    if (g) { sp.regeln = { ...sp.regeln, ...strip(g), an: true }; notes.push(g.name); } else sp.regeln.an = false;
    const s = pickBlock('sieg');
    if (s) { sp.sieg = { ...sp.sieg, ...strip(s), an: true }; notes.push(s.name); } else sp.sieg.an = false;
    const gone = new Set((target.bausteine || []).filter(b => SPIEL_BLOCK_TYPES.includes(b.typ)).map(b => b.id));
    if (gone.size) {
        target.bausteine = target.bausteine.filter(b => !gone.has(b.id));
        target.ablauf = (target.ablauf || []).filter(a => !(a.aktion === 'baustein' && gone.has(a.baustein)));
        if (gone.has(target.currentBlock)) target.currentBlock = target.bausteine[0]?.id || null;
        spielMigration.push(...notes);
    }
    return hydrateSpiel(sp);
}

function noteSpielMigration() {
    if (!spielMigration.length) return;
    const list = spielMigration.splice(0);
    saveState();
    const m = openModal({
        title: tr('Spiel-Einstellungen übernommen'),
        body: h('div', null,
            h('p', null, tr('Spielmodus & Teams, Rundenmodus, Startausrüstung, Spielregeln und Siegbedingung sind jetzt keine Bausteine mehr, sondern stehen einmal zentral im Bereich „Runde“ – automatisch ab Rundenstart aktiv. Diese Bausteine aus deinem Ablauf wurden übernommen:')),
            h('ul', null, list.map(x => h('li', null, x))),
            h('p', { class: 'hint' }, tr('Bausteine, die in keinem Ablauf standen, wurden nicht übernommen. Countdown, Startplattformen, Weltgrenze, Nachrichten und Effekte bleiben Bausteine.'))),
        foot: [h('button', { class: 'btn', onclick: () => m.close() }, tr('Verstanden')),
            h('button', { class: 'btn btn-primary', onclick: () => { m.close(); openRunde('modus'); } }, tr('Ansehen →'))]
    });
}

/* ---------- Helfer ---------- */
const spielKillObj = () => dpObj('kills');
const spielTeams = () => (state.spiel?.modus?.modus === 'teams' ? state.spiel.modus.teams : []);
const SPIEL_TICKS = sec => Math.max(TAKT, Math.round(num(sec, 0) * 20 / TAKT) * TAKT);   // Takt-genau, damit „#zeit matches …“ trifft
const giveItemCmd = (sel, x) => {
    const n = Math.max(1, Math.round(num(x.item?.count, 1)));
    return `give ${sel} ${itemArg(x.item)}${n !== 1 ? ' ' + n : ''}`;
};
const effectCmd = (sel, e) => `effect give ${sel} ${nsId(e.id)} ${e.unendlich ? 'infinite' : Math.max(1, Math.round(num(e.sekunden, 30)))} ${Math.max(0, Math.round(num(e.stufe, 1)) - 1)} true`;

/* ---------- Prüfung ---------- */
function checkSpiel(problems) {
    const sp = state.spiel;
    const err = (teil, m) => problems.push(['err', tr`Spiel-Einstellungen, ${teil}: ${m}`]);
    const warn = (teil, m) => problems.push(['warn', tr`Spiel-Einstellungen, ${teil}: ${m}`]);
    const M = sp.modus;
    if (M.modus === 'teams') {
        if (M.teams.length < 2) err(tr('Teams'), tr('Für Teams braucht es mindestens zwei.'));
        const ids = M.teams.map(t => t.id);
        if (new Set(ids).size !== ids.length) err(tr('Teams'), tr('Zwei Teams haben dieselbe ID.'));
        if (ids.some(i => !/^[a-z0-9_]+$/.test(i))) err(tr('Teams'), tr('Team-IDs dürfen nur a–z, 0–9 und _ enthalten.'));
    }
    sp.kits.forEach((k, i) => {
        const L0 = tr`Kit ${i + 1}`;
        if (!k.items.length && !k.effekte.length) warn(L0, tr('Das Kit ist leer.'));
        k.items.forEach(x => { if (!availIn('items', x.item.id)) err(L0, tr`„${itemName(x.item.id)}“ gibt es ${missingIn('items', x.item.id)}.`); });
        if (k.wann === 'respawn' && !(sp.sieg.an && Math.round(num(sp.sieg.leben, 1)) > 1)) warn(L0, tr('Es ist nur für den Respawn, aber mit einem Leben steigt niemand wieder ein.'));
        if (k.fuer && !allTeams().some(x => x.t.id === k.fuer)) err(L0, tr`Das Team „${k.fuer}“ gibt es nicht.`);
    });
    if (sp.regeln.an && sp.regeln.werte.pvp && !DP_VERSION.gamerule('pvp')) warn(tr('Spielregeln'), tr`Die Regel „PvP“ gibt es erst ab 1.21.9 – sie wird in ${versionLabel()} weggelassen.`);
    if (sp.regeln.an) for (const [key, v] of Object.entries(sp.regeln.werte)) if ((v === 'an' || v === 'aus') && GAMERULES[key] && !DP_VERSION.gamerule(key) && key !== 'pvp') warn(tr('Spielregeln'), tr`Die Regel „${GAMERULES[key].label}“ gibt es erst ab ${GAMERULES[key].ab} – sie wird weggelassen.`);
    const S = sp.sieg;
    if (S.an) {
        if (S.art === 'team' && !allTeams().length) err(tr('Sieg'), tr('„Letztes Team“ braucht den Spielmodus „Teams“.'));
        if (S.respawn !== 'welt' && Math.round(num(S.leben, 1)) > 1 && blockById(S.plattformen)?.typ !== 'plattformen') err(tr('Sieg'), tr('Für den Respawn auf Plattformen fehlt die Auswahl der Startplattformen.'));
    }
    const Z = sp.zeitlimit;
    if (Z.an && !(num(Z.minuten, 0) > 0)) err(tr('Zeitlimit'), tr('Gib eine Zeit an.'));
    if (Z.an && Z.grenze && !(num(Z.groesse, 0) >= 1)) err(tr('Zeitlimit'), tr('Sudden Death: Die Zielgröße der Grenze fehlt.'));
    if (sp.schutzzeit.an && !(num(sp.schutzzeit.sekunden, 0) > 0)) err(tr('Schutzzeit'), tr('Gib eine Dauer an.'));
    if (sp.schutzzeit.an && sp.regeln.an && sp.regeln.werte.pvp === 'aus') warn(tr('Schutzzeit'), tr('PvP ist in den Spielregeln ganz aus – die Schutzzeit ändert daran nichts.'));
    const A = sp.anzeige;
    for (const slot of [A.seitenleiste, A.liste]) {
        if (slot === 'leben' && !S.an) warn(tr('Anzeige'), tr('„Leben“ gibt es nur mit eingeschalteter Siegbedingung.'));
        if (slot === 'punkte' && sp.runde.modus !== 'serie') warn(tr('Anzeige'), tr('„Punkte“ gibt es nur bei einer Serie.'));
        if (slot === 'uebrig' && sp.modus.modus !== 'teams') warn(tr('Anzeige'), tr('„Übrige Spieler je Team“ gibt es nur im Spielmodus „Teams“.'));
    }
    const K = sp.kills;
    if (K.an) [...K.items, ...K.kopfgeldItems].forEach(x => { if (!availIn('items', x.item.id)) err(tr('Kills'), tr`„${itemName(x.item.id)}“ gibt es ${missingIn('items', x.item.id)}.`); });
    if (sp.ortung.art === 'kompass' && !availIn('items', 'compass')) err(tr('Ortung'), tr('Kompass fehlt.'));
    sp.verboten.items.forEach(id => { if (!ITEMS.has(strip(id))) warn(tr('Verbotene Items'), tr`„${id}“ ist kein bekanntes Item.`); });
    const ST = sp.start;
    if (ST.an) {
        const plat = blockById(ST.plattformen);
        if (!plat || plat.typ !== 'plattformen') err(tr('Startpaket'), tr('Wähle die Startplattformen (Baustein „Startplattformen“).'));
        if (!vAtLeast('1.21.11')) err(tr('Startpaket'), tr`Gleiter und Landung brauchen Minecraft 1.21.11 oder neuer – gewählt ist ${versionLabel()}.`);
        if (sp.schutzzeit.an) warn(tr('Startpaket'), tr('Die Schutzzeit läuft zusätzlich ab Rundenstart – das Startpaket schaltet PvP selbst erst nach der Landung ein.'));
        if (ST.gleiter && !ST.kitNachLandung && sp.kits.some(k => k.items.some(x => x.slot === 'chest')))
            warn(tr('Startpaket'), tr('Ein Kit legt etwas in den Brust-Platz, bevor geflogen wird – der Gleiter ersetzt es. Stell „Kit nach der Landung“ ein.'));
        if (sp.regeln.an && sp.regeln.werte.pvp === 'aus') warn(tr('Startpaket'), tr('PvP ist in den Spielregeln ganz aus – das Startpaket schaltet es nicht ein.'));
        if (plat && blocksInRegeln().has(plat.id)) warn(tr('Startpaket'), tr`Die Startplattformen „${plat.name}“ stehen auch in einer Regel – die Spieler werden zweimal verteilt.`);
    }
    if (sp.lobby.an) {
        if (!sp.lobby.punkt) err(tr('Lobby'), tr('Der Lobby-Punkt fehlt – setze ihn in den Spiel-Einstellungen oder auf der Karte.'));
        if (!(num(sp.lobby.min, 0) >= 1)) err(tr('Lobby'), tr('Gib an, ab wie vielen Spielern gestartet wird.'));
        const w = sp.kits.filter(k => k.waehlbar);
        if (w.length === 1) warn(tr('Lobby'), tr('Nur ein Kit ist wählbar – es gibt nichts auszuwählen.'));
        if (w.some(k => k.fuer)) warn(tr('Lobby'), tr('Ein wählbares Kit gilt nur für ein Team – Spieler anderer Teams, die es wählen, bekommen es nicht.'));
    }
}

/* ---------- Datapack ---------- */
DATAPACK_PARTS.push(rt => {
    if (!datapackSupported() || !state.spiel) return;
    const before = rt.problems.filter(p => p[0] === 'err').length;
    checkSpiel(rt.problems);
    if (rt.problems.filter(p => p[0] === 'err').length > before) return;
    const sp = state.spiel;
    const add = (path, what, lines) => rt.add(fnPath(`spiel/${path}`), fnHeader(tr`Spiel-Einstellungen: ${what}`) + fnBody(lines));
    const call = path => `function ${fnId('spiel/' + path)}`;
    // Reihenfolge beim Start: Regeln (Spieler zurücksetzen) → Teams → Runde → Kits → Sieg
    if (sp.regeln.an) { SPIEL_WRITERS.regeln(rt, sp.regeln, add); rt.hook.los.push(call('regeln')); }
    SPIEL_WRITERS.teams(rt, sp.modus, add); rt.hook.los.push(call('teams'));
    if (sp.runde.modus === 'serie') { SPIEL_WRITERS.runde(rt, sp.runde, add); rt.hook.los.push(call('runde')); }
    // mit Startpaket („Kit nach der Landung“) gibt es das Kit erst bei der Landung
    const kitBeimStart = !(sp.start.an && sp.start.kitNachLandung);
    sp.kits.forEach((k, i) => { SPIEL_WRITERS.kit(rt, k, add, i + 1); if (kitBeimStart && kitZumStart(k)) rt.hook.los.push(call(`kit_${i + 1}`)); });
    if (sp.sieg.an) { SPIEL_WRITERS.sieg(rt, sp.sieg, add); rt.hook.los.push(call('sieg/start')); }
    for (const key of ['schutzzeit', 'zeitlimit', 'anzeige', 'kills', 'ortung', 'verboten', 'start']) SPIEL_WRITERS[key](rt, sp[key], add);
    if (sp.lobby.an) SPIEL_WRITERS.lobby(rt, sp.lobby);
});

// Kits, die Spieler in der Lobby wählen ([kit, Nummer]) – nur mit eingeschalteter Lobby
const lobbyKits = () => (state.spiel.lobby?.an ? state.spiel.kits.map((k, i) => [k, i + 1]).filter(([k]) => k.waehlbar) : []);
// Auswahl als Fenster: Dialoge gibt es ab 1.21.6, davor bleibt es beim Chat
const kitFensterAn = () => !!state.spiel.lobby?.kitFenster && vAtLeast('1.21.6') && lobbyKits().length > 0;
const kitName = (k, n) => pick(k.titel) || L(`Kit ${n}`, `Kit ${n}`);
// Bedingung „hat dieses Kit gewählt“ vor einem Befehl (leer, wenn das Kit nicht wählbar ist)
// Item in der Schnellleiste, das die Kitwahl öffnet (Rechtsklick)
const kitItemAn = () => !!state.spiel.lobby?.kitItem && lobbyKits().length > 0;
const kitWahlIf = (k, n) => (k.waehlbar && state.spiel.lobby?.an ? `if score @s ${dpObj('kit')} matches ${n} ` : '');

const SPIEL_WRITERS = {
    /* ---------- Spielmodus und Teams ---------- */
    teams(rt, b, add) {
        if (b.modus !== 'teams') { add('teams', tr('Jeder gegen jeden'), [tellAll(L('Jeder gegen jeden!', 'Free for all!'), 'gold')]); return; }
        const max = isNum(b.maxGroesse) && N(b.maxGroesse) > 0 ? Math.round(N(b.maxGroesse)) : 2147483647;
        const T = b.teams.map(t => ({ t, id: teamId(b, t), sc: sc(`team.${t.id}`) }));
        add('teams', tr('Teams anlegen und Spieler zuteilen'), [
            T.map(({ t, id }) => [
                `team add ${id} ${textComp(pick(t.name) || t.id, t.farbe)}`,
                `team modify ${id} color ${t.farbe}`,
                `team modify ${id} friendlyFire ${b.freundbeschuss ? 'true' : 'false'}`,
                `team modify ${id} seeFriendlyInvisibles ${b.unsichtbareSehen ? 'true' : 'false'}`,
                `team modify ${id} nametagVisibility ${b.namensschild || 'always'}`,
                `team modify ${id} collisionRule ${b.kollision || 'always'}`,
                b.praefix ? `team modify ${id} prefix ${textComp(`[${pick(t.name) || t.id}] `, t.farbe)}` : null
            ]),
            // zufällig: alle neu verteilen · per Befehl: wer schon in einem Team ist, bleibt dort
            b.aufteilung === 'zufall' ? T.map(({ id }) => `team empty ${id}`) : null,
            `execute as ${dpPlayers(',sort=random')} at @s run ${fnIdCall('spiel/teams/zuteilen')}`,
            T.map(({ t, id }) => `tellraw @a[team=${id}] [${chatPrefix()},${textComp(L('Du spielst im Team ', 'You are in team '), 'yellow')},${textComp(pick(t.name) || t.id, t.farbe, ',bold:true')}]`)
        ]);
        add('teams/zuteilen', tr('Spieler dem kleinsten Team zuteilen (wer schon ein Team hat, bleibt)'), [
            T.map(({ id }) => `execute if entity @s[team=${id}] run return 0`),
            T.map(({ id, sc: s }) => `execute store result score ${s} if entity @a[team=${id}]`),
            `scoreboard players set ${sc('min')} 2147483647`,
            T.map(({ sc: s }) => `execute if score ${s} matches ..${max - 1} run scoreboard players operation ${sc('min')} < ${s}`),
            T.map(({ id, sc: s }) => `execute if score ${s} matches ..${max - 1} if score ${s} = ${sc('min')} run return run team join ${id} @s`),
            // alle Teams voll
            `gamemode spectator @s`,
            `scoreboard players set @s ${dpObj('s')} 3`,
            tellAll(L('Alle Teams sind voll – du schaust zu.', 'All teams are full – you are spectating.'), 'red', '@s')
        ]);
        rt.hook.endgueltig.push(...T.map(({ id }) => `team remove ${id}`));
    },

    /* ---------- Rundenmodus (Serie) ---------- */
    runde(rt, b, add) {
        const ns = dpNamespace();
        const PU = dpObj('punkte'), KI = dpObj('rkills');
        const p = b.punkte;
        const anzahl = Math.max(1, Math.round(num(b.anzahl, 3)));
        rt.hook.objectives.push(`scoreboard objectives add ${PU} dummy ${textComp(L('Punkte', 'Points'), 'gold')}`, `scoreboard objectives add ${KI} playerKillCount`);
        add('runde', tr('Serie einstellen'), [
            `scoreboard players set ${sc('serie')} 1`,
            `scoreboard players set ${sc('serie_max')} ${anzahl}`,
            `scoreboard players set ${sc('p_sieg')} ${Math.round(num(p.sieg, 0))}`,
            `scoreboard players set ${sc('p_kill')} ${Math.round(num(p.kill, 0))}`,
            `scoreboard players set ${sc('p_ueberleben')} ${Math.round(num(p.ueberleben, 0))}`,
            // erste Runde der Serie: Punkte auf 0
            `execute if score ${sc('runde')} matches ..1 run scoreboard players reset * ${PU}`,
            `scoreboard players add ${dpPlayers()} ${PU} 0`,
            `scoreboard players reset * ${KI}`,
            state.spiel.anzeige.seitenleiste ? null : `scoreboard objectives setdisplay sidebar ${PU}`,
            `tellraw @a [${chatPrefix()},${textComp(L('Runde ', 'Round '), 'gold')},{score:{name:"#runde",objective:"${dpObj()}"},color:"gold"},${textComp(L(' von ', ' of ') + anzahl, 'gold')}]`
        ]);
        if (num(p.kill, 0)) {
            rt.hook.takt.push(`execute as @a[scores={${KI}=1..}] run ${fnIdCall('spiel/runde/kills')}`);
            add('runde/kills', tr('Punkte für Kills'), [
                `scoreboard players operation ${sc('k')} = @s ${KI}`,
                `scoreboard players operation ${sc('k')} *= ${sc('p_kill')}`,
                `scoreboard players operation @s ${PU} += ${sc('k')}`,
                `scoreboard players reset @s ${KI}`
            ]);
        }
        const pause = Math.max(1, Math.round(num(b.pause, 30)));
        rt.hook.rundenende.push(`execute if score ${sc('serie')} matches 1 if score ${sc('runde')} < ${sc('serie_max')} run return run ${fnIdCall('spiel/runde/naechste')}`,
            `execute if score ${sc('serie')} matches 1 run ${fnIdCall('spiel/runde/gesamtsieger')}`);
        add('runde/naechste', tr('Nächste Runde der Serie nach der Pause'), [
            `function ${fnId('intern/aufraeumen')}`,
            tellAll(L(`Nächste Runde in ${pause} Sekunden …`, `Next round in ${pause} seconds …`), 'gold'),
            `schedule function ${fnId('start')} ${pause}s replace`
        ]);
        add('runde/gesamtsieger', tr('Serie vorbei: Gesamtsieger ansagen'), [
            `scoreboard players set ${sc('max')} -2147483648`,
            `scoreboard players operation ${sc('max')} > @a ${PU}`,
            `execute as @a if score @s ${PU} = ${sc('max')} run tag @s add ${ns}_gesamtsieger`,
            `title @a title ${textComp(L('Gesamtsieg', 'Overall winner'), 'gold', ',bold:true')}`,
            `title @a subtitle [{selector:"@a[tag=${ns}_gesamtsieger]",color:"yellow"},${textComp(' – ', 'gray')},{score:{name:"#max",objective:"${dpObj()}"},color:"yellow"},${textComp(L(' Punkte', ' points'), 'yellow')}]`,
            `tellraw @a [${chatPrefix()},${textComp(L('Gesamtsieg: ', 'Overall winner: '), 'gold')},{selector:"@a[tag=${ns}_gesamtsieger]"}]`,
            `tag @a remove ${ns}_gesamtsieger`,
            `scoreboard players set ${sc('serie')} 0`
        ]);
        rt.hook.schedules.push('start');
        rt.hook.endgueltig.push(`scoreboard players set ${sc('serie')} 0`);
    },

    /* ---------- Startausrüstung ---------- */
    kit(rt, b, add, n) {
        const geben = [
            b.leeren ? 'clear @s' : null,
            b.items.filter(x => x.item?.id && availIn('items', x.item.id)).map(x => {
                const c = Math.max(1, Math.round(num(x.item.count, 1)));
                if (x.slot === 'auto') return `give @s ${itemArg(x.item)}${c !== 1 ? ' ' + c : ''}`;
                return `item replace entity @s ${SLOT_CMD[x.slot] || x.slot} with ${itemArg(x.item)}${c !== 1 ? ' ' + c : ''}`;
            }),
            b.effekte.filter(e => e.id).map(e => effectCmd('@s', e))
        ];
        add(`kit_${n}/geben`, tr`Kit ${n} an einen Spieler geben (@s)`, geben);
        add(`kit_${n}`, tr`Kit ${n} an alle geben`, [`execute as ${targetSel(b.fuer)} ${kitWahlIf(b, n)}run ${fnIdCall(`spiel/kit_${n}/geben`)}`]);
    },

    /* ---------- Spielregeln, Schwierigkeit, Hunger ---------- */
    regeln(rt, b, add) {
        const ns = dpNamespace();
        const set = [], save = [], restore = [];
        const rule = (key, an) => {
            const name = DP_VERSION.gamerule(key);
            if (!name) return;
            const mem = sc(`gr.${key}`);
            save.push(`execute store result score ${mem} run gamerule ${name}`);
            set.push(`gamerule ${name} ${DP_VERSION.regelWert(key, an)}`);
            if (GAMERULES[key].zahl && vAtLeast('1.21.11')) {
                restore.push(`execute store result storage ${ns}:tmp v int 1 run scoreboard players get ${mem}`, `${fnIdCall(`spiel/regeln/gr_${key}`)} with storage ${ns}:tmp`);
                add(`regeln/gr_${key}`, tr`Regel ${name} zurücksetzen`, [`$gamerule ${name} $(v)`]);
            } else {
                restore.push(`execute if score ${mem} matches 1.. run gamerule ${name} true`, `execute if score ${mem} matches ..0 run gamerule ${name} false`);
            }
        };
        for (const [key, v] of Object.entries(b.werte)) if ((v === 'an' || v === 'aus') && !(key === 'zeit' && b.tageszeit)) rule(key, v === 'an');
        if (b.tageszeit === 'fest') { rule('zeit', false); set.push(`time set ${Math.round(num(b.zeit, 6000))}`); }
        // Uhrzeit nur zum Start: danach läuft der Tag weiter (auch wenn er vorher angehalten war)
        if (b.tageszeit === 'start') { rule('zeit', true); set.push(`time set ${Math.round(num(b.zeit, 0))}`); }
        if (b.wetter === 'klar') { rule('wetter', false); set.push('weather clear'); }
        if (b.schwierigkeit) {
            save.push(`execute store result score ${sc('diff')} run difficulty`);
            set.push(`difficulty ${b.schwierigkeit}`);
            restore.push(...['peaceful', 'easy', 'normal', 'hard'].map((d, i) => `execute if score ${sc('diff')} matches ${i} run difficulty ${d}`));
        }
        const reset = b.spielerReset ? [
            'effect clear @a',
            'effect give @a minecraft:instant_health 1 20 true',
            'effect give @a minecraft:saturation 1 20 true',
            'execute as @a run attribute @s minecraft:movement_speed modifier remove ' + ns + ':festhalten',
            b.spielmodus ? `gamemode ${b.spielmodus} ${dpPlayers()}` : `gamemode survival ${dpPlayers(',gamemode=spectator')}`
        ] : (b.spielmodus ? [`gamemode ${b.spielmodus} ${dpPlayers()}`] : []);
        add('regeln', tr('Spielregeln setzen'), [
            b.zuruecksetzen ? `execute unless score ${sc('gr.gemerkt')} matches 1 run ${fnIdCall('spiel/regeln/merken')}` : null,
            set, reset
        ]);
        if (b.zuruecksetzen) {
            add('regeln/merken', tr('Werte von vor der Runde merken'), [save, `scoreboard players set ${sc('gr.gemerkt')} 1`]);
            rt.hook.stop.push(`execute if score ${sc('gr.gemerkt')} matches 1 run ${fnIdCall('spiel/regeln/zurueck')}`);
            add('regeln/zurueck', tr('Spielregeln wie vor der Runde'), [restore, `scoreboard players set ${sc('gr.gemerkt')} 0`]);
        }
        // Hunger aus: dauerhaft satt
        if (!b.hunger) {
            rt.hook.takt.push(`effect give ${dpPlayers()} minecraft:saturation infinite 0 true`);
            rt.hook.stop.push('effect clear @a minecraft:saturation');
        }
    },

    /* ---------- Leben, Respawn, Sieg ---------- */
    sieg(rt, b, add) {
        const ns = dpNamespace();
        const sp = state.spiel;
        const S = dpObj('s'), LE = dpObj('leben'), TO = dpObj('tode'), PU = dpObj('punkte');
        const leben = Math.max(1, Math.round(num(b.leben, 1)));
        const teams = b.art === 'team' ? allTeams() : [];
        const plat = blockById(b.plattformen);
        const serie = sp.runde.modus === 'serie';
        rt.hook.objectives.push(`scoreboard objectives add ${LE} dummy ${textComp(L('Leben', 'Lives'), 'red')}`, `scoreboard objectives add ${TO} deathCount`);
        /* Wer die Runde verlässt: Befehle erreichen Offline-Spieler nicht, ihre Scores aber schon („*“). Je Spieler zwei Zähler
         * (bei Teams je Team): online und im Spiel N bzw. N−1, offline zählen beide jeden Takt eins herunter bis 0. Die Summe des
         * einen minus die des anderen ist die Zahl der Spieler, die noch zählen – online oder offline mit laufender Frist.
         * „Platz bleibt frei“: die Zähler laufen nicht ab. Wer nach Ablauf zurückkommt (Zähler 0, Status „spielt“), scheidet aus. */
        const frei = b.offline === 'frei';
        const OFF_N = Math.max(1, Math.round(SPIEL_TICKS(Math.max(1, num(b.offlineSek, 60))) / TAKT));
        const zaehler = [{ g: dpObj('og'), g2: dpObj('og2'), sel: '' }, ...teams.map(({ b: mb, t }) => ({ g: dpObj('og.' + t.id), g2: dpObj('og2.' + t.id), sel: `,team=${teamId(mb, t)}`, t }))];
        zaehler.forEach(z => rt.hook.objectives.push(`scoreboard objectives add ${z.g} dummy`, `scoreboard objectives add ${z.g2} dummy`));
        const offlineStart = zaehler.map(z => [`scoreboard players reset * ${z.g}`, `scoreboard players reset * ${z.g2}`,
            `scoreboard players set ${dpPlayers(z.sel)} ${z.g} ${OFF_N}`, `scoreboard players set ${dpPlayers(z.sel)} ${z.g2} ${OFF_N - 1}`]);
        add('sieg/offline', tr('Spieler zählen – auch die, die gerade offline sind'), [
            frei ? null : `execute as @a[scores={${S}=1,${dpObj('og')}=0}] run ${fnIdCall('spiel/sieg/zu_lange_weg')}`,
            zaehler.map(z => [
                frei ? null : [`scoreboard players remove * ${z.g} 1`, `scoreboard players remove * ${z.g2} 1`,
                    `scoreboard players operation * ${z.g} > ${sc('null')}`, `scoreboard players operation * ${z.g2} > ${sc('null')}`],
                `scoreboard players set ${dpPlayers(z.sel)} ${z.g} ${OFF_N}`, `scoreboard players set ${dpPlayers(z.sel)} ${z.g2} ${OFF_N - 1}`,
                `scoreboard players set @a[scores={${S}=2..}${z.sel}] ${z.g} 0`, `scoreboard players set @a[scores={${S}=2..}${z.sel}] ${z.g2} 0`,
                `scoreboard players set ${sc(z.t ? 'st.' + z.t.id : 'lebend_n')} 0`,
                `scoreboard players operation ${sc(z.t ? 'st.' + z.t.id : 'lebend_n')} += * ${z.g}`,
                `scoreboard players operation ${sc(z.t ? 'st.' + z.t.id : 'lebend_n')} -= * ${z.g2}`])
        ]);
        if (!frei) add('sieg/zu_lange_weg', tr('Zu lange offline: ausgeschieden'), [
            `scoreboard players set @s ${S} 2`,
            `gamemode spectator @s`,
            `tellraw @a [${chatPrefix()},{selector:"@s",color:"red"},${textComp(L(' war zu lange weg und ist ausgeschieden.', ' was away too long and has been eliminated.'), 'gray')}]`
        ]);
        rt.hook.objectives.push(`scoreboard players set ${sc('null')} 0`);
        add('sieg/start', tr('Siegprüfung einschalten'), [
            `scoreboard players set ${dpPlayers()} ${LE} ${leben}`,
            `scoreboard players reset * ${TO}`,
            b.art === 'team'
                ? [teams.map(({ b: mb, t }) => `execute store result score ${sc('st.' + t.id)} if entity ${dpPlayers(`,team=${teamId(mb, t)}`)}`),
                    `scoreboard players set ${sc('start_n')} 0`,
                    teams.map(({ t }) => `execute if score ${sc('st.' + t.id)} matches 1.. run scoreboard players add ${sc('start_n')} 1`)]
                : `execute store result score ${sc('start_n')} if entity ${dpPlayers()}`,
            offlineStart,
            `scoreboard players set ${sc('sieg_aktiv')} 1`
        ]);
        rt.hook.los.push(`scoreboard players set ${sc('sieg_aktiv')} 0`);
        rt.hook.takt.push(`execute if score ${sc('sieg_aktiv')} matches 1 as ${dpPlayers('', `${TO}=1..`)} run ${fnIdCall('spiel/sieg/tod')}`,
            `execute as @e[type=minecraft:player,tag=${ns}_tot] run ${fnIdCall('spiel/sieg/respawn')}`);
        const survive = serie ? [`execute as ${dpPlayers()} run scoreboard players operation @s ${PU} += ${sc('p_ueberleben')}`] : [];
        add('sieg/tod', tr('Ein Spieler ist gestorben'), [
            `scoreboard players reset @s ${TO}`,
            // von einem Spieler getötet: sofort raus, egal wie viele Leben noch da sind (Ursache: datapack/tode.js)
            siegNachUrsache() ? `execute if score @s ${dpObj('durch')} matches 1 run return run ${fnIdCall('spiel/sieg/raus')}` : null,
            `scoreboard players remove @s ${LE} 1`,
            `execute if score @s ${LE} matches 1.. run tag @s add ${ns}_tot`,
            `execute if score @s ${LE} matches 1.. run tellraw @s [${chatPrefix()},${textComp(L('Du hast noch ', 'Lives left: '), 'yellow')},{score:{name:"@s",objective:"${LE}"},color:"red"},${textComp(L(' Leben.', ''), 'yellow')}]`,
            `execute if score @s ${LE} matches 1.. run return 0`,
            fnIdCall('spiel/sieg/raus')
        ]);
        add('sieg/raus', tr('Ein Spieler (@s) ist ausgeschieden'), [
            `scoreboard players set @s ${LE} 0`,
            `tag @s remove ${ns}_tot`,
            `scoreboard players set @s ${S} 2`,
            `gamemode spectator @s`,
            `tellraw @a [${chatPrefix()},{selector:"@s",color:"red"},${textComp(L(' ist ausgeschieden.', ' has been eliminated.'), 'gray')}]`,
            survive
        ]);
        // Regel „Leben ändern“ für alle: gilt auch für Spieler, die gerade offline sind oder erst später dazukommen
        if (lebenFuerAlle()) {
            const NR = dpObj('leben_nr');
            rt.hook.objectives.push(`scoreboard objectives add ${NR} dummy`);
            rt.hook.los.push(`scoreboard players set ${sc('leben_nr')} 0`, `scoreboard players reset * ${NR}`);
            rt.hook.takt.push(`execute if score ${sc('leben_nr')} matches 1.. run ${fnIdCall('spiel/sieg/leben_soll')}`);
            add('sieg/leben_soll', tr('Leben für alle setzen, die die neue Zahl noch nicht haben'), [
                `execute as ${dpPlayers()} unless score @s ${NR} = ${sc('leben_nr')} run scoreboard players operation @s ${LE} = ${sc('leben_soll')}`,
                `scoreboard players operation ${dpPlayers()} ${NR} = ${sc('leben_nr')}`
            ]);
        }
        const schutz = Math.max(0, Math.round(num(b.schutzRespawn, 0)));
        add('sieg/respawn', tr('Nach dem Respawn: Plattform, Kit, Schutz'), [
            `tag @s remove ${ns}_tot`,
            b.respawn !== 'welt' && plat ? `function ${fnId(`bausteine/${plat.id}/platzieren`)}` : null,
            kitCalls(kitZumRespawn),
            sp.ortung.art === 'kompass' ? fnIdCall('spiel/kompass/geben') : null,
            schutz ? [`effect give @s minecraft:resistance ${schutz} 4 true`, `effect give @s minecraft:glowing ${schutz} 0 true`,
                `title @s actionbar ${textComp(L(`${schutz} Sekunden Schutz`, `${schutz} seconds of protection`), 'aqua')}`] : null
        ]);
        // Sieg prüfen
        const winners = b.art === 'team' ? null : `@a[scores={${S}=1}]`;
        const ansage = pick(b.ansage) || '{sieger}';
        const announce = (name, color) => {
            const comp = textWith(ansage, 'gold', true, { sieger: st => (name ? textComp(name, color, ',bold:true') : `{selector:${JSON.stringify(winners)}${st}}`) });
            return [`title @a title ${comp}`, `tellraw @a [${chatPrefix()},${comp}]`, 'execute as @a at @s run playsound minecraft:ui.toast.challenge_complete master @s ~ ~ ~ 1 1'];
        };
        const pointsWin = serie ? sel => `execute as ${sel} run scoreboard players operation @s ${PU} += ${sc('p_sieg')}` : () => null;
        const end = [`scoreboard players set ${sc('sieg_aktiv')} 0`, dpEvent(rt, 'sieg'), `schedule function ${fnId('intern/rundenende')} ${Math.max(1, Math.round(num(b.feiern, 10)))}s replace`];
        if (b.art === 'team') {
            rt.hook.takt.push(`execute if score ${sc('sieg_aktiv')} matches 1 run ${fnIdCall('spiel/sieg/pruefen')}`);
            add('sieg/pruefen', tr('Ist nur noch ein Team übrig?'), [
                fnIdCall('spiel/sieg/offline'),
                `scoreboard players set ${sc('teams_da')} 0`,
                teams.map(({ t }) => `execute if score ${sc('st.' + t.id)} matches 1.. run scoreboard players add ${sc('teams_da')} 1`),
                `execute if score ${sc('start_n')} matches 2.. if score ${sc('teams_da')} matches ..1 run ${fnIdCall('spiel/sieg/gewonnen')}`
            ]);
            add('sieg/gewonnen', tr('Ein Team hat gewonnen'), [
                teams.map(({ t }) => `execute if score ${sc('st.' + t.id)} matches 1.. run ${fnIdCall(`spiel/sieg/team_${t.id}`)}`),
                `execute if score ${sc('teams_da')} matches 0 run title @a title ${textComp(L('Unentschieden', 'Draw'), 'gray', ',bold:true')}`,
                end
            ]);
            teams.forEach(({ b: mb, t }) => add(`sieg/team_${t.id}`, tr`Team ${t.id} hat gewonnen`, [
                announce(pick(t.name) || t.id, t.farbe), pointsWin(`@a[team=${teamId(mb, t)},scores={${S}=1..2}]`)]));
        } else {
            rt.hook.takt.push(`execute if score ${sc('sieg_aktiv')} matches 1 run ${fnIdCall('spiel/sieg/offline')}`,
                `execute if score ${sc('sieg_aktiv')} matches 1 if score ${sc('start_n')} matches 2.. if score ${sc('lebend_n')} matches ..1 run ${fnIdCall('spiel/sieg/gewonnen')}`);
            add('sieg/gewonnen', tr('Ein Spieler hat gewonnen'), [
                `execute if score ${sc('lebend_n')} matches 1 run ${fnIdCall('spiel/sieg/ansage')}`,
                `execute if score ${sc('lebend_n')} matches 0 run title @a title ${textComp(L('Unentschieden', 'Draw'), 'gray', ',bold:true')}`,
                pointsWin(dpPlayers()),
                end
            ]);
            add('sieg/ansage', tr('Sieger ansagen'), announce(null));
        }
        // Wer während der Runde dazukommt
        rt.hook.nachzuegler.push(...(b.nachzuegler === 'mitspielen' ? [
            `scoreboard players set @s ${S} 1`,
            `execute if score ${sc('sieg_aktiv')} matches 1 run scoreboard players set @s ${LE} ${leben}`,
            sp.modus.modus === 'teams' ? fnIdCall('spiel/teams/zuteilen') : null,
            plat ? `function ${fnId(`bausteine/${plat.id}/platzieren`)}` : null,
            ...kitCalls(kitZumStart),
            sp.ortung.art === 'kompass' ? fnIdCall('spiel/kompass/geben') : null,
            tellAll(L('Du steigst in die laufende Runde ein.', 'You join the running round.'), 'yellow', '@s')
        ].filter(Boolean) : [
            `scoreboard players set @s ${S} 3`,
            `gamemode spectator @s`,
            tellAll(L('Eine Runde läuft – du schaust bis zur nächsten zu.', 'A round is running – you are spectating until the next one.'), 'yellow', '@s')
        ]));
        rt.hook.schedules.push('intern/rundenende');
        rt.hook.stop.push(`tag @a remove ${ns}_tot`, `scoreboard players set ${sc('sieg_aktiv')} 0`);
    },

    /* ---------- Schutzzeit (PvP später) ---------- */
    schutzzeit(rt, z, add) {
        if (!z.an) return;
        const sek = Math.max(1, Math.round(num(z.sekunden, 120)));
        const pvp = DP_VERSION.gamerule('pvp');
        const zeit = sek >= 120 && sek % 60 === 0 ? L(`${sek / 60} Minuten`, `${sek / 60} minutes`) : L(`${sek} Sekunden`, `${sek} seconds`);
        const regelnPvp = state.spiel.regeln.an ? state.spiel.regeln.werte.pvp : '';
        add('schutzzeit', tr('Schutzzeit beginnt'), [
            pvp ? [`execute store result score ${sc('pvp_vorher')} run gamerule ${pvp}`, `gamerule ${pvp} false`]
                // vor 1.21.9 gibt es die Regel nicht: Widerstand V schützt vor jedem Schaden
                : `effect give ${dpPlayers()} minecraft:resistance ${sek} 4 true`,
            tellAll(L(`Schutzzeit: ${zeit} lang kein PvP.`, `Grace period: no PvP for ${zeit}.`), 'aqua')
        ]);
        add('schutzzeit_ende', tr('Schutzzeit vorbei'), [
            pvp && regelnPvp !== 'aus' ? `gamerule ${pvp} true` : null,
            `title @a title ${textComp(L('PvP an!', 'PvP on!'), 'red', ',bold:true')}`,
            'execute as @a at @s run playsound minecraft:entity.ender_dragon.growl master @s ~ ~ ~ 0.6 1.2'
        ]);
        rt.hook.los.push(fnIdCall('spiel/schutzzeit'));
        rt.hook.takt.push(`execute if score ${sc('zeit')} matches ${SPIEL_TICKS(sek)} run ${fnIdCall('spiel/schutzzeit_ende')}`);
        // Regel nach der Runde wie vorher (sofern die Spielregeln sie nicht selbst zurücksetzen)
        if (pvp && !(regelnPvp && state.spiel.regeln.zuruecksetzen)) {
            rt.hook.stop.push(`execute if score ${sc('pvp_vorher')} matches 1.. run gamerule ${pvp} true`, `execute if score ${sc('pvp_vorher')} matches 0 run gamerule ${pvp} false`);
        }
    },

    /* ---------- Zeitlimit und Sudden Death ---------- */
    zeitlimit(rt, z, add) {
        const A = state.spiel.anzeige;
        if (!z.an) return;
        const ns = dpNamespace();
        const ticks = SPIEL_TICKS(num(z.minuten, 15) * 60);
        const S = dpObj('s'), KO = dpObj('zkills');
        const feiern = Math.max(1, Math.round(num(state.spiel.sieg.feiern, 10)));
        const endRound = [`scoreboard players set ${sc('sieg_aktiv')} 0`, `scoreboard players set ${sc('zl_aktiv')} 0`, `schedule function ${fnId('intern/rundenende')} ${feiern}s replace`];
        rt.hook.los.push(`scoreboard players set ${sc('zl_aktiv')} 1`);
        dpEvent(rt, 'sieg', [`scoreboard players set ${sc('zl_aktiv')} 0`]);
        rt.hook.takt.push(`execute if score ${sc('zl_aktiv')} matches 1 if score ${sc('zeit')} matches ${ticks} run ${fnIdCall('spiel/zeitlimit')}`);
        rt.hook.schedules.push('intern/rundenende');
        // Bossbar mit Restzeit
        if (A.bossbarZeit) {
            const bb = `${ns}:zeit`;
            rt.hook.los.push(`bossbar remove ${bb}`, `bossbar add ${bb} ${textComp(L('Restzeit', 'Time left'))}`, `bossbar set ${bb} color yellow`,
                `bossbar set ${bb} max ${Math.round(ticks / 20)}`, `bossbar set ${bb} players @a`);
            rt.hook.takt.push(`execute if score ${sc('zl_aktiv')} matches 1 run ${fnIdCall('spiel/zeitlimit/anzeige')}`);
            add('zeitlimit/anzeige', tr('Bossbar: Restzeit'), [
                `scoreboard players set ${sc('rest')} ${ticks}`,
                `scoreboard players operation ${sc('rest')} -= ${sc('zeit')}`,
                `scoreboard players set ${sc('zwanzig')} 20`,
                `scoreboard players operation ${sc('rest')} /= ${sc('zwanzig')}`,
                `execute store result bossbar ${bb} value run scoreboard players get ${sc('rest')}`,
                // angefangene Minuten aufrunden (4:58 → „5 Min.“)
                `scoreboard players operation ${sc('rest_min')} = ${sc('rest')}`,
                `scoreboard players add ${sc('rest_min')} 59`,
                `scoreboard players set ${sc('sechzig')} 60`,
                `scoreboard players operation ${sc('rest_min')} /= ${sc('sechzig')}`,
                `execute if score ${sc('rest')} matches 60.. run bossbar set ${bb} name [${textComp(L('Restzeit: ', 'Time left: '))},{score:{name:"#rest_min",objective:"${dpObj()}"}},${textComp(L(' Min.', ' min'))}]`,
                `execute if score ${sc('rest')} matches ..59 run bossbar set ${bb} name [${textComp(L('Restzeit: ', 'Time left: '), 'red')},{score:{name:"#rest",objective:"${dpObj()}"},color:"red"},${textComp(L(' Sek.', ' s'), 'red')}]`
            ]);
            rt.hook.stop.push(`bossbar remove ${bb}`);
            dpEvent(rt, 'sieg', [`bossbar set ${bb} visible false`]);
        }
        const title = (t, c) => `title @a title ${textComp(t, c, ',bold:true')}`;
        if (z.ende === 'unentschieden') {
            add('zeitlimit', tr('Zeit abgelaufen: unentschieden'), [title(L('Zeit abgelaufen', 'Time is up'), 'gold'),
                `title @a subtitle ${textComp(L('Unentschieden', 'Draw'), 'gray')}`, endRound]);
            return;
        }
        if (z.ende === 'kills') {
            // Sieger nach Kills in dieser Runde (bei Teams: Summe je Team)
            rt.hook.objectives.push(`scoreboard objectives add ${KO} playerKillCount`);
            rt.hook.los.push(`scoreboard players reset * ${KO}`);
            const teams = spielTeams();
            add('zeitlimit', tr('Zeit abgelaufen: Sieger nach Kills'), [
                title(L('Zeit abgelaufen', 'Time is up'), 'gold'),
                `scoreboard players add @a ${KO} 0`,
                teams.length ? [
                    teams.map(t => [`scoreboard players set ${sc('tk.' + t.id)} 0`, `execute as @a[team=${teamId(null, t)}] run scoreboard players operation ${sc('tk.' + t.id)} += @s ${KO}`]),
                    `scoreboard players set ${sc('max')} -1`,
                    teams.map(t => `scoreboard players operation ${sc('max')} > ${sc('tk.' + t.id)}`),
                    teams.map(t => `execute if score ${sc('tk.' + t.id)} = ${sc('max')} run tellraw @a [${chatPrefix()},${textComp(L('Sieger nach Kills: Team ', 'Winner by kills: team '), 'gold')},${textComp(pick(t.name) || t.id, t.farbe, ',bold:true')},${textComp(' – ', 'gray')},{score:{name:"#max",objective:"${dpObj()}"},color:"yellow"}]`)
                ] : [
                    `scoreboard players set ${sc('max')} -1`,
                    `scoreboard players operation ${sc('max')} > @a[scores={${S}=1..2}] ${KO}`,
                    `execute as @a[scores={${S}=1..2}] if score @s ${KO} = ${sc('max')} run tag @s add ${ns}_zsieger`,
                    `title @a subtitle [{selector:"@a[tag=${ns}_zsieger]",color:"yellow"},${textComp(' – ', 'gray')},{score:{name:"#max",objective:"${dpObj()}"},color:"yellow"},${textComp(' Kills', 'yellow')}]`,
                    `tellraw @a [${chatPrefix()},${textComp(L('Sieger nach Kills: ', 'Winner by kills: '), 'gold')},{selector:"@a[tag=${ns}_zsieger]"}]`,
                    `tag @a remove ${ns}_zsieger`
                ],
                'execute as @a at @s run playsound minecraft:ui.toast.challenge_complete master @s ~ ~ ~ 1 1',
                endRound]);
            return;
        }
        // Sudden Death: die Runde läuft weiter, bis die Siegbedingung greift
        // Dimension der Grenze: eingestellt, sonst wie der Baustein „Weltgrenze“, sonst Oberwelt
        const wbDim = z.grenzeDim || (state.bausteine || []).find(b => b.typ === 'weltgrenze')?.dim || 'minecraft:overworld';
        const wb = c => `execute in ${wbDim} run worldborder ${c}`;
        add('zeitlimit', tr('Zeit abgelaufen: Sudden Death'), [
            title(L('Sudden Death!', 'Sudden death!'), 'dark_red'),
            `title @a subtitle ${textComp([z.leuchten ? L('Alle leuchten', 'Everyone glows') : '', z.grenze ? L('Die Grenze schrumpft', 'The border shrinks') : '', z.keineRegen ? L('Keine Heilung', 'No healing') : ''].filter(Boolean).join(' · '), 'red')}`,
            'execute as @a at @s run playsound minecraft:entity.wither.spawn master @s ~ ~ ~ 0.7 1',
            z.leuchten ? `effect give ${dpPlayers()} minecraft:glowing infinite 0 true` : null,
            z.grenze ? wb(`set ${Math.max(1, num(z.groesse, 50))} ${DP_VERSION.wbZeit(num(z.dauer, 60))}`) : null,
            z.keineRegen && DP_VERSION.gamerule('regen') ? `gamerule ${DP_VERSION.gamerule('regen')} false` : null,
            `scoreboard players set ${sc('zl_aktiv')} 0`,
            state.spiel.sieg.an ? null : tellAll(L('Ohne Siegbedingung endet die Runde erst mit „Runde stoppen“.', 'Without a win condition the round only ends with “stop”.'), 'gray')
        ]);
        if (z.leuchten) rt.hook.stop.push('effect clear @a minecraft:glowing');
        if (z.keineRegen && DP_VERSION.gamerule('regen') && !(state.spiel.regeln.an && state.spiel.regeln.zuruecksetzen && state.spiel.regeln.werte.regen)) {
            rt.hook.stop.push(`gamerule ${DP_VERSION.gamerule('regen')} true`);
        }
    },

    /* ---------- Anzeige: Seitenleiste und Spielerliste ---------- */
    anzeige(rt, a) {
        const objFor = {
            kills: [dpObj('a_kills'), 'playerKillCount', L('Kills', 'Kills'), 'gold'],
            tode: [dpObj('a_tode'), 'deathCount', L('Tode', 'Deaths'), 'red'],
            leben: [dpObj('leben'), null, null],
            punkte: [dpObj('punkte'), null, null],
            uebrig: [dpObj('a_uebrig'), 'dummy', L('Übrig', 'Left'), 'green']
        };
        const used = new Set();
        for (const [slot, val] of [['sidebar', a.seitenleiste], ['list', a.liste]]) {
            const o = objFor[val];
            if (!o) continue;
            if (o[1] && !used.has(val)) {
                used.add(val);
                rt.hook.objectives.push(`scoreboard objectives add ${o[0]} ${o[1]} ${textComp(o[2], o[3])}`);
                if (val !== 'uebrig') rt.hook.los.push(`scoreboard players reset * ${o[0]}`, `scoreboard players add ${dpPlayers()} ${o[0]} 0`);
            }
            rt.hook.los.push(`scoreboard objectives setdisplay ${slot} ${o[0]}`);
            rt.hook.stop.push(`scoreboard objectives setdisplay ${slot}`);
        }
        // Übrige Spieler je Team als Zeilen der Anzeige (Namen der Teams)
        if (used.has('uebrig')) {
            const teams = spielTeams();
            rt.hook.los.push(`scoreboard players reset * ${dpObj('a_uebrig')}`);
            rt.hook.takt.push(...teams.map(t => `execute store result score ${JSON.stringify(pick(t.name) || t.id)} ${dpObj('a_uebrig')} if entity ${dpPlayers(`,team=${teamId(null, t)}`)}`));
        }
    },

    /* ---------- Belohnung für Kills, Kopfgeld ---------- */
    kills(rt, k, add) {
        if (!k.an) return;
        const ns = dpNamespace();
        const KB = dpObj('kb');
        // wie bei Loot-Tables (loot/export.js): ab 26.3 eine Bedingung mit „type“, davor eine Liste mit „condition“
        const adv = (name, predicate, fn) => fortschritt(rt, name, 'minecraft:player_killed_entity', { entity: state.fmt === 'modern'
            ? { type: 'minecraft:entity_properties', entity: 'this', predicate }
            : [{ condition: 'minecraft:entity_properties', entity: 'this', predicate }] }, fn);
        const playerPred = spielerPraedikat;
        adv('kill', playerPred(), 'spiel/kill');
        add('kill', tr('Belohnung für einen Kill (@s = wer getötet hat)'), [
            `advancement revoke @s only ${ns}:kill`,
            `execute unless score ${sc('laeuft')} matches 2 run return 0`,
            k.heilen ? ['effect give @s minecraft:instant_health 1 1 true', 'effect give @s minecraft:saturation 1 4 true'] : null,
            k.items.filter(x => x.item?.id && availIn('items', x.item.id)).map(x => giveItemCmd('@s', x)),
            k.effekte.filter(e => e.id).map(e => effectCmd('@s', e)),
            'playsound minecraft:entity.experience_orb.pickup master @s ~ ~ ~ 1 1'
        ]);
        rt.hook.stop.push(`advancement revoke @a only ${ns}:kill`);
        if (!k.kopfgeld) return;
        // Kopfgeld: wer die meisten Kills hat (mindestens X), wird gesucht – wer ihn erwischt, bekommt mehr
        const tag = `${ns}_gesucht`;
        const ab = Math.max(1, Math.round(num(k.kopfgeldAb, 3)));
        rt.hook.objectives.push(`scoreboard objectives add ${KB} playerKillCount`);
        rt.hook.los.push(`scoreboard players reset * ${KB}`, `tag @a remove ${tag}`);
        adv('kopfgeld', playerPred(`{Tags:["${tag}"]}`), 'spiel/kopfgeld');
        rt.hook.takt.push(fnIdCall('spiel/kopfgeld/pruefen'));
        add('kopfgeld/pruefen', tr('Wer ist gesucht? (meiste Kills)'), [
            `scoreboard players set ${sc('kb_max')} 0`,
            `scoreboard players operation ${sc('kb_max')} > ${dpPlayers()} ${KB}`,
            `execute as @a[tag=${tag}] unless score @s ${KB} = ${sc('kb_max')} run tag @s remove ${tag}`,
            `execute as @a[tag=${tag},scores={${dpObj('s')}=2..}] run tag @s remove ${tag}`,
            `execute if score ${sc('kb_max')} matches ${ab}.. unless entity @a[tag=${tag}] as ${dpPlayers()} if score @s ${KB} = ${sc('kb_max')} run ${fnIdCall('spiel/kopfgeld/neu')}`,
            k.kopfgeldLeuchten ? `effect give @a[tag=${tag}] minecraft:glowing 2 0 true` : null
        ]);
        add('kopfgeld/neu', tr('Neues Kopfgeld ausrufen (@s)'), [
            `tag @s add ${tag}`,
            `tellraw @a [${chatPrefix()},${textComp(L('Kopfgeld auf ', 'Bounty on '), 'gold')},{selector:"@s",color:"red",bold:true},${textComp(L(' – wer ihn erwischt, wird belohnt!', ' – whoever gets them is rewarded!'), 'gold')}]`
        ]);
        add('kopfgeld', tr('Kopfgeld kassiert (@s = wer den Gesuchten getötet hat)'), [
            `advancement revoke @s only ${ns}:kopfgeld`,
            `execute unless score ${sc('laeuft')} matches 2 run return 0`,
            k.kopfgeldItems.filter(x => x.item?.id && availIn('items', x.item.id)).map(x => giveItemCmd('@s', x)),
            `tellraw @a [${chatPrefix()},{selector:"@s",color:"yellow"},${textComp(L(' hat das Kopfgeld kassiert!', ' collected the bounty!'), 'gold')}]`,
            'execute as @a at @s run playsound minecraft:entity.player.levelup master @s ~ ~ ~ 1 1'
        ]);
        rt.hook.stop.push(`tag @a remove ${tag}`, `advancement revoke @a only ${ns}:kopfgeld`);
    },

    /* ---------- Ortung von Gegnern ---------- */
    ortung(rt, o, add) {
        if (!o.art) return;
        const ns = dpNamespace();
        const ab = SPIEL_TICKS(Math.max(0, num(o.ab, 0)) * 60);
        if (o.art === 'leuchten') {
            const alle = SPIEL_TICKS(Math.max(5, num(o.alle, 60)));
            const dauer = Math.max(1, Math.round(num(o.dauer, 5)));
            rt.hook.los.push(`scoreboard players set ${sc('ort')} 0`);
            rt.hook.takt.push(`execute if score ${sc('zeit')} matches ${ab}.. run scoreboard players add ${sc('ort')} ${TAKT}`,
                `execute if score ${sc('ort')} matches ${alle}.. run ${fnIdCall('spiel/ortung')}`);
            add('ortung', tr('Alle Spieler kurz leuchten lassen'), [
                `scoreboard players set ${sc('ort')} 0`,
                `effect give ${dpPlayers()} minecraft:glowing ${dauer} 0 true`,
                `title @a actionbar ${textComp(L('Alle Spieler sind kurz sichtbar!', 'All players are visible for a moment!'), 'yellow')}`
            ]);
            return;
        }
        // Kompass: zeigt auf den nächsten Gegner (Schnellleiste 9), wird im Takt nachgeführt
        const name = L('Gegner-Kompass', 'Enemy compass');
        const item = `minecraft:compass[minecraft:custom_data={${ns}_kompass:1b},minecraft:custom_name=${textComp(name, 'gold', ',italic:false')}]`;
        const has = `items entity @s hotbar.8 minecraft:compass[minecraft:custom_data~{${ns}_kompass:1b}]`;
        add('kompass/geben', tr('Gegner-Kompass geben (@s)'), [`item replace entity @s hotbar.8 with ${item}`]);
        rt.hook.takt.push(`execute if score ${sc('zeit')} matches ${ab} run execute as ${dpPlayers()} run ${fnIdCall('spiel/kompass/geben')}`,
            `execute if score ${sc('zeit')} matches ${ab}.. as ${dpPlayers()} if ${has} at @s run ${fnIdCall('spiel/kompass')}`);
        const teams = spielTeams();
        const enemy = extra => `@p[distance=0.01..,scores={${dpObj('s')}=1},gamemode=!spectator${extra}]`;
        const find = extra => [
            `execute store result storage ${ns}:tmp k.x int 1 run data get entity ${enemy(extra)} Pos[0]`,
            `execute store result storage ${ns}:tmp k.y int 1 run data get entity ${enemy(extra)} Pos[1]`,
            `execute store result storage ${ns}:tmp k.z int 1 run data get entity ${enemy(extra)} Pos[2]`,
            `data modify storage ${ns}:tmp k.d set from entity ${enemy(extra)} Dimension`
        ];
        add('kompass', tr('Kompass auf den nächsten Gegner richten (@s)'), [
            `data remove storage ${ns}:tmp k`,
            teams.length
                ? teams.map(t => `execute if entity @s[team=${teamId(null, t)}] run ${fnIdCall(`spiel/kompass/suche_${t.id}`)}`)
                : find(''),
            `execute if data storage ${ns}:tmp k.x run ${fnIdCall('spiel/kompass/setzen')} with storage ${ns}:tmp k`
        ]);
        teams.forEach(t => add(`kompass/suche_${t.id}`, tr`Nächsten Gegner von Team ${t.id} suchen`, find(`,team=!${teamId(null, t)}`)));
        add('kompass/setzen', tr('Kompass-Ziel setzen'), [
            // Item-Funktion inline: ab 26.3 mit „type“, davor mit „function“ (auf Servern geprüft)
            `$item modify entity @s hotbar.8 {${state.fmt === 'modern' ? 'type' : 'function'}:"minecraft:set_components",components:{"minecraft:lodestone_tracker":{target:{pos:[I;$(x),$(y),$(z)],dimension:"$(d)"},tracked:false}}}`
        ]);
        rt.hook.stop.push(`clear @a minecraft:compass[minecraft:custom_data~{${ns}_kompass:1b}]`);
    },

    /* ---------- Lobby ----------
     * Offen, solange keine Runde läuft (nach dem Laden und nach dem endgültigen Rundenende, nicht zwischen Runden einer
     * Serie). Spieler kommen an den Lobby-Punkt (Abenteuermodus, kein Schaden, kein Hunger), wählen per Klick im Chat
     * (/trigger) ein Kit und melden sich bereit. Sind alle bereit und mindestens „min“ da, läuft ein Countdown; wer
     * dann „nicht bereit“ wählt oder geht, bricht ihn ab. Beim Rundenstart (auch per Knopf) schließt die Lobby.
     * Der eigene Spawnpunkt jedes Spielers ist hier der Lobby-Punkt: Am Weltspawn streut Minecraft um „respawn_radius“
     * Blöcke, neben einer schwebenden Lobby landet man dann unten auf dem Boden. Betten zählen dadurch auch nicht.
     * Kit-Item: Wirrpilzrute, weil Minecraft ihre Benutzung überall zählt (auch in die Luft) und sie sonst nichts tut. */
    lobby(rt, lb) {
        const ns = dpNamespace();
        const add = (path, what, lines) => rt.add(fnPath(`lobby/${path}`), fnHeader(tr`Lobby: ${what}`) + fnBody(lines));
        const call = path => `function ${fnId('lobby/' + path)}`;
        const BE = dpObj('bereit'), KW = dpObj('kitwahl'), KIT = dpObj('kit');
        const IN = `${ns}_lobby`, OK = `${ns}_bereit`;
        const kits = lobbyKits(), FENSTER = 999;     // /trigger … set 999: Fenster (noch einmal) öffnen
        const p = lb.punkt || { dim: 'minecraft:overworld', x: 0, y: 64, z: 0 };
        const min = Math.max(1, Math.round(num(lb.min, 2)));
        const cd = Math.max(1, Math.round(num(lb.countdown, 10)));
        const cdTakte = Math.round(cd * 20 / TAKT);
        const ort = `${Math.floor(num(p.x, 0))} ${Math.round(num(p.y, 64))} ${Math.floor(num(p.z, 0))}`;
        const dim = p.dim || 'minecraft:overworld';
        const NR = dpObj('lobby_nr'), KI = dpObj('kititem'), kitItem = kitItemAn();
        const marke = `[minecraft:custom_data~{${JSON.stringify(ns)}:{kitwahl:1b}}]`;
        const click = (label, color, cmd, hover) => `{text:${JSON.stringify(label)},color:${JSON.stringify(color)},bold:true,click_event:{action:"run_command",command:${JSON.stringify(cmd)}},hover_event:{action:"show_text",value:${textComp(hover, 'gray')}}}`;
        rt.hook.objectives.push(`scoreboard objectives add ${BE} trigger`, `scoreboard objectives add ${KW} trigger`, `scoreboard objectives add ${KIT} dummy`,
            `scoreboard players set ${sc('zwei')} 2`, `scoreboard objectives add ${NR} dummy`,
            ...(kitItem ? [`scoreboard objectives add ${KI} minecraft.used:minecraft.warped_fungus_on_a_stick`] : []));
        add('oeffnen', tr('Lobby öffnen'), [
            `scoreboard players set ${sc('lobby')} 1`,
            `scoreboard players set ${sc('lobby_cd')} -1`,
            `scoreboard players add ${sc('lobby_nr')} 1`,
            `tag @a remove ${IN}`, `tag @a remove ${OK}`,
            `schedule function ${fnId('lobby/takt')} ${TAKT}t replace`,
            kitItem ? `schedule function ${fnId('lobby/kititem')} 2t replace` : null
        ]);
        add('betreten', tr('Ein Spieler kommt in die Lobby'), [
            `tag @s add ${IN}`, `tag @s remove ${OK}`,
            `scoreboard players operation @s ${NR} = ${sc('lobby_nr')}`,
            `execute in ${dim} run tp @s ${Math.floor(num(p.x, 0)) + 0.5} ${Math.round(num(p.y, 64))} ${Math.floor(num(p.z, 0)) + 0.5}`,
            'gamemode adventure @s',
            'effect give @s minecraft:resistance infinite 4 true',
            'effect give @s minecraft:saturation infinite 0 true',
            call('menue'),
            kitFensterAn() ? call('kitfenster') : null
        ]);
        if (kitItem) {
            const nameItem = textComp(L('Kit wählen (Rechtsklick)', 'Choose a kit (right-click)'), 'aqua', ',italic:false');
            const komp = [`minecraft:custom_data={${JSON.stringify(ns)}:{kitwahl:1b}}`,
                `minecraft:custom_name=${vAtLeast('1.21.5') ? nameItem : `'${JSON.stringify({ text: L('Kit wählen (Rechtsklick)', 'Choose a kit (right-click)'), color: 'aqua', italic: false })}'`}`,
                vAtLeast('1.21.2') ? 'minecraft:item_model="minecraft:chest"' : null].filter(Boolean).join(',');
            const item = `minecraft:warped_fungus_on_a_stick[${komp}]`;
            add('kititem_geben', tr('Item für die Kitwahl geben (@s)'), [
                `execute unless items entity @s hotbar.4 * run return run item replace entity @s hotbar.4 with ${item}`,
                `give @s ${item}`
            ]);
            // Rechtsklick schnell beantworten (alle 2 Ticks), nicht erst im Takt der Lobby
            add('kititem', tr('Wer das Item für die Kitwahl benutzt, bekommt die Auswahl'), [
                `execute unless score ${sc('lobby')} matches 1 run return 0`,
                `execute as @a[tag=${IN},scores={${KI}=1..}] if items entity @s weapon.* *${marke} run ${call(kitFensterAn() ? 'kitfenster' : 'menue')}`,
                `scoreboard players reset @a[scores={${KI}=1..}] ${KI}`,
                `schedule function ${fnId('lobby/kititem')} 2t replace`
            ]);
        }
        add('menue', tr('Auswahl im Chat zeigen'), [
            `tellraw @s [${chatPrefix()},${textComp(L('Willkommen in der Lobby! ', 'Welcome to the lobby! '), 'yellow')},${click(L('[Bereit]', '[Ready]'), 'green', `/trigger ${BE}`, L('Klicken: bereit / nicht mehr bereit', 'Click: ready / not ready'))}]`,
            kitFensterAn() ? `tellraw @s [${click(L('[Kit wählen]', '[Choose a kit]'), 'aqua', `/trigger ${KW} set ${FENSTER}`, L('Öffnet das Auswahlfenster', 'Opens the selection window'))}]`
                : kits.length ? `tellraw @s [${textComp(L('Kit wählen: ', 'Choose a kit: '), 'gray')}${kits.map(([k, n]) => `,${click(`[${kitName(k, n)}]`, 'aqua', `/trigger ${KW} set ${n}`, L('Dieses Kit nehmen', 'Take this kit'))},${textComp(' ')}`).join('')}]` : null,
            tellAll(L(`Die Runde startet, sobald alle bereit sind (mindestens ${min} Spieler).`, `The round starts once everyone is ready (at least ${min} players).`), 'gray', '@s')
        ]);
        add('bereit', tr('Bereit umschalten'), [
            `scoreboard players set @s ${BE} 0`,
            `execute if entity @s[tag=${OK}] run return run ${call('nicht_bereit')}`,
            `tag @s add ${OK}`,
            `tellraw @a [${chatPrefix()},{selector:"@s",color:"green"},${textComp(L(' ist bereit.', ' is ready.'), 'gray')}]`
        ]);
        add('nicht_bereit', tr('Nicht mehr bereit'), [
            `tag @s remove ${OK}`,
            `tellraw @a [${chatPrefix()},{selector:"@s",color:"yellow"},${textComp(L(' ist nicht mehr bereit.', ' is not ready anymore.'), 'gray')}]`
        ]);
        if (kitFensterAn()) {
            const zeile = ([k, n]) => {
                const it = k.items.find(x => x.item?.id && availIn('items', x.item.id))?.item, info = pick(k.info).trim();
                const text = `[${textComp(kitName(k, n), 'aqua', ',bold:true')}${info ? `,${textComp('\n' + info, 'gray', ',bold:false')}` : ''}]`;
                return it ? `{type:"minecraft:item",item:${itemSnbt({ ...it, count: 1 })},description:{contents:${text},width:220},show_decorations:false}` : `{type:"minecraft:plain_message",contents:${text},width:260}`;
            };
            const knopf = ([k, n]) => `{label:${textComp(kitName(k, n))},width:150,action:{type:"minecraft:run_command",command:"/trigger ${KW} set ${n}"}}`;
            add('kitfenster', tr('Auswahlfenster für die Kits öffnen (@s)'), [
                `dialog show @s {type:"minecraft:multi_action",title:${textComp(L('Kit wählen', 'Choose a kit'))},body:[${kits.map(zeile).join(',')}],actions:[${kits.map(knopf).join(',')}],columns:${kits.length > 3 ? 2 : 1},pause:false,after_action:"close"}`
            ]);
        }
        add('kit', tr('Kit wählen'), [
            kitFensterAn() ? [`execute if score @s ${KW} matches ${FENSTER} run ${call('kitfenster')}`] : null,
            kits.map(([k, n]) => [`execute if score @s ${KW} matches ${n} run scoreboard players set @s ${KIT} ${n}`,
                `execute if score @s ${KW} matches ${n} run tellraw @s [${chatPrefix()},${textComp(L('Dein Kit: ', 'Your kit: '), 'gray')},${textComp(kitName(k, n), 'aqua', ',bold:true')}]`]),
            `scoreboard players set @s ${KW} 0`
        ]);
        add('takt', tr('Prüfschleife der Lobby'), [
            `execute unless score ${sc('lobby')} matches 1 run return 0`,
            `execute if score ${sc('laeuft')} matches 1.. run return 0`,
            // wer beim letzten Mal in der Lobby war und zwischendurch weg war, trägt noch das alte Etikett
            `execute as @a[tag=${IN}] unless score @s ${NR} = ${sc('lobby_nr')} run tag @s remove ${IN}`,
            `execute as @a[tag=!${IN}] run ${call('betreten')}`,
            `execute in ${dim} run spawnpoint @a[tag=${IN}] ${ort}`,
            kitItem ? [`execute as @e[type=minecraft:item] if items entity @s contents *${marke} run kill @s`,
                `execute as @e[type=minecraft:player,tag=${IN}] unless items entity @s container.* *${marke} unless items entity @s weapon.offhand *${marke} unless items entity @s player.cursor *${marke} run ${call('kititem_geben')}`] : null,
            `scoreboard players enable @a[tag=${IN}] ${BE}`,
            kits.length ? `scoreboard players enable @a[tag=${IN}] ${KW}` : null,
            `execute as @a[tag=${IN},scores={${BE}=1..}] run ${call('bereit')}`,
            kits.length ? `execute as @a[tag=${IN},scores={${KW}=1..}] run ${call('kit')}` : null,
            `execute store result score ${sc('lobby_n')} if entity @a[tag=${IN}]`,
            `execute store result score ${sc('bereit_n')} if entity @a[tag=${IN},tag=${OK}]`,
            `title @a[tag=${IN}] actionbar [${textComp(L('Bereit: ', 'Ready: '), 'gray')},{score:{name:"#bereit_n",objective:"${dpObj()}"},color:"green"},${textComp(' / ', 'gray')},{score:{name:"#lobby_n",objective:"${dpObj()}"},color:"white"},${textComp(L(` · mindestens ${min}`, ` · at least ${min}`), 'gray')}]`,
            // alle bereit und genug da: Countdown, sonst abbrechen
            `execute if score ${sc('lobby_n')} matches ${min}.. if score ${sc('bereit_n')} = ${sc('lobby_n')} run return run ${call('countdown')}`,
            `execute if score ${sc('lobby_cd')} matches 0.. run ${tellAll(L('Countdown abgebrochen – nicht alle sind bereit.', 'Countdown cancelled – not everyone is ready.'), 'red', `@a[tag=${IN}]`)}`,
            `scoreboard players set ${sc('lobby_cd')} -1`,
            `schedule function ${fnId('lobby/takt')} ${TAKT}t replace`
        ]);
        add('countdown', tr('Alle bereit: Countdown bis zum Start'), [
            `execute if score ${sc('lobby_cd')} matches ..-1 run scoreboard players set ${sc('lobby_cd')} ${cdTakte}`,
            `scoreboard players remove ${sc('lobby_cd')} 1`,
            `scoreboard players operation ${sc('lobby_s')} = ${sc('lobby_cd')}`,
            `scoreboard players operation ${sc('lobby_s')} /= ${sc('zwei')}`,
            `scoreboard players add ${sc('lobby_s')} 1`,
            `execute if score ${sc('lobby_cd')} matches 0.. run title @a[tag=${IN}] title [{score:{name:"#lobby_s",objective:"${dpObj()}"},color:"gold",bold:true}]`,
            `execute if score ${sc('lobby_cd')} matches 0.. run title @a[tag=${IN}] subtitle ${textComp(L('Alle bereit – gleich geht es los', 'Everyone ready – starting soon'), 'yellow')}`,
            `execute if score ${sc('lobby_cd')} matches ..0 run return run function ${fnId('start')}`,
            `schedule function ${fnId('lobby/takt')} ${TAKT}t replace`
        ]);
        add('schliessen', tr('Lobby schließen (Rundenstart)'), [
            `scoreboard players set ${sc('lobby')} 0`,
            `schedule clear ${fnId('lobby/takt')}`,
            `gamemode survival @a[tag=${IN}]`,
            `effect clear @a[tag=${IN}] minecraft:resistance`,
            `effect clear @a[tag=${IN}] minecraft:saturation`,
            kitItem ? [`schedule clear ${fnId('lobby/kititem')}`, `clear @a *${marke}`,
                `execute as @e[type=minecraft:item] if items entity @s contents *${marke} run kill @s`, `scoreboard players reset @a ${KI}`] : null,
            `tag @a remove ${IN}`, `tag @a remove ${OK}`,
            `scoreboard players reset @a ${BE}`, `scoreboard players reset @a ${KW}`,
            // wer kein (gültiges) Kit gewählt hat, bekommt das erste wählbare
            kits.length ? [kits.map(([, n]) => `tag @a[scores={${KIT}=${n}}] add ${ns}_kitok`),
                `scoreboard players set @a[tag=!${ns}_kitok] ${KIT} ${kits[0][1]}`, `tag @a remove ${ns}_kitok`] : null
        ]);
        rt.hook.vorbereiten.unshift(call('schliessen'));
        if (kits.length) rt.hook.nachzuegler.unshift(`execute unless score @s ${KIT} matches 1.. run scoreboard players set @s ${KIT} ${kits[0][1]}`);
        rt.hook.load.push(`execute unless score ${sc('laeuft')} matches 1.. run ${call('oeffnen')}`);
        rt.hook.endgueltig.push(call('oeffnen'));
    },

    /* ---------- Startpaket: Plattformen → Countdown → Gleiter → Landung → PvP ----------
     * Phasen in #start_phase: 1 Countdown (festgehalten) · 2 Flug · 3 alle gelandet, PvP-Countdown · 4 PvP an.
     * Fliegende tragen das Tag <ns>_flug. Gelandet ist, wer abgehoben hat (≥ 1 s in der Luft oder gleitet) und dann auf
     * dem Boden oder im Wasser ist: Gleiter weg (für immer – er wird nur beim Absprung verteilt), Landeschutz, Kit.
     * Während des Flugs Widerstand V (kein Schaden, auch nicht beim Aufprall), PvP per Spielregel aus. Fällt jemand
     * ohne zu gleiten, bremst ein Fallschirm (Sanfter Fall). Wer nach „warten“ Sekunden noch fliegt, hält PvP nicht auf. */
    start(rt, st, add) {
        if (!st.an) return;
        const ns = dpNamespace();
        const call = path => fnIdCall('spiel/start/' + path);
        const plat = blockById(st.plattformen);
        const FL = `${ns}_flug`, AB = `${ns}_abgehoben`, LU = dpObj('luft');
        const pvp = DP_VERSION.gamerule('pvp');
        const regelnPvp = state.spiel.regeln.an ? state.spiel.regeln.werte.pvp : '';
        const cdTicks = Math.max(1, Math.round(num(st.countdown, 10))) * 20;
        const schutz = Math.max(0, Math.round(num(st.landeschutz, 5)));
        const pvpNach = SPIEL_TICKS(Math.max(0, num(st.pvpNach, 30)));
        const warten = SPIEL_TICKS(Math.max(5, num(st.warten, 90)));
        const gleiter = `minecraft:feather[minecraft:custom_data={${JSON.stringify(ns)}:{gleiter:1b}},minecraft:glider={},minecraft:equippable={slot:"chest"},`
            + `minecraft:max_stack_size=1,minecraft:enchantments={"minecraft:binding_curse":1,"minecraft:vanishing_curse":1},minecraft:enchantment_glint_override=false,`
            + `minecraft:item_name=${textComp(L('Gleiter', 'Glider'), 'aqua')},minecraft:tooltip_display={hidden_components:["minecraft:enchantments"]}]`;
        const gleiterWeg = sel => `clear ${sel} *[minecraft:custom_data~{${JSON.stringify(ns)}:{gleiter:1b}}]`;
        const festhalten = mod => [`execute as ${dpPlayers()} run attribute @s minecraft:movement_speed modifier ${mod}`,
            `execute as ${dpPlayers()} run attribute @s minecraft:jump_strength modifier ${mod}`];
        const loslassen = [`execute as @a run attribute @s minecraft:movement_speed modifier remove ${ns}:festhalten`,
            `execute as @a run attribute @s minecraft:jump_strength modifier remove ${ns}:festhalten`];
        // ab 26.3 heißt das Feld „type“ – mit „condition“ startet der Server dort gar nicht
        const art = state.fmt === 'modern' ? 'type' : 'condition';
        const flag = f => ({ [art]: 'minecraft:entity_properties', entity: 'this', predicate: { flags: { [f]: true } } });
        rt.add(`data/${ns}/predicate/start/gelandet.json`, JSON.stringify({ [art]: 'minecraft:any_of', terms: [flag('is_on_ground'), flag('is_in_water')] }, null, 2) + '\n');
        rt.add(`data/${ns}/predicate/start/gleitet.json`, JSON.stringify(flag('is_fall_flying'), null, 2) + '\n');
        const P = name => `${ns}:start/${name}`;
        rt.hook.objectives.push(`scoreboard objectives add ${LU} dummy`, `scoreboard players set ${sc('zwanzig')} 20`);

        add('start', tr('Startpaket: auf die Plattformen, Countdown'), [
            `scoreboard players set ${sc('start_phase')} 1`,
            `scoreboard players set ${sc('start_t')} 0`,
            `tag @a remove ${FL}`, `tag @a remove ${AB}`, `scoreboard players reset * ${LU}`,
            pvp ? [`execute store result score ${sc('pvp_vorher')} run gamerule ${pvp}`, `gamerule ${pvp} false`] : null,
            st.abenteuer ? `gamemode adventure ${dpPlayers()}` : null,
            plat ? `function ${fnId(`bausteine/${plat.id}`)}` : null,
            `effect give ${dpPlayers()} minecraft:resistance infinite 4 true`,
            st.festhalten ? festhalten(`add ${ns}:festhalten -1 add_multiplied_total`) : null,
            'title @a times 0 25 5',
            `title ${dpPlayers()} title ${textComp(String(cdTicks / 20), 'gold', ',bold:true')}`,
            `title ${dpPlayers()} subtitle ${textComp(L('Gleich geht es los – spring dann ab und gleite!', 'Get ready – then jump off and glide!'), 'yellow')}`
        ]);
        add('start/takt', tr('Startpaket: Prüfschleife'), [
            `scoreboard players add ${sc('start_t')} ${TAKT}`,
            `execute if score ${sc('start_phase')} matches 1 run return run ${call('countdown')}`,
            `execute as @a[tag=${FL}] run ${call('spieler')}`,
            `execute if score ${sc('start_phase')} matches 2 run ${call('warten')}`,
            `execute if score ${sc('start_phase')} matches 3 if score ${sc('start_t')} matches ${pvpNach}.. run ${call('pvp')}`,
            // nie wieder: wer nicht fliegt, hat keinen Gleiter
            gleiterWeg(`@a[tag=!${FL}]`)
        ]);
        add('start/countdown', tr('Startpaket: Countdown anzeigen'), [
            `scoreboard players operation ${sc('start_m')} = ${sc('start_t')}`,
            `scoreboard players operation ${sc('start_m')} %= ${sc('zwanzig')}`,
            `scoreboard players set ${sc('start_s')} ${cdTicks}`,
            `scoreboard players operation ${sc('start_s')} -= ${sc('start_t')}`,
            `scoreboard players operation ${sc('start_s')} /= ${sc('zwanzig')}`,
            `execute if score ${sc('start_m')} matches 0 if score ${sc('start_s')} matches 1.. run title ${dpPlayers()} title [{score:{name:"#start_s",objective:"${dpObj()}"},color:"gold",bold:true}]`,
            `execute if score ${sc('start_m')} matches 0 if score ${sc('start_s')} matches 1.. as ${dpPlayers()} at @s run playsound minecraft:block.note_block.hat master @s ~ ~ ~ 1 1`,
            `execute if score ${sc('start_t')} matches ${cdTicks}.. run ${call('absprung')}`
        ]);
        add('start/absprung', tr('Startpaket: Countdown vorbei – Gleiter verteilen'), [
            `scoreboard players set ${sc('start_phase')} 2`,
            `scoreboard players set ${sc('start_t')} 0`,
            st.festhalten ? loslassen : null,
            `title ${dpPlayers()} title ${textComp(L('Los!', 'Go!'), 'green', ',bold:true')}`,
            `title ${dpPlayers()} subtitle ${textComp(st.gleiter ? L('Spring ab und drück im Fallen die Leertaste', 'Jump off and press space while falling') : L('Spring ab!', 'Jump off!'), 'yellow')}`,
            `execute as ${dpPlayers()} at @s run playsound minecraft:block.note_block.pling master @s ~ ~ ~ 1 2`,
            `execute as ${dpPlayers()} run ${call('abflug')}`
        ]);
        add('start/abflug', tr('Startpaket: ein Spieler (@s) bekommt seinen Gleiter'), [
            `tag @s add ${FL}`,
            `scoreboard players set @s ${LU} 0`,
            st.gleiter ? `item replace entity @s armor.chest with ${gleiter}` : null
        ]);
        add('start/spieler', tr('Startpaket: ein fliegender Spieler (@s)'), [
            `execute if predicate ${P('gelandet')} run scoreboard players set @s ${LU} 0`,
            `execute unless predicate ${P('gelandet')} run scoreboard players add @s ${LU} 1`,
            `execute if score @s ${LU} matches 2.. run tag @s add ${AB}`,
            `execute if predicate ${P('gleitet')} run tag @s add ${AB}`,
            `execute if entity @s[tag=${AB}] if predicate ${P('gelandet')} run return run ${call('landen')}`,
            st.fallschirm ? `execute if entity @s[tag=${AB}] if score @s ${LU} matches 3.. unless predicate ${P('gleitet')} run effect give @s minecraft:slow_falling 1 0 true` : null
        ]);
        add('start/landen', tr('Startpaket: ein Spieler (@s) ist gelandet'), [
            `tag @s remove ${FL}`, `tag @s remove ${AB}`,
            gleiterWeg('@s'),
            'effect clear @s minecraft:slow_falling',
            'effect clear @s minecraft:resistance',
            schutz ? `effect give @s minecraft:resistance ${schutz} 4 true` : null,
            st.kitNachLandung ? kitCalls(kitZumStart) : null,
            `title @s actionbar ${textComp(schutz ? L(`Gelandet! ${schutz} Sekunden Schutz`, `Landed! ${schutz} seconds of protection`) : L('Gelandet!', 'Landed!'), 'aqua')}`,
            dpEvent(rt, 'start_gelandet')
        ]);
        add('start/warten', tr('Startpaket: sind alle gelandet?'), [
            `execute store result score ${sc('start_n')} if entity @a[tag=${FL}]`,
            `execute if score ${sc('start_n')} matches 0 run return run ${call('alle_gelandet')}`,
            `execute if score ${sc('start_t')} matches ${warten}.. run ${call('alle_gelandet')}`
        ]);
        add('start/alle_gelandet', tr('Startpaket: alle gelandet (oder Wartezeit vorbei)'), [
            `scoreboard players set ${sc('start_phase')} 3`,
            `scoreboard players set ${sc('start_t')} 0`,
            pvpNach > 0 && regelnPvp !== 'aus' ? tellAll(L(`Alle gelandet – PvP in ${Math.round(pvpNach / 20)} Sekunden!`, `Everyone landed – PvP in ${Math.round(pvpNach / 20)} seconds!`), 'gold') : null,
            dpEvent(rt, 'start_alle_gelandet'),
            pvpNach > 0 ? null : call('pvp')
        ]);
        add('start/pvp', tr('Startpaket: PvP an'), [
            `scoreboard players set ${sc('start_phase')} 4`,
            pvp && regelnPvp !== 'aus' ? [`gamerule ${pvp} true`, `title @a title ${textComp(L('PvP an!', 'PvP on!'), 'red', ',bold:true')}`,
                'execute as @a at @s run playsound minecraft:entity.ender_dragon.growl master @s ~ ~ ~ 0.6 1.2'] : null,
            dpEvent(rt, 'start_pvp')
        ]);
        rt.hook.los.push(fnIdCall('spiel/start'));
        rt.hook.takt.push(`execute if score ${sc('start_phase')} matches 1.. run ${call('takt')}`);
        rt.hook.stop.push(`scoreboard players set ${sc('start_phase')} 0`, gleiterWeg('@a'), `effect clear @a[tag=${FL}] minecraft:resistance`,
            `effect clear @a[tag=${FL}] minecraft:slow_falling`, `tag @a remove ${FL}`, `tag @a remove ${AB}`, ...(st.festhalten ? loslassen : []));
        if (pvp && !(regelnPvp && state.spiel.regeln.zuruecksetzen) && !state.spiel.schutzzeit.an) {
            rt.hook.stop.push(`execute if score ${sc('pvp_vorher')} matches 1.. run gamerule ${pvp} true`, `execute if score ${sc('pvp_vorher')} matches 0 run gamerule ${pvp} false`);
        }
    },

    /* ---------- Verbotene Items ---------- */
    verboten(rt, v) {
        const ids = [...new Set(v.items.map(strip).filter(id => ITEMS.has(id) && availIn('items', id)))];
        if (!ids.length) return;
        // Items am Boden: ein Durchlauf über alle Items, je Item ein „if items“ (ohne NBT-Abfrage, auf Servern geprüft)
        rt.add(fnPath('spiel/verboten_item'), fnHeader(tr('Verbotenes Item am Boden entfernen')) + fnBody(ids.map(id => `execute if items entity @s contents minecraft:${id} run kill @s`)));
        rt.hook.takt.push(...ids.map(id => `clear ${dpPlayers()} minecraft:${id}`), `execute as @e[type=minecraft:item] run ${fnIdCall('spiel/verboten_item')}`);
    }
};

const fnIdCall = path => `function ${fnId(path)}`;
// Kits geben (mit Team-Bedingung), z. B. nach dem Respawn
function kitCalls(filter) {
    return state.spiel.kits.map((k, i) => [k, i + 1]).filter(([k]) => filter(k)).map(([k, n]) => {
        const wahl = kitWahlIf(k, n);
        if (!k.fuer) return wahl ? `execute ${wahl}run ${fnIdCall(`spiel/kit_${n}/geben`)}` : fnIdCall(`spiel/kit_${n}/geben`);
        const found = allTeams().find(x => x.t.id === k.fuer);
        return found ? `execute if entity @s[team=${teamId(found.b, found.t)}] ${wahl}run ${fnIdCall(`spiel/kit_${n}/geben`)}` : null;
    });
}
