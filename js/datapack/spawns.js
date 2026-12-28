'use strict';

/* =====================================================================
 * Mob-Spawning: Mobs, die an einem Ort oder in einem Biom laufend erscheinen
 *
 * Quelle ist die Wirkung „spawn“ eines Tags; welt/tags.js macht daraus je Ort einen Eintrag in state.welt.spawns:
 *   { id, name, ort (aus orteBauen), w: { mobs: [{ mob, vanilla, variante, gewicht, von, bis }], max, je, takt, zeit, licht, wo,
 *     abstand, weit, da, wann } }
 *   max / je   höchstens so viele auf einmal: „ort“ insgesamt an diesem Ort · „spieler“ je Spieler, der dort ist
 *   takt       alle … Sekunden erscheint die nächste Gruppe (mobs: Gewicht = Häufigkeit, von–bis = Größe der Gruppe)
 *   da         „nah“ nur, solange jemand am Ort ist · „immer“ auch ohne Spieler (Chunks bleiben geladen; nicht bei Biomen)
 *   wann       „runde“ nur in der Runde · „immer“ auch davor und danach
 * Ohne Mobs heißt: Hier erscheint nichts. Denn der genauere Ort geht vor – wo ein innerer Ort sein eigenes Mob-Spawning
 * hat, lässt der äußere (und das Biom) ihn aus.
 *
 * Minecrafts eigenes Spawnen bleibt davon unberührt; abschalten lässt es sich nur für die ganze Welt (Spielregel).
 *
 *   spawn/takt            jede Sekunde, von intern/load an (auch ohne Runde)
 *   spawn/<id>/pruefen    ist es so weit, ist Platz? dann eine Gruppe
 *   spawn/<id>/ort …      freie Stelle suchen (writeUmSpieler oder writeOrtSuche), dort spawn/<id>/hier
 *   spawn/an, spawn/aus   die Mobs mit „immer“ an- und abschalten (abschalten entfernt sie)
 * Tags: <ns>_spawn (alle), spawn_<id>; Mobs mit „immer“ tragen <ns>_dauer statt <ns> und <ns>_mob, damit das Aufräumen am
 * Rundenende sie stehen lässt. Mobs aus der Runde, die erst später wieder geladen werden, räumt spawn/takt weg.
 * ===================================================================== */

const newSpawnMob = (extra = {}) => ({ mob: '', vanilla: '', variante: '', gewicht: 10, von: 1, bis: 1, ...extra });
const newSpawn = (extra = {}) => ({ mobs: [], max: 8, je: 'ort', takt: 10, zeit: '', licht: '', wo: 'land', abstand: 12, weit: 40, da: 'nah', wann: 'runde', ...extra });
const SPAWN_TAKT = 20;
const SPAWN_JE = [['ort', tr('insgesamt dort')], ['spieler', tr('je Spieler dort')]];
const SPAWN_ZEIT = [['', tr('Tag und Nacht')], ['nacht', tr('nur nachts')], ['tag', tr('nur am Tag')]];
const SPAWN_LICHT = [['', tr('bei jedem Licht')], ['dunkel', tr('nur im Dunkeln (Licht höchstens 7)')]];
const SPAWN_WO = [['land', tr('auf festem Boden')], ['wasser', tr('im Wasser')]];
const SPAWN_DA = [['nah', tr('nur, solange jemand dort ist')], ['immer', tr('auch, wenn niemand dort ist')]];
const SPAWN_WANN = [['runde', tr('nur in der Runde')], ['immer', tr('immer, auch ohne Runde')]];

const ganz = (v, d, min = 0) => Math.max(min, Math.round(num(v, d)));
const spawnVanillaMobs = () => (state.welt.spawns || []).flatMap(s => s.w.mobs.filter(x => x.vanilla).map(x => x.vanilla));
const spawnMobName = x => (x.vanilla ? mobTypName(x.vanilla) : mobEntryById(x.mob) ? mobEntryLabel(mobEntryById(x.mob)) : '?');
// Feste Plätze eines Orts: Raum, Spawnpunkte eines Gebiets oder ein Bereich mit begrenzter Höhe – ohne das, was innere Orte für sich regeln
function spawnPlaetze(o, aus) {
    let l = null;
    if (o.art === 'raum') l = o.obj.plaetze;
    else if (o.art === 'zone') l = o.obj.plaetze;
    else if (o.art === 'gebiet' && o.obj.art === 'punkte') l = o.obj.punkte.filter(p => [p.x, p.y, p.z].every(isNum)).map(p => [N(p.x), N(p.y), N(p.z)]);
    return (l || []).filter(([x, y, z]) => !aus.some(q => q.enthaelt(x, y, z)));
}
// Genauere Orte mit eigenem Mob-Spawning, die in diesem liegen können
function spawnAussparen(s) {
    const o = s.ort, out = new Map();
    for (const x of state.welt.spawns || []) {
        const q = x.ort;
        if (q.key === o.key || q.dim !== o.dim || q.groesse >= o.groesse || out.has(q.key)) continue;
        if (o.art !== 'biom' && (q.box.x2 < o.box.x1 || q.box.x1 > o.box.x2 || q.box.z2 < o.box.z1 || q.box.z1 > o.box.z2 || q.box.y2 < o.box.y1 || q.box.y1 > o.box.y2)) continue;
        out.set(q.key, q);
    }
    return [...out.values()];
}

/* ---------- Prüfung ---------- */
function checkSpawn(s, problems) {
    const L0 = tr`Mob-Spawning „${s.name}“`, w = s.w, o = s.ort;
    const err = m => problems.push(['err', `${L0}: ${m}`]);
    const warn = m => problems.push(['warn', `${L0}: ${m}`]);
    if (!w.mobs.length) return;      // „hier erscheint nichts“
    for (const x of w.mobs) {
        if (x.vanilla) {
            const md = MOB_BY_ID.get(x.vanilla);
            if (!md) err(tr`Den Mob „${x.vanilla}“ gibt es nicht.`);
            else if (!mobAvailable(md)) err(tr`${mobName(md)} gibt es in ${versionLabel()} nicht.`);
        } else {
            const e = mobEntryById(x.mob);
            if (!e) err(tr('Es ist kein Mob gewählt.'));
            else if (x.variante && !e.varianten.some(v => v.id === x.variante)) err(tr`${mobEntryLabel(e)} hat keine Variante „${x.variante}“.`);
        }
        if (num(x.bis, 1) < num(x.von, 1)) err(tr`${spawnMobName(x)}: Die Gruppe geht von ${x.von} bis ${x.bis}.`);
    }
    if (!w.mobs.some(x => num(x.gewicht, 0) > 0)) err(tr('Alle Mobs haben die Häufigkeit 0.'));
    if (!(num(w.max, 0) >= 1)) err(tr('Die Höchstzahl muss mindestens 1 sein.'));
    if (num(w.weit, 40) <= num(w.abstand, 12) && w.da !== 'immer' && !spawnPlaetze(o, []).length) err(tr('Der größte Abstand zum Spieler muss über dem kleinsten liegen.'));
    if (w.da === 'immer' && o.art !== 'biom') {
        const c = forceloadCmds(o.dim, o.box.x1, o.box.z1, o.box.x2, o.box.z2).chunks;
        if (c > 256) err(tr`Der Ort ist ${c} Chunks groß – ohne Spieler bleibt er geladen, Minecraft schafft höchstens 256. Stell auf „nur, solange jemand dort ist“.`);
        else if (c > 64) warn(tr`Der Ort ist ${c} Chunks groß und bleibt geladen, damit auch ohne Spieler Mobs erscheinen. Das kostet Serverleistung.`);
        if (o.dim === 'minecraft:the_nether' && !spawnPlaetze(o, []).length) warn(tr('Ohne Spieler erscheinen die Mobs auf der Oberfläche, im Nether also auf dem Dach. Stell auf „nur, solange jemand dort ist“.'));
    }
    if (o.art === 'raum' && !o.obj.plaetze.length) warn(tr('Der Raum hat keine Spawnplätze (Welt-Export laden und auf der Karte neu berechnen). Das Datapack sucht dort selbst freie Stellen.'));
    if (num(w.takt, 10) < 1) err(tr('Zwischen zwei Gruppen liegt mindestens 1 Sekunde.'));
    if (w.je === 'ort' && ganz(w.max, 8) > 100 || w.je === 'spieler' && ganz(w.max, 8) > 40) warn(tr`${ganz(w.max, 8)} Mobs auf einmal sind viel – das kostet Serverleistung.`);
}

/* ---------- Freie Stelle rund um einen Spieler suchen ----------
 * Schreibt P/ort und Hilfsfunktionen, die an einer freien Stelle call('hier') aufrufen (hier setzt #ok = 1).
 * spec: { dim, sel (Spieler, um die gesucht wird), vorher (Befehle davor), typen (Mob-Arten, für Kopfhöhe), abstand, weit,
 *         box + kreis (Bereich) oder biom, aus (Orte, die ausgespart werden), wo: land|wasser, licht: ''|dunkel }
 * Je Versuch: zufällige Stelle bis weit Blöcke um einen zufälligen Spieler, dann von 12 Blöcken über ihm abwärts bis zum
 * ersten Boden mit genug Platz darüber – so geht es im Freien, in Höhlen und im Nether. */
const SUCH_HOCH = 12, SUCH_TIEF = 28;
// Liegt (#x, #z) im Kreis? sonst Funktion verlassen
const kreisTest = k => [
    `scoreboard players operation ${sc('dx')} = ${sc('x')}`, addConst(sc('dx'), -Math.round(N(k.x))), `scoreboard players operation ${sc('dx')} *= ${sc('dx')}`,
    `scoreboard players operation ${sc('dz')} = ${sc('z')}`, addConst(sc('dz'), -Math.round(N(k.z))), `scoreboard players operation ${sc('dz')} *= ${sc('dz')}`,
    `scoreboard players operation ${sc('dx')} += ${sc('dz')}`,
    `execute if score ${sc('dx')} matches ${Math.round(N(k.r)) ** 2 + 1}.. run return 0`
];
// Stelle liegt in einem ausgesparten Ort? dann Funktion verlassen (Kreise und Räume zählen als ihr umgebender Quader)
const ausTest = q => (q.art === 'biom'
    ? `execute if score ${sc('sy')} matches ${q.box.y1}..${q.box.y2}${q.obj.alle ? '' : ` if biome ~ ~ ~ ${biomTag(q.obj.id)}`} run return 0`
    : `execute if score ${sc('x')} matches ${q.box.x1}..${q.box.x2} if score ${sc('z')} matches ${q.box.z1}..${q.box.z2} if score ${sc('sy')} matches ${q.box.y1}..${q.box.y2} run return 0`);
function writeUmSpieler(add, call, P, spec) {
    const ns = dpNamespace(), { dim, biom, box, kreis } = spec;
    const weit = ganz(spec.weit, 40, 4), abstand = ganz(spec.abstand, 12), hoch = groessterMob(spec.typen || []).hoehe;
    // kleiner Ort: gleich darin würfeln statt rund um den Spieler
    const klein = box && box.x2 - box.x1 <= 2 * weit && box.z2 - box.z1 <= 2 * weit;
    const [ymin, ymax] = DIM_Y[dim] || [-64, 320];
    const y = biom ? biomHoehe(biom) : box, begrenzt = y && (y.y1 > ymin || y.y2 < ymax - 1);
    const frei = d => (spec.wo === 'wasser' ? `if block ~ ~${d || ''} ~ minecraft:water` : `if block ~ ~${d || ''} ~ #minecraft:replaceable unless block ~ ~${d || ''} ~ #${ns}:fluessig`);
    const platz = Array.from({ length: hoch }, (_, d) => frei(d)).join(' ') + (spec.wo === 'wasser' ? '' : ` unless block ~ ~-1 ~ #minecraft:replaceable unless block ~ ~-1 ~ #${ns}:kein_boden`);
    add('ort', tr('Freie Stelle rund um einen Spieler suchen (bis zu 10 Versuche)'), [
        spec.vorher,
        `scoreboard players set ${sc('versuche')} 10`,
        `execute if entity ${spec.sel} run ${call('versuch')}`
    ]);
    add('versuch', tr('Ein Versuch: zufälliger Spieler, zufällige Stelle'), [
        `scoreboard players remove ${sc('versuche')} 1`,
        `execute as ${spec.sel.replace(/\]$/, ',sort=random,limit=1]')} at @s run ${call('um')}`,
        `execute if score ${sc('ok')} matches 0 if score ${sc('versuche')} matches 1.. run ${call('versuch')}`
    ]);
    const wuerfeln = (a, i) => (klein ? `execute store result score ${sc(a)} run random value ${box[a + 1]}..${box[a + 2]}` : [
        `execute store result score ${sc(a)} run data get entity @s Pos[${i}]`,
        `execute store result score ${sc('dx')} run random value ${-weit}..${weit}`,
        `scoreboard players operation ${sc(a)} += ${sc('dx')}`,
        box ? `execute unless score ${sc(a)} matches ${box[a + 1]}..${box[a + 2]} run return 0` : null]);
    add('um', tr('@s ist der Spieler: Stelle würfeln und von oben nach unten absuchen'), [
        wuerfeln('x', 0), wuerfeln('z', 2),
        kreis ? kreisTest(kreis) : null,
        `execute store result score ${sc('sy')} run data get entity @s Pos[1]`,
        addConst(sc('sy'), SUCH_HOCH),
        begrenzt ? `execute if score ${sc('sy')} matches ${y.y2 + 1}.. run scoreboard players set ${sc('sy')} ${y.y2}` : null,
        `scoreboard players set ${sc('st')} ${SUCH_HOCH + SUCH_TIEF}`,
        ['x', 'z'].map(a => `execute store result storage ${ns}:tmp ${a} int 1 run scoreboard players get ${sc(a)}`),
        `execute store result storage ${ns}:tmp y int 1 run scoreboard players get ${sc('sy')}`,
        `function ${fnId(`${P}/start`)} with storage ${ns}:tmp`
    ]);
    add('start', tr('An der gewürfelten Stelle anfangen (nur in geladenen Chunks)'), [
        `$execute in ${dim} positioned $(x) $(y) $(z) align xz positioned ~0.5 ~ ~0.5 if loaded ~ ~ ~ run ${call('schritt')}`
    ]);
    add('schritt', tr('Passt es hier? sonst einen Block tiefer'), [
        begrenzt ? `execute if score ${sc('sy')} matches ..${y.y1 - 1} run return 0` : null,
        `execute ${platz} run return run ${call('stelle')}`,
        `scoreboard players remove ${sc('st')} 1`,
        `scoreboard players remove ${sc('sy')} 1`,
        `execute if score ${sc('st')} matches 1.. positioned ~ ~-1 ~ run ${call('schritt')}`
    ]);
    add('stelle', tr('Freie Stelle gefunden: Ort, Licht und Abstand prüfen'), [
        biom && !biom.alle ? `execute unless biome ~ ~ ~ ${biomTag(biom.id)} run return 0` : null,
        (spec.aus || []).map(ausTest),
        spec.licht === 'dunkel' ? `execute unless predicate ${ns}:spawn/dunkel run return 0` : null,
        abstand ? `execute if entity @a[distance=..${abstand},gamemode=!spectator] run return 0` : null,
        call('hier')
    ]);
}

/* ---------- Datapack ---------- */
DATAPACK_PARTS.push(rt => {
    if (!datapackSupported()) return;
    const spawns = state.welt.spawns || [], ns = dpNamespace(), ok = [];
    const biomRegel = aktiveRegeln().some(r => r.ort.art === 'biom' && r.dann.some(d => d.art === 'mobs')) || (state.welt.gebiete || []).some(g => g.art === 'biom');
    for (const s of spawns) {
        const vor = rt.problems.filter(p => p[0] === 'err').length;
        checkSpawn(s, rt.problems);
        if (s.w.mobs.length && rt.problems.filter(p => p[0] === 'err').length === vor) ok.push(s);
    }
    // Blöcke, auf denen nichts erscheint (für writeUmSpieler)
    if (ok.length || biomRegel) rt.add(`data/${ns}/tags/block/kein_boden.json`, JSON.stringify({ values: ['#minecraft:leaves', 'minecraft:bedrock', 'minecraft:cactus', 'minecraft:magma_block', 'minecraft:campfire', 'minecraft:soul_campfire', 'minecraft:powder_snow', 'minecraft:barrier'] }, null, 2) + '\n');
    if (!ok.length) return;
    const add = (path, what, lines) => rt.add(fnPath(`spawn/${path}`), fnHeader(tr`Mob-Spawning: ${what}`) + fnBody(lines));
    if (ok.some(s => s.w.licht === 'dunkel')) {
        rt.add(`data/${ns}/predicate/spawn/dunkel.json`, JSON.stringify({ [state.fmt === 'modern' ? 'type' : 'condition']: 'minecraft:location_check', predicate: { light: { light: { max: 7 } } } }, null, 2) + '\n');
    }
    const immer = ok.filter(s => s.w.wann === 'immer'), uhr = ok.some(s => s.w.zeit);
    const alleTag = `${ns}_spawn`, dauer = `${ns}_dauer`, weg = `${ns}_weg`;
    rt.hook.load.push(`scoreboard players add ${sc('spawn_aus')} 0`, ok.map(s => `scoreboard players add ${sc(`sp.${s.id}.t`)} 0`), `schedule function ${fnId('spawn/takt')} ${SPAWN_TAKT}t replace`);
    // Zu Rundenbeginn kommt die erste Gruppe gleich
    rt.hook.los.push(ok.filter(s => s.w.wann !== 'immer').map(s => `scoreboard players set ${sc(`sp.${s.id}.t`)} ${ganz(s.w.takt, 10, 1) * 20}`));
    add('takt', tr('jede Sekunde, auch ohne Runde'), [
        // Mobs einer Runde, die beim Aufräumen nicht geladen waren
        `execute if score ${sc('laeuft')} matches 0 if entity @e[tag=${alleTag},tag=${ns},limit=1] run function ${fnId('spawn/reste')}`,
        // Tageszeit: ab 26.1 heißt die Uhr „day“, vorher „daytime“
        uhr ? `execute in minecraft:overworld store result score ${sc('uhr')} run time query ${vAtLeast('26.1') ? 'day' : 'daytime'}` : null,
        ok.map(s => (s.w.wann === 'immer' ? `execute if score ${sc('spawn_aus')} matches 0` : `execute if score ${sc('laeuft')} matches 2`) + ` run function ${fnId(`spawn/${s.id}/pruefen`)}`),
        `schedule function ${fnId('spawn/takt')} ${SPAWN_TAKT}t replace`
    ]);
    add('reste', tr('es läuft keine Runde: übrig gebliebene Mobs daraus entfernen'), [removeEntities(`@e[tag=${alleTag},tag=${ns}]`)]);
    if (immer.length) {
        add('an', tr('die Mobs, die immer erscheinen, einschalten'), [`scoreboard players set ${sc('spawn_aus')} 0`, tellAll(L('Mob-Spawning ist an.', 'Mob spawning is on.'))]);
        add('aus', tr('ausschalten und die Mobs entfernen'), [
            `scoreboard players set ${sc('spawn_aus')} 1`, removeEntities(`@e[tag=${dauer}]`),
            immer.filter(s => s.w.da === 'immer' && s.ort.art !== 'biom').map(s => forceloadCmds(s.ort.dim, s.ort.box.x1, s.ort.box.z1, s.ort.box.x2, s.ort.box.z2).remove),
            tellAll(L('Mob-Spawning ist aus.', 'Mob spawning is off.'))
        ]);
    }
    for (const s of ok) writeSpawn(rt, s, { alleTag, dauer, weg });
});

function writeSpawn(rt, s, { alleTag, dauer, weg }) {
    const ns = dpNamespace(), P = `spawn/${s.id}`, w = s.w, o = s.ort;
    const v = x => sc(`sp.${s.id}.${x}`);
    const add = (path, what, lines) => rt.add(fnPath(`${P}/${path}`), fnHeader(tr`Mob-Spawning „${s.name}“: ${what}`) + fnBody(lines));
    const call = path => `function ${fnId(`${P}/${path}`)}`;
    const immer = w.wann === 'immer', ohne = w.da === 'immer' && o.art !== 'biom';
    const ST = `spawn_${s.id}`, takt = ganz(w.takt, 10, 1) * 20, max = ganz(w.max, 8, 1);
    // Spieler am Ort (dieselbe Erkennung wie bei Regeln; Räume zählen ihre Quader selbst, weil raeume/ nur in der Runde läuft)
    const PT = `${ns}_s_${s.id}`;
    const orte = o.art === 'raum' ? null : regelOrtSpieler({ id: `s_${s.id}`, ort: ortAlsRegelOrt(o) });
    const vorher = o.art === 'biom' ? biomSpielerTaggen(o.obj, PT) : orte ? [...orte.vorher, `tag @a remove ${PT}`, `execute ${orte.pre}as ${orte.sel()} run tag @s add ${PT}`]
        : [`tag @a remove ${PT}`, o.obj.quader.map(b => `execute in ${o.dim} as ${boxSelector({ ...b, y1: b.y1 - 1, y2: b.y2 + 1 })} run tag @s add ${PT}`)];
    const sel = `@a[tag=${PT},gamemode=!spectator]`;
    const aus = spawnAussparen(s), plaetze = spawnPlaetze(o, aus), mobs = w.mobs.filter(x => num(x.gewicht, 0) > 0);
    const box = o.art === 'biom' ? null : o.box, f = box && forceloadCmds(o.dim, box.x1, box.z1, box.x2, box.z2);
    if (ohne && !immer) rt.hook.forceload.push(f);
    const fern = Math.max(96, ganz(w.weit, 40) + 48);
    add('pruefen', tr('ist es so weit, und ist noch Platz? dann eine Gruppe'), [
        `scoreboard players add ${v('t')} ${SPAWN_TAKT}`,
        `execute if score ${v('t')} matches ..${takt - 1} run return 0`,
        `scoreboard players set ${v('t')} 0`,
        ohne && immer ? f.add : null,
        // weit weg von allen Spielern: entfernen, sonst wäre die Höchstzahl dort verbraucht, wo niemand mehr ist
        ohne ? null : [`execute as @e[tag=${ST}] at @s unless entity @a[distance=..${fern}] run tag @s add ${weg}`, `execute if entity @e[tag=${weg},limit=1] run function ${fnId(`${P}/fern`)}`],
        w.zeit === 'nacht' ? `execute unless score ${sc('uhr')} matches 13000..23000 run return 0` : w.zeit === 'tag' ? `execute if score ${sc('uhr')} matches 13000..23000 run return 0` : null,
        vorher,
        ohne && w.je === 'ort' ? null : [`execute store result score ${v('da')} if entity ${sel}`, `execute if score ${v('da')} matches 0 run return 0`],
        // Wie viele dürfen noch dazu?
        `scoreboard players set ${v('platz')} ${max}`,
        w.je === 'spieler' ? `scoreboard players operation ${v('platz')} *= ${v('da')}` : null,
        `execute store result score ${v('n')} if entity @e[tag=${ST}]`,
        `scoreboard players operation ${v('platz')} -= ${v('n')}`,
        `execute if score ${v('platz')} matches ..0 run return 0`,
        immer ? null : `execute if score ${sc('alle')} >= ${sc('max_alle')} run return 0`,
        `scoreboard players set ${sc('ok')} 0`,
        call('ort')
    ]);
    if (!ohne) add('fern', tr('Mobs weit weg von allen Spielern entfernen'), [removeEntities(`@e[tag=${weg}]`)]);
    // ---------- Stelle suchen ----------
    const spec = { dim: o.dim, sel, typen: mobs.map(mobTypVon), abstand: w.abstand, weit: w.weit, aus, wo: w.wo, licht: w.licht };
    if (plaetze.length) {
        const id = `sp_${s.id}`;
        rt.hook.load.push(plaetzeCmd(id, plaetze));
        writeOrtSuche(add, call, P, { art: 'plaetze', dim: o.dim, plaetze: { id, liste: plaetze } }, ' if loaded ~ ~ ~' + (w.licht === 'dunkel' ? ` if predicate ${ns}:spawn/dunkel` : '')
            + (ganz(w.abstand, 12) ? ` unless entity @a[distance=..${ganz(w.abstand, 12)},gamemode=!spectator]` : ''));
    } else if (ohne) {
        const kreis = o.art === 'zone' && o.obj.form === 'kreis' ? o.obj : o.art === 'gebiet' && o.obj.art === 'kreis' ? o.obj.kreis : null;
        writeOrtSuche(add, call, P, { art: kreis ? 'kreis' : 'rechteck', dim: o.dim, box, kreis }, (w.licht === 'dunkel' ? ` if predicate ${ns}:spawn/dunkel` : '')
            + (ganz(w.abstand, 12) ? ` unless entity @a[distance=..${ganz(w.abstand, 12)},gamemode=!spectator]` : ''));
    } else {
        writeUmSpieler(add, call, P, { ...spec, ...(o.art === 'biom' ? { biom: o.obj } : { box, kreis: o.art === 'zone' && o.obj.form === 'kreis' ? o.obj : o.art === 'gebiet' && o.obj.art === 'kreis' ? o.obj.kreis : null }) });
    }
    // ---------- Gruppe beschwören ----------
    const summe = mobs.reduce((a, x) => a + ganz(x.gewicht, 10, 1), 0);
    let ab = 1;
    add('hier', tr('welcher Mob, wie viele? hier beschwören'), [
        `scoreboard players set ${sc('ok')} 1`,
        `tag @e[tag=${evTag.neu()}] remove ${evTag.neu()}`,
        `execute store result score ${sc('gw')} run random value 1..${summe}`,
        mobs.map((x, i) => {
            const g = ganz(x.gewicht, 10, 1), von = ganz(x.von, 1, 1), bis = Math.max(von, ganz(x.bis, 1, 1));
            const z = `execute if score ${sc('gw')} matches ${ab}..${ab + g - 1} run function ${fnId(`${P}/m${i + 1}`)}`;
            ab += g;
            const e = x.vanilla ? null : mobEntryById(x.mob);
            add(`m${i + 1}`, `${spawnMobName(x)} × ${von}–${bis}`, [
                von === bis ? `scoreboard players set ${sc('rm')} ${von}` : `execute store result score ${sc('rm')} run random value ${von}..${bis}`,
                `execute if score ${sc('rm')} > ${v('platz')} run scoreboard players operation ${sc('rm')} = ${v('platz')}`,
                call(`m${i + 1}/noch`)
            ]);
            add(`m${i + 1}/noch`, tr('nächster Mob der Gruppe'), [
                `function ${x.vanilla ? fnId(`mobs/vanilla/${x.vanilla}`) : mobFnId(e, x.variante ? e.varianten.find(q => q.id === x.variante) : null)}`,
                `scoreboard players remove ${sc('rm')} 1`,
                `execute if score ${sc('rm')} matches 1.. run ${call(`m${i + 1}/noch`)}`
            ]);
            return z;
        }),
        `tag @e[tag=${evTag.neu()},tag=${evTag.mob()}] add ${ST}`,
        // Reiter und Reittier gehören dazu, zählen aber nicht mit
        `execute as @e[tag=${evTag.neu()}] on passengers run tag @s add ${evTag.neu()}`,
        `execute as @e[tag=${evTag.neu()}] on vehicle run tag @s add ${evTag.neu()}`,
        `tag @e[tag=${evTag.neu()}] add ${alleTag}`,
        // „immer“: gehört nicht zur Runde, das Aufräumen am Rundenende lässt sie stehen
        immer ? [`tag @e[tag=${evTag.neu()}] add ${dauer}`, `tag @e[tag=${evTag.neu()}] remove ${evTag.mob()}`, `tag @e[tag=${evTag.neu()}] remove ${evTag.base()}`]
            : `execute store result score ${sc('alle')} if entity @e[tag=${evTag.mob()}]`,
        `tag @e[tag=${evTag.neu()}] remove ${evTag.neu()}`
    ]);
}
