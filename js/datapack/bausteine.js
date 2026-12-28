'use strict';

/* =====================================================================
 * Bausteine – Datenmodell und Datapack-Funktionen
 *
 * Jeder Baustein wird eine Funktion <ns>:bausteine/<id>, die eine Regel aufruft (Dann: Baustein)
 * (bei der Weltgrenze je Phase eine eigene). Was ein Baustein während der ganzen Runde braucht
 * (z. B. Effekt-Zonen), hängt er an den Takt – es wirkt aber erst, wenn der
 * Regel ihn aufgerufen hat. Die Oberfläche steht in bausteine/bausteine.js.
 * ===================================================================== */

// Was für die ganze Runde gilt (Spielmodus, Teams, Kit, Regeln, Sieg), steht in den Spiel-Einstellungen (datapack/spiel.js).
// Deren Vorgaben (BLOCK_DEFAULTS) und Editoren (bausteine/bausteine.js) werden dort weiterverwendet.
const BLOCK_TYPES = [
    { typ: 'plattformen', label: tr('Startplattformen'), icon: 'lodestone', desc: tr('Spieler auf Plattformen verteilen') },
    { typ: 'countdown', label: tr('Countdown'), icon: 'repeater', desc: tr('Herunterzählen, Spieler festhalten') },
    { typ: 'weltgrenze', label: tr('Weltgrenze'), icon: 'barrier', desc: tr('Startgröße und Schrumpf-Phasen') },
    { typ: 'nachricht', label: tr('Nachricht'), icon: 'oak_sign', desc: tr('Titel, Chat oder Actionbar') },
    { typ: 'effekte', label: tr('Effekte'), icon: 'potion', desc: tr('Für alle oder in einem Gebiet') }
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
    kit: () => ({ fuer: '', leeren: true, items: [], effekte: [], wann: 'start', waehlbar: false }),
    plattformen: () => ({ dimension: 'minecraft:overworld', punkte: [], verteilung: 'zufall' }),
    countdown: () => ({ sekunden: 10, anzeige: 'titel', ton: true, festhalten: true, text: { de: '', en: '' }, endtext: { de: 'Los!', en: 'Go!' } }),
    weltgrenze: () => ({ dim: 'minecraft:overworld', mitte: { x: 0, z: 0 }, start: 500, schaden: 0.2, puffer: 5, warnBloecke: 5, warnSekunden: 15, phasen: [{ warten: 300, groesse: 100, dauer: 300 }], nachher: 'start' }),
    nachricht: () => ({ art: 'titel', titel: { de: '', en: '' }, untertitel: { de: '', en: '' }, farbe: 'gold', fett: true, ton: '', an: '' }),
    regeln: () => ({ werte: { mobSpawn: 'aus' }, tageszeit: '', zeit: 6000, wetter: '', spielmodus: 'survival', spielerReset: true, zuruecksetzen: true }),
    effekte: () => ({ effekt: 'speed', stufe: 1, sekunden: 30, unendlich: false, ziel: 'alle', gebiet: '', partikel: false }),
    sieg: () => ({ art: 'spieler', leben: 1, spielerTod: 'leben', kampfSek: 0, respawn: 'welt', plattformen: '', nachzuegler: 'zuschauer', ansage: { de: '{sieger} hat gewonnen!', en: '{sieger} wins!' }, feiern: 10 })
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
const allTeams = () => (state.spiel?.modus?.modus === 'teams' ? state.spiel.modus.teams.map(t => ({ b: state.spiel.modus, t })) : []);
// Ziel-Selektor „alle Teilnehmer“ oder ein Team
function targetSel(team) {
    if (!team) return dpPlayers();
    const found = allTeams().find(x => x.t.id === team);
    return dpPlayers(found ? `,team=${teamId(found.b, found.t)}` : '');
}

/* ---------- Prüfung ---------- */
function checkBlock(b, problems) {
    const L0 = tr`Baustein „${b.name || b.id}“`;
    const err = m => problems.push(['err', `${L0}: ${m}`]);
    const warn = m => problems.push(['warn', `${L0}: ${m}`]);
    if (!/^[a-z0-9_]+$/.test(b.id)) err(tr`Die ID „${b.id}“ darf nur a–z, 0–9 und _ enthalten.`);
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
}

/* ---------- Datapack ---------- */
DATAPACK_PARTS.push(rt => {
    if (!datapackSupported()) return;
    const ids = new Set();
    const used = blocksInRegeln();
    // Startplattformen des Startpakets laufen über die Spiel-Einstellungen
    if (state.spiel?.start?.an && state.spiel.start.plattformen) used.add(state.spiel.start.plattformen);
    for (const b of state.bausteine || []) {
        if (ids.has(b.id)) { rt.problems.push(['err', tr`Zwei Bausteine haben die ID „${b.id}“.`]); continue; }
        ids.add(b.id);
        const before = rt.problems.filter(p => p[0] === 'err').length;
        checkBlock(b, rt.problems);
        if (rt.problems.filter(p => p[0] === 'err').length > before) continue;
        if (used.has(b.id)) BLOCK_WRITERS[b.typ](rt, b);
        else {
            // in keiner Regel: Funktionen trotzdem schreiben (von Hand aufrufbar), aber nichts an Takt, Start oder Stop hängen
            rt.problems.push(['warn', tr`Baustein „${b.name}“ steht in keiner Regel und wird nie ausgeführt.`]);
            const hook = Object.fromEntries(Object.keys(rt.hook).map(k => [k, []]));
            BLOCK_WRITERS[b.typ]({ ...rt, hook }, b);
        }
    }
});

const BLOCK_WRITERS = {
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
        // bis 1.21.x teilen sich alle Dimensionen eine Grenze, ab 26.x hat jede ihre eigene (auf Servern geprüft)
        const wb = c => `execute in ${b.dim || 'minecraft:overworld'} run worldborder ${c}`;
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
    }
};
