'use strict';

/* =====================================================================
 * Datapack: Mob-Plan (Modell in welt/mobs.js, Karte in karte/mobs.js)
 *
 *  mobplan/welt          einmalige Änderungen an der Welt: Chunks laden, nach 2 s mobplan/welt_jetzt
 *  mobplan/welt_jetzt    „bleibt“ → verschwindet nie (PersistenceRequired) · „jede Runde neu“, „ersetzen“, „entfernen“
 *                        → Original ohne Beute weg · Wunsch-Mobs „einmal“ → beschwören (Tags <ns>_welt, <ns>_w_<id>)
 *                        Läuft von selbst beim ersten Start nach einer Änderung (#mobplan.v) und per Panel-Knopf.
 *  mobplan/runde         beim Start: Chunks laden (die Runde beginnt 2 s später mit intern/los)
 *  mobplan/runde_jetzt   aus intern/los, nach dem Aufräumen dort: alte Kopien weg, dann „jede Runde neu“ (aus dem Scan),
 *                        „ersetzen“ (Vorlage) und Wunsch-Mobs „jede Runde“ beschwören (Tags <ns>, <ns>_plan) ·
 *                        „bleibt“ mit „zurück an den Platz“ teleportieren · Chunks wieder freigeben
 *  mobplan/weg(_jetzt)   beim Stoppen: Chunks freigeben, Kopien auch in entfernten Chunks entfernen (dauert 2 s)
 * Mob-Plan-Mobs tragen nicht <ns>_mob: Sie zählen nicht zur Höchstzahl der Spawn-Gebiete.
 * Nur Oberwelt (der Scan kommt aus dem Welt-Export der Oberwelt).
 * ===================================================================== */

const MOBPLAN_DIM = 'minecraft:overworld';
const mpPos = n => (Math.round(num(n, 0) * 100) / 100).toString();
// normale Mobs, für die eine Funktion mobs/vanilla/<id> gebraucht wird (schreibt datapack/gebiete.js)
const mobplanVanillaMobs = () => {
    const p = state.welt.mobplan;
    if (!p) return [];
    return [...Object.values(p.entscheid).filter(d => d.art === 'ersetzen' && d.vanilla).map(d => d.vanilla), ...p.wunsch.filter(w => w.vanilla).map(w => w.vanilla)];
};
function mobplanAktiv() {
    const p = state.welt.mobplan;
    return !!p && (Object.keys(p.entscheid).length > 0 || p.wunsch.length > 0);
}

// Funktion einer Vorlage oder eines normalen Mobs (null, wenn es sie nicht gibt)
function mobplanFn(x) {
    if (x.vanilla) return MOB_BY_ID.has(x.vanilla) ? fnId(`mobs/vanilla/${x.vanilla}`) : null;
    const e = mobEntryById(x.mob);
    if (!e) return null;
    const v = x.variante ? e.varianten.find(y => y.id === x.variante) : null;
    return mobFnId(e, v);
}

// Prüfung eines gescannten Mobs mit Entscheidung bzw. eines Wunsch-Mobs (auch für die Karte)
function checkMobEntscheid(uuid, d, problems) {
    const wer = `${tr('Mob-Plan')}, ${mobTypName(d.typ)} ${Math.floor(d.x)} ${Math.floor(d.y)} ${Math.floor(d.z)}`;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid)) problems.push(['err', `${wer}: ` + tr`Die UUID „${uuid}“ ist ungültig.`]);
    if (d.art === 'ersetzen') {
        if (!d.mob && !d.vanilla) problems.push(['err', `${wer}: ` + tr('Ersetzen – kein Mob gewählt.')]);
        else if (!mobplanFn(d)) problems.push(['err', `${wer}: ` + tr('Ersetzen – den gewählten Mob gibt es nicht (mehr).')]);
    }
    if (d.art === 'neu' && !snbtTeile(d.snbt || '')) problems.push(['err', `${wer}: ` + tr('„Jede Runde neu“ braucht die Daten aus dem Scan – lade den Welt-Export neu und wähle es noch einmal.')]);
}
function checkWunschMob(w, problems) {
    const wer = `${tr('Mob-Plan')}, ${wunschName(w)} (${w.x} ${w.y} ${w.z})`;
    if (!/^[a-z0-9_]+$/.test(w.id)) problems.push(['err', `${wer}: ` + tr`Die ID „${w.id}“ darf nur a–z, 0–9 und _ enthalten.`]);
    if (![w.x, w.y, w.z].every(isNum)) problems.push(['err', `${wer}: ` + tr('Die Position hat keine vollständigen Koordinaten.')]);
    if (!w.mob && !w.vanilla) problems.push(['err', `${wer}: ` + tr('Kein Mob gewählt.')]);
    else if (!mobplanFn(w)) problems.push(['err', `${wer}: ` + tr('Den gewählten Mob gibt es nicht (mehr).')]);
}
function checkMobplan(problems) {
    const p = state.welt.mobplan;
    if (!p) return;
    for (const [uuid, d] of Object.entries(p.entscheid)) checkMobEntscheid(uuid, d, problems);
    for (const w of p.wunsch) checkWunschMob(w, problems);
    const ids = p.wunsch.map(w => w.id);
    if (new Set(ids).size !== ids.length) problems.push(['err', `${tr('Mob-Plan')}: ` + tr('Zwei Wunsch-Mobs haben dieselbe ID.')]);
}

// Kleine stabile Zahl aus einem Text (für #mobplan.v)
function mpHash(s) {
    let h = 7;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h % 2000000000) + 1;
}

DATAPACK_PARTS.push(rt => {
    if (!datapackSupported() || !mobplanAktiv()) return;
    const before = rt.problems.filter(x => x[0] === 'err').length;
    checkMobplan(rt.problems);
    if (rt.problems.filter(x => x[0] === 'err').length > before) return;
    const ns = dpNamespace();
    const p = state.welt.mobplan;
    const add = (path, what, lines) => rt.add(fnPath(path), fnHeader(what) + fnBody(lines));
    const call = path => `function ${fnId(path)}`;
    const imOrt = cmd => `execute in ${MOBPLAN_DIM} run ${cmd}`;
    const weg = uuid => [`execute as ${uuid} on passengers at @s run tp @s ~ -1000 ~`, `execute as ${uuid} on passengers run kill @s`,
        `execute as ${uuid} at @s run tp @s ~ -1000 ~`, `kill ${uuid}`];
    // Vorlage oder normalen Mob an einer Stelle beschwören und die Tags anpassen (tags: [dazu, weg])
    const beschwoeren = (x, pos, dazu, wegTags) => [
        `tag @e[tag=${ns}_neu] remove ${ns}_neu`,
        `execute in ${MOBPLAN_DIM} positioned ${mpPos(pos.x)} ${mpPos(pos.y)} ${mpPos(pos.z)} run ${'function ' + mobplanFn(x)}`,
        `execute as @e[tag=${ns}_neu] run rotate @s ${mpPos(pos.yaw || 0)} 0`,
        `execute as @e[tag=${ns}_neu] run data merge entity @s {PersistenceRequired:1b}`,
        wegTags.map(t => `tag @e[tag=${ns}_neu] remove ${t}`),
        dazu.map(t => `tag @e[tag=${ns}_neu] add ${t}`),
        `tag @e[tag=${ns}_neu] remove ${ns}_neu`
    ];
    const eintraege = Object.entries(p.entscheid);
    const chunkListe = l => l.map(d => ({ dimension: MOBPLAN_DIM, x: Math.floor(num(d.x, 0)), z: Math.floor(num(d.z, 0)) }));
    // Mobs, die sich bewegt haben können (Wunsch-Mobs „einmal“, „bleibt“): auch die 8 Nachbar-Chunks laden
    const mitNachbarn = l => l.flatMap(d => [-16, 0, 16].flatMap(dx => [-16, 0, 16].map(dz => ({ x: num(d.x, 0) + dx, z: num(d.z, 0) + dz }))));

    // ---------- einmalig ----------
    const einmal = [];
    for (const [uuid, d] of eintraege) {
        if (d.art === 'bleibt') einmal.push(`execute as ${uuid} run data merge entity @s {PersistenceRequired:1b}`, ...(d.team ? [`team join ${mobTeamId(d.team)} ${uuid}`] : []));
        else einmal.push(weg(uuid));
    }
    const wEinmal = p.wunsch.filter(w => w.wann === 'einmal');
    for (const w of wEinmal) {
        einmal.push(removeEntities(`@e[tag=${ns}_w_${w.id}]`));
        einmal.push(beschwoeren(w, { x: N(w.x) + 0.5, y: N(w.y), z: N(w.z) + 0.5, yaw: w.yaw }, [`${ns}_welt`, `${ns}_w_${w.id}`], [ns, `${ns}_mob`]));
    }
    const weltOrte = [...eintraege.map(([, d]) => d).filter(d => d.art !== 'bleibt'), ...mitNachbarn([...eintraege.map(([, d]) => d).filter(d => d.art === 'bleibt'), ...wEinmal])];
    const cw = chunkCmds(chunkListe(weltOrte), 'mpw');
    const hash = mpHash(JSON.stringify(einmal));
    if (cw.n > 300) rt.problems.push(['warn', tr`Mob-Plan: Die einmaligen Änderungen liegen in ${cw.n} Chunks. Das Laden kann den Server kurz bremsen.`]);
    add('mobplan/welt', tr('Mob-Plan: Welt einmal vorbereiten (Chunks laden, dann anwenden)'), [cw.add, `schedule function ${fnId('mobplan/welt_jetzt')} 40t replace`]);
    add('mobplan/welt_jetzt', tr('Mob-Plan: einmalige Änderungen anwenden'), [
        einmal,
        `scoreboard players set ${sc('mobplan.v')} ${hash}`,
        tellAll(L(`Mob-Plan angewendet: ${eintraege.length} Mobs geändert, ${wEinmal.length} neu.`, `Mob plan applied: ${eintraege.length} mobs changed, ${wEinmal.length} new.`), 'gray'),
        cw.remove
    ]);
    rt.hook.vorbereiten.push(`execute unless score ${sc('mobplan.v')} matches ${hash} run ${call('mobplan/welt')}`);

    // ---------- jede Runde ----------
    const runde = [], rundeOrte = [];
    for (const [uuid, d] of eintraege) {
        const ps = { x: N(d.x), y: N(d.y), z: N(d.z), yaw: d.yaw };
        if (d.art === 'neu') {
            runde.push(imOrt(`summon ${d.typ} ${mpPos(ps.x)} ${mpPos(ps.y)} ${mpPos(ps.z)} ${mobKopieNbt(d.snbt, [ns, `${ns}_plan`], d.team ? mobTeamId(d.team) : '')}`));
            rundeOrte.push(d);
        } else if (d.art === 'ersetzen') {
            runde.push(beschwoeren(d, ps, [`${ns}_plan`], [`${ns}_mob`]));
            rundeOrte.push(d);
        } else if (d.art === 'bleibt' && d.zurueck) {
            runde.push(imOrt(`tp ${uuid} ${mpPos(ps.x)} ${mpPos(ps.y)} ${mpPos(ps.z)} ${mpPos(d.yaw || 0)} ${mpPos(d.pitch || 0)}`));
            rundeOrte.push(...mitNachbarn([d]));
        }
    }
    for (const w of p.wunsch.filter(x => x.wann === 'runde')) {
        runde.push(beschwoeren(w, { x: N(w.x) + 0.5, y: N(w.y), z: N(w.z) + 0.5, yaw: w.yaw }, [`${ns}_plan`], [`${ns}_mob`]));
        rundeOrte.push(w);
    }
    if (runde.length) {
        const cr = chunkCmds(chunkListe(rundeOrte), 'mpr');
        const cs = chunkCmds(chunkListe(rundeOrte), 'mps');
        add('mobplan/runde', tr('Mob-Plan: beim Start die Chunks laden (beschworen wird zu Rundenbeginn)'), cr.add);
        add('mobplan/runde_jetzt', tr('Mob-Plan: alte Kopien entfernen, Mobs dieser Runde beschwören'), [
            removeEntities(`@e[tag=${ns}_plan]`),
            runde,
            cr.remove
        ]);
        add('mobplan/weg', tr('Mob-Plan: beim Stoppen die Kopien auch in entfernten Chunks entfernen'), [cs.add, `schedule function ${fnId('mobplan/weg_jetzt')} 40t replace`]);
        add('mobplan/weg_jetzt', tr('Mob-Plan: Kopien entfernen'), [removeEntities(`@e[tag=${ns}_plan]`), cs.remove]);
        // intern/los entfernt zuerst alle Event-Entities, erst danach beschwören
        rt.hook.vorbereiten.push(call('mobplan/runde'));
        rt.hook.los.push(call('mobplan/runde_jetzt'));
        // Stop vor Rundenbeginn: die Chunks von mobplan/runde trotzdem freigeben
        rt.hook.stop.push(cr.remove, call('mobplan/weg'));
    }
});
