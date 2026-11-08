'use strict';

/* =====================================================================
 * Bausteine – Datenmodell und Datapack-Funktionen
 *
 * Jeder Baustein wird eine Funktion <ns>:bausteine/<id>, die der Ablauf zu einem Zeitpunkt aufruft
 * (bei der Weltgrenze je Phase eine eigene). Was ein Baustein während der ganzen Runde braucht
 * (Siegprüfung, Effekt-Zonen, Punkte), hängt er an den Takt – es wirkt aber erst, wenn der
 * Ablauf ihn aufgerufen hat. Die Oberfläche steht in bausteine/bausteine.js.
 * ===================================================================== */

const BLOCK_TYPES = [
    { typ: 'modus', label: tr('Spielmodus und Teams'), icon: 'white_banner', desc: tr('Jeder gegen jeden oder Teams') },
    { typ: 'runde', label: tr('Rundenmodus'), icon: 'clock', desc: tr('Einzelne Runde oder Serie mit Punkten') },
    { typ: 'kit', label: tr('Startausrüstung (Kit)'), icon: 'iron_sword', desc: tr('Items, Rüstung und Effekte') },
    { typ: 'plattformen', label: tr('Startplattformen'), icon: 'lodestone', desc: tr('Spieler auf Plattformen verteilen') },
    { typ: 'countdown', label: tr('Countdown'), icon: 'repeater', desc: tr('Herunterzählen, Spieler festhalten') },
    { typ: 'weltgrenze', label: tr('Weltgrenze'), icon: 'barrier', desc: tr('Startgröße und Schrumpf-Phasen') },
    { typ: 'nachricht', label: tr('Nachricht'), icon: 'oak_sign', desc: tr('Titel, Chat oder Actionbar') },
    { typ: 'regeln', label: tr('Spielregeln'), icon: 'command_block', desc: tr('Mob-Spawnen, Tageszeit, Spielmodus …') },
    { typ: 'effekte', label: tr('Effekte'), icon: 'potion', desc: tr('Für alle oder in einem Gebiet') },
    { typ: 'sieg', label: tr('Siegbedingung'), icon: 'totem_of_undying', desc: tr('Leben, Respawn, Sieger') }
];
const BLOCK_BY_TYP = new Map(BLOCK_TYPES.map(t => [t.typ, t]));
const TEAM_COLORS = ['red', 'blue', 'green', 'yellow', 'aqua', 'light_purple', 'gold', 'white'];
const TEAM_NAMES = { red: ['Rot', 'Red'], blue: ['Blau', 'Blue'], green: ['Grün', 'Green'], yellow: ['Gelb', 'Yellow'], aqua: ['Türkis', 'Aqua'], light_purple: ['Pink', 'Pink'], gold: ['Gold', 'Gold'], white: ['Weiß', 'White'] };
const KIT_SLOTS = [['auto', tr('Inventar')], ['head', tr('Kopf')], ['chest', tr('Brust')], ['legs', tr('Beine')], ['feet', tr('Füße')], ['offhand', tr('Zweithand')],
    ...Array.from({ length: 9 }, (_, i) => ['hotbar.' + i, tr`Schnellleiste ${i + 1}`])];
const SLOT_CMD = { head: 'armor.head', chest: 'armor.chest', legs: 'armor.legs', feet: 'armor.feet', offhand: 'weapon.offhand' };

function newTeam(i) {
    const c = TEAM_COLORS[i % TEAM_COLORS.length];
    return { id: c, name: { de: TEAM_NAMES[c][0], en: TEAM_NAMES[c][1] }, farbe: c };
}

const BLOCK_DEFAULTS = {
    modus: () => ({ modus: 'teams', teams: [newTeam(0), newTeam(1)], maxGroesse: '', freundbeschuss: false, aufteilung: 'zufall' }),
    runde: () => ({ modus: 'serie', anzahl: 3, pause: 30, punkte: { sieg: 3, kill: 1, ueberleben: 1 } }),
    kit: () => ({ fuer: '', leeren: true, items: [], effekte: [], beiRespawn: false }),
    plattformen: () => ({ dimension: 'minecraft:overworld', punkte: [], verteilung: 'zufall' }),
    countdown: () => ({ sekunden: 10, anzeige: 'titel', ton: true, festhalten: true, text: { de: '', en: '' }, endtext: { de: 'Los!', en: 'Go!' } }),
    weltgrenze: () => ({ mitte: { x: 0, z: 0 }, start: 500, schaden: 0.2, puffer: 5, warnBloecke: 5, warnSekunden: 15, phasen: [{ warten: 300, groesse: 100, dauer: 300 }], nachher: 'start' }),
    nachricht: () => ({ art: 'titel', titel: { de: '', en: '' }, untertitel: { de: '', en: '' }, farbe: 'gold', fett: true, ton: '', an: '' }),
    regeln: () => ({ werte: { mobSpawn: 'aus' }, tageszeit: '', zeit: 6000, wetter: '', spielmodus: 'survival', spielerReset: true, zuruecksetzen: true }),
    effekte: () => ({ effekt: 'speed', stufe: 1, sekunden: 30, unendlich: false, ziel: 'alle', gebiet: '', partikel: false }),
    sieg: () => ({ art: 'spieler', leben: 1, respawn: 'welt', plattformen: '', nachzuegler: 'zuschauer', ansage: { de: '{sieger} hat gewonnen!', en: '{sieger} wins!' }, feiern: 10 })
};

function newBlock(typ, name = '') {
    return { id: '', typ, name: name || BLOCK_BY_TYP.get(typ)?.label || typ, ...BLOCK_DEFAULTS[typ]() };
}
function hydrateBlock(b) {
    if (!b || !BLOCK_DEFAULTS[b.typ]) return null;
    return withDefaults(newBlock(b.typ), b);
}
const blockById = id => (state.bausteine || []).find(b => b.id === id);

/* ---------- Helfer ---------- */
const objOf = name => dpObj(name);
// Item als Befehls-Argument: minecraft:diamond_sword[minecraft:enchantments={…}]
function itemArg(it) {
    const comps = itemComponents(it).map(c => c.replace(/^"([^"]+)":/, '$1='));
    return nsId(it.id) + (comps.length ? `[${comps.join(',')}]` : '');
}
// Text mit Platzhalter (z. B. {sieger}, {s}) → Liste von Textkomponenten
function textWith(text, color, bold, placeholders) {
    const parts = [];
    const re = /\{(\w+)\}/g;
    let last = 0, m;
    const style = `${color ? `,color:${JSON.stringify(color)}` : ''}${bold ? ',bold:true' : ''}`;
    while ((m = re.exec(text))) {
        if (m.index > last) parts.push(`{text:${JSON.stringify(text.slice(last, m.index))}${style}}`);
        parts.push(placeholders[m[1]] ? placeholders[m[1]](style) : `{text:${JSON.stringify(m[0])}${style}}`);
        last = re.lastIndex;
    }
    if (last < text.length || !parts.length) parts.push(`{text:${JSON.stringify(text.slice(last))}${style}}`);
    return parts.length === 1 ? parts[0] : `[${parts.join(',')}]`;
}
const teamId = (b, t) => `${dpNamespace()}.${t.id}`;
const allTeams = () => (state.bausteine || []).filter(b => b.typ === 'modus' && b.modus === 'teams').flatMap(b => b.teams.map(t => ({ b, t })));
// Ziel-Selektor „alle Teilnehmer“ oder ein Team
function targetSel(team) {
    if (!team) return dpPlayers();
    const found = allTeams().find(x => x.t.id === team);
    return dpPlayers(found ? `,team=${teamId(found.b, found.t)}` : '');
}
// Welche Bausteine ruft der Ablauf auf?
const blocksInAblauf = () => new Set((state.ablauf || []).filter(a => a.aktion === 'baustein').map(a => a.baustein));

/* ---------- Prüfung ---------- */
function checkBlock(b, problems) {
    const L0 = tr`Baustein „${b.name || b.id}“`;
    const err = m => problems.push(['err', `${L0}: ${m}`]);
    const warn = m => problems.push(['warn', `${L0}: ${m}`]);
    if (!/^[a-z0-9_]+$/.test(b.id)) err(tr`Die ID „${b.id}“ darf nur a–z, 0–9 und _ enthalten.`);
    if (b.typ === 'modus' && b.modus === 'teams') {
        if (b.teams.length < 2) err(tr('Für Teams braucht es mindestens zwei.'));
        const ids = b.teams.map(t => t.id);
        if (new Set(ids).size !== ids.length) err(tr('Zwei Teams haben dieselbe ID.'));
        if (ids.some(i => !/^[a-z0-9_]+$/.test(i))) err(tr('Team-IDs dürfen nur a–z, 0–9 und _ enthalten.'));
    }
    if (b.typ === 'kit') {
        if (!b.items.length && !b.effekte.length) warn(tr('Das Kit ist leer.'));
        b.items.forEach(x => { if (!availIn('items', x.item.id)) err(tr`„${itemName(x.item.id)}“ gibt es ${missingIn('items', x.item.id)}.`); });
        if (b.fuer && !allTeams().some(x => x.t.id === b.fuer)) err(tr`Das Team „${b.fuer}“ gibt es nicht.`);
    }
    if (b.typ === 'plattformen') {
        if (!b.punkte.length) err(tr('Es hat keine Plattformen.'));
        if (b.punkte.some(p => !isNum(p.x) || !isNum(p.y) || !isNum(p.z))) err(tr('Eine Plattform hat keine vollständigen Koordinaten.'));
        const teams = new Set(allTeams().map(x => x.t.id));
        b.punkte.forEach(p => { if (p.team && !teams.has(p.team)) err(tr`Plattform für Team „${p.team}“, das es nicht gibt.`); });
    }
    if (b.typ === 'weltgrenze') {
        if (!isNum(b.start) || N(b.start) < 1) err(tr('Keine Startgröße.'));
        if (!isNum(b.mitte.x) || !isNum(b.mitte.z)) err(tr('Die Mitte hat keine vollständigen Koordinaten.'));
    }
    if (b.typ === 'nachricht' && !pick(b.titel).trim()) warn(tr('Die Nachricht hat keinen Text.'));
    if (b.typ === 'effekte' && b.ziel === 'gebiet' && !gebietById(b.gebiet)) err(tr('Kein Spawn-Gebiet gewählt.'));
    if (b.typ === 'regeln' && b.werte.pvp && !DP_VERSION.gamerule('pvp')) warn(tr`Die Regel „PvP“ gibt es erst ab 1.21.9 – sie wird in ${versionLabel()} weggelassen.`);
    if (b.typ === 'sieg') {
        if (b.art === 'team' && !allTeams().length) err(tr('„Letztes Team“ braucht einen Baustein „Spielmodus und Teams“ mit Teams.'));
        if (b.respawn !== 'welt' && Math.round(num(b.leben, 1)) > 1 && blockById(b.plattformen)?.typ !== 'plattformen') err(tr('Für den Respawn auf Plattformen fehlt die Auswahl der Startplattformen.'));
    }
}

/* ---------- Datapack ---------- */
DATAPACK_PARTS.push(rt => {
    if (!datapackSupported()) return;
    const ids = new Set();
    const used = blocksInAblauf();
    for (const b of state.bausteine || []) {
        if (ids.has(b.id)) { rt.problems.push(['err', tr`Zwei Bausteine haben die ID „${b.id}“.`]); continue; }
        ids.add(b.id);
        const before = rt.problems.filter(p => p[0] === 'err').length;
        checkBlock(b, rt.problems);
        if (rt.problems.filter(p => p[0] === 'err').length > before) continue;
        if (used.has(b.id)) BLOCK_WRITERS[b.typ](rt, b);
        else {
            // nicht im Ablauf: Funktionen trotzdem schreiben (von Hand aufrufbar), aber nichts an Takt, Start oder Stop hängen
            rt.problems.push(['warn', tr`Baustein „${b.name}“ steht nicht im Ablauf und wird nie ausgeführt.`]);
            const hook = Object.fromEntries(Object.keys(rt.hook).map(k => [k, []]));
            BLOCK_WRITERS[b.typ]({ ...rt, hook }, b);
        }
    }
});

const BLOCK_WRITERS = {
    /* ---------- Spielmodus und Teams ---------- */
    modus(rt, b) {
        const P = `bausteine/${b.id}`;
        const add = (path, what, lines) => rt.add(fnPath(path), fnHeader(tr`Baustein „${b.name}“: ${what}`) + fnBody(lines));
        if (b.modus !== 'teams') {
            add(P, tr('Jeder gegen jeden'), [tellAll(L('Jeder gegen jeden!', 'Free for all!'), 'gold')]);
            return;
        }
        const max = isNum(b.maxGroesse) && N(b.maxGroesse) > 0 ? Math.round(N(b.maxGroesse)) : 2147483647;
        const T = b.teams.map(t => ({ t, id: teamId(b, t), sc: sc(`team.${t.id}`) }));
        add(P, tr('Teams anlegen und Spieler zuteilen'), [
            T.map(({ t, id }) => [
                `team add ${id} ${textComp(pick(t.name) || t.id, t.farbe)}`,
                `team modify ${id} color ${t.farbe}`,
                `team modify ${id} friendlyFire ${b.freundbeschuss ? 'true' : 'false'}`,
                `team modify ${id} seeFriendlyInvisibles true`
            ]),
            // zufällig: alle neu verteilen · per Befehl: wer schon in einem Team ist, bleibt dort
            b.aufteilung === 'zufall' ? T.map(({ id }) => `team empty ${id}`) : null,
            `execute as ${dpPlayers(',sort=random')} at @s run function ${fnId(P + '/zuteilen')}`,
            T.map(({ t, id }) => `tellraw @a[team=${id}] [${chatPrefix()},${textComp(L('Du spielst im Team ', 'You are in team '), 'yellow')},${textComp(pick(t.name) || t.id, t.farbe, ',bold:true')}]`)
        ]);
        add(P + '/zuteilen', tr('Spieler dem kleinsten Team zuteilen (wer schon ein Team hat, bleibt)'), [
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

    /* ---------- Rundenmodus ---------- */
    runde(rt, b) {
        const P = `bausteine/${b.id}`;
        const ns = dpNamespace();
        const PU = objOf('punkte'), KI = objOf('kills');
        const add = (path, what, lines) => rt.add(fnPath(path), fnHeader(tr`Baustein „${b.name}“: ${what}`) + fnBody(lines));
        const serie = b.modus === 'serie';
        const p = b.punkte;
        rt.hook.objectives.push(`scoreboard objectives add ${PU} dummy ${textComp(L('Punkte', 'Points'), 'gold')}`, `scoreboard objectives add ${KI} playerKillCount`);
        add(P, serie ? tr('Serie einstellen') : tr('Einzelne Runde'), [
            `scoreboard players set ${sc('serie')} ${serie ? 1 : 0}`,
            `scoreboard players set ${sc('serie_max')} ${Math.max(1, Math.round(num(b.anzahl, 3)))}`,
            `scoreboard players set ${sc('p_sieg')} ${Math.round(num(p.sieg, 0))}`,
            `scoreboard players set ${sc('p_kill')} ${Math.round(num(p.kill, 0))}`,
            `scoreboard players set ${sc('p_ueberleben')} ${Math.round(num(p.ueberleben, 0))}`,
            // erste Runde der Serie: Punkte auf 0
            `execute if score ${sc('runde')} matches ..1 run scoreboard players reset * ${PU}`,
            `scoreboard players add ${dpPlayers()} ${PU} 0`,
            `scoreboard players reset * ${KI}`,
            serie ? `scoreboard objectives setdisplay sidebar ${PU}` : null,
            serie ? `tellraw @a [${chatPrefix()},${textComp(L('Runde ', 'Round '), 'gold')},{score:{name:"#runde",objective:"${dpObj()}"},color:"gold"},${textComp(L(' von ', ' of ') + Math.max(1, Math.round(num(b.anzahl, 3))), 'gold')}]` : null,
            `scoreboard players set ${sc('runde_aktiv')} 1`
        ]);
        rt.hook.los.push(`scoreboard players set ${sc('runde_aktiv')} 0`);
        // Kills zählen (im Takt)
        if (num(p.kill, 0)) {
            rt.hook.takt.push(`execute if score ${sc('runde_aktiv')} matches 1 as @a[scores={${KI}=1..}] run function ${fnId(P + '/kills')}`);
            add(P + '/kills', tr('Punkte für Kills'), [
                `scoreboard players operation ${sc('k')} = @s ${KI}`,
                `scoreboard players operation ${sc('k')} *= ${sc('p_kill')}`,
                `scoreboard players operation @s ${PU} += ${sc('k')}`,
                `scoreboard players reset @s ${KI}`
            ]);
        }
        if (serie) {
            const pause = Math.max(1, Math.round(num(b.pause, 30)));
            rt.hook.rundenende.push(`execute if score ${sc('serie')} matches 1 if score ${sc('runde')} < ${sc('serie_max')} run return run function ${fnId(P + '/naechste')}`,
                `execute if score ${sc('serie')} matches 1 run function ${fnId(P + '/gesamtsieger')}`);
            add(P + '/naechste', tr('Nächste Runde der Serie nach der Pause'), [
                `function ${fnId('intern/aufraeumen')}`,
                tellAll(L(`Nächste Runde in ${pause} Sekunden …`, `Next round in ${pause} seconds …`), 'gold'),
                `schedule function ${fnId('start')} ${pause}s replace`
            ]);
            add(P + '/gesamtsieger', tr('Serie vorbei: Gesamtsieger ansagen'), [
                `scoreboard players set ${sc('max')} -2147483648`,
                `scoreboard players operation ${sc('max')} > @a ${PU}`,
                `execute as @a if score @s ${PU} = ${sc('max')} run tag @s add ${ns}_gesamtsieger`,
                `title @a title ${textComp(L('Gesamtsieg', 'Overall winner'), 'gold', ',bold:true')}`,
                `title @a subtitle [{selector:"@a[tag=${ns}_gesamtsieger]",color:"yellow"},${textComp(L(' – ', ' – '), 'gray')},{score:{name:"#max",objective:"${dpObj()}"},color:"yellow"},${textComp(L(' Punkte', ' points'), 'yellow')}]`,
                `tellraw @a [${chatPrefix()},${textComp(L('Gesamtsieg: ', 'Overall winner: '), 'gold')},{selector:"@a[tag=${ns}_gesamtsieger]"}]`,
                `tag @a remove ${ns}_gesamtsieger`,
                `scoreboard players set ${sc('serie')} 0`
            ]);
            rt.hook.schedules.push('start');
        }
        rt.hook.endgueltig.push(`scoreboard players set ${sc('serie')} 0`);
    },

    /* ---------- Kit ---------- */
    kit(rt, b) {
        const P = `bausteine/${b.id}`;
        const add = (path, what, lines) => rt.add(fnPath(path), fnHeader(tr`Baustein „${b.name}“: ${what}`) + fnBody(lines));
        const geben = [
            b.leeren ? 'clear @s' : null,
            b.items.filter(x => x.item?.id && availIn('items', x.item.id)).map(x => {
                const n = Math.max(1, Math.round(num(x.item.count, 1)));
                if (x.slot === 'auto') return `give @s ${itemArg(x.item)}${n !== 1 ? ' ' + n : ''}`;
                const slot = SLOT_CMD[x.slot] || x.slot;
                return `item replace entity @s ${slot} with ${itemArg(x.item)}${n !== 1 ? ' ' + n : ''}`;
            }),
            b.effekte.filter(e => e.id).map(e => `effect give @s ${nsId(e.id)} ${e.unendlich ? 'infinite' : Math.max(1, Math.round(num(e.sekunden, 30)))} ${Math.max(0, Math.round(num(e.stufe, 1)) - 1)} true`)
        ];
        add(P + '/geben', tr('Kit an einen Spieler geben (@s)'), geben);
        add(P, tr('Kit an alle geben'), [`execute as ${targetSel(b.fuer)} run function ${fnId(P + '/geben')}`]);
    },

    /* ---------- Startplattformen ---------- */
    plattformen(rt, b) {
        const P = `bausteine/${b.id}`;
        const add = (path, what, lines) => rt.add(fnPath(path), fnHeader(tr`Baustein „${b.name}“: ${what}`) + fnBody(lines));
        const pf = i => sc(`pf.${b.id}.${i}`), key = i => sc(`pfr.${b.id}.${i}`);
        const pts = b.punkte.map((p, i) => ({ ...p, i: i + 1 }));
        // Pools: je Team die eigenen Plattformen, sonst alle
        const teamIds = [...new Set(pts.map(p => p.team).filter(Boolean))];
        const pools = [{ team: '', list: pts }, ...teamIds.map(t => ({ team: t, list: pts.filter(p => p.team === t) }))];
        pts.forEach(p => add(`${P}/p${p.i}`, tr`Auf Plattform ${p.i}`, [
            `scoreboard players set ${pf(p.i)} 1`,
            `execute in ${b.dimension} run tp @s ${N(p.x) + 0.5} ${N(p.y)} ${N(p.z) + 0.5}`
        ]));
        const choose = (pool, name) => {
            const list = pool.list;
            const lines = [];
            if (b.verteilung === 'zufall') {
                // freie Plattform mit dem höchsten Zufallswert
                lines.push(`scoreboard players set ${sc('best')} -1`,
                    list.map(p => `execute if score ${pf(p.i)} matches 0 if score ${key(p.i)} > ${sc('best')} run scoreboard players operation ${sc('best')} = ${key(p.i)}`),
                    list.map(p => `execute if score ${pf(p.i)} matches 0 if score ${key(p.i)} = ${sc('best')} run return run function ${fnId(`${P}/p${p.i}`)}`));
            } else {
                lines.push(list.map(p => `execute if score ${pf(p.i)} matches 0 run return run function ${fnId(`${P}/p${p.i}`)}`));
            }
            // alle belegt: wieder freigeben und noch einmal
            lines.push(list.map(p => `scoreboard players set ${pf(p.i)} 0`), `function ${fnId(`${P}/${name}`)}`);
            return lines;
        };
        pools.forEach(pool => add(`${P}/waehle${pool.team ? '_' + pool.team : ''}`, pool.team ? tr`Freie Plattform für Team ${pool.team}` : tr('Freie Plattform wählen'), choose(pool, `waehle${pool.team ? '_' + pool.team : ''}`)));
        add(`${P}/platzieren`, tr('Einen Spieler (@s) auf eine Plattform setzen'), [
            teamIds.map(t => {
                const found = allTeams().find(x => x.t.id === t);
                return found ? `execute if entity @s[team=${teamId(found.b, found.t)}] run return run function ${fnId(`${P}/waehle_${t}`)}` : null;
            }),
            `function ${fnId(`${P}/waehle`)}`
        ]);
        add(P, tr('Alle Spieler auf Plattformen verteilen'), [
            pts.map(p => `scoreboard players set ${pf(p.i)} 0`),
            b.verteilung === 'zufall' ? pts.map(p => `execute store result score ${key(p.i)} run random value 0..1000000`) : null,
            `execute as ${dpPlayers()} run function ${fnId(`${P}/platzieren`)}`
        ]);
        // Respawn kann vor dem ersten Verteilen kommen: Zustand anlegen
        rt.hook.los.push(...pts.map(p => `scoreboard players set ${pf(p.i)} 0`), ...pts.map(p => `scoreboard players set ${key(p.i)} ${p.i}`));
    },

    /* ---------- Countdown ---------- */
    countdown(rt, b) {
        const P = `bausteine/${b.id}`;
        const ns = dpNamespace();
        const add = (path, what, lines) => rt.add(fnPath(path), fnHeader(tr`Baustein „${b.name}“: ${what}`) + fnBody(lines));
        const n = Math.max(1, Math.round(num(b.sekunden, 10)));
        const cd = sc(`cd.${b.id}`);
        const num_ = st => `{score:{name:"#cd.${b.id}",objective:"${dpObj()}"}${st}}`;
        const text = pick(b.text).trim() || '{s}';
        const comp = textWith(text.includes('{s}') ? text : text + ' {s}', 'gold', true, { s: num_ });
        const show = b.anzeige === 'actionbar' ? `title @a actionbar ${comp}` : `title @a title ${comp}`;
        const freeze = mod => [`execute as ${dpPlayers()} run attribute @s minecraft:movement_speed modifier ${mod}`,
            `execute as ${dpPlayers()} run attribute @s minecraft:jump_strength modifier ${mod}`];
        const unfreeze = [`execute as @a run attribute @s minecraft:movement_speed modifier remove ${ns}:festhalten`,
            `execute as @a run attribute @s minecraft:jump_strength modifier remove ${ns}:festhalten`];
        add(P, tr`Countdown ${n} Sekunden starten`, [
            `scoreboard players set ${cd} ${n}`,
            b.anzeige !== 'actionbar' ? 'title @a times 0 25 5' : null,
            b.festhalten ? freeze(`add ${ns}:festhalten -1 add_multiplied_total`) : null,
            `function ${fnId(P + '/tick')}`
        ]);
        add(P + '/tick', tr('Eine Sekunde anzeigen'), [
            show,
            b.ton ? 'execute as @a at @s run playsound minecraft:block.note_block.hat master @s ~ ~ ~ 1 1' : null,
            `scoreboard players remove ${cd} 1`,
            `execute if score ${cd} matches 1.. run schedule function ${fnId(P + '/tick')} 1s replace`,
            `execute if score ${cd} matches ..0 run schedule function ${fnId(P + '/ende')} 1s replace`
        ]);
        add(P + '/ende', tr('Countdown fertig'), [
            `title @a ${b.anzeige === 'actionbar' ? 'actionbar' : 'title'} ${textComp(pick(b.endtext) || L('Los!', 'Go!'), 'green', ',bold:true')}`,
            b.ton ? 'execute as @a at @s run playsound minecraft:block.note_block.pling master @s ~ ~ ~ 1 2' : null,
            b.festhalten ? unfreeze : null,
            dpEvent(rt, `countdown_${b.id}`)
        ]);
        rt.hook.schedules.push(P + '/tick', P + '/ende');
        if (b.festhalten) rt.hook.stop.push(...unfreeze);
    },

    /* ---------- Weltgrenze ---------- */
    weltgrenze(rt, b) {
        const P = `bausteine/${b.id}`;
        const ns = dpNamespace();
        const add = (path, what, lines) => rt.add(fnPath(path), fnHeader(tr`Baustein „${b.name}“: ${what}`) + fnBody(lines));
        const wb = c => `execute in minecraft:overworld run worldborder ${c}`;
        const coord = v => { const s = String(+(+v).toFixed(2)); return s.includes('.') ? s : s + '.0'; };   // ganze Zahl = Blockmitte, deshalb immer mit Nachkomma
        const T = DP_VERSION.wbZeit;
        add(P, tr('Weltgrenze auf Startgröße setzen'), [
            b.nachher === 'vorher' ? `execute unless score ${sc('wb_gemerkt')} matches 1 store result score ${sc('wb_vorher')} run ${wb('get')}` : null,
            b.nachher === 'vorher' ? `scoreboard players set ${sc('wb_gemerkt')} 1` : null,
            wb(`center ${coord(b.mitte.x)} ${coord(b.mitte.z)}`),
            wb(`set ${Math.max(1, num(b.start, 500))}`),
            wb(`damage amount ${Math.max(0, num(b.schaden, 0.2))}`),
            wb(`damage buffer ${Math.max(0, num(b.puffer, 5))}`),
            wb(`warning distance ${Math.max(0, Math.round(num(b.warnBloecke, 5)))}`),
            wb(`warning time ${T(num(b.warnSekunden, 15))}`)
        ]);
        b.phasen.forEach((ph, i) => {
            const k = i + 1;
            const shrink = [wb(`set ${Math.max(1, num(ph.groesse, 100))} ${T(num(ph.dauer, 60))}`),
                tellAll(L(`Die Grenze schrumpft auf ${num(ph.groesse, 100)} Blöcke!`, `The border shrinks to ${num(ph.groesse, 100)} blocks!`), 'red')];
            const wait = Math.max(0, Math.round(num(ph.warten, 0)));
            add(`${P}/phase_${k}`, tr`Phase ${k}: warten, dann schrumpfen`, wait ? [`schedule function ${fnId(`${P}/phase_${k}_jetzt`)} ${wait}s replace`] : [`function ${fnId(`${P}/phase_${k}_jetzt`)}`]);
            add(`${P}/phase_${k}_jetzt`, tr`Phase ${k}: schrumpfen`, shrink);
            // alle Phasen nacheinander: nach dem Schrumpfen die nächste
            add(`${P}/kette_${k}`, tr`Phasen nacheinander ab ${k}`, wait ? [`schedule function ${fnId(`${P}/kette_${k}_jetzt`)} ${wait}s replace`] : [`function ${fnId(`${P}/kette_${k}_jetzt`)}`]);
            add(`${P}/kette_${k}_jetzt`, tr`Phase ${k} schrumpfen, danach weiter`, [shrink,
                k < b.phasen.length ? `schedule function ${fnId(`${P}/kette_${k + 1}`)} ${Math.max(1, Math.round(num(ph.dauer, 60)))}s replace` : null]);
            rt.hook.schedules.push(`${P}/phase_${k}_jetzt`, `${P}/kette_${k}_jetzt`, `${P}/kette_${k}`);
        });
        add(`${P}/alle`, tr('Startgröße, dann alle Phasen nacheinander'), [`function ${fnId(P)}`, b.phasen.length ? `function ${fnId(`${P}/kette_1`)}` : null]);
        if (b.nachher === 'start') rt.hook.stop.push(wb(`set ${Math.max(1, num(b.start, 500))}`));
        if (b.nachher === 'vorher') {
            rt.hook.stop.push(`execute if score ${sc('wb_gemerkt')} matches 1 store result storage ${ns}:tmp v int 1 run scoreboard players get ${sc('wb_vorher')}`,
                `execute if score ${sc('wb_gemerkt')} matches 1 run function ${fnId(P + '/zurueck')} with storage ${ns}:tmp`,
                `scoreboard players set ${sc('wb_gemerkt')} 0`);
            add(P + '/zurueck', tr('Größe von vor der Runde wiederherstellen'), [`$${wb('set $(v)')}`]);
        }
    },

    /* ---------- Nachricht ---------- */
    nachricht(rt, b) {
        const team = b.an ? allTeams().find(x => x.t.id === b.an) : null;
        const target = team ? `@a[team=${teamId(team.b, team.t)}]` : '@a';
        const col = b.farbe || 'white';
        const extra = b.fett ? ',bold:true' : '';
        const lines = [];
        if (b.art === 'titel') {
            if (pick(b.untertitel)) lines.push(`title ${target} subtitle ${textComp(pick(b.untertitel), 'white')}`);
            lines.push(`title ${target} title ${textComp(pick(b.titel) || ' ', col, extra)}`);
        } else if (b.art === 'actionbar') lines.push(`title ${target} actionbar ${textComp(pick(b.titel), col, extra)}`);
        else lines.push(`tellraw ${target} [${chatPrefix()},${textComp(pick(b.titel), col, extra)}]`);
        if (b.ton) lines.push(`execute as ${target} at @s run playsound ${nsId(b.ton)} master @s ~ ~ ~ 1 1`);
        rt.add(fnPath(`bausteine/${b.id}`), fnHeader(tr`Baustein „${b.name}“: Nachricht`) + fnBody(lines));
    },

    /* ---------- Spielregeln ---------- */
    regeln(rt, b) {
        const P = `bausteine/${b.id}`;
        const ns = dpNamespace();
        const add = (path, what, lines) => rt.add(fnPath(path), fnHeader(tr`Baustein „${b.name}“: ${what}`) + fnBody(lines));
        const set = [], save = [], restore = [];
        const rule = (key, an) => {
            const name = DP_VERSION.gamerule(key);
            if (!name) return;
            const val = key === 'feuer' ? DP_VERSION.feuerWert(an) : String(an);
            const mem = sc(`gr.${b.id}.${key}`);
            save.push(`execute store result score ${mem} run gamerule ${name}`);
            set.push(`gamerule ${name} ${val}`);
            if (GAMERULES[key].zahl && vAtLeast('1.21.11')) {
                restore.push(`execute store result storage ${ns}:tmp v int 1 run scoreboard players get ${mem}`, `function ${fnId(`${P}/gr_${key}`)} with storage ${ns}:tmp`);
                add(`${P}/gr_${key}`, tr`Regel ${name} zurücksetzen`, [`$gamerule ${name} $(v)`]);
            } else {
                restore.push(`execute if score ${mem} matches 1.. run gamerule ${name} true`, `execute if score ${mem} matches ..0 run gamerule ${name} false`);
            }
        };
        for (const [key, v] of Object.entries(b.werte)) if (v === 'an' || v === 'aus') rule(key, v === 'an');
        if (b.tageszeit === 'fest') { rule('zeit', false); set.push(`time set ${Math.round(num(b.zeit, 6000))}`); }
        if (b.wetter === 'klar') { rule('wetter', false); set.push('weather clear'); }
        const reset = b.spielerReset ? [
            'effect clear @a',
            'effect give @a minecraft:instant_health 1 20 true',
            'effect give @a minecraft:saturation 1 20 true',
            'execute as @a run attribute @s minecraft:movement_speed modifier remove ' + ns + ':festhalten',
            b.spielmodus ? `gamemode ${b.spielmodus} ${dpPlayers()}` : `gamemode survival ${dpPlayers(',gamemode=spectator')}`
        ] : (b.spielmodus ? [`gamemode ${b.spielmodus} ${dpPlayers()}`] : []);
        add(P, tr('Spielregeln setzen'), [
            b.zuruecksetzen ? [`execute unless score ${sc(`gr.${b.id}.gemerkt`)} matches 1 run function ${fnId(P + '/merken')}`] : null,
            set, reset
        ]);
        if (b.zuruecksetzen && save.length) {
            add(P + '/merken', tr('Werte von vor der Runde merken'), [save, `scoreboard players set ${sc(`gr.${b.id}.gemerkt`)} 1`]);
            rt.hook.stop.push(`execute if score ${sc(`gr.${b.id}.gemerkt`)} matches 1 run function ${fnId(P + '/zurueck')}`);
            add(P + '/zurueck', tr('Spielregeln wie vor der Runde'), [restore, `scoreboard players set ${sc(`gr.${b.id}.gemerkt`)} 0`]);
        } else if (b.zuruecksetzen) {
            add(P + '/merken', tr('Werte von vor der Runde merken'), [`scoreboard players set ${sc(`gr.${b.id}.gemerkt`)} 1`]);
        }
    },

    /* ---------- Effekte ---------- */
    effekte(rt, b) {
        const P = `bausteine/${b.id}`;
        const add = (path, what, lines) => rt.add(fnPath(path), fnHeader(tr`Baustein „${b.name}“: ${what}`) + fnBody(lines));
        const amp = Math.max(0, Math.round(num(b.stufe, 1)) - 1);
        const hide = b.partikel ? 'false' : 'true';
        const id = nsId(b.effekt);
        if (b.ziel !== 'gebiet') {
            add(P, tr('Effekt für alle'), [`effect give ${dpPlayers()} ${id} ${b.unendlich ? 'infinite' : Math.max(1, Math.round(num(b.sekunden, 30)))} ${amp} ${hide}`]);
            rt.hook.stop.push(`effect clear @a ${id}`);
            return;
        }
        const g = gebietById(b.gebiet);
        const box = triggerBox(g);
        const z = sc(`eff.${b.id}`);
        add(P, tr`Effekt-Zone im Gebiet „${g.name}“ einschalten`, [`scoreboard players set ${z} ${b.unendlich ? -1 : Math.max(1, Math.round(num(b.sekunden, 30))) * 20}`]);
        rt.hook.los.push(`scoreboard players set ${z} 0`);
        rt.hook.takt.push(`execute if score ${z} matches 1.. run scoreboard players remove ${z} ${TAKT}`,
            `execute unless score ${z} matches 0 in ${g.dimension} run effect give ${boxSelector(box, `,scores={${dpObj('s')}=1}`)} ${id} 2 ${amp} ${hide}`);
    },

    /* ---------- Siegbedingung ---------- */
    sieg(rt, b) {
        const P = `bausteine/${b.id}`;
        const ns = dpNamespace();
        const S = dpObj('s'), LE = objOf('leben'), TO = objOf('tode'), PU = objOf('punkte');
        const add = (path, what, lines) => rt.add(fnPath(path), fnHeader(tr`Baustein „${b.name}“: ${what}`) + fnBody(lines));
        const leben = Math.max(1, Math.round(num(b.leben, 1)));
        const teams = b.art === 'team' ? allTeams() : [];
        const plat = blockById(b.plattformen);
        const kits = (state.bausteine || []).filter(k => k.typ === 'kit' && blocksInAblauf().has(k.id));
        const hasRunde = (state.bausteine || []).some(r => r.typ === 'runde' && blocksInAblauf().has(r.id));
        rt.hook.objectives.push(`scoreboard objectives add ${LE} dummy`, `scoreboard objectives add ${TO} deathCount`);
        add(P, tr('Siegprüfung einschalten'), [
            `scoreboard players set ${dpPlayers()} ${LE} ${leben}`,
            `scoreboard players reset * ${TO}`,
            b.art === 'team'
                ? [teams.map(({ b: mb, t }) => `execute store result score ${sc('st.' + t.id)} if entity ${dpPlayers(`,team=${teamId(mb, t)}`)}`),
                    `scoreboard players set ${sc('start_n')} 0`,
                    teams.map(({ t }) => `execute if score ${sc('st.' + t.id)} matches 1.. run scoreboard players add ${sc('start_n')} 1`)]
                : `execute store result score ${sc('start_n')} if entity ${dpPlayers()}`,
            `scoreboard players set ${sc('sieg_aktiv')} 1`
        ]);
        rt.hook.los.push(`scoreboard players set ${sc('sieg_aktiv')} 0`);
        // Tod und Respawn
        rt.hook.takt.push(`execute if score ${sc('sieg_aktiv')} matches 1 as ${dpPlayers('', `${TO}=1..`)} run function ${fnId(P + '/tod')}`,
            `execute as @e[type=minecraft:player,tag=${ns}_tot] run function ${fnId(P + '/respawn')}`);
        const survive = hasRunde ? [`execute as ${dpPlayers()} run scoreboard players operation @s ${PU} += ${sc('p_ueberleben')}`] : [];
        add(P + '/tod', tr('Ein Spieler ist gestorben'), [
            `scoreboard players reset @s ${TO}`,
            `scoreboard players remove @s ${LE} 1`,
            `execute if score @s ${LE} matches 1.. run tag @s add ${ns}_tot`,
            `execute if score @s ${LE} matches 1.. run tellraw @s [${chatPrefix()},${textComp(L('Du hast noch ', 'Lives left: '), 'yellow')},{score:{name:"@s",objective:"${LE}"},color:"red"},${textComp(L(' Leben.', ''), 'yellow')}]`,
            `execute if score @s ${LE} matches 1.. run return 0`,
            // ausgeschieden
            `scoreboard players set @s ${S} 2`,
            `gamemode spectator @s`,
            `tellraw @a [${chatPrefix()},{selector:"@s",color:"red"},${textComp(L(' ist ausgeschieden.', ' has been eliminated.'), 'gray')}]`,
            survive
        ]);
        const kitLines = kits.filter(k => k.beiRespawn).map(k => {
            if (!k.fuer) return `function ${fnId(`bausteine/${k.id}/geben`)}`;
            const found = allTeams().find(x => x.t.id === k.fuer);
            return found ? `execute if entity @s[team=${teamId(found.b, found.t)}] run function ${fnId(`bausteine/${k.id}/geben`)}` : null;
        });
        add(P + '/respawn', tr('Nach dem Respawn: Plattform und Kit'), [
            `tag @s remove ${ns}_tot`,
            b.respawn !== 'welt' && plat ? `function ${fnId(`bausteine/${plat.id}/platzieren`)}` : null,
            kitLines
        ]);
        // Sieg prüfen
        const winners = b.art === 'team' ? null : `@a[scores={${S}=1}]`;
        const placeholders = {
            sieger: st => winners ? `{selector:${JSON.stringify(winners)}${st}}` : `{text:"#TEAM#"${st}}`
        };
        const ansage = pick(b.ansage) || '{sieger}';
        const announce = (name, color) => {
            const comp = textWith(ansage, 'gold', true, { sieger: st => (name ? textComp(name, color, ',bold:true') : placeholders.sieger(st)) });
            return [`title @a title ${comp}`, `tellraw @a [${chatPrefix()},${comp}]`, 'execute as @a at @s run playsound minecraft:ui.toast.challenge_complete master @s ~ ~ ~ 1 1'];
        };
        const pointsWin = hasRunde ? sel => `execute as ${sel} run scoreboard players operation @s ${PU} += ${sc('p_sieg')}` : () => null;
        const after = Math.max(1, Math.round(num(b.feiern, 10)));
        const end = [`scoreboard players set ${sc('sieg_aktiv')} 0`, dpEvent(rt, 'sieg'), `schedule function ${fnId('intern/rundenende')} ${after}s replace`];
        if (b.art === 'team') {
            rt.hook.takt.push(`execute if score ${sc('sieg_aktiv')} matches 1 run function ${fnId(P + '/pruefen')}`);
            add(P + '/pruefen', tr('Ist nur noch ein Team übrig?'), [
                `scoreboard players set ${sc('teams_da')} 0`,
                teams.map(({ b: mb, t }) => [`execute store result score ${sc('st.' + t.id)} if entity ${dpPlayers(`,team=${teamId(mb, t)}`)}`,
                    `execute if score ${sc('st.' + t.id)} matches 1.. run scoreboard players add ${sc('teams_da')} 1`]),
                `execute if score ${sc('start_n')} matches 2.. if score ${sc('teams_da')} matches ..1 run function ${fnId(P + '/gewonnen')}`
            ]);
            add(P + '/gewonnen', tr('Ein Team hat gewonnen'), [
                teams.map(({ b: mb, t }) => `execute if score ${sc('st.' + t.id)} matches 1.. run function ${fnId(`${P}/team_${t.id}`)}`),
                `execute if score ${sc('teams_da')} matches 0 run title @a title ${textComp(L('Unentschieden', 'Draw'), 'gray', ',bold:true')}`,
                end
            ]);
            teams.forEach(({ b: mb, t }) => add(`${P}/team_${t.id}`, tr`Team ${t.id} hat gewonnen`, [
                announce(pick(t.name) || t.id, t.farbe), pointsWin(`@a[team=${teamId(mb, t)},scores={${S}=1..2}]`)]));
        } else {
            rt.hook.takt.push(`execute if score ${sc('sieg_aktiv')} matches 1 store result score ${sc('lebend_n')} if entity ${dpPlayers()}`,
                `execute if score ${sc('sieg_aktiv')} matches 1 if score ${sc('start_n')} matches 2.. if score ${sc('lebend_n')} matches ..1 run function ${fnId(P + '/gewonnen')}`);
            add(P + '/gewonnen', tr('Ein Spieler hat gewonnen'), [
                `execute if score ${sc('lebend_n')} matches 1 run function ${fnId(P + '/ansage')}`,
                `execute if score ${sc('lebend_n')} matches 0 run title @a title ${textComp(L('Unentschieden', 'Draw'), 'gray', ',bold:true')}`,
                pointsWin(dpPlayers()),
                end
            ]);
            add(P + '/ansage', tr('Sieger ansagen'), announce(null));
        }
        // Wer während der Runde dazukommt
        rt.hook.nachzuegler.push(...(b.nachzuegler === 'mitspielen' ? [
            `scoreboard players set @s ${S} 1`,
            `execute if score ${sc('sieg_aktiv')} matches 1 run scoreboard players set @s ${LE} ${leben}`,
            ...(state.bausteine || []).filter(m => m.typ === 'modus' && m.modus === 'teams' && blocksInAblauf().has(m.id)).map(m => `function ${fnId(`bausteine/${m.id}/zuteilen`)}`),
            plat ? `function ${fnId(`bausteine/${plat.id}/platzieren`)}` : null,
            ...kits.map(k => {
                if (!k.fuer) return `function ${fnId(`bausteine/${k.id}/geben`)}`;
                const found = allTeams().find(x => x.t.id === k.fuer);
                return found ? `execute if entity @s[team=${teamId(found.b, found.t)}] run function ${fnId(`bausteine/${k.id}/geben`)}` : null;
            }),
            tellAll(L('Du steigst in die laufende Runde ein.', 'You join the running round.'), 'yellow', '@s')
        ].filter(Boolean) : [
            `scoreboard players set @s ${S} 3`,
            `gamemode spectator @s`,
            tellAll(L('Eine Runde läuft – du schaust bis zur nächsten zu.', 'A round is running – you are spectating until the next one.'), 'yellow', '@s')
        ]));
        rt.hook.schedules.push('intern/rundenende');
        rt.hook.stop.push(`tag @a remove ${ns}_tot`, `scoreboard players set ${sc('sieg_aktiv')} 0`);
    }
};
