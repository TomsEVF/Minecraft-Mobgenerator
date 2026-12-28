'use strict';

/* =====================================================================
 * Räume im Datapack: In welchem Raum ist jeder Spieler?
 *
 *   raeume/spieler      als jeder Spieler im Takt: Raum suchen, Wechsel melden
 *   raeume/suchen       Position lesen, Entscheidungsbaum ab raeume/b/0
 *   raeume/b/<k>        k-d-Baum über alle Quader: je Knoten ein Vergleich, unten höchstens 4 Quader
 *   raeume/wechsel      Raum gewechselt: Name anzeigen
 *   raeume/name         Name des Raums in der Actionbar
 *
 * Scoreboards: <ns>.raum (Nummer des Raums, 0 = keiner) und <ns>.raum_vorher. Nummer = Platz in der Raum-Liste + 1.
 * Geprüft wird der Block der Füße (Pos abgerundet); ein Quader gilt von y1 − 1 (Stufen, Teppich) bis y2 + 1 (Springen).
 * Spawnplätze für Spawn-Gebiete und Regeln mit Mobs im Raum stehen im Storage <ns>:raeume als Liste [{x, y, z}] je Raum-ID.
 * Läuft nur, wenn etwas Räume braucht (Spawn-Gebiet im Raum, Regel mit Ort „Raum“, Raumnamen anzeigen).
 * Auf Betreten und Verlassen reagieren Regeln (datapack/regeln.js) – sie zählen die Spieler mit <ns>.raum = Nummer.
 * ===================================================================== */

const raumNummer = id => (state.welt.raeume || []).findIndex(r => r.id === id) + 1;
// Spieler im Raum (nicht zuschauend), optional mit weiteren Scores (z. B. Glocke)
const raumSpieler = (id, scores = '') => `@a[scores={${dpObj('raum')}=${raumNummer(id)}${scores ? ',' + scores : ''}},gamemode=!spectator]`;

// Wird die Raum-Erkennung im Datapack gebraucht?
function raeumeGebraucht() {
    const w = state.welt;
    if (!(w.raeume || []).length) return false;
    if (w.raumAnzeige || w.ortsname?.an) return true;
    if ((w.gebiete || []).some(g => g.art === 'raum')) return true;
    return regelnBrauchenRaeume();
}

function checkRaum(r, problems) {
    const L0 = tr`Raum „${r.name || r.id}“`;
    if (!/^[a-z0-9_]+$/.test(r.id)) problems.push(['err', tr`${L0}: Die ID „${r.id}“ darf nur a–z, 0–9 und _ enthalten.`]);
    if (!r.quader.length) problems.push(['err', tr`${L0}: Er hat keine Fläche.`]);
    else if (r.quader.length > 64) problems.push(['warn', tr`${L0}: Er besteht aus ${r.quader.length} Quadern. Das geht, kostet aber etwas Rechenzeit – vielleicht in mehrere Räume teilen?`]);
}
function checkRaeume(problems) {
    for (const r of state.welt.raeume || []) checkRaum(r, problems);
}

/* ---------- Entscheidungsbaum ---------- */
// boxes: [{ x1, y1, z1, x2, y2, z2, n }] (y schon mit Spielraum) → Funktionen raeume/b/<k>
function writeRaumBaum(rt, boxes) {
    const S = { x: sc('rx'), y: sc('ry'), z: sc('rz') };
    const R = dpObj('raum');
    let next = 0;
    const node = list => {
        const k = next++;
        const path = `raeume/b/${k}`;
        let lines = null;
        if (list.length > 4) {
            // Achse mit der besten Teilung (die größere Hälfte möglichst klein)
            let best = null;
            for (const a of ['x', 'z', 'y']) {
                const mitten = list.map(b => (b[a + '1'] + b[a + '2']) / 2).sort((p, q) => p - q);
                const v = Math.floor(mitten[Math.floor((mitten.length - 1) / 2)]);
                const lo = list.filter(b => b[a + '1'] <= v), hi = list.filter(b => b[a + '2'] > v);
                const groesser = Math.max(lo.length, hi.length);
                if (groesser < list.length && (!best || groesser < best.groesser)) best = { a, v, lo, hi, groesser };
            }
            if (best) {
                const kl = node(best.lo), kh = node(best.hi);
                lines = [`execute if score ${S[best.a]} matches ..${best.v} run function ${fnId(`raeume/b/${kl}`)}`,
                    `execute if score ${S[best.a]} matches ${best.v + 1}.. run function ${fnId(`raeume/b/${kh}`)}`];
            }
        }
        // Blatt: die Quader nacheinander (der erste passende gewinnt)
        if (!lines) lines = list.map(b => `execute if score ${S.x} matches ${b.x1}..${b.x2} if score ${S.z} matches ${b.z1}..${b.z2} if score ${S.y} matches ${b.y1}..${b.y2} run return run scoreboard players set @s ${R} ${b.n}`);
        rt.add(fnPath(path), fnHeader(tr`Räume: Entscheidungsbaum, Knoten ${k} (${list.length} Quader)`) + fnBody(lines));
        return k;
    };
    node(boxes);
    return next;
}

DATAPACK_PARTS.push(rt => {
    if (!datapackSupported() || !raeumeGebraucht()) return;
    const before = rt.problems.filter(p => p[0] === 'err').length;
    checkRaeume(rt.problems);
    if (rt.problems.filter(p => p[0] === 'err').length > before) return;
    const ns = dpNamespace();
    const R = dpObj('raum'), RV = dpObj('raum_vorher');
    const raeume = state.welt.raeume;
    const add = (path, what, lines) => rt.add(fnPath(`raeume/${path}`), fnHeader(tr`Räume: ${what}`) + fnBody(lines));

    rt.hook.objectives.push(`scoreboard objectives add ${R} dummy`, `scoreboard objectives add ${RV} dummy`);
    rt.hook.los.push(`scoreboard players reset * ${R}`, `scoreboard players reset * ${RV}`);
    rt.hook.taktVor.push(`execute as @a at @s run function ${fnId('raeume/spieler')}`);

    // Alle Quader, mit Spielraum in der Höhe
    const boxes = raeume.flatMap((r, i) => r.quader.map(q => ({ x1: q.x1, x2: q.x2, z1: q.z1, z2: q.z2, y1: q.y1 - 1, y2: q.y2 + 1, n: i + 1 })));
    writeRaumBaum(rt, boxes);

    add('spieler', tr('als Spieler: Raum suchen, Wechsel melden (im Takt)'), [
        `scoreboard players operation @s ${RV} = @s ${R}`,
        `scoreboard players set @s ${R} 0`,
        `execute if dimension minecraft:overworld unless entity @s[gamemode=spectator] run function ${fnId('raeume/suchen')}`,
        `execute unless score @s ${R} = @s ${RV} run function ${fnId('raeume/wechsel')}`
    ]);
    add('suchen', tr('Position lesen und im Entscheidungsbaum suchen'), [
        `execute store result score ${sc('rx')} run data get entity @s Pos[0]`,
        `execute store result score ${sc('ry')} run data get entity @s Pos[1]`,
        `execute store result score ${sc('rz')} run data get entity @s Pos[2]`,
        `function ${fnId('raeume/b/0')}`
    ]);

    const wechsel = [];
    if (state.welt.raumAnzeige && !state.welt.ortsname?.an) {     // sonst zeigt datapack/ortsname.js den Namen
        wechsel.push(`execute if score @s ${R} matches 1.. run function ${fnId('raeume/name')}`);
        add('name', tr('Name des Raums in der Actionbar'), raeume.map((r, i) =>
            `execute if score @s ${R} matches ${i + 1} run return run title @s actionbar ${textComp(r.name || r.id, 'gold')}`));
    }
    add('wechsel', tr('Spieler hat den Raum gewechselt'), wechsel.length ? wechsel : ['return 0']);

    // Spawnplätze für Spawn-Gebiete und Regeln mit Mobs im Raum
    const mitPlaetzen = new Set([...(state.welt.gebiete || []).filter(g => g.art === 'raum').map(g => g.raum), ...regelRaeumeMitMobs()]);
    for (const r of raeume) {
        if (!mitPlaetzen.has(r.id) || !r.plaetze.length) continue;
        rt.hook.los.push(plaetzeCmd(r.id, r.plaetze));
    }
});
