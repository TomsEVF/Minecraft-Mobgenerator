'use strict';

/* =====================================================================
 * Tode, Kills und benutzte Items – was Regeln und Siegbedingung gemeinsam brauchen
 *
 * Entsteht nur, wenn etwas davon gebraucht wird (Regel „Spieler stirbt“, „Spieler tötet“, „Item benutzt“, oder
 * Siegbedingung „vom Spieler getötet = sofort raus“). Reihenfolge im Takt: tode/ursache steht ganz vorn (taktVor), dann
 * kommen die Regeln und spiel/sieg/tod, ganz am Ende werden die Zähler zurückgesetzt.
 *
 * Scoreboards:
 *   <ns>.gestorben   Tode seit dem letzten Takt
 *   <ns>.durchspieler  davon mit einem Spieler als Täter (Statistik; Minecraft rechnet einen Treffer 5 Sekunden lang an)
 *   <ns>.durch       Ursache des letzten Tods: 1 = Spieler, 0 = Monster oder Unfall
 *   <ns>.getoetet    getötete Spieler seit dem letzten Takt
 *   <ns>.kampf       Restzeit des Kampfs in Ticks · <ns>.kvon Nummer des letzten Angreifers · <ns>.nr Nummer des Spielers
 *
 * Kampf-Frist (sieg.kampfSek, z. B. 15 s): Trifft ein Spieler einen anderen, startet beim Opfer die Uhr (Fortschritt
 * „treffer“). Stirbt es, bevor sie abläuft – egal woran –, zählt das als Kill des Angreifers.
 *
 * „Item benutzt“ (intern/benutzt) läuft in jedem Tick: Nur so steht noch fest, welches Item der Spieler in der Hand hatte.
 * ===================================================================== */

const siegNachUrsache = () => !!state.spiel?.sieg?.an && state.spiel.sieg.spielerTod === 'raus';
const kampfSekunden = () => (siegNachUrsache() ? Math.max(0, Math.round(num(state.spiel.sieg.kampfSek, 0))) : 0);
const regelnMit = art => aktiveRegeln().filter(r => r.wenn.art === art);
const ursacheNoetig = () => siegNachUrsache() || regelnMit('tod').some(r => r.wenn.durch);

// Fortschritt, der bei einem Ereignis eine Funktion ausführt; Bedingungen in der Schreibweise der Version
const fortschritt = (rt, name, trigger, conditions, fn) => rt.add(`data/${dpNamespace()}/advancement/${name}.json`, JSON.stringify({
    criteria: { kill: { trigger, conditions } }, rewards: { function: fnId(fn) }
}, null, 2) + '\n');
// Entity-Prädikat für einen Spieler: ab 26.2 als Komponenten („minecraft:entity_type“), davor „type“/„nbt“ (wie loot/export.js)
const spielerPraedikat = nbt => (['modern', 'v26_2'].includes(state.fmt)
    ? { 'minecraft:entity_type': 'minecraft:player', ...(nbt ? { 'minecraft:nbt': nbt } : {}) } : { type: 'minecraft:player', ...(nbt ? { nbt } : {}) });

DATAPACK_PARTS.push(rt => {
    if (!datapackSupported()) return;
    const ns = dpNamespace(), S = dpObj('s');
    const G = dpObj('gestorben'), DS = dpObj('durchspieler'), DU = dpObj('durch'), GE = dpObj('getoetet');
    const ursache = ursacheNoetig(), tod = ursache || regelnMit('tod').length > 0, kill = regelnMit('kill').length > 0, frist = kampfSekunden();
    const add = (path, what, lines) => rt.add(fnPath(`tode/${path}`), fnHeader(tr`Tode und Kills: ${what}`) + fnBody(lines));
    const neu = (name, art) => { rt.hook.objectives.push(`scoreboard objectives add ${name} ${art}`); rt.hook.los.push(`scoreboard players reset * ${name}`); };
    if (tod) neu(G, 'deathCount');
    if (kill) neu(GE, 'playerKillCount');
    const vorn = [];
    if (ursache) {
        neu(DS, 'minecraft.killed_by:minecraft.player');
        neu(DU, 'dummy');
        vorn.push(`execute as @a[scores={${G}=1..}] run ${fnIdCall('tode/ursache')}`);
        add('ursache', tr('Woran ist der Spieler (@s) gestorben?'), [
            `scoreboard players set @s ${DU} 0`,
            `execute if score @s ${DS} matches 1.. run return run scoreboard players set @s ${DU} 1`,
            frist ? `execute if score @s ${dpObj('kampf')} matches 1.. run ${fnIdCall('tode/im_kampf')}` : null
        ]);
    }
    if (frist) {
        const NR = dpObj('nr'), KA = dpObj('kampf'), VON = dpObj('kvon'), OPFER = `${ns}_opfer`;
        neu(NR, 'dummy'); neu(KA, 'dummy'); neu(VON, 'dummy');
        rt.hook.los.push(`scoreboard players set ${sc('nr')} 0`);
        vorn.unshift(`execute as @a unless score @s ${NR} matches 1.. run ${fnIdCall('tode/nummer')}`);
        add('nummer', tr('Spieler durchnummerieren (damit sich das Opfer den Angreifer merken kann)'), [
            `scoreboard players add ${sc('nr')} 1`,
            `scoreboard players operation @s ${NR} = ${sc('nr')}`
        ]);
        fortschritt(rt, 'treffer', 'minecraft:entity_hurt_player', { damage: { source_entity: spielerPraedikat() } }, 'tode/treffer');
        add('treffer', tr`Ein Spieler (@s) wurde von einem anderen getroffen: Kampf-Frist ${frist} s`, [
            `advancement revoke @s only ${ns}:treffer`,
            `execute unless score ${sc('laeuft')} matches 2 run return 0`,
            `scoreboard players set ${sc('kvon')} 0`,
            `tag @s add ${OPFER}`,
            // nicht sich selbst (eigener Pfeil)
            `execute on attacker if entity @s[type=minecraft:player,tag=!${OPFER}] run scoreboard players operation ${sc('kvon')} = @s ${NR}`,
            `tag @s remove ${OPFER}`,
            `execute if score ${sc('kvon')} matches 0 run return 0`,
            `scoreboard players operation @s ${VON} = ${sc('kvon')}`,
            `scoreboard players set @s ${KA} ${frist * 20 + TAKT}`
        ]);
        rt.hook.stop.push(`advancement revoke @a only ${ns}:treffer`);
        // alle Kill-Zähler des Datapacks – sie zählen diesen Tod nicht von selbst
        const zaehler = () => rt.hook.objectives.flat(Infinity).map(z => /^scoreboard objectives add (\S+) playerKillCount\b/.exec(z)?.[1]).filter(Boolean);
        const k = state.spiel.kills;
        add('im_kampf', tr('Der Spieler (@s) stand noch im Kampf: Der Kill zählt für den letzten Angreifer'), [
            `scoreboard players set @s ${DU} 1`,
            `scoreboard players operation ${sc('kvon')} = @s ${VON}`,
            `tag @s add ${OPFER}`,
            `execute as @a[tag=!${OPFER}] if score @s ${NR} = ${sc('kvon')} at @s run ${fnIdCall('tode/gutschrift')}`,
            `tag @s remove ${OPFER}`
        ]);
        add('gutschrift', tr('Kill gutschreiben (@s = der Angreifer)'), [
            [...new Set(zaehler())].map(o => `scoreboard players add @s ${o} 1`),
            `tellraw @a [${chatPrefix()},{selector:"@a[tag=${OPFER}]",color:"red"},${textComp(L(' war noch im Kampf – der Kill zählt für ', ' was still in combat – the kill goes to '), 'gray')},{selector:"@s",color:"yellow"},${textComp('.', 'gray')}]`,
            k.an ? fnIdCall('spiel/kill') : null,
            k.an && k.kopfgeld ? `execute if entity @a[tag=${OPFER},tag=${ns}_gesucht] run ${fnIdCall('spiel/kopfgeld')}` : null
        ]);
    }
    rt.hook.taktVor.unshift(...vorn);
    // am Ende des Takts: Zähler zurück (nur bei Spielern, die da sind – wer gerade offline ist, wird später ausgewertet)
    if (frist) rt.hook.takt.push(`scoreboard players set @a[scores={${G}=1..}] ${dpObj('kampf')} 0`, `scoreboard players remove @a[scores={${dpObj('kampf')}=1..}] ${dpObj('kampf')} ${TAKT}`);
    if (ursache) rt.hook.takt.push(`scoreboard players reset @a[scores={${G}=1..}] ${DS}`);
    if (tod) rt.hook.takt.push(`scoreboard players reset @a[scores={${G}=1..}] ${G}`);
    if (kill) rt.hook.takt.push(`scoreboard players reset @a[scores={${GE}=1..}] ${GE}`);

    // ---------- Benutzte Items ----------
    const items = new Set(regelnMit('benutzt').map(r => strip(r.wenn.item || '')).filter(id => ITEMS.has(id)));
    for (const id of items) {
        neu(benutztObj(id), `minecraft.used:minecraft.${id}`);
        rt.hook.benutzt.push(`scoreboard players reset @a[scores={${benutztObj(id)}=1..}] ${benutztObj(id)}`);
    }
});
const benutztObj = id => dpObj('benutzt.' + id);
